import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { ClientSession, Connection, Model, Types } from 'mongoose';
import { PaginatedResult } from '@/common/interceptors/response.interceptor';
import {
  Counter,
  CounterDocument,
  generateNextFormattedCode,
} from '@/common/schemas/counter.schema';
import { BusinessClockService } from '@/common/services/business-clock.service';
import { AuthenticatedUser } from '@/common/types/authenticated-user.types';
import { assertSafePositivePaise } from '@/common/utils/money.util';
import { assertValidObjectId, isMongoDuplicateKeyError } from '@/common/utils/mongo-error.util';
import { buildPaginationMeta, normalizePagination } from '@/common/utils/pagination.util';
import { runInTransaction } from '@/common/utils/transaction.util';
import { AuditService } from '@/modules/audit/audit.service';
import { AuditAction, AuditEntityType } from '@/modules/audit/enums/audit-action.enum';
import {
  FundChitCycle,
  FundChitCycleDocument,
} from '@/modules/fund-chit/calendar/schemas/fund-chit-cycle.schema';
import {
  FundAgreementStatus,
  FundChitEnrollmentStatus,
  FundChitTermStatus,
  FundDistributionStatus,
  FundRepaymentStatus,
  FundRequestStatus,
} from '@/modules/fund-chit/common/enums/fund-chit.enum';
import { FundChitCommonService } from '@/modules/fund-chit/common/services/fund-chit-common.service';
import {
  FundChitEnrollment,
  FundChitEnrollmentDocument,
} from '@/modules/fund-chit/enrollments/schemas/fund-chit-enrollment.schema';
import {
  FundAgreement,
  FundAgreementDocument,
} from '@/modules/fund-chit/fund-agreements/schemas/fund-agreement.schema';
import {
  FundDistributionQueryDto,
  PreviewFundDistributionDto,
  RecordFundDistributionDto,
} from '@/modules/fund-chit/fund-distributions/dto/fund-distribution.dto';
import {
  FundDisbursement,
  FundDisbursementDocument,
} from '@/modules/fund-chit/fund-distributions/schemas/fund-disbursement.schema';
import {
  FundInterestDue,
  FundInterestDueDocument,
} from '@/modules/fund-chit/fund-interest/schemas/fund-interest-due.schema';
import {
  FundRequest,
  FundRequestDocument,
} from '@/modules/fund-chit/fund-requests/schemas/fund-request.schema';
import {
  FundChitGroup,
  FundChitGroupDocument,
} from '@/modules/fund-chit/groups/schemas/fund-chit-group.schema';
import {
  AccountCode,
  LedgerReferenceType,
  LedgerTransactionType,
} from '@/modules/ledger/enums/ledger.enum';
import { LedgerService } from '@/modules/ledger/ledger.service';
import { MemberStatus } from '@/modules/members/enums/member-status.enum';
import { Member, MemberDocument } from '@/modules/members/schemas/member.schema';
import { PaymentMethod, PaymentStatus } from '@/modules/payments/enums/payment.enum';
import { ReceiptType } from '@/modules/receipts/enums/receipt-status.enum';
import { ReceiptsService } from '@/modules/receipts/receipts.service';
import { UserRole } from '@/modules/users/enums/user-role.enum';

export interface SafeFundDisbursement {
  id: string;
  distributionCode: string;
  fundAgreementId: string;
  groupId: string;
  termId: string;
  enrollmentId: string;
  memberId: string;
  distributedAmountPaise: number;
  distributionDate: string;
  distributionCycleNumber: number;
  interestEffectiveFromCycleNumber: number;
  principalBeforePaise: number;
  principalAfterPaise: number;
  paymentMethod: PaymentMethod;
  referenceNumber: string | null;
  notes: string | null;
  status: PaymentStatus;
  ledgerTransactionId: string;
  receiptId: string;
  recordedBy: string;
  recordedAt: Date;
  createdAt: Date;
}

