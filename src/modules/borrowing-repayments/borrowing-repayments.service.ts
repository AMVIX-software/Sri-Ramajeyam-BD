import { createHash } from 'crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
  UnprocessableEntityException,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { Connection, Model, Types } from 'mongoose';
import { PaginatedResult } from '@/common/interceptors/response.interceptor';
import {
  Counter,
  CounterDocument,
  generateNextFormattedCode,
} from '@/common/schemas/counter.schema';
import { BusinessClockService } from '@/common/services/business-clock.service';
import { parseIsoDateParts } from '@/common/utils/date.util';
import { assertSafePositivePaise } from '@/common/utils/money.util';
import { assertValidObjectId, isMongoDuplicateKeyError } from '@/common/utils/mongo-error.util';
import { buildPaginationMeta, normalizePagination } from '@/common/utils/pagination.util';
import { runInTransaction } from '@/common/utils/transaction.util';
import { AuditService } from '@/modules/audit/audit.service';
import { AuditAction, AuditEntityType } from '@/modules/audit/enums/audit-action.enum';
import {
  BorrowingInterestDue,
  BorrowingInterestDueDocument,
} from '@/modules/borrowing-interest/schemas/borrowing-interest-due.schema';
import {
  PrincipalRepaymentQueryDto,
  RepayPrincipalDto,
} from '@/modules/borrowing-repayments/dto/repay-principal.dto';
import {
  PrincipalRepayment,
  PrincipalRepaymentDocument,
} from '@/modules/borrowing-repayments/schemas/principal-repayment.schema';
import { BorrowingsService } from '@/modules/borrowings/borrowings.service';
import {
  BorrowingAgreementStatus,
  BorrowingRepaymentStatus,
  BorrowingSourceType,
  FinancialTransactionStatus,
} from '@/modules/borrowings/enums/borrowing.enum';
import {
  BorrowingReceipt,
  BorrowingReceiptDocument,
} from '@/modules/borrowings/schemas/borrowing-receipt.schema';
import { Borrowing, BorrowingDocument } from '@/modules/borrowings/schemas/borrowing.schema';
import { getNextCalendarPeriodFromDate } from '@/modules/borrowings/utils/borrowing-interest-calculator.util';
import {
  FundingSource,
  FundingSourceDocument,
} from '@/modules/funding-sources/schemas/funding-source.schema';
import { Group, GroupDocument } from '@/modules/groups/schemas/group.schema';
import {
  AccountCode,
  LedgerReferenceType,
  LedgerTransactionType,
} from '@/modules/ledger/enums/ledger.enum';
import { LedgerService } from '@/modules/ledger/ledger.service';
import { PaymentMethod } from '@/modules/payments/enums/payment.enum';
import {
  PaymentIdempotency,
  PaymentIdempotencyDocument,
} from '@/modules/payments/schemas/payment-idempotency.schema';
import { ReceiptType } from '@/modules/receipts/enums/receipt-status.enum';
import { ReceiptsService } from '@/modules/receipts/receipts.service';
import { UserRole } from '@/modules/users/enums/user-role.enum';

export interface SafePrincipalRepayment {
  id: string;
  repaymentCode: string;
  borrowingId: string;
  borrowingGroupId: string;
  lendingGroupId: string | null;
  sourceType: BorrowingSourceType;
  repaymentAmountPaise: number;
  principalBeforePaise: number;
  principalAfterPaise: number;
  repaymentDate: string;
  repaymentPeriod: string;
  interestEffectFromPeriod: string;
  paymentMethod: PaymentMethod;
  referenceNumber: string | null;
  notes: string | null;
  ledgerTransactionId: string;
  voucherId: string;
  lendingVoucherId: string | null;
  recordedBy: string;
  recordedAt: Date;
  createdAt: Date;
}

