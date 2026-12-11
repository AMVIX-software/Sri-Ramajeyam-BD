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
import { Connection, FilterQuery, Model, Types } from 'mongoose';
import { PaginatedResult } from '@/common/interceptors/response.interceptor';
import {
  Counter,
  CounterDocument,
  generateNextFormattedCode,
} from '@/common/schemas/counter.schema';
import { BusinessClockService } from '@/common/services/business-clock.service';
import { addCalendarMonthsToYearMonth, parseIsoDateParts } from '@/common/utils/date.util';
import { assertSafePositivePaise } from '@/common/utils/money.util';
import { assertValidObjectId, isMongoDuplicateKeyError } from '@/common/utils/mongo-error.util';
import { buildPaginationMeta, normalizePagination } from '@/common/utils/pagination.util';
import { runInTransaction } from '@/common/utils/transaction.util';
import { AuditService } from '@/modules/audit/audit.service';
import { AuditAction, AuditEntityType } from '@/modules/audit/enums/audit-action.enum';
import {
  GenerateInterestDto,
  InterestPaymentQueryDto,
  InterestPreviewRequestDto,
  InterestQueryDto,
  PayInterestDto,
} from '@/modules/borrowing-interest/dto/borrowing-interest.dto';
import {
  BorrowingInterestDue,
  BorrowingInterestDueDocument,
} from '@/modules/borrowing-interest/schemas/borrowing-interest-due.schema';
import {
  InterestPaymentAllocation,
  InterestPaymentAllocationDocument,
} from '@/modules/borrowing-interest/schemas/interest-payment-allocation.schema';
import {
  InterestPayment,
  InterestPaymentDocument,
} from '@/modules/borrowing-interest/schemas/interest-payment.schema';
import {
  PrincipalRepayment,
  PrincipalRepaymentDocument,
} from '@/modules/borrowing-repayments/schemas/principal-repayment.schema';
import { BorrowingsService } from '@/modules/borrowings/borrowings.service';
import {
  BORROWING_POLICIES,
  BorrowingAgreementStatus,
  BorrowingInterestType,
  BorrowingSourceType,
  FinancialTransactionStatus,
  InterestPaymentStatus,
} from '@/modules/borrowings/enums/borrowing.enum';
import {
  BorrowingReceipt,
  BorrowingReceiptDocument,
} from '@/modules/borrowings/schemas/borrowing-receipt.schema';
import { Borrowing, BorrowingDocument } from '@/modules/borrowings/schemas/borrowing.schema';
import {
  calculatePeriodBorrowingInterest,
  resolveInterestPeriodDates,
} from '@/modules/borrowings/utils/borrowing-interest-calculator.util';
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

export interface SafeInterestObligation {
  id: string;
  interestDueCode: string;
  borrowingId: string;
  borrowingGroupId: string;
  lendingGroupId: string | null;
  sourceType: BorrowingSourceType;
  interestPeriod: string;
  periodStart: string;
  periodEnd: string;
  dueDate: string;
  openingPrincipalPaise: number;
  cumulativeReceiptsAtPeriodStartPaise: number;
  cumulativeRepaymentsAtPeriodStartPaise: number;
  interestType: BorrowingInterestType;
  appliedRateBps: number | null;
  originalMonthlyInterestPaise: number | null;
  fixedInterestReferencePrincipalPaise: number | null;
  rawInterestNumerator: string;
  rawInterestDenominator: string;
  interestRoundingPolicy: string;
  interestDuePaise: number;
  interestPaidPaise: number;
  interestOutstandingPaise: number;
  status: InterestPaymentStatus;
  isOverdue: boolean;
  ledgerTransactionId: string;
  generatedAt: Date;
}

export interface InterestPreviewView {
  isProjectedOnly: true;
  borrowingId: string;
  borrowingCode: string;
  interestPeriod: string;
  periodStart: string;
  periodEnd: string;
  dueDate: string;
  openingPrincipalPaise: number;
  cumulativeReceiptsAtPeriodStartPaise: number;
  cumulativeRepaymentsAtPeriodStartPaise: number;
  interestDuePaise: number;
  rawInterestNumerator: string;
  rawInterestDenominator: string;
  alreadyGenerated: boolean;
}

export interface GenerateInterestResult {
  targetPeriod: string;
  generatedCount: number;
  skippedExistingCount: number;
  skippedZeroPrincipalCount: number;
  obligations: SafeInterestObligation[];
}

export interface SafeInterestPayment {
  id: string;
  interestPaymentCode: string;
  borrowingId: string;
  borrowingGroupId: string;
  lendingGroupId: string | null;
  sourceType: BorrowingSourceType;
  paidAmountPaise: number;
  paymentDate: string;
  paymentMethod: PaymentMethod;
  referenceNumber: string | null;
  notes: string | null;
  ledgerTransactionId: string;
  voucherId: string;
  lendingVoucherId: string | null;
  allocations: Array<{
    interestObligationId: string;
    interestPeriod: string;
    allocatedAmountPaise: number;
  }>;
  updatedObligations: SafeInterestObligation[];
  recordedBy: string;
  recordedAt: Date;
}

