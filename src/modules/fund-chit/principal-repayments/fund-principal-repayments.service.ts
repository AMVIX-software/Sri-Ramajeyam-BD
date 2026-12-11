import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { ClientSession, Connection, Model, Types } from 'mongoose';
import {
  Counter,
  CounterDocument,
  generateNextFormattedCode,
} from '@/common/schemas/counter.schema';
import { BusinessClockService } from '@/common/services/business-clock.service';
import { AuthenticatedUser } from '@/common/types/authenticated-user.types';
import { assertSafePositivePaise } from '@/common/utils/money.util';
import { assertValidObjectId, isMongoDuplicateKeyError } from '@/common/utils/mongo-error.util';
import { runInTransaction } from '@/common/utils/transaction.util';
import { AuditService } from '@/modules/audit/audit.service';
import { AuditAction, AuditEntityType } from '@/modules/audit/enums/audit-action.enum';
import { FundChitCalendarService } from '@/modules/fund-chit/calendar/fund-chit-calendar.service';
import {
  FundChitCycle,
  FundChitCycleDocument,
} from '@/modules/fund-chit/calendar/schemas/fund-chit-cycle.schema';
import {
  AllocationMethod,
  FundAgreementStatus,
  FundRepaymentStatus,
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
  FundDisbursement,
  FundDisbursementDocument,
} from '@/modules/fund-chit/fund-distributions/schemas/fund-disbursement.schema';
import {
  FundInterestDue,
  FundInterestDueDocument,
} from '@/modules/fund-chit/fund-interest/schemas/fund-interest-due.schema';
import {
  FundChitGroup,
  FundChitGroupDocument,
} from '@/modules/fund-chit/groups/schemas/fund-chit-group.schema';
import {
  PreviewPrincipalRepaymentDto,
  RecordPrincipalRepaymentDto,
} from '@/modules/fund-chit/principal-repayments/dto/fund-principal-repayment.dto';
import {
  FundPrincipalRepayment,
  FundPrincipalRepaymentDocument,
} from '@/modules/fund-chit/principal-repayments/schemas/fund-principal-repayment.schema';
import {
  FundChitTerm,
  FundChitTermDocument,
} from '@/modules/fund-chit/terms/schemas/fund-chit-term.schema';
import {
  AccountCode,
  LedgerReferenceType,
  LedgerTransactionType,
} from '@/modules/ledger/enums/ledger.enum';
import { LedgerService } from '@/modules/ledger/ledger.service';
import { Member, MemberDocument } from '@/modules/members/schemas/member.schema';
import { PaymentMethod } from '@/modules/payments/enums/payment.enum';
import { ReceiptType } from '@/modules/receipts/enums/receipt-status.enum';
import { ReceiptsService } from '@/modules/receipts/receipts.service';
import { UserRole } from '@/modules/users/enums/user-role.enum';

export interface SafeFundPrincipalRepayment {
  id: string;
  repaymentCode: string;
  groupId: string;
  termId: string;
  enrollmentId: string;
  memberId: string;
  fundAgreementId: string;
  repaymentAmountPaise: number;
  principalBeforePaise: number;
  principalAfterPaise: number;
  repaymentDate: string;
  repaymentCycleNumber: number;
  interestEffectFromCycleNumber: number;
  paymentMethod: PaymentMethod;
  referenceNumber: string | null;
  notes: string | null;
  ledgerTransactionId: string;
  receiptId: string;
  recordedBy: string;
  recordedAt: Date;
}