@Injectable()
export class BorrowingRepaymentsService {
  private readonly clock: BusinessClockService;

  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(Borrowing.name) private readonly borrowingModel: Model<BorrowingDocument>,
    @InjectModel(BorrowingReceipt.name)
    private readonly receiptModel: Model<BorrowingReceiptDocument>,
    @InjectModel(BorrowingInterestDue.name)
    private readonly interestDueModel: Model<BorrowingInterestDueDocument>,
    @InjectModel(PrincipalRepayment.name)
    private readonly repaymentModel: Model<PrincipalRepaymentDocument>,
    @InjectModel(FundingSource.name) private readonly sourceModel: Model<FundingSourceDocument>,
    @InjectModel(Group.name) private readonly groupModel: Model<GroupDocument>,
    @InjectModel(PaymentIdempotency.name)
    private readonly idempotencyModel: Model<PaymentIdempotencyDocument>,
    @InjectModel(Counter.name) private readonly counterModel: Model<CounterDocument>,
    private readonly borrowingsService: BorrowingsService,
    private readonly ledgerService: LedgerService,
    private readonly receiptsService: ReceiptsService,
    private readonly auditService: AuditService,
    @Optional() clock?: BusinessClockService,
  ) {
    this.clock = clock ?? new BusinessClockService();
  }

  /**
   * Atomically records partial or full principal repayment against actual outstanding principal.
   * Immediately lowers outstandingPrincipalPaise without modifying current-month interest;
   * interest reduction begins from the FOLLOWING calendar month.
   */
  async repayPrincipal(
    borrowingId: string,
    dto: RepayPrincipalDto,
    idempotencyKeyHeader: string | undefined,
    actorUserId: string,
  ): Promise<SafePrincipalRepayment> {
    const idempotencyKey = this.requireIdempotencyKey(idempotencyKeyHeader);
    const borrowingObjectId = assertValidObjectId(borrowingId, 'borrowing ID');
    assertSafePositivePaise(dto.repaymentAmountPaise, 'repaymentAmountPaise');

    if (dto.paymentMethod === PaymentMethod.CHEQUE) {
      throw new BadRequestException(
        'Uncleared CHEQUE principal repayment is not supported. Use BANK_TRANSFER, UPI, or CASH.',
      );
    }

    const { yearMonth: repaymentPeriod } = parseIsoDateParts(dto.repaymentDate);
    const todayIst = this.clock.getTodayIstIsoDate();
    if (dto.repaymentDate > todayIst) {
      throw new BadRequestException(
        `Future-dated principal repayment (${dto.repaymentDate}) is rejected. Business date is ${todayIst}.`,
      );
    }

    const operationKey = `REPAY_PRINCIPAL:${borrowingObjectId.toString()}:${idempotencyKey}`;
    const requestHash = this.computeHash({
      borrowingId: borrowingObjectId.toString(),
      repaymentAmountPaise: dto.repaymentAmountPaise,
      repaymentDate: dto.repaymentDate,
      paymentMethod: dto.paymentMethod,
      referenceNumber: dto.referenceNumber ?? null,
      notes: dto.notes ?? null,
    });

    try {
      const saved = await runInTransaction(this.connection, async (session) => {
        const existingIdem = await this.idempotencyModel
          .findOne({ operationKey }, null, { session })
          .exec();
        if (existingIdem) {
          if (existingIdem.requestHash !== requestHash) {
            throw new ConflictException(
              'Idempotency-Key was already used with a different principal repayment payload.',
            );
          }
          const existing = await this.repaymentModel
            .findById(String(existingIdem.responseSnapshot.repaymentId), null, { session })
            .exec();
          if (existing) {
            return existing;
          }
        }

        const preRead = await this.borrowingModel
          .findById(borrowingObjectId, null, { session })
          .exec();
        if (!preRead) {
          throw new NotFoundException('Borrowing agreement not found.');
        }

        const groupIdsToLock = [preRead.borrowingGroupId.toString()];
        if (preRead.lendingGroupId) {
          groupIdsToLock.push(preRead.lendingGroupId.toString());
        }
        await this.ledgerService.acquireMultipleGroupLocksInSession(groupIdsToLock, session);

        const borrowing = await this.borrowingsService.acquireBorrowingLockInSession(
          borrowingObjectId.toString(),
          session,
        );

        if (
          borrowing.agreementStatus === BorrowingAgreementStatus.PENDING ||
          borrowing.agreementStatus === BorrowingAgreementStatus.APPROVED ||
          borrowing.agreementStatus === BorrowingAgreementStatus.CANCELLED ||
          borrowing.agreementStatus === BorrowingAgreementStatus.CLOSED
        ) {
          throw new BadRequestException(
            `Cannot repay principal for borrowing in ${borrowing.agreementStatus} status.`,
          );
        }

        if (borrowing.outstandingPrincipalPaise <= 0) {
          throw new ConflictException('Outstanding principal is already zero.');
        }

        if (dto.repaymentAmountPaise > borrowing.outstandingPrincipalPaise) {
          throw new ConflictException(
            `Principal repayment (${dto.repaymentAmountPaise} paise) exceeds actual outstanding principal (${borrowing.outstandingPrincipalPaise} paise).`,
          );
        }

        const earliestReceipt = await this.receiptModel
          .findOne({ borrowingId: borrowing._id }, { receivedDate: 1 }, { session })
          .sort({ receivedDate: 1 })
          .exec();
        if (earliestReceipt && dto.repaymentDate < earliestReceipt.receivedDate) {
          throw new BadRequestException(
            `Principal repayment date (${dto.repaymentDate}) cannot precede first borrowing receipt date (${earliestReceipt.receivedDate}).`,
          );
        }

        // Guard against backdated repayment into a month whose subsequent interest is already posted
        const subsequentInterest = await this.interestDueModel
          .findOne(
            { borrowingId: borrowing._id, interestPeriod: { $gt: repaymentPeriod } },
            { interestPeriod: 1 },
            { session },
          )
          .sort({ interestPeriod: -1 })
          .exec();
        if (subsequentInterest) {
          throw new BadRequestException(
            `Unsupported backdated principal repayment in ${repaymentPeriod}: interest obligation for subsequent period ${subsequentInterest.interestPeriod} has already been generated.`,
          );
        }

        const borrowingBalance = await this.ledgerService.getGroupFundBalance(
          borrowing.borrowingGroupId.toString(),
          session,
        );
        if (borrowingBalance.availableFundsPaise < dto.repaymentAmountPaise) {
          throw new UnprocessableEntityException(
            `Insufficient available group funds for principal repayment. Available: ₹${(borrowingBalance.availableFundsPaise / 100).toFixed(2)}, Requested: ₹${(dto.repaymentAmountPaise / 100).toFixed(2)}. Reserved payout funds cannot be used.`,
          );
        }

        const [borrowingGroup, lendingGroup, source] = await Promise.all([
          this.groupModel.findById(borrowing.borrowingGroupId, null, { session }).exec(),
          borrowing.lendingGroupId
            ? this.groupModel.findById(borrowing.lendingGroupId, null, { session }).exec()
            : null,
          borrowing.fundingSourceId
            ? this.sourceModel.findById(borrowing.fundingSourceId, null, { session }).exec()
            : null,
        ]);

        if (!borrowingGroup) {
          throw new NotFoundException('Borrowing group not found.');
        }

        const repaymentObjectId = new Types.ObjectId();
        const repaymentCode = await generateNextFormattedCode(
          this.counterModel,
          'PRINCIPAL_REPAYMENT',
          'PRP',
          session,
        );

        const principalBeforePaise = borrowing.outstandingPrincipalPaise;
        const principalAfterPaise = principalBeforePaise - dto.repaymentAmountPaise;
        const interestEffectFromPeriod = getNextCalendarPeriodFromDate(dto.repaymentDate);

        if (borrowing.sourceType === BorrowingSourceType.INTERNAL_GROUP) {
          this.borrowingsService.assertInterGroupFundingEnabled();
        }

        const ledgerTx = await this.ledgerService.postTransaction(
          borrowing.sourceType === BorrowingSourceType.EXTERNAL
            ? {
                transactionType: LedgerTransactionType.BORROWING_PRINCIPAL_REPAYMENT,
                effectiveDate: dto.repaymentDate,
                referenceType: LedgerReferenceType.PRINCIPAL_REPAYMENT,
                referenceId: repaymentObjectId.toString(),
                idempotencyKey: `BRW_PRP_TXN:${repaymentObjectId.toString()}:${idempotencyKey}`,
                termId: borrowing.termId ? borrowing.termId.toString() : null,
                actorUserId,
                entries: [
                  {
                    groupId: borrowingGroup._id.toString(),
                    termId: borrowing.termId ? borrowing.termId.toString() : null,
                    accountCode: AccountCode.EXTERNAL_BORROWING_LIABILITY,
                    debitPaise: dto.repaymentAmountPaise,
                    creditPaise: 0,
                  },
                  {
                    groupId: borrowingGroup._id.toString(),
                    termId: borrowing.termId ? borrowing.termId.toString() : null,
                    accountCode: AccountCode.CASH_BANK,
                    debitPaise: 0,
                    creditPaise: dto.repaymentAmountPaise,
                  },
                ],
              }
            : {
                transactionType: LedgerTransactionType.INTER_GROUP_PRINCIPAL_REPAYMENT,
                effectiveDate: dto.repaymentDate,
                referenceType: LedgerReferenceType.PRINCIPAL_REPAYMENT,
                referenceId: repaymentObjectId.toString(),
                idempotencyKey: `BRW_IG_PRP_TXN:${repaymentObjectId.toString()}:${idempotencyKey}`,
                termId: borrowing.termId ? borrowing.termId.toString() : null,
                actorUserId,
                entries: [
                  {
                    groupId: borrowingGroup._id.toString(),
                    termId: borrowing.termId ? borrowing.termId.toString() : null,
                    accountCode: AccountCode.INTER_GROUP_PAYABLE,
                    debitPaise: dto.repaymentAmountPaise,
                    creditPaise: 0,
                  },
                  {
                    groupId: borrowingGroup._id.toString(),
                    termId: borrowing.termId ? borrowing.termId.toString() : null,
                    accountCode: AccountCode.CASH_BANK,
                    debitPaise: 0,
                    creditPaise: dto.repaymentAmountPaise,
                  },
                  {
                    groupId: lendingGroup!._id.toString(),
                    termId: lendingGroup?.currentTermId
                      ? lendingGroup.currentTermId.toString()
                      : null,
                    accountCode: AccountCode.CASH_BANK,
                    debitPaise: dto.repaymentAmountPaise,
                    creditPaise: 0,
                  },
                  {
                    groupId: lendingGroup!._id.toString(),
                    termId: lendingGroup?.currentTermId
                      ? lendingGroup.currentTermId.toString()
                      : null,
                    accountCode: AccountCode.INTER_GROUP_RECEIVABLE,
                    debitPaise: 0,
                    creditPaise: dto.repaymentAmountPaise,
                  },
                ],
              },
          session,
        );

        const counterpartyLabel =
          borrowing.sourceType === BorrowingSourceType.INTERNAL_GROUP && lendingGroup
            ? `Group ${lendingGroup.groupCode} (${lendingGroup.name})`
            : source
              ? `${source.fundingSourceCode} (${source.name})`
              : 'External Funding Source';

        const borrowerVoucher = await this.receiptsService.issueBorrowingVoucherInSession(
          {
            receiptType: ReceiptType.PRINCIPAL_REPAYMENT_VOUCHER,
            borrowingId: borrowing._id.toString(),
            borrowingCode: borrowing.borrowingCode,
            borrowingTransactionId: repaymentObjectId.toString(),
            groupId: borrowingGroup._id.toString(),
            groupCode: borrowingGroup.groupCode,
            groupName: borrowingGroup.name,
            counterpartyLabel,
            amountPaise: dto.repaymentAmountPaise,
            transactionDate: dto.repaymentDate,
            paymentMethod: dto.paymentMethod,
            referenceNumber: dto.referenceNumber ?? null,
            ledgerTransactionId: ledgerTx.id,
            actorUserId,
            voucherSnapshot: {
              repaymentCode,
              direction: 'BORROWER_PRINCIPAL_REPAID',
              principalBeforePaise,
              principalAfterPaise,
              interestEffectFromPeriod,
            },
          },
          session,
        );

        let lendingVoucherId: Types.ObjectId | null = null;
        if (borrowing.sourceType === BorrowingSourceType.INTERNAL_GROUP && lendingGroup) {
          const lendingVoucher = await this.receiptsService.issueBorrowingVoucherInSession(
            {
              receiptType: ReceiptType.PRINCIPAL_REPAYMENT_VOUCHER,
              borrowingId: borrowing._id.toString(),
              borrowingCode: borrowing.borrowingCode,
              borrowingTransactionId: repaymentObjectId.toString(),
              groupId: lendingGroup._id.toString(),
              groupCode: lendingGroup.groupCode,
              groupName: lendingGroup.name,
              counterpartyLabel: `Group ${borrowingGroup.groupCode} (${borrowingGroup.name})`,
              amountPaise: dto.repaymentAmountPaise,
              transactionDate: dto.repaymentDate,
              paymentMethod: dto.paymentMethod,
              referenceNumber: dto.referenceNumber ?? null,
              ledgerTransactionId: ledgerTx.id,
              actorUserId,
              voucherSnapshot: {
                repaymentCode,
                direction: 'LENDER_PRINCIPAL_RECOVERED',
                principalBeforePaise,
                principalAfterPaise,
                interestEffectFromPeriod,
              },
            },
            session,
          );
          lendingVoucherId = new Types.ObjectId(lendingVoucher.id);
        }

        const now = this.clock.getNow();
        const [createdRepayment] = await this.repaymentModel.create(
          [
            {
              _id: repaymentObjectId,
              repaymentCode,
              borrowingId: borrowing._id,
              borrowingGroupId: borrowingGroup._id,
              lendingGroupId: borrowing.lendingGroupId,
              sourceType: borrowing.sourceType,
              repaymentAmountPaise: dto.repaymentAmountPaise,
              principalBeforePaise,
              principalAfterPaise,
              repaymentDate: dto.repaymentDate,
              repaymentPeriod,
              interestEffectFromPeriod,
              paymentMethod: dto.paymentMethod,
              referenceNumber: dto.referenceNumber ? dto.referenceNumber.trim() : null,
              notes: dto.notes ? dto.notes.trim() : null,
              status: FinancialTransactionStatus.CONFIRMED,
              ledgerTransactionId: new Types.ObjectId(ledgerTx.id),
              voucherId: new Types.ObjectId(borrowerVoucher.id),
              lendingVoucherId,
              idempotencyKey,
              recordedBy: new Types.ObjectId(actorUserId),
              recordedAt: now,
            },
          ],
          { session },
        );

        if (!createdRepayment) {
          throw new Error('Failed to create principal repayment record.');
        }

        // Update borrowing balances without modifying undrawnApprovedPrincipalPaise (non-revolving)
        borrowing.totalPrincipalRepaidPaise += dto.repaymentAmountPaise;
        borrowing.outstandingPrincipalPaise = principalAfterPaise;
        borrowing.repaymentCount += 1;
        borrowing.repaymentStatus =
          principalAfterPaise === 0
            ? BorrowingRepaymentStatus.FULLY_REPAID
            : BorrowingRepaymentStatus.PARTIALLY_REPAID;
        borrowing.agreementStatus =
          principalAfterPaise === 0
            ? BorrowingAgreementStatus.PRINCIPAL_REPAID
            : BorrowingAgreementStatus.ACTIVE;
        borrowing.updatedBy = new Types.ObjectId(actorUserId);
        await borrowing.save({ session });

        await this.auditService.record(
          {
            action:
              borrowing.sourceType === BorrowingSourceType.INTERNAL_GROUP
                ? AuditAction.INTER_GROUP_PRINCIPAL_REPAID
                : AuditAction.PRINCIPAL_REPAYMENT_RECORDED,
            entityType: AuditEntityType.PRINCIPAL_REPAYMENT,
            entityId: createdRepayment._id.toString(),
            actorUserId,
            actorRole: UserRole.ADMIN,
            groupId: borrowingGroup._id.toString(),
            beforeState: {
              outstandingPrincipalPaise: principalBeforePaise,
            },
            afterState: {
              repaymentCode,
              repaymentAmountPaise: dto.repaymentAmountPaise,
              outstandingPrincipalPaise: principalAfterPaise,
              interestEffectFromPeriod,
              ledgerTransactionId: ledgerTx.id,
            },
          },
          session,
        );

        await this.idempotencyModel.create(
          [
            {
              operationKey,
              requestHash,
              responseSnapshot: { repaymentId: createdRepayment._id.toString() },
            },
          ],
          { session },
        );

        return createdRepayment;
      });

      return this.toSafeRepayment(saved);
    } catch (error: unknown) {
      if (isMongoDuplicateKeyError(error)) {
        const persisted = await this.idempotencyModel.findOne({ operationKey }).exec();
        if (persisted) {
          if (persisted.requestHash !== requestHash) {
            throw new ConflictException(
              'Idempotency-Key conflict with different principal repayment payload.',
            );
          }
          const existing = await this.repaymentModel
            .findById(String(persisted.responseSnapshot.repaymentId))
            .exec();
          if (existing) {
            return this.toSafeRepayment(existing);
          }
        }
        throw new ConflictException('Duplicate principal repayment blocked.');
      }
      throw error;
    }
  }

  async findAllForBorrowing(
    borrowingId: string,
    query: PrincipalRepaymentQueryDto,
  ): Promise<PaginatedResult<SafePrincipalRepayment>> {
    const borrowingObjectId = assertValidObjectId(borrowingId, 'borrowing ID');
    const exists = await this.borrowingModel.exists({ _id: borrowingObjectId }).exec();
    if (!exists) {
      throw new NotFoundException('Borrowing agreement not found.');
    }

    const { page, limit, skip } = normalizePagination(query.page, query.limit);
    const filter = { borrowingId: borrowingObjectId };

    const [docs, total] = await Promise.all([
      this.repaymentModel
        .find(filter)
        .sort({ repaymentDate: 1, createdAt: 1 })
        .skip(skip)
        .limit(limit)
        .exec(),
      this.repaymentModel.countDocuments(filter).exec(),
    ]);

    return {
      items: docs.map((d) => this.toSafeRepayment(d)),
      meta: buildPaginationMeta(page, limit, total),
      message: 'Principal repayments retrieved successfully',
    };
  }

  toSafeRepayment(doc: PrincipalRepaymentDocument): SafePrincipalRepayment {
    return {
      id: doc._id.toString(),
      repaymentCode: doc.repaymentCode,
      borrowingId: doc.borrowingId.toString(),
      borrowingGroupId: doc.borrowingGroupId.toString(),
      lendingGroupId: doc.lendingGroupId ? doc.lendingGroupId.toString() : null,
      sourceType: doc.sourceType,
      repaymentAmountPaise: doc.repaymentAmountPaise,
      principalBeforePaise: doc.principalBeforePaise,
      principalAfterPaise: doc.principalAfterPaise,
      repaymentDate: doc.repaymentDate,
      repaymentPeriod: doc.repaymentPeriod,
      interestEffectFromPeriod: doc.interestEffectFromPeriod,
      paymentMethod: doc.paymentMethod,
      referenceNumber: doc.referenceNumber ?? null,
      notes: doc.notes ?? null,
      ledgerTransactionId: doc.ledgerTransactionId.toString(),
      voucherId: doc.voucherId.toString(),
      lendingVoucherId: doc.lendingVoucherId ? doc.lendingVoucherId.toString() : null,
      recordedBy: doc.recordedBy.toString(),
      recordedAt: doc.recordedAt,
      createdAt: doc.createdAt,
    };
  }

  private requireIdempotencyKey(raw: string | undefined): string {
    if (!raw || raw.trim().length < 4 || raw.trim().length > 128) {
      throw new BadRequestException(
        'A valid Idempotency-Key header (4–128 characters) is required.',
      );
    }
    return raw.trim();
  }

  private computeHash(payload: Record<string, unknown>): string {
    return createHash('sha256').update(JSON.stringify(payload)).digest('hex');
  }
}