@Injectable()
export class BorrowingInterestService {
  private readonly clock: BusinessClockService;

  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(Borrowing.name) private readonly borrowingModel: Model<BorrowingDocument>,
    @InjectModel(BorrowingReceipt.name)
    private readonly receiptModel: Model<BorrowingReceiptDocument>,
    @InjectModel(PrincipalRepayment.name)
    private readonly repaymentModel: Model<PrincipalRepaymentDocument>,
    @InjectModel(BorrowingInterestDue.name)
    private readonly interestDueModel: Model<BorrowingInterestDueDocument>,
    @InjectModel(InterestPayment.name)
    private readonly interestPaymentModel: Model<InterestPaymentDocument>,
    @InjectModel(InterestPaymentAllocation.name)
    private readonly allocationModel: Model<InterestPaymentAllocationDocument>,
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
   * Read-only preview of one borrowing period's interest using exact historical opening principal.
   */
  async previewPeriod(dto: InterestPreviewRequestDto): Promise<InterestPreviewView> {
    const borrowingObjectId = assertValidObjectId(dto.borrowingId, 'borrowing ID');
    const [borrowing, receipts, repayments, existing] = await Promise.all([
      this.borrowingModel.findById(borrowingObjectId).exec(),
      this.receiptModel.find({ borrowingId: borrowingObjectId }).exec(),
      this.repaymentModel.find({ borrowingId: borrowingObjectId }).exec(),
      this.interestDueModel
        .findOne({ borrowingId: borrowingObjectId, interestPeriod: dto.interestPeriod })
        .exec(),
    ]);

    if (!borrowing) {
      throw new NotFoundException('Borrowing agreement not found.');
    }

    const dates = resolveInterestPeriodDates(dto.interestPeriod, borrowing.interestDueDay);
    const recBefore = receipts
      .filter((r) => r.receivedDate < dates.periodStart)
      .reduce((sum, r) => sum + r.receivedAmountPaise, 0);
    const repBefore = repayments
      .filter((r) => r.repaymentDate < dates.periodStart)
      .reduce((sum, r) => sum + r.repaymentAmountPaise, 0);
    const openingPrincipalPaise = Math.max(0, recBefore - repBefore);

    const calc = calculatePeriodBorrowingInterest({
      openingPrincipalPaise,
      interestType: borrowing.interestType,
      monthlyInterestRateBps: borrowing.monthlyInterestRateBps,
      originalMonthlyInterestPaise: borrowing.originalMonthlyInterestPaise,
      fixedInterestReferencePrincipalPaise: borrowing.fixedInterestReferencePrincipalPaise,
    });

    return {
      isProjectedOnly: true,
      borrowingId: borrowing._id.toString(),
      borrowingCode: borrowing.borrowingCode,
      interestPeriod: dto.interestPeriod,
      periodStart: dates.periodStart,
      periodEnd: dates.periodEnd,
      dueDate: dates.dueDate,
      openingPrincipalPaise,
      cumulativeReceiptsAtPeriodStartPaise: recBefore,
      cumulativeRepaymentsAtPeriodStartPaise: repBefore,
      interestDuePaise: calc.interestDuePaise,
      rawInterestNumerator: calc.rawInterestNumerator,
      rawInterestDenominator: calc.rawInterestDenominator,
      alreadyGenerated: Boolean(existing),
    };
  }