@Injectable()
export class FundDistributionsService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(FundDisbursement.name)
    private readonly disbursementModel: Model<FundDisbursementDocument>,
    @InjectModel(FundAgreement.name)
    private readonly agreementModel: Model<FundAgreementDocument>,
    @InjectModel(FundRequest.name)
    private readonly requestModel: Model<FundRequestDocument>,
    @InjectModel(FundChitEnrollment.name)
    private readonly enrollmentModel: Model<FundChitEnrollmentDocument>,
    @InjectModel(FundChitGroup.name)
    private readonly fcGroupModel: Model<FundChitGroupDocument>,
    @InjectModel(FundChitCycle.name)
    private readonly cycleModel: Model<FundChitCycleDocument>,
    @InjectModel(FundInterestDue.name)
    private readonly interestDueModel: Model<FundInterestDueDocument>,
    @InjectModel(Member.name) private readonly memberModel: Model<MemberDocument>,
    @InjectModel(Counter.name) private readonly counterModel: Model<CounterDocument>,
    private readonly commonService: FundChitCommonService,
    private readonly ledgerService: LedgerService,
    private readonly receiptsService: ReceiptsService,
    private readonly auditService: AuditService,
    private readonly clock: BusinessClockService,
  ) {}

  async preview(
    agreementId: string,
    dto: PreviewFundDistributionDto,
  ): Promise<Record<string, unknown>> {
    assertSafePositivePaise(dto.distributedAmountPaise, 'distributedAmountPaise');
    this.commonService.assertNotFutureBusinessDate(dto.distributionDate, 'distributionDate');
    const objId = assertValidObjectId(agreementId, 'fund agreement ID');

    const agreement = await this.agreementModel.findById(objId).exec();
    if (!agreement) {
      throw new NotFoundException('Fund agreement not found.');
    }

    const [balance, distributionCycleNumber] = await Promise.all([
      this.ledgerService.getTermFundBalance(
        agreement.groupId.toString(),
        agreement.termId.toString(),
      ),
      this.resolveCycleNumberForDate(agreement.termId, dto.distributionDate),
    ]);

    const availableDrawdownPaise = agreement.drawdownClosed
      ? 0
      : agreement.undistributedPrincipalPaise;
    const exceedsUndistributed = dto.distributedAmountPaise > availableDrawdownPaise;
    const hasSufficientCash = balance.effectiveAvailableFundsPaise >= dto.distributedAmountPaise;

    return {
      agreementId: agreement._id.toString(),
      agreementCode: agreement.agreementCode,
      requestedDistributionPaise: dto.distributedAmountPaise,
      distributionDate: dto.distributionDate,
      distributionCycleNumber,
      interestEffectiveFromCycleNumber: distributionCycleNumber + 1,
      availableDrawdownPaise,
      exceedsUndistributed,
      effectiveAvailableTermCashPaise: balance.effectiveAvailableFundsPaise,
      hasSufficientCash,
      cashShortfallPaise: hasSufficientCash
        ? 0
        : dto.distributedAmountPaise - balance.effectiveAvailableFundsPaise,
      canDistribute: !exceedsUndistributed && hasSufficientCash && !agreement.drawdownClosed,
    };
  }

  async distribute(
    agreementId: string,
    dto: RecordFundDistributionDto,
    idempotencyKeyHeader: string | undefined,
    actorUserId: string,
  ): Promise<SafeFundDisbursement> {
    this.commonService.assertFundChitOperationsEnabled();
    const idempotencyKey = this.commonService.requireIdempotencyKey(idempotencyKeyHeader);
    assertSafePositivePaise(dto.distributedAmountPaise, 'distributedAmountPaise');
    this.commonService.assertClearedPaymentMethod(dto.paymentMethod, dto.chequeCleared);
    this.commonService.assertNotFutureBusinessDate(dto.distributionDate, 'distributionDate');

    const agreementObjId = assertValidObjectId(agreementId, 'fund agreement ID');
    const operationKey = `FC_FUND_DIST:${agreementObjId.toString()}:${idempotencyKey}`;
    const requestHash = this.commonService.computeHash({
      agreementId: agreementObjId.toString(),
      distributedAmountPaise: dto.distributedAmountPaise,
      distributionDate: dto.distributionDate,
      paymentMethod: dto.paymentMethod,
      referenceNumber: dto.referenceNumber ?? null,
    });

    try {
      return await runInTransaction(this.connection, async (session) => {
        const existingIdem = await this.commonService.getIdempotencyRecord(operationKey, session);
        if (existingIdem) {
          if (existingIdem.requestHash !== requestHash) {
            throw new ConflictException(
              'Idempotency-Key was already used with a different fund distribution payload.',
            );
          }
          const existing = await this.disbursementModel
            .findById(String(existingIdem.responseSnapshot.disbursementId), null, { session })
            .exec();
          if (existing) {
            return this.toSafeDisbursement(existing);
          }
        }

        const preRead = await this.agreementModel
          .findById(agreementObjId, null, { session })
          .exec();
        if (!preRead) {
          throw new NotFoundException('Fund agreement not found.');
        }

        const term = await this.commonService.acquireGroupAndTermLocksInSession(
          preRead.groupId.toString(),
          preRead.termId.toString(),
          session,
        );

        const agreement = await this.agreementModel
          .findOneAndUpdate(
            { _id: agreementObjId },
            { $inc: { agreementLockVersion: 1 } },
            { new: true, session },
          )
          .exec();
        if (!agreement) {
          throw new NotFoundException('Fund agreement not found.');
        }

        if (term.status !== FundChitTermStatus.ACTIVE) {
          throw new BadRequestException(
            `Cannot distribute funds when term is in ${term.status} status.`,
          );
        }

        const [enrollment, group, member] = await Promise.all([
          this.enrollmentModel.findById(agreement.enrollmentId, null, { session }).exec(),
          this.fcGroupModel.findById(agreement.groupId, null, { session }).exec(),
          this.memberModel.findById(agreement.memberId, null, { session }).exec(),
        ]);

        if (!enrollment || enrollment.status !== FundChitEnrollmentStatus.ACTIVE) {
          throw new BadRequestException(
            'Matured or inactive enrollments cannot receive new fund distributions.',
          );
        }
        if (!group || !member || member.status !== MemberStatus.ACTIVE) {
          throw new BadRequestException('Group or member is missing or inactive.');
        }

        if (
          agreement.agreementStatus === FundAgreementStatus.DRAWDOWN_CLOSED ||
          agreement.agreementStatus === FundAgreementStatus.CLOSED ||
          agreement.agreementStatus === FundAgreementStatus.CANCELLED ||
          agreement.drawdownClosed
        ) {
          throw new BadRequestException(
            `Cannot distribute funds for agreement in ${agreement.agreementStatus} status (drawdownClosed=${agreement.drawdownClosed}).`,
          );
        }

        if (dto.distributedAmountPaise > agreement.undistributedPrincipalPaise) {
          throw new ConflictException(
            `Distribution amount (${dto.distributedAmountPaise} paise) exceeds remaining undistributed principal (${agreement.undistributedPrincipalPaise} paise).`,
          );
        }

        await this.commonService.assertSufficientTermAvailableCash(
          group._id.toString(),
          term._id.toString(),
          dto.distributedAmountPaise,
          'fund distribution',
          session,
        );

        const distributionCycleNumber = await this.resolveCycleNumberForDate(
          term._id,
          dto.distributionDate,
          session,
        );
        const interestEffectiveFromCycleNumber = distributionCycleNumber + 1;

        const alreadyGeneratedInterest = await this.interestDueModel
          .findOne(
            {
              fundAgreementId: agreement._id,
              interestCycleNumber: { $gte: interestEffectiveFromCycleNumber },
            },
            { interestCycleNumber: 1 },
            { session },
          )
          .exec();
        if (alreadyGeneratedInterest) {
          throw new BadRequestException(
            `Cannot backdate distribution to cycle ${distributionCycleNumber}: fund interest for cycle ${alreadyGeneratedInterest.interestCycleNumber} has already been generated.`,
          );
        }

        const disbObjId = new Types.ObjectId();
        const distributionCode = await generateNextFormattedCode(
          this.counterModel,
          'FUND_DISBURSEMENT',
          'FDB',
          session,
        );

        const principalBeforePaise = agreement.outstandingPrincipalPaise;
        const principalAfterPaise = principalBeforePaise + dto.distributedAmountPaise;
        const totalDistributedAfter =
          agreement.totalDistributedPrincipalPaise + dto.distributedAmountPaise;
        const undistributedAfter = agreement.approvedPrincipalPaise - totalDistributedAfter;

        const ledgerTx = await this.ledgerService.postTransaction(
          {
            transactionType: LedgerTransactionType.FUND_CHIT_FUND_DISTRIBUTION,
            effectiveDate: dto.distributionDate,
            referenceType: LedgerReferenceType.FUND_DISBURSEMENT,
            referenceId: disbObjId.toString(),
            idempotencyKey: `FC_DIST_TXN:${disbObjId.toString()}:${idempotencyKey}`,
            termId: term._id.toString(),
            actorUserId,
            entries: [
              {
                groupId: group._id.toString(),
                termId: term._id.toString(),
                accountCode: AccountCode.MEMBER_FUND_PRINCIPAL_RECEIVABLE,
                debitPaise: dto.distributedAmountPaise,
                creditPaise: 0,
              },
              {
                groupId: group._id.toString(),
                termId: term._id.toString(),
                accountCode: AccountCode.CASH_BANK,
                debitPaise: 0,
                creditPaise: dto.distributedAmountPaise,
              },
            ],
          },
          session,
        );

        const receipt = await this.receiptsService.issueFundChitVoucherInSession(
          {
            receiptType: ReceiptType.FUND_CHIT_DISTRIBUTION_VOUCHER,
            fundChitTransactionId: disbObjId.toString(),
            transactionCode: distributionCode,
            groupId: group._id.toString(),
            termId: term._id.toString(),
            groupCode: group.groupCode,
            groupName: group.groupName,
            memberId: member._id.toString(),
            memberCode: member.memberCode,
            memberName: member.name,
            memberPhoneNumber: member.phoneNumber,
            amountPaise: dto.distributedAmountPaise,
            transactionDate: dto.distributionDate,
            paymentMethod: dto.paymentMethod,
            referenceNumber: dto.referenceNumber ? dto.referenceNumber.trim() : null,
            ledgerTransactionId: ledgerTx.id,
            voucherSnapshot: {
              agreementCode: agreement.agreementCode,
              enrollmentCode: enrollment.enrollmentCode,
              distributionCycleNumber,
              interestEffectiveFromCycleNumber,
              principalBeforePaise,
              principalAfterPaise,
              undistributedAfterPaise: undistributedAfter,
            },
            actorUserId,
          },
          session,
        );

        const now = this.clock.getNow();
        const [createdDisb] = await this.disbursementModel.create(
          [
            {
              _id: disbObjId,
              distributionCode,
              fundAgreementId: agreement._id,
              groupId: group._id,
              termId: term._id,
              enrollmentId: enrollment._id,
              memberId: member._id,
              distributedAmountPaise: dto.distributedAmountPaise,
              distributionDate: dto.distributionDate,
              distributionCycleNumber,
              interestEffectiveFromCycleNumber,
              principalBeforePaise,
              principalAfterPaise,
              paymentMethod: dto.paymentMethod,
              referenceNumber: dto.referenceNumber ? dto.referenceNumber.trim() : null,
              notes: dto.notes ? dto.notes.trim() : null,
              status: PaymentStatus.CONFIRMED,
              ledgerTransactionId: new Types.ObjectId(ledgerTx.id),
              receiptId: new Types.ObjectId(receipt.id),
              idempotencyKey,
              recordedBy: new Types.ObjectId(actorUserId),
              recordedAt: now,
            },
          ],
          { session },
        );

        if (!createdDisb) {
          throw new Error('Failed to create fund disbursement.');
        }

        agreement.totalDistributedPrincipalPaise = totalDistributedAfter;
        agreement.undistributedPrincipalPaise = undistributedAfter;
        agreement.outstandingPrincipalPaise = principalAfterPaise;
        agreement.distributionStatus =
          undistributedAfter === 0
            ? FundDistributionStatus.FULLY_DISTRIBUTED
            : FundDistributionStatus.PARTIALLY_DISTRIBUTED;
        if (agreement.repaymentStatus === FundRepaymentStatus.NOT_APPLICABLE) {
          agreement.repaymentStatus = FundRepaymentStatus.NOT_REPAID;
        }
        agreement.agreementStatus = FundAgreementStatus.ACTIVE;
        agreement.firstDistributedAt = agreement.firstDistributedAt ?? now;
        agreement.lastDistributedAt = now;
        await agreement.save({ session });

        await this.requestModel
          .updateOne(
            { _id: agreement.fundRequestId },
            {
              $set: {
                status:
                  undistributedAfter === 0
                    ? FundRequestStatus.FULLY_DISTRIBUTED
                    : FundRequestStatus.PARTIALLY_DISTRIBUTED,
                updatedBy: new Types.ObjectId(actorUserId),
              },
            },
            { session },
          )
          .exec();

        await this.auditService.record(
          {
            action: AuditAction.FUND_DISTRIBUTION_RECORDED,
            entityType: AuditEntityType.FUND_DISBURSEMENT,
            entityId: createdDisb._id.toString(),
            actorUserId,
            actorRole: UserRole.ADMIN,
            groupId: group._id.toString(),
            termId: term._id.toString(),
            enrollmentId: enrollment._id.toString(),
            beforeState: {
              principalBeforePaise,
              undistributedBeforePaise:
                agreement.approvedPrincipalPaise -
                (totalDistributedAfter - dto.distributedAmountPaise),
            },
            afterState: {
              distributionCode,
              distributedAmountPaise: dto.distributedAmountPaise,
              principalAfterPaise,
              undistributedAfter,
              distributionCycleNumber,
              interestEffectiveFromCycleNumber,
              ledgerTransactionId: ledgerTx.id,
              receiptId: receipt.id,
            },
          },
          session,
        );

        await this.commonService.saveIdempotencyRecord(
          operationKey,
          requestHash,
          { disbursementId: createdDisb._id.toString() },
          session,
        );

        return this.toSafeDisbursement(createdDisb);
      });
    } catch (error: unknown) {
      if (isMongoDuplicateKeyError(error)) {
        const persisted = await this.commonService.getIdempotencyRecord(operationKey);
        if (persisted) {
          if (persisted.requestHash !== requestHash) {
            throw new ConflictException(
              'Idempotency-Key conflict with different fund distribution payload.',
            );
          }
          const existing = await this.disbursementModel
            .findById(String(persisted.responseSnapshot.disbursementId))
            .exec();
          if (existing) {
            return this.toSafeDisbursement(existing);
          }
        }
        throw new ConflictException('Duplicate fund distribution blocked.');
      }
      throw error;
    }
  }

  async findByAgreement(
    agreementId: string,
    query: FundDistributionQueryDto,
    actor: AuthenticatedUser,
  ): Promise<PaginatedResult<SafeFundDisbursement>> {
    const objId = assertValidObjectId(agreementId, 'fund agreement ID');
    const agreement = await this.agreementModel.findById(objId).exec();
    if (!agreement) {
      throw new NotFoundException('Fund agreement not found.');
    }
    await this.commonService.assertMemberOwnership(actor, agreement.memberId, 'fund distributions');

    const { page, limit, skip } = normalizePagination(query.page, query.limit);
    const [docs, total] = await Promise.all([
      this.disbursementModel
        .find({ fundAgreementId: objId })
        .sort({ distributionDate: 1, createdAt: 1 })
        .skip(skip)
        .limit(limit)
        .exec(),
      this.disbursementModel.countDocuments({ fundAgreementId: objId }).exec(),
    ]);

    return {
      items: docs.map((d) => this.toSafeDisbursement(d)),
      meta: buildPaginationMeta(page, limit, total),
      message: 'Fund distributions retrieved successfully',
    };
  }

  private async resolveCycleNumberForDate(
    termId: Types.ObjectId,
    isoDate: string,
    session?: ClientSession,
  ): Promise<number> {
    const cycles = await this.cycleModel
      .find({ termId }, null, session ? { session } : undefined)
      .sort({ cycleNumber: 1 })
      .exec();
    if (cycles.length === 0) {
      throw new BadRequestException('Term collection calendar has not been generated.');
    }

    if (isoDate < cycles[0]!.collectionDate) {
      throw new BadRequestException(
        `Distribution date (${isoDate}) cannot precede Cycle 1 collection date (${cycles[0]!.collectionDate}).`,
      );
    }

    let resolvedCycle = cycles[0]!.cycleNumber;
    for (const cycle of cycles) {
      if (cycle.collectionDate <= isoDate) {
        resolvedCycle = cycle.cycleNumber;
      } else {
        break;
      }
    }
    return resolvedCycle;
  }

  toSafeDisbursement(doc: FundDisbursementDocument): SafeFundDisbursement {
    return {
      id: doc._id.toString(),
      distributionCode: doc.distributionCode,
      fundAgreementId: doc.fundAgreementId.toString(),
      groupId: doc.groupId.toString(),
      termId: doc.termId.toString(),
      enrollmentId: doc.enrollmentId.toString(),
      memberId: doc.memberId.toString(),
      distributedAmountPaise: doc.distributedAmountPaise,
      distributionDate: doc.distributionDate,
      distributionCycleNumber: doc.distributionCycleNumber,
      interestEffectiveFromCycleNumber: doc.interestEffectiveFromCycleNumber,
      principalBeforePaise: doc.principalBeforePaise,
      principalAfterPaise: doc.principalAfterPaise,
      paymentMethod: doc.paymentMethod,
      referenceNumber: doc.referenceNumber ?? null,
      notes: doc.notes ?? null,
      status: doc.status,
      ledgerTransactionId: doc.ledgerTransactionId.toString(),
      receiptId: doc.receiptId.toString(),
      recordedBy: doc.recordedBy.toString(),
      recordedAt: doc.recordedAt,
      createdAt: doc.createdAt,
    };
  }
}