@Injectable()
export class FundPrincipalRepaymentsService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(FundPrincipalRepayment.name)
    private readonly repaymentModel: Model<FundPrincipalRepaymentDocument>,
    @InjectModel(FundAgreement.name)
    private readonly agreementModel: Model<FundAgreementDocument>,
    @InjectModel(FundDisbursement.name)
    private readonly disbursementModel: Model<FundDisbursementDocument>,
    @InjectModel(FundInterestDue.name)
    private readonly interestDueModel: Model<FundInterestDueDocument>,
    @InjectModel(FundChitEnrollment.name)
    private readonly enrollmentModel: Model<FundChitEnrollmentDocument>,
    @InjectModel(FundChitTerm.name) private readonly termModel: Model<FundChitTermDocument>,
    @InjectModel(FundChitGroup.name) private readonly fcGroupModel: Model<FundChitGroupDocument>,
    @InjectModel(FundChitCycle.name) private readonly cycleModel: Model<FundChitCycleDocument>,
    @InjectModel(Member.name) private readonly memberModel: Model<MemberDocument>,
    @InjectModel(Counter.name) private readonly counterModel: Model<CounterDocument>,
    private readonly commonService: FundChitCommonService,
    private readonly calendarService: FundChitCalendarService,
    private readonly ledgerService: LedgerService,
    private readonly receiptsService: ReceiptsService,
    private readonly auditService: AuditService,
    private readonly clock: BusinessClockService,
  ) {}

  async preview(dto: PreviewPrincipalRepaymentDto): Promise<Record<string, unknown>> {
    assertSafePositivePaise(dto.repaymentAmountPaise, 'repaymentAmountPaise');
    this.commonService.assertNotFutureBusinessDate(dto.repaymentDate, 'repaymentDate');
    const enrollObjId = assertValidObjectId(dto.enrollmentId, 'enrollmentId');
    const enrollment = await this.enrollmentModel.findById(enrollObjId).exec();
    if (!enrollment) {
      throw new NotFoundException('Fund Chit enrollment not found.');
    }

    const term = await this.termModel.findById(enrollment.termId).exec();
    if (!term) {
      throw new NotFoundException('Fund Chit term not found.');
    }

    const cycleNumber = await this.resolveRepaymentCycleReadOnly(term._id, dto.repaymentDate);
    const planned = await this.planAgreementAllocations(
      enrollment._id,
      dto.repaymentAmountPaise,
      dto.fundAgreementId,
      dto.allocationMethod ?? AllocationMethod.OLDEST_FIRST,
      dto.allocations,
    );

    return {
      enrollmentId: enrollment._id.toString(),
      repaymentAmountPaise: dto.repaymentAmountPaise,
      repaymentDate: dto.repaymentDate,
      repaymentCycleNumber: cycleNumber,
      interestEffectFromCycleNumber: cycleNumber + 1,
      allocations: planned,
    };
  }

  async repay(
    dto: RecordPrincipalRepaymentDto,
    idempotencyKeyHeader: string | undefined,
    actorUserId: string,
  ): Promise<{
    enrollmentId: string;
    totalRepaidPaise: number;
    repaymentDate: string;
    repaymentCycleNumber: number;
    interestEffectFromCycleNumber: number;
    repayments: SafeFundPrincipalRepayment[];
  }> {
    this.commonService.assertFundChitOperationsEnabled();
    const idempotencyKey = this.commonService.requireIdempotencyKey(idempotencyKeyHeader);
    assertSafePositivePaise(dto.repaymentAmountPaise, 'repaymentAmountPaise');
    this.commonService.assertClearedPaymentMethod(dto.paymentMethod, dto.chequeCleared);
    this.commonService.assertNotFutureBusinessDate(dto.repaymentDate, 'repaymentDate');

    const enrollObjId = assertValidObjectId(dto.enrollmentId, 'enrollmentId');
    const operationKey = `FC_PR_REPAY:${enrollObjId.toString()}:${idempotencyKey}`;
    const requestHash = this.commonService.computeHash({
      enrollmentId: enrollObjId.toString(),
      fundAgreementId: dto.fundAgreementId ?? null,
      repaymentAmountPaise: dto.repaymentAmountPaise,
      repaymentDate: dto.repaymentDate,
      paymentMethod: dto.paymentMethod,
      allocationMethod: dto.allocationMethod ?? AllocationMethod.OLDEST_FIRST,
      allocations: dto.allocations ?? null,
    });

    try {
      return await runInTransaction(this.connection, async (session) => {
        const existingIdem = await this.commonService.getIdempotencyRecord(operationKey, session);
        if (existingIdem) {
          if (existingIdem.requestHash !== requestHash) {
            throw new ConflictException(
              'Idempotency-Key was already used with a different principal repayment payload.',
            );
          }
          return existingIdem.responseSnapshot as {
            enrollmentId: string;
            totalRepaidPaise: number;
            repaymentDate: string;
            repaymentCycleNumber: number;
            interestEffectFromCycleNumber: number;
            repayments: SafeFundPrincipalRepayment[];
          };
        }

        const enrollment = await this.enrollmentModel
          .findById(enrollObjId, null, { session })
          .exec();
        if (!enrollment) {
          throw new NotFoundException('Fund Chit enrollment not found.');
        }

        const term = await this.commonService.acquireGroupAndTermLocksInSession(
          enrollment.groupId.toString(),
          enrollment.termId.toString(),
          session,
        );

        const [group, member] = await Promise.all([
          this.fcGroupModel.findById(enrollment.groupId, null, { session }).exec(),
          this.memberModel.findById(enrollment.memberId, null, { session }).exec(),
        ]);
        if (!group || !member) {
          throw new NotFoundException('Group or member not found.');
        }

        const planned = await this.planAgreementAllocations(
          enrollment._id,
          dto.repaymentAmountPaise,
          dto.fundAgreementId,
          dto.allocationMethod ?? AllocationMethod.OLDEST_FIRST,
          dto.allocations,
          session,
        );

        const repaymentCycleNumber = await this.resolveOrCreateRepaymentCycleInSession(
          term,
          dto.repaymentDate,
          session,
        );
        const interestEffectFromCycleNumber = repaymentCycleNumber + 1;

        const createdRepayments: SafeFundPrincipalRepayment[] = [];

        for (const item of planned) {
          const agreement = await this.agreementModel
            .findOneAndUpdate(
              { _id: new Types.ObjectId(item.fundAgreementId) },
              { $inc: { agreementLockVersion: 1 } },
              { new: true, session },
            )
            .exec();
          if (!agreement) {
            throw new NotFoundException(`Fund agreement ${item.fundAgreementId} not found.`);
          }

          const earliestDist = await this.disbursementModel
            .findOne({ fundAgreementId: agreement._id }, { distributionDate: 1 }, { session })
            .sort({ distributionDate: 1 })
            .exec();
          if (earliestDist && dto.repaymentDate < earliestDist.distributionDate) {
            throw new BadRequestException(
              `Repayment date (${dto.repaymentDate}) cannot precede first distribution date (${earliestDist.distributionDate}) on ${agreement.agreementCode}.`,
            );
          }

          // Guard against backdated repayment into a cycle whose subsequent cycle interest is already generated
          const subsequentInterest = await this.interestDueModel
            .findOne(
              {
                fundAgreementId: agreement._id,
                interestCycleNumber: { $gt: repaymentCycleNumber },
              },
              { interestCycleNumber: 1 },
              { session },
            )
            .exec();
          if (subsequentInterest) {
            throw new BadRequestException(
              `Unsupported backdated repayment into cycle ${repaymentCycleNumber}: interest for cycle ${subsequentInterest.interestCycleNumber} has already been generated on ${agreement.agreementCode}.`,
            );
          }

          const repayObjId = new Types.ObjectId();
          const repaymentCode = await generateNextFormattedCode(
            this.counterModel,
            'FUND_PRINCIPAL_REPAYMENT',
            'FPR',
            session,
          );

          const principalBefore = agreement.outstandingPrincipalPaise;
          const principalAfter = principalBefore - item.repaymentAmountPaise;

          const ledgerTx = await this.ledgerService.postTransaction(
            {
              transactionType: LedgerTransactionType.FUND_CHIT_PRINCIPAL_REPAYMENT,
              effectiveDate: dto.repaymentDate,
              referenceType: LedgerReferenceType.FUND_PRINCIPAL_REPAYMENT,
              referenceId: repayObjId.toString(),
              idempotencyKey: `FC_PR_REP_TXN:${repayObjId.toString()}:${idempotencyKey}`,
              termId: term._id.toString(),
              actorUserId,
              entries: [
                {
                  groupId: group._id.toString(),
                  termId: term._id.toString(),
                  accountCode: AccountCode.CASH_BANK,
                  debitPaise: item.repaymentAmountPaise,
                  creditPaise: 0,
                },
                {
                  groupId: group._id.toString(),
                  termId: term._id.toString(),
                  accountCode: AccountCode.MEMBER_FUND_PRINCIPAL_RECEIVABLE,
                  debitPaise: 0,
                  creditPaise: item.repaymentAmountPaise,
                },
              ],
            },
            session,
          );

          const receipt = await this.receiptsService.issueFundChitVoucherInSession(
            {
              receiptType: ReceiptType.FUND_CHIT_PRINCIPAL_REPAYMENT_RECEIPT,
              fundChitTransactionId: repayObjId.toString(),
              transactionCode: repaymentCode,
              groupId: group._id.toString(),
              termId: term._id.toString(),
              groupCode: group.groupCode,
              groupName: group.groupName,
              memberId: member._id.toString(),
              memberCode: member.memberCode,
              memberName: member.name,
              memberPhoneNumber: member.phoneNumber,
              amountPaise: item.repaymentAmountPaise,
              transactionDate: dto.repaymentDate,
              paymentMethod: dto.paymentMethod,
              referenceNumber: dto.referenceNumber ? dto.referenceNumber.trim() : null,
              ledgerTransactionId: ledgerTx.id,
              voucherSnapshot: {
                agreementCode: agreement.agreementCode,
                principalBeforePaise: principalBefore,
                principalAfterPaise: principalAfter,
                repaymentCycleNumber,
                interestEffectFromCycleNumber,
              },
              actorUserId,
            },
            session,
          );

          const now = this.clock.getNow();
          const [created] = await this.repaymentModel.create(
            [
              {
                _id: repayObjId,
                repaymentCode,
                groupId: group._id,
                termId: term._id,
                enrollmentId: enrollment._id,
                memberId: member._id,
                fundAgreementId: agreement._id,
                repaymentAmountPaise: item.repaymentAmountPaise,
                principalBeforePaise: principalBefore,
                principalAfterPaise: principalAfter,
                repaymentDate: dto.repaymentDate,
                repaymentCycleNumber,
                interestEffectFromCycleNumber,
                paymentMethod: dto.paymentMethod,
                referenceNumber: dto.referenceNumber ? dto.referenceNumber.trim() : null,
                notes: dto.notes ? dto.notes.trim() : null,
                ledgerTransactionId: new Types.ObjectId(ledgerTx.id),
                receiptId: new Types.ObjectId(receipt.id),
                idempotencyKey,
                recordedBy: new Types.ObjectId(actorUserId),
                recordedAt: now,
              },
            ],
            { session },
          );

          if (!created) {
            throw new Error('Failed to record principal repayment.');
          }

          agreement.totalPrincipalRepaidPaise += item.repaymentAmountPaise;
          agreement.outstandingPrincipalPaise = principalAfter;
          agreement.repaymentStatus =
            principalAfter === 0
              ? FundRepaymentStatus.FULLY_REPAID
              : FundRepaymentStatus.PARTIALLY_REPAID;
          if (principalAfter === 0) {
            agreement.agreementStatus = FundAgreementStatus.PRINCIPAL_REPAID;
          }
          await agreement.save({ session });

          await this.auditService.record(
            {
              action: AuditAction.FUND_PRINCIPAL_REPAYMENT_RECORDED,
              entityType: AuditEntityType.FUND_PRINCIPAL_REPAYMENT,
              entityId: created._id.toString(),
              actorUserId,
              actorRole: UserRole.ADMIN,
              groupId: group._id.toString(),
              termId: term._id.toString(),
              enrollmentId: enrollment._id.toString(),
              beforeState: { principalBeforePaise: principalBefore },
              afterState: {
                repaymentCode,
                repaymentAmountPaise: item.repaymentAmountPaise,
                principalAfterPaise: principalAfter,
                repaymentCycleNumber,
                interestEffectFromCycleNumber,
                ledgerTransactionId: ledgerTx.id,
              },
            },
            session,
          );

          createdRepayments.push(this.toSafeRepayment(created));
        }

        const response = {
          enrollmentId: enrollment._id.toString(),
          totalRepaidPaise: dto.repaymentAmountPaise,
          repaymentDate: dto.repaymentDate,
          repaymentCycleNumber,
          interestEffectFromCycleNumber,
          repayments: createdRepayments,
        };

        await this.commonService.saveIdempotencyRecord(
          operationKey,
          requestHash,
          response,
          session,
        );

        return response;
      });
    } catch (error: unknown) {
      if (isMongoDuplicateKeyError(error)) {
        const persisted = await this.commonService.getIdempotencyRecord(operationKey);
        if (persisted) {
          if (persisted.requestHash !== requestHash) {
            throw new ConflictException(
              'Idempotency-Key conflict with different principal repayment payload.',
            );
          }
          return persisted.responseSnapshot as {
            enrollmentId: string;
            totalRepaidPaise: number;
            repaymentDate: string;
            repaymentCycleNumber: number;
            interestEffectFromCycleNumber: number;
            repayments: SafeFundPrincipalRepayment[];
          };
        }
        throw new ConflictException('Duplicate principal repayment blocked.');
      }
      throw error;
    }
  }

  async findByAgreement(
    agreementId: string,
    actor: AuthenticatedUser,
  ): Promise<SafeFundPrincipalRepayment[]> {
    const objId = assertValidObjectId(agreementId, 'fund agreement ID');
    const agreement = await this.agreementModel.findById(objId).exec();
    if (!agreement) {
      throw new NotFoundException('Fund agreement not found.');
    }
    await this.commonService.assertMemberOwnership(
      actor,
      agreement.memberId,
      'principal repayments',
    );

    const docs = await this.repaymentModel
      .find({ fundAgreementId: objId })
      .sort({ repaymentDate: 1, createdAt: 1 })
      .exec();
    return docs.map((d) => this.toSafeRepayment(d));
  }

  async getAgreementStatement(
    agreementId: string,
    actor: AuthenticatedUser,
  ): Promise<Record<string, unknown>> {
    const objId = assertValidObjectId(agreementId, 'fund agreement ID');
    const agreement = await this.agreementModel.findById(objId).exec();
    if (!agreement) {
      throw new NotFoundException('Fund agreement not found.');
    }
    await this.commonService.assertMemberOwnership(
      actor,
      agreement.memberId,
      'fund agreement statement',
    );

    const [distributions, repayments, interestDues] = await Promise.all([
      this.disbursementModel.find({ fundAgreementId: objId }).sort({ distributionDate: 1 }).exec(),
      this.repaymentModel.find({ fundAgreementId: objId }).sort({ repaymentDate: 1 }).exec(),
      this.interestDueModel
        .find({ fundAgreementId: objId })
        .sort({ interestCycleNumber: 1 })
        .exec(),
    ]);

    return {
      agreement: {
        id: agreement._id.toString(),
        agreementCode: agreement.agreementCode,
        approvedPrincipalPaise: agreement.approvedPrincipalPaise,
        totalDistributedPrincipalPaise: agreement.totalDistributedPrincipalPaise,
        undistributedPrincipalPaise: agreement.undistributedPrincipalPaise,
        totalPrincipalRepaidPaise: agreement.totalPrincipalRepaidPaise,
        outstandingPrincipalPaise: agreement.outstandingPrincipalPaise,
        interestType: agreement.interestType,
        interestRateBps: agreement.interestRateBps ?? null,
        originalFixedInterestPaise: agreement.originalFixedInterestPaise ?? null,
        agreementStatus: agreement.agreementStatus,
      },
      distributions: distributions.map((d) => ({
        distributionCode: d.distributionCode,
        distributedAmountPaise: d.distributedAmountPaise,
        distributionDate: d.distributionDate,
        distributionCycleNumber: d.distributionCycleNumber,
        interestEffectiveFromCycleNumber: d.interestEffectiveFromCycleNumber,
        principalAfterPaise: d.principalAfterPaise,
      })),
      repayments: repayments.map((r) => this.toSafeRepayment(r)),
      interestDues: interestDues.map((i) => ({
        interestDueCode: i.interestDueCode,
        interestCycleNumber: i.interestCycleNumber,
        cycleDate: i.cycleDate,
        openingPrincipalPaise: i.openingPrincipalPaise,
        roundedInterestPaise: i.roundedInterestPaise,
        paidInterestPaise: i.paidInterestPaise,
        outstandingInterestPaise: i.outstandingInterestPaise,
        status: i.status,
      })),
      totals: {
        totalAccruedInterestPaise: interestDues.reduce((s, d) => s + d.roundedInterestPaise, 0),
        totalPaidInterestPaise: interestDues.reduce((s, d) => s + d.paidInterestPaise, 0),
        totalOutstandingInterestPaise: interestDues.reduce(
          (s, d) => s + d.outstandingInterestPaise,
          0,
        ),
      },
    };
  }

  private async planAgreementAllocations(
    enrollmentId: Types.ObjectId,
    repaymentAmountPaise: number,
    singleAgreementId?: string,
    method: AllocationMethod = AllocationMethod.OLDEST_FIRST,
    manualItems?: Array<{ fundAgreementId: string; repaymentAmountPaise: number }>,
    session?: ClientSession,
  ): Promise<
    Array<{
      fundAgreementId: string;
      agreementCode: string;
      repaymentAmountPaise: number;
      principalAfterPaise: number;
    }>
  > {
    const agreements = await this.agreementModel
      .find(
        {
          enrollmentId,
          outstandingPrincipalPaise: { $gt: 0 },
        },
        null,
        session ? { session } : undefined,
      )
      .sort({ firstDistributedAt: 1, createdAt: 1 })
      .exec();

    const map = new Map(agreements.map((a) => [a._id.toString(), a]));

    if (singleAgreementId) {
      const ag = map.get(singleAgreementId);
      if (!ag) {
        throw new NotFoundException(
          `Fund agreement "${singleAgreementId}" with outstanding principal not found on this enrollment.`,
        );
      }
      if (repaymentAmountPaise > ag.outstandingPrincipalPaise) {
        throw new ConflictException(
          `Repayment (${repaymentAmountPaise} paise) exceeds outstanding principal (${ag.outstandingPrincipalPaise} paise) on ${ag.agreementCode}.`,
        );
      }
      return [
        {
          fundAgreementId: ag._id.toString(),
          agreementCode: ag.agreementCode,
          repaymentAmountPaise,
          principalAfterPaise: ag.outstandingPrincipalPaise - repaymentAmountPaise,
        },
      ];
    }

    if (method === AllocationMethod.MANUAL) {
      if (!manualItems || manualItems.length === 0) {
        throw new BadRequestException(
          'MANUAL allocation requires fundAgreementId or allocations array.',
        );
      }
      let sum = 0;
      const seen = new Set<string>();
      const planned: Array<{
        fundAgreementId: string;
        agreementCode: string;
        repaymentAmountPaise: number;
        principalAfterPaise: number;
      }> = [];

      for (const item of manualItems) {
        assertSafePositivePaise(item.repaymentAmountPaise, 'repaymentAmountPaise');
        if (seen.has(item.fundAgreementId)) {
          throw new BadRequestException(
            `Duplicate fundAgreementId "${item.fundAgreementId}" in allocations.`,
          );
        }
        seen.add(item.fundAgreementId);

        const ag = map.get(item.fundAgreementId);
        if (!ag) {
          throw new NotFoundException(
            `Fund agreement "${item.fundAgreementId}" with outstanding principal not found on enrollment.`,
          );
        }
        if (item.repaymentAmountPaise > ag.outstandingPrincipalPaise) {
          throw new ConflictException(
            `Repayment (${item.repaymentAmountPaise}) exceeds outstanding principal (${ag.outstandingPrincipalPaise}) on ${ag.agreementCode}.`,
          );
        }
        sum += item.repaymentAmountPaise;
        planned.push({
          fundAgreementId: ag._id.toString(),
          agreementCode: ag.agreementCode,
          repaymentAmountPaise: item.repaymentAmountPaise,
          principalAfterPaise: ag.outstandingPrincipalPaise - item.repaymentAmountPaise,
        });
      }

      if (sum !== repaymentAmountPaise) {
        throw new BadRequestException(
          `Allocation sum (${sum}) must equal repaymentAmountPaise (${repaymentAmountPaise}).`,
        );
      }
      return planned;
    }

    // OLDEST_FIRST within the same enrollment
    let remaining = repaymentAmountPaise;
    const planned: Array<{
      fundAgreementId: string;
      agreementCode: string;
      repaymentAmountPaise: number;
      principalAfterPaise: number;
    }> = [];

    for (const ag of agreements) {
      if (remaining <= 0) {
        break;
      }
      const alloc = Math.min(remaining, ag.outstandingPrincipalPaise);
      remaining -= alloc;
      planned.push({
        fundAgreementId: ag._id.toString(),
        agreementCode: ag.agreementCode,
        repaymentAmountPaise: alloc,
        principalAfterPaise: ag.outstandingPrincipalPaise - alloc,
      });
    }

    if (remaining > 0) {
      throw new ConflictException(
        `Repayment exceeds total outstanding fund principal across this enrollment by ${remaining} paise.`,
      );
    }

    return planned;
  }

  private async resolveRepaymentCycleReadOnly(
    termId: Types.ObjectId,
    repaymentDate: string,
  ): Promise<number> {
    const cycles = await this.cycleModel.find({ termId }).sort({ cycleNumber: 1 }).exec();
    if (cycles.length === 0) {
      throw new BadRequestException('Term collection calendar has not been generated.');
    }
    let resolved = cycles[0]!.cycleNumber;
    for (const c of cycles) {
      if (c.collectionDate <= repaymentDate) {
        resolved = c.cycleNumber;
      } else {
        break;
      }
    }
    return resolved;
  }

  private async resolveOrCreateRepaymentCycleInSession(
    term: FundChitTermDocument,
    repaymentDate: string,
    session: ClientSession,
  ): Promise<number> {
    const cycles: Array<{ cycleNumber: number; collectionDate: string }> = (
      await this.cycleModel
        .find({ termId: term._id }, null, { session })
        .sort({ cycleNumber: 1 })
        .exec()
    ).map((c) => ({ cycleNumber: c.cycleNumber, collectionDate: c.collectionDate }));

    if (cycles.length === 0) {
      throw new BadRequestException('Term collection calendar has not been generated.');
    }

    // If repaymentDate is past the last generated cycle's next cycle boundary, extend continuation cycles if needed
    let lastCycle = cycles[cycles.length - 1]!;
    let guard = 0;
    while (repaymentDate > lastCycle.collectionDate && guard < 120) {
      const nextNum = lastCycle.cycleNumber + 1;
      const nextCycle = await this.calendarService.ensureContinuationCycleInSession(
        term,
        nextNum,
        session,
      );
      if (nextCycle.collectionDate <= repaymentDate) {
        const entry = {
          cycleNumber: nextCycle.cycleNumber,
          collectionDate: nextCycle.collectionDate,
        };
        cycles.push(entry);
        lastCycle = entry;
        guard += 1;
      } else {
        break;
      }
    }

    let resolved = cycles[0]!.cycleNumber;
    for (const c of cycles) {
      if (c.collectionDate <= repaymentDate) {
        resolved = c.cycleNumber;
      } else {
        break;
      }
    }
    return resolved;
  }

  toSafeRepayment(doc: FundPrincipalRepaymentDocument): SafeFundPrincipalRepayment {
    return {
      id: doc._id.toString(),
      repaymentCode: doc.repaymentCode,
      groupId: doc.groupId.toString(),
      termId: doc.termId.toString(),
      enrollmentId: doc.enrollmentId.toString(),
      memberId: doc.memberId.toString(),
      fundAgreementId: doc.fundAgreementId.toString(),
      repaymentAmountPaise: doc.repaymentAmountPaise,
      principalBeforePaise: doc.principalBeforePaise,
      principalAfterPaise: doc.principalAfterPaise,
      repaymentDate: doc.repaymentDate,
      repaymentCycleNumber: doc.repaymentCycleNumber,
      interestEffectFromCycleNumber: doc.interestEffectFromCycleNumber,
      paymentMethod: doc.paymentMethod,
      referenceNumber: doc.referenceNumber ?? null,
      notes: doc.notes ?? null,
      ledgerTransactionId: doc.ledgerTransactionId.toString(),
      receiptId: doc.receiptId.toString(),
      recordedBy: doc.recordedBy.toString(),
      recordedAt: doc.recordedAt,
    };
  }
}