  /**
   * Idempotently generates monthly interest obligations for an explicit or catch-up borrowing/period.
   * Zero-opening-principal months produce zero accrual records; existing periods are never duplicated.
   */
  async generate(
    dto: GenerateInterestDto,
    idempotencyKeyHeader: string | undefined,
    actorUserId: string,
  ): Promise<GenerateInterestResult> {
    const currentIstPeriod = this.clock.getCurrentIstYearMonth();
    const targetPeriod = dto.interestPeriod ?? currentIstPeriod;

    if (targetPeriod > currentIstPeriod) {
      throw new BadRequestException(
        `Cannot generate future interest obligation for ${targetPeriod}. Current business month is ${currentIstPeriod}.`,
      );
    }

    const opKey = idempotencyKeyHeader
      ? `GEN_INT:${dto.borrowingId ?? 'ALL'}:${targetPeriod}:${this.requireIdempotencyKey(idempotencyKeyHeader)}`
      : null;
    const reqHash = this.computeHash({
      borrowingId: dto.borrowingId ?? null,
      targetPeriod,
    });

    if (opKey) {
      const existingIdem = await this.idempotencyModel.findOne({ operationKey: opKey }).exec();
      if (existingIdem) {
        if (existingIdem.requestHash !== reqHash) {
          throw new ConflictException(
            'Idempotency-Key was already used with a different interest generation payload.',
          );
        }
        return existingIdem.responseSnapshot as unknown as GenerateInterestResult;
      }
    }

    const borrowingFilter: FilterQuery<BorrowingDocument> = {
      agreementStatus: {
        $in: [BorrowingAgreementStatus.ACTIVE, BorrowingAgreementStatus.PRINCIPAL_REPAID],
      },
    };
    if (dto.borrowingId) {
      borrowingFilter._id = assertValidObjectId(dto.borrowingId, 'borrowing ID');
    }

    const borrowings = await this.borrowingModel.find(borrowingFilter).exec();
    if (dto.borrowingId && borrowings.length === 0) {
      const found = await this.borrowingModel.findById(dto.borrowingId).exec();
      if (!found) {
        throw new NotFoundException('Borrowing agreement not found.');
      }
      throw new BadRequestException(
        `Borrowing ${found.borrowingCode} is in ${found.agreementStatus} status and has no eligible receipts for interest generation.`,
      );
    }

    const generatedDocs: BorrowingInterestDueDocument[] = [];
    let generatedCount = 0;
    let skippedExistingCount = 0;
    let skippedZeroPrincipalCount = 0;

    for (const target of borrowings) {
      const result = await runInTransaction(this.connection, async (session) => {
        const borrowing = await this.borrowingsService.acquireBorrowingLockInSession(
          target._id.toString(),
          session,
        );

        const groupIdsToLock = [borrowing.borrowingGroupId.toString()];
        if (borrowing.lendingGroupId) {
          groupIdsToLock.push(borrowing.lendingGroupId.toString());
        }
        await this.ledgerService.acquireMultipleGroupLocksInSession(groupIdsToLock, session);

        const receipts = await this.receiptModel
          .find({ borrowingId: borrowing._id }, null, { session })
          .sort({ receivedDate: 1 })
          .exec();

        if (receipts.length === 0) {
          return { generated: [], skippedExisting: 0, skippedZero: 1 };
        }

        const repayments = await this.repaymentModel
          .find({ borrowingId: borrowing._id }, null, { session })
          .exec();

        const firstEffectivePeriod = addCalendarMonthsToYearMonth(
          receipts[0]!.receivedDate.slice(0, 7),
          1,
        );

        // Support catch-up across missed months if no explicit period or generate single explicit period
        const periodsToProcess: string[] = [];
        if (dto.interestPeriod) {
          periodsToProcess.push(dto.interestPeriod);
        } else if (firstEffectivePeriod <= targetPeriod) {
          let cursor = firstEffectivePeriod;
          while (cursor <= targetPeriod) {
            periodsToProcess.push(cursor);
            cursor = addCalendarMonthsToYearMonth(cursor, 1);
          }
        }

        const createdForBorrowing: BorrowingInterestDueDocument[] = [];
        let localSkippedExisting = 0;
        let localSkippedZero = 0;

        for (const period of periodsToProcess) {
          const existing = await this.interestDueModel
            .findOne({ borrowingId: borrowing._id, interestPeriod: period }, null, { session })
            .exec();
          if (existing) {
            localSkippedExisting += 1;
            if (dto.interestPeriod) {
              createdForBorrowing.push(existing);
            }
            continue;
          }

          const dates = resolveInterestPeriodDates(period, borrowing.interestDueDay);
          const recBefore = receipts
            .filter((r) => r.receivedDate < dates.periodStart)
            .reduce((sum, r) => sum + r.receivedAmountPaise, 0);
          const repBefore = repayments
            .filter((r) => r.repaymentDate < dates.periodStart)
            .reduce((sum, r) => sum + r.repaymentAmountPaise, 0);
          const openingPrincipalPaise = recBefore - repBefore;

          if (openingPrincipalPaise <= 0) {
            localSkippedZero += 1;
            continue;
          }

          const calc = calculatePeriodBorrowingInterest({
            openingPrincipalPaise,
            interestType: borrowing.interestType,
            monthlyInterestRateBps: borrowing.monthlyInterestRateBps,
            originalMonthlyInterestPaise: borrowing.originalMonthlyInterestPaise,
            fixedInterestReferencePrincipalPaise: borrowing.fixedInterestReferencePrincipalPaise,
          });

          if (calc.interestDuePaise <= 0) {
            localSkippedZero += 1;
            continue;
          }

          const dueObjectId = new Types.ObjectId();
          const interestDueCode = await generateNextFormattedCode(
            this.counterModel,
            'INTEREST_DUE',
            'IND',
            session,
          );

          if (borrowing.sourceType === BorrowingSourceType.INTERNAL_GROUP) {
            this.borrowingsService.assertInterGroupFundingEnabled();
          }

          const ledgerTx = await this.ledgerService.postTransaction(
            borrowing.sourceType === BorrowingSourceType.EXTERNAL
              ? {
                  transactionType: LedgerTransactionType.BORROWING_INTEREST_ACCRUAL,
                  effectiveDate: dates.periodStart,
                  referenceType: LedgerReferenceType.BORROWING_INTEREST_DUE,
                  referenceId: dueObjectId.toString(),
                  idempotencyKey: `BRW_INT_ACCRUAL:${borrowing._id.toString()}:${period}`,
                  termId: borrowing.termId ? borrowing.termId.toString() : null,
                  actorUserId,
                  entries: [
                    {
                      groupId: borrowing.borrowingGroupId.toString(),
                      termId: borrowing.termId ? borrowing.termId.toString() : null,
                      accountCode: AccountCode.FINANCING_EXPENSE,
                      debitPaise: calc.interestDuePaise,
                      creditPaise: 0,
                    },
                    {
                      groupId: borrowing.borrowingGroupId.toString(),
                      termId: borrowing.termId ? borrowing.termId.toString() : null,
                      accountCode: AccountCode.INTEREST_PAYABLE,
                      debitPaise: 0,
                      creditPaise: calc.interestDuePaise,
                    },
                  ],
                }
              : {
                  transactionType: LedgerTransactionType.INTER_GROUP_INTEREST_ACCRUAL,
                  effectiveDate: dates.periodStart,
                  referenceType: LedgerReferenceType.BORROWING_INTEREST_DUE,
                  referenceId: dueObjectId.toString(),
                  idempotencyKey: `BRW_IG_INT_ACCRUAL:${borrowing._id.toString()}:${period}`,
                  termId: borrowing.termId ? borrowing.termId.toString() : null,
                  actorUserId,
                  entries: [
                    {
                      groupId: borrowing.lendingGroupId!.toString(),
                      accountCode: AccountCode.INTER_GROUP_INTEREST_RECEIVABLE,
                      debitPaise: calc.interestDuePaise,
                      creditPaise: 0,
                    },
                    {
                      groupId: borrowing.lendingGroupId!.toString(),
                      accountCode: AccountCode.INTER_GROUP_INTEREST_INCOME,
                      debitPaise: 0,
                      creditPaise: calc.interestDuePaise,
                    },
                    {
                      groupId: borrowing.borrowingGroupId.toString(),
                      termId: borrowing.termId ? borrowing.termId.toString() : null,
                      accountCode: AccountCode.INTER_GROUP_FINANCING_EXPENSE,
                      debitPaise: calc.interestDuePaise,
                      creditPaise: 0,
                    },
                    {
                      groupId: borrowing.borrowingGroupId.toString(),
                      termId: borrowing.termId ? borrowing.termId.toString() : null,
                      accountCode: AccountCode.INTER_GROUP_INTEREST_PAYABLE,
                      debitPaise: 0,
                      creditPaise: calc.interestDuePaise,
                    },
                  ],
                },
            session,
          );

          const [createdDue] = await this.interestDueModel.create(
            [
              {
                _id: dueObjectId,
                interestDueCode,
                borrowingId: borrowing._id,
                borrowingGroupId: borrowing.borrowingGroupId,
                lendingGroupId: borrowing.lendingGroupId,
                sourceType: borrowing.sourceType,
                interestPeriod: period,
                periodStart: dates.periodStart,
                periodEnd: dates.periodEnd,
                dueDate: dates.dueDate,
                openingPrincipalPaise,
                cumulativeReceiptsAtPeriodStartPaise: recBefore,
                cumulativeRepaymentsAtPeriodStartPaise: repBefore,
                interestType: borrowing.interestType,
                appliedRateBps: borrowing.monthlyInterestRateBps,
                originalMonthlyInterestPaise: borrowing.originalMonthlyInterestPaise,
                fixedInterestReferencePrincipalPaise:
                  borrowing.fixedInterestReferencePrincipalPaise,
                rawInterestNumerator: calc.rawInterestNumerator,
                rawInterestDenominator: calc.rawInterestDenominator,
                interestRoundingPolicy: borrowing.interestRoundingPolicy,
                interestDuePaise: calc.interestDuePaise,
                interestPaidPaise: 0,
                interestOutstandingPaise: calc.interestDuePaise,
                calculationVersion: BORROWING_POLICIES.calculationVersion,
                status: InterestPaymentStatus.UNPAID,
                ledgerTransactionId: new Types.ObjectId(ledgerTx.id),
                generatedAt: this.clock.getNow(),
                generatedBy: new Types.ObjectId(actorUserId),
              },
            ],
            { session },
          );

          if (!createdDue) {
            throw new Error('Failed to create monthly interest obligation.');
          }

          await this.auditService.record(
            {
              action: AuditAction.BORROWING_INTEREST_GENERATED,
              entityType: AuditEntityType.BORROWING_INTEREST_DUE,
              entityId: createdDue._id.toString(),
              actorUserId,
              actorRole: UserRole.ADMIN,
              groupId: borrowing.borrowingGroupId.toString(),
              afterState: {
                interestDueCode,
                borrowingCode: borrowing.borrowingCode,
                interestPeriod: period,
                dueDate: dates.dueDate,
                openingPrincipalPaise,
                interestDuePaise: calc.interestDuePaise,
                rawInterestNumerator: calc.rawInterestNumerator,
                rawInterestDenominator: calc.rawInterestDenominator,
              },
            },
            session,
          );

          createdForBorrowing.push(createdDue);
        }

        return {
          generated: createdForBorrowing,
          skippedExisting: localSkippedExisting,
          skippedZero: localSkippedZero,
        };
      });

      generatedDocs.push(...result.generated);
      generatedCount += Math.max(
        0,
        result.generated.length - (dto.interestPeriod ? result.skippedExisting : 0),
      );
      skippedExistingCount += result.skippedExisting;
      skippedZeroPrincipalCount += result.skippedZero;
    }

    const todayIst = this.clock.getTodayIstIsoDate();
    const responsePayload: GenerateInterestResult = {
      targetPeriod,
      generatedCount,
      skippedExistingCount,
      skippedZeroPrincipalCount,
      obligations: generatedDocs.map((d) => this.toSafeObligation(d, todayIst)),
    };

    if (opKey) {
      try {
        await this.idempotencyModel.create({
          operationKey: opKey,
          requestHash: reqHash,
          responseSnapshot: responsePayload as unknown as Record<string, unknown>,
        });
      } catch (err: unknown) {
        if (!isMongoDuplicateKeyError(err)) throw err;
      }
    }

    return responsePayload;
  }

  /**
   * Records a partial or full interest payment with explicit manual allocations across selected months.
   * Automatic oldest-first allocation is intentionally disabled.
   */
  async payInterest(
    borrowingId: string,
    dto: PayInterestDto,
    idempotencyKeyHeader: string | undefined,
    actorUserId: string,
  ): Promise<SafeInterestPayment> {
    const idempotencyKey = this.requireIdempotencyKey(idempotencyKeyHeader);
    const borrowingObjectId = assertValidObjectId(borrowingId, 'borrowing ID');
    assertSafePositivePaise(dto.paidAmountPaise, 'paidAmountPaise');

    if (dto.paymentMethod === PaymentMethod.CHEQUE) {
      throw new BadRequestException(
        'Uncleared CHEQUE interest payment is not supported. Use BANK_TRANSFER, UPI, or CASH.',
      );
    }

    parseIsoDateParts(dto.paymentDate);
    const todayIst = this.clock.getTodayIstIsoDate();
    if (dto.paymentDate > todayIst) {
      throw new BadRequestException(
        `Future-dated interest payment (${dto.paymentDate}) is rejected. Business date is ${todayIst}.`,
      );
    }

    // Validate unique obligation IDs & exact allocation sum
    const seenOblIds = new Set<string>();
    let totalAllocated = 0;
    for (const alloc of dto.allocations) {
      assertSafePositivePaise(alloc.allocatedAmountPaise, 'allocatedAmountPaise');
      if (seenOblIds.has(alloc.interestObligationId)) {
        throw new BadRequestException(
          `Duplicate interestObligationId "${alloc.interestObligationId}" in allocations array.`,
        );
      }
      seenOblIds.add(alloc.interestObligationId);
      totalAllocated += alloc.allocatedAmountPaise;
    }

    if (totalAllocated !== dto.paidAmountPaise) {
      throw new BadRequestException(
        `Sum of manual allocations (${totalAllocated} paise) must equal paidAmountPaise (${dto.paidAmountPaise} paise). Unallocated or excess interest payments are prohibited.`,
      );
    }

    const normalizedAllocations = [...dto.allocations].sort((a, b) =>
      a.interestObligationId.localeCompare(b.interestObligationId),
    );
    const operationKey = `PAY_INT:${borrowingObjectId.toString()}:${idempotencyKey}`;
    const requestHash = this.computeHash({
      borrowingId: borrowingObjectId.toString(),
      paidAmountPaise: dto.paidAmountPaise,
      paymentDate: dto.paymentDate,
      paymentMethod: dto.paymentMethod,
      referenceNumber: dto.referenceNumber ?? null,
      notes: dto.notes ?? null,
      allocations: normalizedAllocations,
    });

    try {
      return await runInTransaction(this.connection, async (session) => {
        const existingIdem = await this.idempotencyModel
          .findOne({ operationKey }, null, { session })
          .exec();
        if (existingIdem) {
          if (existingIdem.requestHash !== requestHash) {
            throw new ConflictException(
              'Idempotency-Key was already used with a different interest payment payload.',
            );
          }
          return existingIdem.responseSnapshot as unknown as SafeInterestPayment;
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
          borrowing.agreementStatus === BorrowingAgreementStatus.CANCELLED ||
          borrowing.agreementStatus === BorrowingAgreementStatus.CLOSED
        ) {
          throw new BadRequestException(
            `Cannot pay interest for borrowing in ${borrowing.agreementStatus} status.`,
          );
        }

        const borrowingBalance = await this.ledgerService.getGroupFundBalance(
          borrowing.borrowingGroupId.toString(),
          session,
        );
        if (borrowingBalance.availableFundsPaise < dto.paidAmountPaise) {
          throw new UnprocessableEntityException(
            `Insufficient available group funds for interest payment. Available: ₹${(borrowingBalance.availableFundsPaise / 100).toFixed(2)}, Required: ₹${(dto.paidAmountPaise / 100).toFixed(2)}. Reserved payout funds cannot be used.`,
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

        const obligationDocs: BorrowingInterestDueDocument[] = [];
        for (const alloc of dto.allocations) {
          const oblObjectId = assertValidObjectId(
            alloc.interestObligationId,
            'interestObligationId',
          );
          const obl = await this.interestDueModel.findById(oblObjectId, null, { session }).exec();
          if (!obl) {
            throw new NotFoundException(
              `Interest obligation ${alloc.interestObligationId} not found.`,
            );
          }
          if (!obl.borrowingId.equals(borrowing._id)) {
            throw new BadRequestException(
              `Interest obligation ${obl.interestDueCode} belongs to a different borrowing agreement.`,
            );
          }
          if (alloc.allocatedAmountPaise > obl.interestOutstandingPaise) {
            throw new ConflictException(
              `Allocation (₹${(alloc.allocatedAmountPaise / 100).toFixed(2)}) exceeds outstanding interest (₹${(obl.interestOutstandingPaise / 100).toFixed(2)}) for period ${obl.interestPeriod}.`,
            );
          }
          obligationDocs.push(obl);
        }

        const paymentObjectId = new Types.ObjectId();
        const interestPaymentCode = await generateNextFormattedCode(
          this.counterModel,
          'INTEREST_PAYMENT',
          'INP',
          session,
        );

        if (borrowing.sourceType === BorrowingSourceType.INTERNAL_GROUP) {
          this.borrowingsService.assertInterGroupFundingEnabled();
        }

        const ledgerTx = await this.ledgerService.postTransaction(
          borrowing.sourceType === BorrowingSourceType.EXTERNAL
            ? {
                transactionType: LedgerTransactionType.BORROWING_INTEREST_PAYMENT,
                effectiveDate: dto.paymentDate,
                referenceType: LedgerReferenceType.INTEREST_PAYMENT,
                referenceId: paymentObjectId.toString(),
                idempotencyKey: `BRW_INT_PAY:${paymentObjectId.toString()}:${idempotencyKey}`,
                termId: borrowing.termId ? borrowing.termId.toString() : null,
                actorUserId,
                entries: [
                  {
                    groupId: borrowingGroup._id.toString(),
                    termId: borrowing.termId ? borrowing.termId.toString() : null,
                    accountCode: AccountCode.INTEREST_PAYABLE,
                    debitPaise: dto.paidAmountPaise,
                    creditPaise: 0,
                  },
                  {
                    groupId: borrowingGroup._id.toString(),
                    termId: borrowing.termId ? borrowing.termId.toString() : null,
                    accountCode: AccountCode.CASH_BANK,
                    debitPaise: 0,
                    creditPaise: dto.paidAmountPaise,
                  },
                ],
              }
            : {
                transactionType: LedgerTransactionType.INTER_GROUP_INTEREST_PAYMENT,
                effectiveDate: dto.paymentDate,
                referenceType: LedgerReferenceType.INTEREST_PAYMENT,
                referenceId: paymentObjectId.toString(),
                idempotencyKey: `BRW_IG_INT_PAY:${paymentObjectId.toString()}:${idempotencyKey}`,
                termId: borrowing.termId ? borrowing.termId.toString() : null,
                actorUserId,
                entries: [
                  {
                    groupId: borrowingGroup._id.toString(),
                    termId: borrowing.termId ? borrowing.termId.toString() : null,
                    accountCode: AccountCode.INTER_GROUP_INTEREST_PAYABLE,
                    debitPaise: dto.paidAmountPaise,
                    creditPaise: 0,
                  },
                  {
                    groupId: borrowingGroup._id.toString(),
                    termId: borrowing.termId ? borrowing.termId.toString() : null,
                    accountCode: AccountCode.CASH_BANK,
                    debitPaise: 0,
                    creditPaise: dto.paidAmountPaise,
                  },
                  {
                    groupId: lendingGroup!._id.toString(),
                    termId: lendingGroup?.currentTermId
                      ? lendingGroup.currentTermId.toString()
                      : null,
                    accountCode: AccountCode.CASH_BANK,
                    debitPaise: dto.paidAmountPaise,
                    creditPaise: 0,
                  },
                  {
                    groupId: lendingGroup!._id.toString(),
                    termId: lendingGroup?.currentTermId
                      ? lendingGroup.currentTermId.toString()
                      : null,
                    accountCode: AccountCode.INTER_GROUP_INTEREST_RECEIVABLE,
                    debitPaise: 0,
                    creditPaise: dto.paidAmountPaise,
                  },
                ],
              },
          session,
        );

        const updatedObligations: BorrowingInterestDueDocument[] = [];
        const allocationRecords: Array<{
          interestObligationId: string;
          interestPeriod: string;
          allocatedAmountPaise: number;
        }> = [];

        for (let i = 0; i < dto.allocations.length; i += 1) {
          const alloc = dto.allocations[i]!;
          const obl = obligationDocs[i]!;
          obl.interestPaidPaise += alloc.allocatedAmountPaise;
          obl.interestOutstandingPaise = obl.interestDuePaise - obl.interestPaidPaise;
          obl.status =
            obl.interestOutstandingPaise === 0
              ? InterestPaymentStatus.PAID
              : InterestPaymentStatus.PARTIALLY_PAID;
          const savedObl = await obl.save({ session });
          updatedObligations.push(savedObl);

          await this.allocationModel.create(
            [
              {
                interestPaymentId: paymentObjectId,
                interestObligationId: obl._id,
                borrowingId: borrowing._id,
                borrowingGroupId: borrowingGroup._id,
                interestPeriod: obl.interestPeriod,
                allocatedAmountPaise: alloc.allocatedAmountPaise,
              },
            ],
            { session },
          );

          allocationRecords.push({
            interestObligationId: obl._id.toString(),
            interestPeriod: obl.interestPeriod,
            allocatedAmountPaise: alloc.allocatedAmountPaise,
          });
        }

        const counterpartyLabel =
          borrowing.sourceType === BorrowingSourceType.INTERNAL_GROUP && lendingGroup
            ? `Group ${lendingGroup.groupCode} (${lendingGroup.name})`
            : source
              ? `${source.fundingSourceCode} (${source.name})`
              : 'External Funding Source';

        const borrowerVoucher = await this.receiptsService.issueBorrowingVoucherInSession(
          {
            receiptType: ReceiptType.INTEREST_PAYMENT_VOUCHER,
            borrowingId: borrowing._id.toString(),
            borrowingCode: borrowing.borrowingCode,
            borrowingTransactionId: paymentObjectId.toString(),
            groupId: borrowingGroup._id.toString(),
            groupCode: borrowingGroup.groupCode,
            groupName: borrowingGroup.name,
            counterpartyLabel,
            amountPaise: dto.paidAmountPaise,
            transactionDate: dto.paymentDate,
            paymentMethod: dto.paymentMethod,
            referenceNumber: dto.referenceNumber ?? null,
            ledgerTransactionId: ledgerTx.id,
            actorUserId,
            voucherSnapshot: {
              interestPaymentCode,
              direction: 'BORROWER_INTEREST_PAID',
              allocations: allocationRecords,
              principalUnchangedPaise: borrowing.outstandingPrincipalPaise,
            },
          },
          session,
        );

        let lendingVoucherId: Types.ObjectId | null = null;
        if (borrowing.sourceType === BorrowingSourceType.INTERNAL_GROUP && lendingGroup) {
          const lendingVoucher = await this.receiptsService.issueBorrowingVoucherInSession(
            {
              receiptType: ReceiptType.INTEREST_PAYMENT_VOUCHER,
              borrowingId: borrowing._id.toString(),
              borrowingCode: borrowing.borrowingCode,
              borrowingTransactionId: paymentObjectId.toString(),
              groupId: lendingGroup._id.toString(),
              groupCode: lendingGroup.groupCode,
              groupName: lendingGroup.name,
              counterpartyLabel: `Group ${borrowingGroup.groupCode} (${borrowingGroup.name})`,
              amountPaise: dto.paidAmountPaise,
              transactionDate: dto.paymentDate,
              paymentMethod: dto.paymentMethod,
              referenceNumber: dto.referenceNumber ?? null,
              ledgerTransactionId: ledgerTx.id,
              actorUserId,
              voucherSnapshot: {
                interestPaymentCode,
                direction: 'LENDER_INTEREST_RECEIVED',
                allocations: allocationRecords,
              },
            },
            session,
          );
          lendingVoucherId = new Types.ObjectId(lendingVoucher.id);
        }

        const now = this.clock.getNow();
        const [createdPayment] = await this.interestPaymentModel.create(
          [
            {
              _id: paymentObjectId,
              interestPaymentCode,
              borrowingId: borrowing._id,
              borrowingGroupId: borrowingGroup._id,
              lendingGroupId: borrowing.lendingGroupId,
              sourceType: borrowing.sourceType,
              paidAmountPaise: dto.paidAmountPaise,
              paymentDate: dto.paymentDate,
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

        if (!createdPayment) {
          throw new Error('Failed to create interest payment record.');
        }

        borrowing.interestPaymentCount += 1;
        borrowing.updatedBy = new Types.ObjectId(actorUserId);
        await borrowing.save({ session });

        await this.auditService.record(
          {
            action:
              borrowing.sourceType === BorrowingSourceType.INTERNAL_GROUP
                ? AuditAction.INTER_GROUP_INTEREST_PAID
                : AuditAction.INTEREST_PAYMENT_RECORDED,
            entityType: AuditEntityType.INTEREST_PAYMENT,
            entityId: createdPayment._id.toString(),
            actorUserId,
            actorRole: UserRole.ADMIN,
            groupId: borrowingGroup._id.toString(),
            afterState: {
              interestPaymentCode,
              paidAmountPaise: dto.paidAmountPaise,
              allocations: allocationRecords,
              principalUnchangedPaise: borrowing.outstandingPrincipalPaise,
              ledgerTransactionId: ledgerTx.id,
            },
          },
          session,
        );

        const safeResult: SafeInterestPayment = {
          id: createdPayment._id.toString(),
          interestPaymentCode,
          borrowingId: borrowing._id.toString(),
          borrowingGroupId: borrowingGroup._id.toString(),
          lendingGroupId: borrowing.lendingGroupId ? borrowing.lendingGroupId.toString() : null,
          sourceType: borrowing.sourceType,
          paidAmountPaise: dto.paidAmountPaise,
          paymentDate: dto.paymentDate,
          paymentMethod: dto.paymentMethod,
          referenceNumber: createdPayment.referenceNumber,
          notes: createdPayment.notes,
          ledgerTransactionId: ledgerTx.id,
          voucherId: borrowerVoucher.id,
          lendingVoucherId: lendingVoucherId ? lendingVoucherId.toString() : null,
          allocations: allocationRecords,
          updatedObligations: updatedObligations.map((u) => this.toSafeObligation(u, todayIst)),
          recordedBy: actorUserId,
          recordedAt: now,
        };

        await this.idempotencyModel.create(
          [
            {
              operationKey,
              requestHash,
              responseSnapshot: safeResult as unknown as Record<string, unknown>,
            },
          ],
          { session },
        );

        return safeResult;
      });
    } catch (error: unknown) {
      if (isMongoDuplicateKeyError(error)) {
        const persisted = await this.idempotencyModel.findOne({ operationKey }).exec();
        if (persisted) {
          if (persisted.requestHash !== requestHash) {
            throw new ConflictException(
              'Idempotency-Key conflict with different interest payment payload.',
            );
          }
          return persisted.responseSnapshot as unknown as SafeInterestPayment;
        }
        throw new ConflictException('Duplicate interest payment blocked.');
      }
      throw error;
    }
  }

  async findAllDues(query: InterestQueryDto): Promise<PaginatedResult<SafeInterestObligation>> {
    const { page, limit, skip } = normalizePagination(query.page, query.limit);
    const filter: FilterQuery<BorrowingInterestDueDocument> = {};
    const todayIst = this.clock.getTodayIstIsoDate();

    if (query.borrowingId) {
      filter.borrowingId = assertValidObjectId(query.borrowingId, 'borrowing ID');
    }
    if (query.borrowingGroupId) {
      filter.borrowingGroupId = assertValidObjectId(query.borrowingGroupId, 'borrowingGroupId');
    }
    if (query.lendingGroupId) {
      filter.lendingGroupId = assertValidObjectId(query.lendingGroupId, 'lendingGroupId');
    }
    if (query.interestPeriod) {
      filter.interestPeriod = query.interestPeriod;
    }
    if (query.status) {
      filter.status = query.status;
    }
    if (query.overdueOnly) {
      filter.interestOutstandingPaise = { $gt: 0 };
      filter.dueDate = { $lt: todayIst };
    }

    const [docs, total] = await Promise.all([
      this.interestDueModel
        .find(filter)
        .sort({ interestPeriod: 1, createdAt: 1 })
        .skip(skip)
        .limit(limit)
        .exec(),
      this.interestDueModel.countDocuments(filter).exec(),
    ]);

    return {
      items: docs.map((d) => this.toSafeObligation(d, todayIst)),
      meta: buildPaginationMeta(page, limit, total),
      message: 'Borrowing interest obligations retrieved successfully',
    };
  }

  async findDueById(id: string): Promise<SafeInterestObligation> {
    const objectId = assertValidObjectId(id, 'interest obligation ID');
    const doc = await this.interestDueModel.findById(objectId).exec();
    if (!doc) {
      throw new NotFoundException('Interest obligation not found.');
    }
    return this.toSafeObligation(doc, this.clock.getTodayIstIsoDate());
  }

  async findPaymentsForBorrowing(
    borrowingId: string,
    query: InterestPaymentQueryDto,
  ): Promise<PaginatedResult<SafeInterestPayment>> {
    const borrowingObjectId = assertValidObjectId(borrowingId, 'borrowing ID');
    const { page, limit, skip } = normalizePagination(query.page, query.limit);

    const [payments, total] = await Promise.all([
      this.interestPaymentModel
        .find({ borrowingId: borrowingObjectId })
        .sort({ paymentDate: 1, createdAt: 1 })
        .skip(skip)
        .limit(limit)
        .exec(),
      this.interestPaymentModel.countDocuments({ borrowingId: borrowingObjectId }).exec(),
    ]);

    const items = await Promise.all(
      payments.map(async (p) => {
        const allocs = await this.allocationModel.find({ interestPaymentId: p._id }).exec();
        return {
          id: p._id.toString(),
          interestPaymentCode: p.interestPaymentCode,
          borrowingId: p.borrowingId.toString(),
          borrowingGroupId: p.borrowingGroupId.toString(),
          lendingGroupId: p.lendingGroupId ? p.lendingGroupId.toString() : null,
          sourceType: p.sourceType,
          paidAmountPaise: p.paidAmountPaise,
          paymentDate: p.paymentDate,
          paymentMethod: p.paymentMethod,
          referenceNumber: p.referenceNumber ?? null,
          notes: p.notes ?? null,
          ledgerTransactionId: p.ledgerTransactionId.toString(),
          voucherId: p.voucherId.toString(),
          lendingVoucherId: p.lendingVoucherId ? p.lendingVoucherId.toString() : null,
          allocations: allocs.map((a) => ({
            interestObligationId: a.interestObligationId.toString(),
            interestPeriod: a.interestPeriod,
            allocatedAmountPaise: a.allocatedAmountPaise,
          })),
          updatedObligations: [],
          recordedBy: p.recordedBy.toString(),
          recordedAt: p.recordedAt,
        };
      }),
    );

    return {
      items,
      meta: buildPaginationMeta(page, limit, total),
      message: 'Interest payments retrieved successfully',
    };
  }

  toSafeObligation(doc: BorrowingInterestDueDocument, todayIst: string): SafeInterestObligation {
    return {
      id: doc._id.toString(),
      interestDueCode: doc.interestDueCode,
      borrowingId: doc.borrowingId.toString(),
      borrowingGroupId: doc.borrowingGroupId.toString(),
      lendingGroupId: doc.lendingGroupId ? doc.lendingGroupId.toString() : null,
      sourceType: doc.sourceType,
      interestPeriod: doc.interestPeriod,
      periodStart: doc.periodStart,
      periodEnd: doc.periodEnd,
      dueDate: doc.dueDate,
      openingPrincipalPaise: doc.openingPrincipalPaise,
      cumulativeReceiptsAtPeriodStartPaise: doc.cumulativeReceiptsAtPeriodStartPaise,
      cumulativeRepaymentsAtPeriodStartPaise: doc.cumulativeRepaymentsAtPeriodStartPaise,
      interestType: doc.interestType,
      appliedRateBps: doc.appliedRateBps ?? null,
      originalMonthlyInterestPaise: doc.originalMonthlyInterestPaise ?? null,
      fixedInterestReferencePrincipalPaise: doc.fixedInterestReferencePrincipalPaise ?? null,
      rawInterestNumerator: doc.rawInterestNumerator,
      rawInterestDenominator: doc.rawInterestDenominator,
      interestRoundingPolicy: doc.interestRoundingPolicy,
      interestDuePaise: doc.interestDuePaise,
      interestPaidPaise: doc.interestPaidPaise,
      interestOutstandingPaise: doc.interestOutstandingPaise,
      status: doc.status,
      isOverdue: doc.interestOutstandingPaise > 0 && todayIst > doc.dueDate,
      ledgerTransactionId: doc.ledgerTransactionId.toString(),
      generatedAt: doc.generatedAt,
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
