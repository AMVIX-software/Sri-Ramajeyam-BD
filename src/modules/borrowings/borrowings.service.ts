import { createHash } from 'crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { ClientSession, Connection, FilterQuery, Model, Types } from 'mongoose';
import { PaginatedResult } from '@/common/interceptors/response.interceptor';
import {
  Counter,
  CounterDocument,
  generateNextFormattedCode,
} from '@/common/schemas/counter.schema';
import { BusinessClockService } from '@/common/services/business-clock.service';
import {
  addCalendarMonthsToYearMonth,
  enumerateYearMonthsInclusive,
  formatUtcDateToIstIsoDate,
  parseIsoDateParts,
} from '@/common/utils/date.util';
import { assertSafePositivePaise } from '@/common/utils/money.util';
import {
  assertValidObjectId,
  escapeRegex,
  isMongoDuplicateKeyError,
} from '@/common/utils/mongo-error.util';
import { buildPaginationMeta, normalizePagination } from '@/common/utils/pagination.util';
import { runInTransaction } from '@/common/utils/transaction.util';
import { AuditService } from '@/modules/audit/audit.service';
import { AuditAction, AuditEntityType } from '@/modules/audit/enums/audit-action.enum';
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
import {
  ApproveBorrowingDto,
  BorrowingActionReasonDto,
  BorrowingPreviewDto,
  BorrowingQueryDto,
  BorrowingReceiptQueryDto,
  BorrowingStatementQueryDto,
  CreateBorrowingDto,
  RecordBorrowingReceiptDto,
  UpdateBorrowingDto,
} from '@/modules/borrowings/dto/borrowing.dto';
import {
  BORROWING_POLICIES,
  BorrowingAgreementStatus,
  BorrowingInterestType,
  BorrowingReceiptStatus,
  BorrowingRepaymentStatus,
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
  BorrowingDetailsView,
  BorrowingDrawdownSummaryView,
  BorrowingPreviewPeriodRow,
  BorrowingPreviewResult,
  BorrowingStatementEntry,
  SafeBorrowingReceipt,
} from '@/modules/borrowings/types/borrowing.types';
import {
  calculatePeriodBorrowingInterest,
  getNextCalendarPeriodFromDate,
  resolveInterestPeriodDates,
} from '@/modules/borrowings/utils/borrowing-interest-calculator.util';
import { FundingSourceStatus } from '@/modules/funding-sources/enums/funding-source.enum';
import {
  FundingSource,
  FundingSourceDocument,
} from '@/modules/funding-sources/schemas/funding-source.schema';
import { GroupStatus } from '@/modules/groups/enums/group-status.enum';
import { GroupType } from '@/modules/groups/enums/group-type.enum';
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
import {
  PayoutRequest,
  PayoutRequestDocument,
} from '@/modules/payout-requests/schemas/payout-request.schema';
import { ReceiptType } from '@/modules/receipts/enums/receipt-status.enum';
import { ReceiptsService } from '@/modules/receipts/receipts.service';
import { UserRole } from '@/modules/users/enums/user-role.enum';

export interface GroupBorrowingSummaryView {
  groupId: string;
  groupCode: string;
  groupName: string;
  totalApprovedBorrowingPaise: number;
  totalActualExternalBorrowingReceivedPaise: number;
  totalActualInterGroupBorrowingReceivedPaise: number;
  remainingApprovedDrawdownPaise: number;
  totalPrincipalRepaidPaise: number;
  outstandingExternalPrincipalPaise: number;
  outstandingInterGroupPrincipalPayablePaise: number;
  interGroupPrincipalReceivablePaise: number;
  totalInterestAccruedPaise: number;
  totalInterestPaidPaise: number;
  outstandingInterestPayablePaise: number;
  overdueInterestPaise: number;
  interGroupInterestReceivablePaise: number;
  actualGroupCashPaise: number;
  reservedFundsPaise: number;
  availableFundsPaise: number;
  activeBorrowingCount: number;
  closedBorrowingCount: number;
}

@Injectable()
export class BorrowingsService {
  private readonly clock: BusinessClockService;

  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(Borrowing.name) private readonly borrowingModel: Model<BorrowingDocument>,
    @InjectModel(BorrowingReceipt.name)
    private readonly receiptModel: Model<BorrowingReceiptDocument>,
    @InjectModel(BorrowingInterestDue.name)
    private readonly interestDueModel: Model<BorrowingInterestDueDocument>,
    @InjectModel(InterestPayment.name)
    private readonly interestPaymentModel: Model<InterestPaymentDocument>,
    @InjectModel(InterestPaymentAllocation.name)
    private readonly interestAllocationModel: Model<InterestPaymentAllocationDocument>,
    @InjectModel(PrincipalRepayment.name)
    private readonly repaymentModel: Model<PrincipalRepaymentDocument>,
    @InjectModel(FundingSource.name)
    private readonly sourceModel: Model<FundingSourceDocument>,
    @InjectModel(Group.name)
    private readonly groupModel: Model<GroupDocument>,
    @InjectModel(PayoutRequest.name)
    private readonly payoutRequestModel: Model<PayoutRequestDocument>,
    @InjectModel(PaymentIdempotency.name)
    private readonly idempotencyModel: Model<PaymentIdempotencyDocument>,
    @InjectModel(Counter.name)
    private readonly counterModel: Model<CounterDocument>,
    private readonly ledgerService: LedgerService,
    private readonly receiptsService: ReceiptsService,
    private readonly auditService: AuditService,
    @Optional() private readonly configService?: ConfigService,
    @Optional() clock?: BusinessClockService,
  ) {
    this.clock = clock ?? new BusinessClockService();
  }

  /**
   * Acquires an atomic write lock on the Borrowing document inside a MongoDB transaction.
   */
  async acquireBorrowingLockInSession(
    borrowingId: string,
    session: ClientSession,
  ): Promise<BorrowingDocument> {
    const objectId = assertValidObjectId(borrowingId, 'borrowing ID');
    const updated = await this.borrowingModel
      .findOneAndUpdate(
        { _id: objectId },
        { $inc: { borrowingLockVersion: 1 } },
        { new: true, session },
      )
      .exec();
    if (!updated) {
      throw new NotFoundException('Borrowing agreement not found.');
    }
    return updated;
  }

  /**
   * Checks compliance gate for synthetic inter-group funding.
   */
  assertInterGroupFundingEnabled(): void {
    const nodeEnv =
      this.configService?.get<string>('app.nodeEnv') ?? process.env.NODE_ENV ?? 'development';
    const allowFlag =
      this.configService?.get<boolean>('app.allowSyntheticInterGroupFunding') ??
      ((process.env.ALLOW_SYNTHETIC_INTER_GROUP_FUNDING ??
        (nodeEnv === 'production' ? 'false' : 'true')) === 'true' &&
        nodeEnv !== 'production');

    if (!allowFlag) {
      throw new ForbiddenException('Inter-group funding is disabled for this environment.');
    }
  }

  /**
   * Read-only non-persisted simulation of reducing-balance interest and drawdown trajectory.
   */
  preview(dto: BorrowingPreviewDto): BorrowingPreviewResult {
    assertSafePositivePaise(dto.approvedPrincipalPaise, 'approvedPrincipalPaise');
    this.validateInterestConfig(
      dto.interestType,
      dto.monthlyInterestRateBps,
      dto.originalMonthlyInterestPaise,
    );

    const periods = enumerateYearMonthsInclusive(dto.startPeriod, dto.endPeriod, 120);
    const receiptsByPeriod = new Map<string, number>();
    const repaymentsByPeriod = new Map<string, number>();

    for (const item of dto.projectedReceipts ?? []) {
      assertSafePositivePaise(item.receivedAmountPaise, 'receivedAmountPaise');
      receiptsByPeriod.set(
        item.period,
        (receiptsByPeriod.get(item.period) ?? 0) + item.receivedAmountPaise,
      );
    }
    for (const item of dto.projectedRepayments ?? []) {
      assertSafePositivePaise(item.repaymentAmountPaise, 'repaymentAmountPaise');
      repaymentsByPeriod.set(
        item.period,
        (repaymentsByPeriod.get(item.period) ?? 0) + item.repaymentAmountPaise,
      );
    }

    for (const p of [...receiptsByPeriod.keys(), ...repaymentsByPeriod.keys()]) {
      if (!periods.includes(p)) {
        throw new BadRequestException(
          `Projected transaction period "${p}" falls outside preview range ${dto.startPeriod}..${dto.endPeriod}.`,
        );
      }
    }

    const fixedRefPaise =
      dto.interestType === BorrowingInterestType.FIXED_AMOUNT ? dto.approvedPrincipalPaise : null;

    let cumulativeReceiptsPaise = 0;
    let cumulativeRepaymentsPaise = 0;
    let runningOutstandingPaise = 0;
    let totalProjectedInterestPaise = 0;
    const projectedPeriods: BorrowingPreviewPeriodRow[] = [];

    for (const period of periods) {
      const openingPrincipalPaise = runningOutstandingPaise;
      const periodReceipts = receiptsByPeriod.get(period) ?? 0;
      const periodRepayments = repaymentsByPeriod.get(period) ?? 0;

      if (cumulativeReceiptsPaise + periodReceipts > dto.approvedPrincipalPaise) {
        throw new BadRequestException(
          `Projected receipts (${cumulativeReceiptsPaise + periodReceipts} paise) exceed approved principal (${dto.approvedPrincipalPaise} paise) in ${period}.`,
        );
      }

      cumulativeReceiptsPaise += periodReceipts;
      const principalAvailableToRepay = openingPrincipalPaise + periodReceipts;
      if (periodRepayments > principalAvailableToRepay) {
        throw new BadRequestException(
          `Projected repayment (${periodRepayments} paise) exceeds available principal (${principalAvailableToRepay} paise) in ${period}.`,
        );
      }
      cumulativeRepaymentsPaise += periodRepayments;

      const calc = calculatePeriodBorrowingInterest({
        openingPrincipalPaise,
        interestType: dto.interestType,
        monthlyInterestRateBps: dto.monthlyInterestRateBps ?? null,
        originalMonthlyInterestPaise: dto.originalMonthlyInterestPaise ?? null,
        fixedInterestReferencePrincipalPaise: fixedRefPaise,
      });

      const periodDates = resolveInterestPeriodDates(period, BORROWING_POLICIES.interestDueDay);
      const closingPrincipalPaise = openingPrincipalPaise + periodReceipts - periodRepayments;
      runningOutstandingPaise = closingPrincipalPaise;
      totalProjectedInterestPaise += calc.interestDuePaise;

      projectedPeriods.push({
        period,
        dueDate: periodDates.dueDate,
        openingPrincipalPaise,
        projectedReceiptsPaise: periodReceipts,
        projectedRepaymentsPaise: periodRepayments,
        rawInterestNumerator: calc.rawInterestNumerator,
        rawInterestDenominator: calc.rawInterestDenominator,
        roundedInterestDuePaise: calc.interestDuePaise,
        closingPrincipalPaise,
      });
    }

    return {
      isProjectedOnly: true,
      approvedPrincipalPaise: dto.approvedPrincipalPaise,
      interestType: dto.interestType,
      monthlyInterestRateBps:
        dto.interestType === BorrowingInterestType.PERCENTAGE
          ? (dto.monthlyInterestRateBps ?? null)
          : null,
      originalMonthlyInterestPaise:
        dto.interestType === BorrowingInterestType.FIXED_AMOUNT
          ? (dto.originalMonthlyInterestPaise ?? null)
          : null,
      fixedInterestReferencePrincipalPaise: fixedRefPaise,
      interestRoundingPolicy: BORROWING_POLICIES.interestRoundingPolicy,
      interestDueDateConvention: BORROWING_POLICIES.interestDueDateConvention,
      firstMonthInterestPolicy: BORROWING_POLICIES.firstMonthInterestPolicy,
      startPeriod: dto.startPeriod,
      endPeriod: dto.endPeriod,
      projectedPeriods,
      totalProjectedReceiptsPaise: cumulativeReceiptsPaise,
      totalProjectedRepaymentsPaise: cumulativeRepaymentsPaise,
      totalProjectedInterestPaise,
      finalPrincipalBalancePaise: runningOutstandingPaise,
      remainingApprovedAvailabilityPaise: dto.approvedPrincipalPaise - cumulativeReceiptsPaise,
    };
  }

  /**
   * Creates a PENDING borrowing agreement without altering cash, actual liabilities, or interest.
   */
  async create(dto: CreateBorrowingDto, actorUserId: string): Promise<BorrowingDetailsView> {
    assertSafePositivePaise(dto.approvedPrincipalPaise, 'approvedPrincipalPaise');
    this.validateInterestConfig(
      dto.interestType,
      dto.monthlyInterestRateBps,
      dto.originalMonthlyInterestPaise,
    );

    if (dto.sourceType === BorrowingSourceType.EXTERNAL) {
      if (!dto.fundingSourceId) {
        throw new BadRequestException('fundingSourceId is required for EXTERNAL borrowing.');
      }
      if (dto.lendingGroupId) {
        throw new BadRequestException('lendingGroupId must not be set for EXTERNAL borrowing.');
      }
    } else {
      this.assertInterGroupFundingEnabled();
      if (!dto.lendingGroupId) {
        throw new BadRequestException('lendingGroupId is required for INTERNAL_GROUP borrowing.');
      }
      if (dto.fundingSourceId) {
        throw new BadRequestException(
          'fundingSourceId must not be set for INTERNAL_GROUP borrowing.',
        );
      }
      if (dto.lendingGroupId === dto.borrowingGroupId) {
        throw new BadRequestException(
          'Lending group must differ from borrowing group (self-funding is prohibited).',
        );
      }
    }

    const borrowingGroupObjectId = assertValidObjectId(dto.borrowingGroupId, 'borrowingGroupId');

    const saved = await runInTransaction(this.connection, async (session) => {
      const borrowingGroup = await this.groupModel
        .findById(borrowingGroupObjectId, null, { session })
        .exec();
      if (!borrowingGroup) {
        throw new NotFoundException('Borrowing group not found.');
      }
      if (borrowingGroup.status !== GroupStatus.ACTIVE) {
        throw new BadRequestException(
          `Only ACTIVE groups can create borrowing agreements (group ${borrowingGroup.groupCode} is ${borrowingGroup.status}).`,
        );
      }

      let fundingSourceObjectId: Types.ObjectId | null = null;
      let lendingGroupObjectId: Types.ObjectId | null = null;

      if (dto.sourceType === BorrowingSourceType.EXTERNAL) {
        fundingSourceObjectId = assertValidObjectId(dto.fundingSourceId!, 'fundingSourceId');
        const source = await this.sourceModel
          .findById(fundingSourceObjectId, null, { session })
          .exec();
        if (!source) {
          throw new NotFoundException('Funding source not found.');
        }
        if (source.status !== FundingSourceStatus.ACTIVE) {
          throw new BadRequestException(
            `Inactive funding source ${source.fundingSourceCode} cannot originate new borrowing agreements.`,
          );
        }
      } else {
        lendingGroupObjectId = assertValidObjectId(dto.lendingGroupId!, 'lendingGroupId');
        const lendingGroup = await this.groupModel
          .findById(lendingGroupObjectId, null, { session })
          .exec();
        if (!lendingGroup) {
          throw new NotFoundException('Lending group not found.');
        }
        if (lendingGroup.status !== GroupStatus.ACTIVE) {
          throw new BadRequestException(
            `Only ACTIVE groups can act as inter-group lending sources (group ${lendingGroup.groupCode} is ${lendingGroup.status}).`,
          );
        }
      }

      const relatedIds: Types.ObjectId[] = [];
      for (const reqIdRaw of dto.relatedPayoutRequestIds ?? []) {
        const reqObjId = assertValidObjectId(reqIdRaw, 'relatedPayoutRequestId');
        const reqDoc = await this.payoutRequestModel.findById(reqObjId, null, { session }).exec();
        if (!reqDoc) {
          throw new NotFoundException(`Related payout request ${reqIdRaw} not found.`);
        }
        if (!reqDoc.groupId.equals(borrowingGroup._id)) {
          throw new BadRequestException(
            `Related payout request ${reqDoc.requestCode} belongs to a different group.`,
          );
        }
        relatedIds.push(reqObjId);
      }

      const borrowingCode = await generateNextFormattedCode(
        this.counterModel,
        'BORROWING',
        'BRW',
        session,
      );

      const now = this.clock.getNow();
      const fixedRef =
        dto.interestType === BorrowingInterestType.FIXED_AMOUNT ? dto.approvedPrincipalPaise : null;

      const [created] = await this.borrowingModel.create(
        [
          {
            borrowingCode,
            borrowingGroupId: borrowingGroup._id,
            termId: dto.termId
              ? assertValidObjectId(dto.termId, 'termId')
              : borrowingGroup.type === GroupType.FUND_CHIT && borrowingGroup.currentTermId
                ? borrowingGroup.currentTermId
                : null,
            sourceType: dto.sourceType,
            fundingSourceId: fundingSourceObjectId,
            lendingGroupId: lendingGroupObjectId,
            approvedPrincipalPaise: dto.approvedPrincipalPaise,
            totalReceivedPrincipalPaise: 0,
            undrawnApprovedPrincipalPaise: dto.approvedPrincipalPaise,
            totalPrincipalRepaidPaise: 0,
            outstandingPrincipalPaise: 0,
            interestType: dto.interestType,
            interestCalculationMethod: BORROWING_POLICIES.interestCalculationMethod,
            monthlyInterestRateBps:
              dto.interestType === BorrowingInterestType.PERCENTAGE
                ? dto.monthlyInterestRateBps!
                : null,
            originalMonthlyInterestPaise:
              dto.interestType === BorrowingInterestType.FIXED_AMOUNT
                ? dto.originalMonthlyInterestPaise!
                : null,
            fixedInterestReferencePrincipalPaise: fixedRef,
            firstMonthInterestPolicy: BORROWING_POLICIES.firstMonthInterestPolicy,
            interestPeriodType: BORROWING_POLICIES.interestPeriodType,
            interestDueDay: BORROWING_POLICIES.interestDueDay,
            interestDueDateConvention: BORROWING_POLICIES.interestDueDateConvention,
            interestRoundingPolicy: BORROWING_POLICIES.interestRoundingPolicy,
            principalRepaymentEffect: BORROWING_POLICIES.principalRepaymentEffect,
            purpose: dto.purpose ? dto.purpose.trim() : null,
            relatedPayoutRequestIds: relatedIds,
            receiptCount: 0,
            repaymentCount: 0,
            interestPaymentCount: 0,
            receiptStatus: BorrowingReceiptStatus.NOT_RECEIVED,
            repaymentStatus: BorrowingRepaymentStatus.NOT_APPLICABLE,
            agreementStatus: BorrowingAgreementStatus.PENDING,
            agreedAt: now,
            approvedAt: null,
            approvedDateIst: null,
            approvedBy: null,
            approvalNotes: null,
            firstReceivedAt: null,
            lastReceivedAt: null,
            drawdownClosed: false,
            calculationVersion: BORROWING_POLICIES.calculationVersion,
            createdBy: new Types.ObjectId(actorUserId),
            updatedBy: new Types.ObjectId(actorUserId),
          },
        ],
        { session },
      );

      if (!created) {
        throw new Error('Failed to create borrowing agreement.');
      }

      await this.auditService.record(
        {
          action: AuditAction.BORROWING_CREATED,
          entityType: AuditEntityType.BORROWING,
          entityId: created._id.toString(),
          actorUserId,
          actorRole: UserRole.ADMIN,
          groupId: borrowingGroup._id.toString(),
          afterState: {
            borrowingCode,
            sourceType: dto.sourceType,
            approvedPrincipalPaise: dto.approvedPrincipalPaise,
            interestType: dto.interestType,
            monthlyInterestRateBps: created.monthlyInterestRateBps,
            originalMonthlyInterestPaise: created.originalMonthlyInterestPaise,
            agreementStatus: created.agreementStatus,
          },
        },
        session,
      );

      return created;
    });

    return this.buildBorrowingView(saved);
  }

  /**
   * Approves a PENDING borrowing agreement. Approval enables future drawdown receipts without moving cash.
   */
  async approve(
    id: string,
    dto: ApproveBorrowingDto,
    actorUserId: string,
  ): Promise<BorrowingDetailsView> {
    const objectId = assertValidObjectId(id, 'borrowing ID');

    const saved = await runInTransaction(this.connection, async (session) => {
      const doc = await this.acquireBorrowingLockInSession(objectId.toString(), session);

      if (doc.agreementStatus !== BorrowingAgreementStatus.PENDING) {
        throw new BadRequestException(
          `Only PENDING borrowing agreements can be approved (current status: ${doc.agreementStatus}).`,
        );
      }

      if (doc.sourceType === BorrowingSourceType.EXTERNAL) {
        const source = await this.sourceModel
          .findById(doc.fundingSourceId, null, { session })
          .exec();
        if (!source || source.status !== FundingSourceStatus.ACTIVE) {
          throw new BadRequestException(
            'Referenced external funding source is missing or inactive.',
          );
        }
      } else {
        this.assertInterGroupFundingEnabled();
        const lendingGroup = await this.groupModel
          .findById(doc.lendingGroupId, null, { session })
          .exec();
        if (!lendingGroup || lendingGroup.status !== GroupStatus.ACTIVE) {
          throw new BadRequestException('Referenced lending group must remain ACTIVE.');
        }
      }

      const now = this.clock.getNow();
      const todayIst = this.clock.getTodayIstIsoDate();
      doc.agreementStatus = BorrowingAgreementStatus.APPROVED;
      doc.approvedAt = now;
      doc.approvedDateIst = todayIst;
      doc.approvedBy = new Types.ObjectId(actorUserId);
      doc.approvalNotes = dto.approvalNotes ? dto.approvalNotes.trim() : null;
      doc.updatedBy = new Types.ObjectId(actorUserId);

      const persisted = await doc.save({ session });

      await this.auditService.record(
        {
          action: AuditAction.BORROWING_APPROVED,
          entityType: AuditEntityType.BORROWING,
          entityId: persisted._id.toString(),
          actorUserId,
          actorRole: UserRole.ADMIN,
          groupId: persisted.borrowingGroupId.toString(),
          reason: doc.approvalNotes,
          beforeState: { agreementStatus: BorrowingAgreementStatus.PENDING },
          afterState: {
            agreementStatus: BorrowingAgreementStatus.APPROVED,
            approvedDateIst: todayIst,
          },
        },
        session,
      );

      return persisted;
    });

    return this.buildBorrowingView(saved);
  }

  /**
   * Cancels a borrowing agreement ONLY if zero actual receipts have been posted.
   */
  async cancel(
    id: string,
    dto: BorrowingActionReasonDto,
    actorUserId: string,
  ): Promise<BorrowingDetailsView> {
    const objectId = assertValidObjectId(id, 'borrowing ID');

    const saved = await runInTransaction(this.connection, async (session) => {
      const doc = await this.acquireBorrowingLockInSession(objectId.toString(), session);

      if (doc.receiptCount > 0 || doc.totalReceivedPrincipalPaise > 0) {
        throw new ConflictException(
          'Borrowing agreement with posted financial receipts cannot be cancelled. Use close-drawdown and repayment lifecycle instead.',
        );
      }

      if (
        doc.agreementStatus !== BorrowingAgreementStatus.PENDING &&
        doc.agreementStatus !== BorrowingAgreementStatus.APPROVED
      ) {
        throw new BadRequestException(
          `Cannot cancel borrowing agreement in ${doc.agreementStatus} status.`,
        );
      }

      const prevStatus = doc.agreementStatus;
      doc.agreementStatus = BorrowingAgreementStatus.CANCELLED;
      doc.cancelledAt = this.clock.getNow();
      doc.cancelledBy = new Types.ObjectId(actorUserId);
      doc.cancellationReason = dto.reason.trim();
      doc.updatedBy = new Types.ObjectId(actorUserId);

      const persisted = await doc.save({ session });

      await this.auditService.record(
        {
          action: AuditAction.BORROWING_CANCELLED,
          entityType: AuditEntityType.BORROWING,
          entityId: persisted._id.toString(),
          actorUserId,
          actorRole: UserRole.ADMIN,
          groupId: persisted.borrowingGroupId.toString(),
          reason: doc.cancellationReason,
          beforeState: { agreementStatus: prevStatus },
          afterState: { agreementStatus: BorrowingAgreementStatus.CANCELLED },
        },
        session,
      );

      return persisted;
    });

    return this.buildBorrowingView(saved);
  }

  /**
   * Records a partial or full actual borrowing receipt (or inter-group transfer) atomically.
   * Single shared posting core for both EXTERNAL and INTERNAL_GROUP sources.
   */
  async recordReceipt(
    id: string,
    dto: RecordBorrowingReceiptDto,
    idempotencyKeyHeader: string | undefined,
    actorUserId: string,
    expectedSourceType?: BorrowingSourceType,
  ): Promise<SafeBorrowingReceipt> {
    const idempotencyKey = this.requireIdempotencyKey(idempotencyKeyHeader);
    const objectId = assertValidObjectId(id, 'borrowing ID');
    assertSafePositivePaise(dto.receivedAmountPaise, 'receivedAmountPaise');

    if (dto.paymentMethod === PaymentMethod.CHEQUE) {
      throw new BadRequestException(
        'Uncleared CHEQUE borrowing receipt is not supported. Use BANK_TRANSFER, UPI, or CASH.',
      );
    }

    const { yearMonth: receivedPeriod } = parseIsoDateParts(dto.receivedDate);
    const todayIst = this.clock.getTodayIstIsoDate();
    if (dto.receivedDate > todayIst) {
      throw new BadRequestException(
        `Future-dated borrowing receipt (${dto.receivedDate}) is rejected. Business date is ${todayIst}.`,
      );
    }

    const operationKey = `BORROWING_RECEIPT:${objectId.toString()}:${idempotencyKey}`;
    const requestHash = this.computeHash({
      borrowingId: objectId.toString(),
      receivedAmountPaise: dto.receivedAmountPaise,
      receivedDate: dto.receivedDate,
      paymentMethod: dto.paymentMethod,
      referenceNumber: dto.referenceNumber ?? null,
      notes: dto.notes ?? null,
    });

    try {
      const savedReceipt = await runInTransaction(this.connection, async (session) => {
        const existingIdem = await this.idempotencyModel
          .findOne({ operationKey }, null, { session })
          .exec();
        if (existingIdem) {
          if (existingIdem.requestHash !== requestHash) {
            throw new ConflictException(
              'Idempotency-Key was already used with a different borrowing receipt payload.',
            );
          }
          const existingDoc = await this.receiptModel
            .findById(String(existingIdem.responseSnapshot.borrowingReceiptId), null, { session })
            .exec();
          if (existingDoc) {
            return existingDoc;
          }
        }

        const preRead = await this.borrowingModel.findById(objectId, null, { session }).exec();
        if (!preRead) {
          throw new NotFoundException('Borrowing agreement not found.');
        }

        const groupIdsToLock = [preRead.borrowingGroupId.toString()];
        if (preRead.lendingGroupId) {
          groupIdsToLock.push(preRead.lendingGroupId.toString());
        }
        await this.ledgerService.acquireMultipleGroupLocksInSession(groupIdsToLock, session);

        const borrowing = await this.acquireBorrowingLockInSession(objectId.toString(), session);

        if (expectedSourceType && borrowing.sourceType !== expectedSourceType) {
          throw new BadRequestException(
            `This endpoint handles ${expectedSourceType} borrowings only (agreement is ${borrowing.sourceType}).`,
          );
        }

        if (
          borrowing.agreementStatus === BorrowingAgreementStatus.PENDING ||
          borrowing.agreementStatus === BorrowingAgreementStatus.CANCELLED ||
          borrowing.agreementStatus === BorrowingAgreementStatus.CLOSED
        ) {
          throw new BadRequestException(
            `Borrowing agreement is not open for receipts (current status: ${borrowing.agreementStatus}).`,
          );
        }

        if (borrowing.drawdownClosed) {
          throw new ConflictException(
            'Borrowing drawdown has been closed; no further receipts allowed.',
          );
        }

        if (borrowing.approvedDateIst && dto.receivedDate < borrowing.approvedDateIst) {
          throw new BadRequestException(
            `Receipt date (${dto.receivedDate}) cannot precede agreement approval date (${borrowing.approvedDateIst}).`,
          );
        }

        // Prevent unsupported backdating before an already-posted subsequent interest period
        const subsequentInterest = await this.interestDueModel
          .findOne(
            { borrowingId: borrowing._id, interestPeriod: { $gt: receivedPeriod } },
            { interestPeriod: 1 },
            { session },
          )
          .sort({ interestPeriod: -1 })
          .exec();
        if (subsequentInterest) {
          throw new BadRequestException(
            `Unsupported backdated receipt in ${receivedPeriod}: interest obligation for subsequent period ${subsequentInterest.interestPeriod} has already been generated.`,
          );
        }

        const remainingDrawdownPaise =
          borrowing.approvedPrincipalPaise - borrowing.totalReceivedPrincipalPaise;
        if (dto.receivedAmountPaise > remainingDrawdownPaise) {
          throw new ConflictException(
            `Borrowing receipt (${dto.receivedAmountPaise} paise) exceeds remaining approved amount (${remainingDrawdownPaise} paise).`,
          );
        }

        const borrowingGroup = await this.groupModel
          .findById(borrowing.borrowingGroupId, null, { session })
          .exec();
        if (!borrowingGroup || borrowingGroup.status !== GroupStatus.ACTIVE) {
          throw new BadRequestException('Borrowing group must remain ACTIVE to receive funds.');
        }

        let lendingGroup: GroupDocument | null = null;
        let counterpartyLabel = 'External Funding Source';

        if (borrowing.sourceType === BorrowingSourceType.INTERNAL_GROUP) {
          this.assertInterGroupFundingEnabled();
          lendingGroup = await this.groupModel
            .findById(borrowing.lendingGroupId, null, { session })
            .exec();
          if (!lendingGroup || lendingGroup.status !== GroupStatus.ACTIVE) {
            throw new BadRequestException(
              'Lending group must remain ACTIVE for inter-group funding.',
            );
          }
          const lendingBalance = await this.ledgerService.getGroupFundBalance(
            lendingGroup._id.toString(),
            session,
          );
          if (lendingBalance.availableFundsPaise < dto.receivedAmountPaise) {
            throw new UnprocessableEntityException(
              `Lending group "${lendingGroup.groupCode}" has insufficient available funds (available: ₹${(lendingBalance.availableFundsPaise / 100).toFixed(2)}, requested: ₹${(dto.receivedAmountPaise / 100).toFixed(2)}). Reserved payout funds cannot be used.`,
            );
          }
          counterpartyLabel = `Group ${lendingGroup.groupCode} (${lendingGroup.name})`;
        } else {
          const source = await this.sourceModel
            .findById(borrowing.fundingSourceId, null, { session })
            .exec();
          if (source) {
            counterpartyLabel = `${source.fundingSourceCode} (${source.name})`;
          }
        }

        const receiptObjectId = new Types.ObjectId();
        const borrowingReceiptCode = await generateNextFormattedCode(
          this.counterModel,
          'BORROWING_RECEIPT',
          'BRC',
          session,
        );

        const interestEffectiveFromPeriod = getNextCalendarPeriodFromDate(dto.receivedDate);
        const totalReceivedBeforePaise = borrowing.totalReceivedPrincipalPaise;
        const totalReceivedAfterPaise = totalReceivedBeforePaise + dto.receivedAmountPaise;
        const outstandingBefore = borrowing.outstandingPrincipalPaise;
        const outstandingAfter = outstandingBefore + dto.receivedAmountPaise;
        const undrawnAfter = borrowing.approvedPrincipalPaise - totalReceivedAfterPaise;
        const now = this.clock.getNow();

        const ledgerTx = await this.ledgerService.postTransaction(
          borrowing.sourceType === BorrowingSourceType.EXTERNAL
            ? {
                transactionType: LedgerTransactionType.EXTERNAL_BORROWING_RECEIPT,
                effectiveDate: dto.receivedDate,
                referenceType: LedgerReferenceType.BORROWING_RECEIPT,
                referenceId: receiptObjectId.toString(),
                idempotencyKey: `BRW_RCP_TXN:${receiptObjectId.toString()}:${idempotencyKey}`,
                termId: borrowing.termId ? borrowing.termId.toString() : null,
                actorUserId,
                entries: [
                  {
                    groupId: borrowingGroup._id.toString(),
                    termId: borrowing.termId ? borrowing.termId.toString() : null,
                    accountCode: AccountCode.CASH_BANK,
                    debitPaise: dto.receivedAmountPaise,
                    creditPaise: 0,
                  },
                  {
                    groupId: borrowingGroup._id.toString(),
                    termId: borrowing.termId ? borrowing.termId.toString() : null,
                    accountCode: AccountCode.EXTERNAL_BORROWING_LIABILITY,
                    debitPaise: 0,
                    creditPaise: dto.receivedAmountPaise,
                  },
                ],
              }
            : {
                transactionType: LedgerTransactionType.INTER_GROUP_BORROWING_TRANSFER,
                effectiveDate: dto.receivedDate,
                referenceType: LedgerReferenceType.INTER_GROUP_TRANSFER,
                referenceId: receiptObjectId.toString(),
                idempotencyKey: `BRW_IGT_TXN:${receiptObjectId.toString()}:${idempotencyKey}`,
                termId: borrowing.termId ? borrowing.termId.toString() : null,
                actorUserId,
                entries: [
                  {
                    groupId: lendingGroup!._id.toString(),
                    termId: lendingGroup?.currentTermId
                      ? lendingGroup.currentTermId.toString()
                      : null,
                    accountCode: AccountCode.INTER_GROUP_RECEIVABLE,
                    debitPaise: dto.receivedAmountPaise,
                    creditPaise: 0,
                  },
                  {
                    groupId: lendingGroup!._id.toString(),
                    termId: lendingGroup?.currentTermId
                      ? lendingGroup.currentTermId.toString()
                      : null,
                    accountCode: AccountCode.CASH_BANK,
                    debitPaise: 0,
                    creditPaise: dto.receivedAmountPaise,
                  },
                  {
                    groupId: borrowingGroup._id.toString(),
                    termId: borrowing.termId ? borrowing.termId.toString() : null,
                    accountCode: AccountCode.CASH_BANK,
                    debitPaise: dto.receivedAmountPaise,
                    creditPaise: 0,
                  },
                  {
                    groupId: borrowingGroup._id.toString(),
                    termId: borrowing.termId ? borrowing.termId.toString() : null,
                    accountCode: AccountCode.INTER_GROUP_PAYABLE,
                    debitPaise: 0,
                    creditPaise: dto.receivedAmountPaise,
                  },
                ],
              },
          session,
        );

        const borrowerVoucher = await this.receiptsService.issueBorrowingVoucherInSession(
          {
            receiptType:
              borrowing.sourceType === BorrowingSourceType.EXTERNAL
                ? ReceiptType.BORROWING_RECEIPT
                : ReceiptType.INTER_GROUP_TRANSFER_VOUCHER,
            borrowingId: borrowing._id.toString(),
            borrowingCode: borrowing.borrowingCode,
            borrowingTransactionId: receiptObjectId.toString(),
            groupId: borrowingGroup._id.toString(),
            groupCode: borrowingGroup.groupCode,
            groupName: borrowingGroup.name,
            counterpartyLabel,
            amountPaise: dto.receivedAmountPaise,
            transactionDate: dto.receivedDate,
            paymentMethod: dto.paymentMethod,
            referenceNumber: dto.referenceNumber ?? null,
            ledgerTransactionId: ledgerTx.id,
            actorUserId,
            voucherSnapshot: {
              borrowingReceiptCode,
              direction: 'BORROWER_RECEIPT',
              sourceType: borrowing.sourceType,
              interestEffectiveFromPeriod,
              totalReceivedAfterPaise,
              outstandingPrincipalAfterPaise: outstandingAfter,
            },
          },
          session,
        );

        let lendingVoucherId: Types.ObjectId | null = null;
        if (borrowing.sourceType === BorrowingSourceType.INTERNAL_GROUP && lendingGroup) {
          const lendingVoucher = await this.receiptsService.issueBorrowingVoucherInSession(
            {
              receiptType: ReceiptType.INTER_GROUP_TRANSFER_VOUCHER,
              borrowingId: borrowing._id.toString(),
              borrowingCode: borrowing.borrowingCode,
              borrowingTransactionId: receiptObjectId.toString(),
              groupId: lendingGroup._id.toString(),
              groupCode: lendingGroup.groupCode,
              groupName: lendingGroup.name,
              counterpartyLabel: `Group ${borrowingGroup.groupCode} (${borrowingGroup.name})`,
              amountPaise: dto.receivedAmountPaise,
              transactionDate: dto.receivedDate,
              paymentMethod: dto.paymentMethod,
              referenceNumber: dto.referenceNumber ?? null,
              ledgerTransactionId: ledgerTx.id,
              actorUserId,
              voucherSnapshot: {
                borrowingReceiptCode,
                direction: 'LENDER_DISBURSEMENT',
                borrowingGroupId: borrowingGroup._id.toString(),
                borrowingGroupCode: borrowingGroup.groupCode,
                interestEffectiveFromPeriod,
              },
            },
            session,
          );
          lendingVoucherId = new Types.ObjectId(lendingVoucher.id);
        }

        const [createdReceipt] = await this.receiptModel.create(
          [
            {
              _id: receiptObjectId,
              borrowingReceiptCode,
              borrowingId: borrowing._id,
              borrowingGroupId: borrowingGroup._id,
              sourceType: borrowing.sourceType,
              fundingSourceId: borrowing.fundingSourceId,
              lendingGroupId: borrowing.lendingGroupId,
              receivedAmountPaise: dto.receivedAmountPaise,
              receivedDate: dto.receivedDate,
              receivedPeriod,
              interestEffectiveFromPeriod,
              totalReceivedBeforePaise,
              totalReceivedAfterPaise,
              outstandingPrincipalBeforePaise: outstandingBefore,
              outstandingPrincipalAfterPaise: outstandingAfter,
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

        if (!createdReceipt) {
          throw new Error('Failed to create borrowing receipt.');
        }

        borrowing.totalReceivedPrincipalPaise = totalReceivedAfterPaise;
        borrowing.undrawnApprovedPrincipalPaise = undrawnAfter;
        borrowing.outstandingPrincipalPaise = outstandingAfter;
        borrowing.receiptCount += 1;
        borrowing.receiptStatus =
          undrawnAfter === 0
            ? BorrowingReceiptStatus.FULLY_RECEIVED
            : BorrowingReceiptStatus.PARTIALLY_RECEIVED;
        borrowing.repaymentStatus =
          borrowing.totalPrincipalRepaidPaise > 0
            ? BorrowingRepaymentStatus.PARTIALLY_REPAID
            : BorrowingRepaymentStatus.NOT_REPAID;
        borrowing.agreementStatus = BorrowingAgreementStatus.ACTIVE;
        borrowing.firstReceivedAt = borrowing.firstReceivedAt ?? now;
        borrowing.lastReceivedAt = now;
        borrowing.updatedBy = new Types.ObjectId(actorUserId);
        await borrowing.save({ session });

        await this.auditService.record(
          {
            action:
              borrowing.sourceType === BorrowingSourceType.EXTERNAL
                ? AuditAction.BORROWING_RECEIPT_RECORDED
                : AuditAction.INTER_GROUP_TRANSFER_RECORDED,
            entityType: AuditEntityType.BORROWING_RECEIPT,
            entityId: createdReceipt._id.toString(),
            actorUserId,
            actorRole: UserRole.ADMIN,
            groupId: borrowingGroup._id.toString(),
            beforeState: {
              totalReceivedPrincipalPaise: totalReceivedBeforePaise,
              outstandingPrincipalPaise: outstandingBefore,
            },
            afterState: {
              borrowingReceiptCode,
              receivedAmountPaise: dto.receivedAmountPaise,
              totalReceivedPrincipalPaise: totalReceivedAfterPaise,
              outstandingPrincipalPaise: outstandingAfter,
              interestEffectiveFromPeriod,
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
              responseSnapshot: { borrowingReceiptId: createdReceipt._id.toString() },
            },
          ],
          { session },
        );

        return createdReceipt;
      });

      return this.toSafeReceipt(savedReceipt);
    } catch (error: unknown) {
      if (isMongoDuplicateKeyError(error)) {
        const persisted = await this.idempotencyModel.findOne({ operationKey }).exec();
        if (persisted) {
          if (persisted.requestHash !== requestHash) {
            throw new ConflictException('Idempotency-Key conflict with different receipt payload.');
          }
          const existing = await this.receiptModel
            .findById(String(persisted.responseSnapshot.borrowingReceiptId))
            .exec();
          if (existing) {
            return this.toSafeReceipt(existing);
          }
        }
        throw new ConflictException('Duplicate borrowing receipt blocked.');
      }
      throw error;
    }
  }

  /**
   * Closes unused approved drawdown availability while preserving historical undrawn figure.
   */
  async closeDrawdown(
    id: string,
    dto: BorrowingActionReasonDto,
    actorUserId: string,
  ): Promise<BorrowingDetailsView> {
    const objectId = assertValidObjectId(id, 'borrowing ID');

    const saved = await runInTransaction(this.connection, async (session) => {
      const doc = await this.acquireBorrowingLockInSession(objectId.toString(), session);

      if (doc.drawdownClosed) {
        throw new ConflictException('Borrowing drawdown is already closed.');
      }
      if (
        doc.agreementStatus === BorrowingAgreementStatus.PENDING ||
        doc.agreementStatus === BorrowingAgreementStatus.CANCELLED ||
        doc.agreementStatus === BorrowingAgreementStatus.CLOSED
      ) {
        throw new BadRequestException(`Cannot close drawdown in ${doc.agreementStatus} status.`);
      }
      if (doc.undrawnApprovedPrincipalPaise === 0) {
        throw new BadRequestException(
          'Remaining approved drawdown is already zero (FULLY_RECEIVED).',
        );
      }

      const prevReceiptStatus = doc.receiptStatus;
      doc.drawdownClosed = true;
      doc.drawdownClosedAt = this.clock.getNow();
      doc.drawdownClosedBy = new Types.ObjectId(actorUserId);
      doc.drawdownClosureReason = dto.reason.trim();
      doc.receiptStatus = BorrowingReceiptStatus.DRAWDOWN_CLOSED;
      doc.updatedBy = new Types.ObjectId(actorUserId);

      const persisted = await doc.save({ session });

      await this.auditService.record(
        {
          action: AuditAction.BORROWING_DRAWDOWN_CLOSED,
          entityType: AuditEntityType.BORROWING,
          entityId: persisted._id.toString(),
          actorUserId,
          actorRole: UserRole.ADMIN,
          groupId: persisted.borrowingGroupId.toString(),
          reason: doc.drawdownClosureReason,
          beforeState: {
            receiptStatus: prevReceiptStatus,
            drawdownClosed: false,
            historicalUndrawnPaise: persisted.undrawnApprovedPrincipalPaise,
          },
          afterState: {
            receiptStatus: BorrowingReceiptStatus.DRAWDOWN_CLOSED,
            drawdownClosed: true,
            availableDrawdownPaise: 0,
            historicalUndrawnPaise: persisted.undrawnApprovedPrincipalPaise,
          },
        },
        session,
      );

      return persisted;
    });

    return this.buildBorrowingView(saved);
  }

  /**
   * Final closure of a borrowing agreement strictly validating zero principal,
   * zero outstanding interest, all applicable interest periods generated, and drawdown closed/full.
   */
  async close(
    id: string,
    dto: BorrowingActionReasonDto,
    actorUserId: string,
  ): Promise<BorrowingDetailsView> {
    const objectId = assertValidObjectId(id, 'borrowing ID');

    const saved = await runInTransaction(this.connection, async (session) => {
      const doc = await this.acquireBorrowingLockInSession(objectId.toString(), session);

      if (doc.agreementStatus === BorrowingAgreementStatus.CLOSED) {
        throw new ConflictException('Borrowing agreement is already closed.');
      }
      if (
        doc.agreementStatus === BorrowingAgreementStatus.PENDING ||
        doc.agreementStatus === BorrowingAgreementStatus.CANCELLED
      ) {
        throw new BadRequestException(
          `Cannot close borrowing agreement in ${doc.agreementStatus} status.`,
        );
      }

      if (doc.outstandingPrincipalPaise > 0) {
        throw new BadRequestException(
          `Borrowing cannot be closed while outstanding principal remains (₹${(doc.outstandingPrincipalPaise / 100).toFixed(2)}).`,
        );
      }

      if (doc.undrawnApprovedPrincipalPaise > 0 && !doc.drawdownClosed) {
        throw new BadRequestException(
          'Borrowing cannot be closed with open remaining drawdown. Close remaining drawdown first.',
        );
      }

      const [allReceipts, allRepayments, allDues] = await Promise.all([
        this.receiptModel.find({ borrowingId: doc._id }, null, { session }).exec(),
        this.repaymentModel.find({ borrowingId: doc._id }, null, { session }).exec(),
        this.interestDueModel.find({ borrowingId: doc._id }, null, { session }).exec(),
      ]);

      // Verify all applicable historical/current interest periods up to current IST month are generated
      const currentPeriod = this.clock.getCurrentIstYearMonth();
      if (allReceipts.length > 0) {
        const sortedReceiptDates = allReceipts.map((r) => r.receivedDate).sort();
        const firstEffectivePeriod = addCalendarMonthsToYearMonth(
          sortedReceiptDates[0]!.slice(0, 7),
          1,
        );
        if (firstEffectivePeriod <= currentPeriod) {
          const applicablePeriods = enumerateYearMonthsInclusive(
            firstEffectivePeriod,
            currentPeriod,
          );
          const generatedPeriodSet = new Set(allDues.map((d) => d.interestPeriod));
          for (const period of applicablePeriods) {
            const periodStart = `${period}-01`;
            const recBefore = allReceipts
              .filter((r) => r.receivedDate < periodStart)
              .reduce((sum, r) => sum + r.receivedAmountPaise, 0);
            const repBefore = allRepayments
              .filter((r) => r.repaymentDate < periodStart)
              .reduce((sum, r) => sum + r.repaymentAmountPaise, 0);
            if (recBefore - repBefore > 0 && !generatedPeriodSet.has(period)) {
              throw new BadRequestException(
                `Borrowing cannot be closed before applicable interest period ${period} has been generated.`,
              );
            }
          }
        }
      }

      const totalInterestOutstanding = allDues.reduce(
        (sum, d) => sum + d.interestOutstandingPaise,
        0,
      );
      if (totalInterestOutstanding > 0) {
        throw new BadRequestException(
          `Borrowing cannot be closed with unpaid interest (₹${(totalInterestOutstanding / 100).toFixed(2)} outstanding).`,
        );
      }

      const prevStatus = doc.agreementStatus;
      doc.agreementStatus = BorrowingAgreementStatus.CLOSED;
      doc.closedAt = this.clock.getNow();
      doc.closedBy = new Types.ObjectId(actorUserId);
      doc.closureReason = dto.reason.trim();
      doc.finalPrincipalBalancePaise = 0;
      doc.finalInterestBalancePaise = 0;
      doc.updatedBy = new Types.ObjectId(actorUserId);

      const persisted = await doc.save({ session });

      await this.auditService.record(
        {
          action: AuditAction.BORROWING_CLOSED,
          entityType: AuditEntityType.BORROWING,
          entityId: persisted._id.toString(),
          actorUserId,
          actorRole: UserRole.ADMIN,
          groupId: persisted.borrowingGroupId.toString(),
          reason: doc.closureReason,
          beforeState: { agreementStatus: prevStatus },
          afterState: {
            agreementStatus: BorrowingAgreementStatus.CLOSED,
            finalPrincipalBalancePaise: 0,
            finalInterestBalancePaise: 0,
          },
        },
        session,
      );

      return persisted;
    });

    return this.buildBorrowingView(saved);
  }

  async findAll(query: BorrowingQueryDto): Promise<PaginatedResult<BorrowingDetailsView>> {
    const { page, limit, skip } = normalizePagination(query.page, query.limit);
    const filter: FilterQuery<BorrowingDocument> = {};

    if (query.borrowingGroupId) {
      filter.borrowingGroupId = assertValidObjectId(query.borrowingGroupId, 'borrowingGroupId');
    }
    if (query.lendingGroupId) {
      filter.lendingGroupId = assertValidObjectId(query.lendingGroupId, 'lendingGroupId');
    }
    if (query.fundingSourceId) {
      filter.fundingSourceId = assertValidObjectId(query.fundingSourceId, 'fundingSourceId');
    }
    if (query.sourceType) filter.sourceType = query.sourceType;
    if (query.agreementStatus) filter.agreementStatus = query.agreementStatus;
    if (query.receiptStatus) filter.receiptStatus = query.receiptStatus;
    if (query.repaymentStatus) filter.repaymentStatus = query.repaymentStatus;
    if (query.search && query.search.trim().length > 0) {
      const regex = new RegExp(escapeRegex(query.search.trim()), 'i');
      filter.$or = [{ borrowingCode: regex }, { purpose: regex }];
    }

    const [docs, total] = await Promise.all([
      this.borrowingModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).exec(),
      this.borrowingModel.countDocuments(filter).exec(),
    ]);

    const items = await Promise.all(docs.map((d) => this.buildBorrowingView(d)));
    return {
      items,
      meta: buildPaginationMeta(page, limit, total),
      message: 'Borrowing agreements retrieved successfully',
    };
  }

  async findById(id: string): Promise<BorrowingDetailsView> {
    const objectId = assertValidObjectId(id, 'borrowing ID');
    const doc = await this.borrowingModel.findById(objectId).exec();
    if (!doc) {
      throw new NotFoundException('Borrowing agreement not found.');
    }
    return this.buildBorrowingView(doc);
  }

  async getReceipts(
    borrowingId: string,
    query: BorrowingReceiptQueryDto,
  ): Promise<PaginatedResult<SafeBorrowingReceipt>> {
    const borrowingObjectId = assertValidObjectId(borrowingId, 'borrowing ID');
    const exists = await this.borrowingModel.exists({ _id: borrowingObjectId }).exec();
    if (!exists) {
      throw new NotFoundException('Borrowing agreement not found.');
    }
    const { page, limit, skip } = normalizePagination(query.page, query.limit);
    const filter: FilterQuery<BorrowingReceiptDocument> = { borrowingId: borrowingObjectId };

    const [docs, total] = await Promise.all([
      this.receiptModel
        .find(filter)
        .sort({ receivedDate: 1, createdAt: 1 })
        .skip(skip)
        .limit(limit)
        .exec(),
      this.receiptModel.countDocuments(filter).exec(),
    ]);

    return {
      items: docs.map((d) => this.toSafeReceipt(d)),
      meta: buildPaginationMeta(page, limit, total),
      message: 'Borrowing receipts retrieved successfully',
    };
  }

  async getReceiptById(borrowingId: string, receiptId: string): Promise<SafeBorrowingReceipt> {
    const borrowingObjectId = assertValidObjectId(borrowingId, 'borrowing ID');
    const receiptObjectId = assertValidObjectId(receiptId, 'borrowing receipt ID');
    const doc = await this.receiptModel
      .findOne({ _id: receiptObjectId, borrowingId: borrowingObjectId })
      .exec();
    if (!doc) {
      throw new NotFoundException('Borrowing receipt not found.');
    }
    return this.toSafeReceipt(doc);
  }

  async getDrawdownSummary(borrowingId: string): Promise<BorrowingDrawdownSummaryView> {
    const borrowingObjectId = assertValidObjectId(borrowingId, 'borrowing ID');
    const [doc, receipts] = await Promise.all([
      this.borrowingModel.findById(borrowingObjectId).exec(),
      this.receiptModel
        .find({ borrowingId: borrowingObjectId })
        .sort({ receivedDate: 1, createdAt: 1 })
        .exec(),
    ]);
    if (!doc) {
      throw new NotFoundException('Borrowing agreement not found.');
    }

    return {
      borrowingId: doc._id.toString(),
      borrowingCode: doc.borrowingCode,
      approvedPrincipalPaise: doc.approvedPrincipalPaise,
      totalReceivedPrincipalPaise: doc.totalReceivedPrincipalPaise,
      historicalUndrawnPaise: doc.undrawnApprovedPrincipalPaise,
      availableDrawdownPaise: doc.drawdownClosed ? 0 : doc.undrawnApprovedPrincipalPaise,
      drawdownClosed: doc.drawdownClosed,
      receiptStatus: doc.receiptStatus,
      receiptCount: doc.receiptCount,
      receipts: receipts.map((r) => this.toSafeReceipt(r)),
    };
  }

  /**
   * Builds stable chronological financial & lifecycle statement for a borrowing agreement.
   */
  async getStatement(
    borrowingId: string,
    query: BorrowingStatementQueryDto,
  ): Promise<PaginatedResult<BorrowingStatementEntry>> {
    const objectId = assertValidObjectId(borrowingId, 'borrowing ID');
    const doc = await this.borrowingModel.findById(objectId).exec();
    if (!doc) {
      throw new NotFoundException('Borrowing agreement not found.');
    }

    const [receipts, repayments, dues, intPayments, allocations] = await Promise.all([
      this.receiptModel
        .find({ borrowingId: objectId })
        .sort({ receivedDate: 1, createdAt: 1 })
        .exec(),
      this.repaymentModel
        .find({ borrowingId: objectId })
        .sort({ repaymentDate: 1, createdAt: 1 })
        .exec(),
      this.interestDueModel
        .find({ borrowingId: objectId })
        .sort({ periodStart: 1, createdAt: 1 })
        .exec(),
      this.interestPaymentModel
        .find({ borrowingId: objectId })
        .sort({ paymentDate: 1, createdAt: 1 })
        .exec(),
      this.interestAllocationModel.find({ borrowingId: objectId }).exec(),
    ]);

    const allocsByPayment = new Map<
      string,
      Array<{ interestObligationId: string; interestPeriod: string; allocatedAmountPaise: number }>
    >();
    for (const a of allocations) {
      const pid = a.interestPaymentId.toString();
      const list = allocsByPayment.get(pid) ?? [];
      list.push({
        interestObligationId: a.interestObligationId.toString(),
        interestPeriod: a.interestPeriod,
        allocatedAmountPaise: a.allocatedAmountPaise,
      });
      allocsByPayment.set(pid, list);
    }

    interface RawEvent {
      sortDate: string;
      sortOrder: number;
      sortTime: number;
      entry: Omit<
        BorrowingStatementEntry,
        'outstandingPrincipalAfterPaise' | 'interestOutstandingAfterPaise'
      > & { principalDelta: number; interestDelta: number };
    }

    const events: RawEvent[] = [];

    events.push({
      sortDate: formatUtcDateToIstIsoDate(doc.agreedAt),
      sortOrder: 1,
      sortTime: doc.agreedAt.getTime(),
      entry: {
        eventType: 'AGREEMENT_CREATED',
        isFinancialTransaction: false,
        effectiveDate: formatUtcDateToIstIsoDate(doc.agreedAt),
        recordedAt: doc.agreedAt,
        referenceCode: doc.borrowingCode,
        description: `Borrowing agreement created (approved ceiling ₹${(doc.approvedPrincipalPaise / 100).toFixed(2)})`,
        amountPaise: doc.approvedPrincipalPaise,
        interestEffectiveFromPeriod: null,
        paymentMethod: null,
        ledgerTransactionId: null,
        voucherId: null,
        allocations: [],
        actorUserId: doc.createdBy.toString(),
        principalDelta: 0,
        interestDelta: 0,
      },
    });

    if (doc.approvedAt) {
      const appDate = doc.approvedDateIst ?? formatUtcDateToIstIsoDate(doc.approvedAt);
      events.push({
        sortDate: appDate,
        sortOrder: 2,
        sortTime: doc.approvedAt.getTime(),
        entry: {
          eventType: 'AGREEMENT_APPROVED',
          isFinancialTransaction: false,
          effectiveDate: appDate,
          recordedAt: doc.approvedAt,
          referenceCode: doc.borrowingCode,
          description: 'Borrowing agreement approved for drawdown',
          amountPaise: doc.approvedPrincipalPaise,
          interestEffectiveFromPeriod: null,
          paymentMethod: null,
          ledgerTransactionId: null,
          voucherId: null,
          allocations: [],
          actorUserId: doc.approvedBy ? doc.approvedBy.toString() : null,
          principalDelta: 0,
          interestDelta: 0,
        },
      });
    }

    for (const d of dues) {
      events.push({
        sortDate: d.periodStart,
        sortOrder: 3,
        sortTime: d.generatedAt.getTime(),
        entry: {
          eventType: 'INTEREST_ACCRUAL',
          isFinancialTransaction: true,
          effectiveDate: d.periodStart,
          recordedAt: d.generatedAt,
          referenceCode: d.interestDueCode,
          description: `Monthly interest accrued for ${d.interestPeriod} (due ${d.dueDate})`,
          amountPaise: d.interestDuePaise,
          interestEffectiveFromPeriod: d.interestPeriod,
          paymentMethod: null,
          ledgerTransactionId: d.ledgerTransactionId.toString(),
          voucherId: null,
          allocations: [],
          actorUserId: d.generatedBy.toString(),
          principalDelta: 0,
          interestDelta: d.interestDuePaise,
        },
      });
    }

    for (const r of receipts) {
      events.push({
        sortDate: r.receivedDate,
        sortOrder: 4,
        sortTime: r.recordedAt.getTime(),
        entry: {
          eventType: 'BORROWING_RECEIPT',
          isFinancialTransaction: true,
          effectiveDate: r.receivedDate,
          recordedAt: r.recordedAt,
          referenceCode: r.borrowingReceiptCode,
          description: `Actual principal receipt (interest effective from ${r.interestEffectiveFromPeriod})`,
          amountPaise: r.receivedAmountPaise,
          interestEffectiveFromPeriod: r.interestEffectiveFromPeriod,
          paymentMethod: r.paymentMethod,
          ledgerTransactionId: r.ledgerTransactionId.toString(),
          voucherId: r.voucherId.toString(),
          allocations: [],
          actorUserId: r.recordedBy.toString(),
          principalDelta: r.receivedAmountPaise,
          interestDelta: 0,
        },
      });
    }

    for (const rep of repayments) {
      events.push({
        sortDate: rep.repaymentDate,
        sortOrder: 5,
        sortTime: rep.recordedAt.getTime(),
        entry: {
          eventType: 'PRINCIPAL_REPAYMENT',
          isFinancialTransaction: true,
          effectiveDate: rep.repaymentDate,
          recordedAt: rep.recordedAt,
          referenceCode: rep.repaymentCode,
          description: `Principal repayment (interest reduction effective from ${rep.interestEffectFromPeriod})`,
          amountPaise: rep.repaymentAmountPaise,
          interestEffectiveFromPeriod: rep.interestEffectFromPeriod,
          paymentMethod: rep.paymentMethod,
          ledgerTransactionId: rep.ledgerTransactionId.toString(),
          voucherId: rep.voucherId.toString(),
          allocations: [],
          actorUserId: rep.recordedBy.toString(),
          principalDelta: -rep.repaymentAmountPaise,
          interestDelta: 0,
        },
      });
    }

    for (const ip of intPayments) {
      events.push({
        sortDate: ip.paymentDate,
        sortOrder: 6,
        sortTime: ip.recordedAt.getTime(),
        entry: {
          eventType: 'INTEREST_PAYMENT',
          isFinancialTransaction: true,
          effectiveDate: ip.paymentDate,
          recordedAt: ip.recordedAt,
          referenceCode: ip.interestPaymentCode,
          description: 'Borrowing interest payment recorded with manual allocations',
          amountPaise: ip.paidAmountPaise,
          interestEffectiveFromPeriod: null,
          paymentMethod: ip.paymentMethod,
          ledgerTransactionId: ip.ledgerTransactionId.toString(),
          voucherId: ip.voucherId.toString(),
          allocations: allocsByPayment.get(ip._id.toString()) ?? [],
          actorUserId: ip.recordedBy.toString(),
          principalDelta: 0,
          interestDelta: -ip.paidAmountPaise,
        },
      });
    }

    if (doc.drawdownClosedAt) {
      const dDate = formatUtcDateToIstIsoDate(doc.drawdownClosedAt);
      events.push({
        sortDate: dDate,
        sortOrder: 7,
        sortTime: doc.drawdownClosedAt.getTime(),
        entry: {
          eventType: 'DRAWDOWN_CLOSED',
          isFinancialTransaction: false,
          effectiveDate: dDate,
          recordedAt: doc.drawdownClosedAt,
          referenceCode: doc.borrowingCode,
          description: `Remaining drawdown closed (${doc.drawdownClosureReason ?? ''})`,
          amountPaise: doc.undrawnApprovedPrincipalPaise,
          interestEffectiveFromPeriod: null,
          paymentMethod: null,
          ledgerTransactionId: null,
          voucherId: null,
          allocations: [],
          actorUserId: doc.drawdownClosedBy ? doc.drawdownClosedBy.toString() : null,
          principalDelta: 0,
          interestDelta: 0,
        },
      });
    }

    if (doc.cancelledAt) {
      const cDate = formatUtcDateToIstIsoDate(doc.cancelledAt);
      events.push({
        sortDate: cDate,
        sortOrder: 8,
        sortTime: doc.cancelledAt.getTime(),
        entry: {
          eventType: 'AGREEMENT_CANCELLED',
          isFinancialTransaction: false,
          effectiveDate: cDate,
          recordedAt: doc.cancelledAt,
          referenceCode: doc.borrowingCode,
          description: `Agreement cancelled (${doc.cancellationReason ?? ''})`,
          amountPaise: 0,
          interestEffectiveFromPeriod: null,
          paymentMethod: null,
          ledgerTransactionId: null,
          voucherId: null,
          allocations: [],
          actorUserId: doc.cancelledBy ? doc.cancelledBy.toString() : null,
          principalDelta: 0,
          interestDelta: 0,
        },
      });
    }

    if (doc.closedAt) {
      const clDate = formatUtcDateToIstIsoDate(doc.closedAt);
      events.push({
        sortDate: clDate,
        sortOrder: 9,
        sortTime: doc.closedAt.getTime(),
        entry: {
          eventType: 'AGREEMENT_CLOSED',
          isFinancialTransaction: false,
          effectiveDate: clDate,
          recordedAt: doc.closedAt,
          referenceCode: doc.borrowingCode,
          description: `Borrowing agreement closed (${doc.closureReason ?? ''})`,
          amountPaise: 0,
          interestEffectiveFromPeriod: null,
          paymentMethod: null,
          ledgerTransactionId: null,
          voucherId: null,
          allocations: [],
          actorUserId: doc.closedBy ? doc.closedBy.toString() : null,
          principalDelta: 0,
          interestDelta: 0,
        },
      });
    }

    events.sort((a, b) => {
      if (a.sortDate !== b.sortDate) return a.sortDate.localeCompare(b.sortDate);
      if (a.sortTime !== b.sortTime) return a.sortTime - b.sortTime;
      return a.sortOrder - b.sortOrder;
    });

    let runningPrincipal = 0;
    let runningInterest = 0;
    const timeline: BorrowingStatementEntry[] = events.map((ev) => {
      runningPrincipal += ev.entry.principalDelta;
      runningInterest += ev.entry.interestDelta;
      return {
        eventType: ev.entry.eventType,
        isFinancialTransaction: ev.entry.isFinancialTransaction,
        effectiveDate: ev.entry.effectiveDate,
        recordedAt: ev.entry.recordedAt,
        referenceCode: ev.entry.referenceCode,
        description: ev.entry.description,
        amountPaise: ev.entry.amountPaise,
        interestEffectiveFromPeriod: ev.entry.interestEffectiveFromPeriod,
        outstandingPrincipalAfterPaise: runningPrincipal,
        interestOutstandingAfterPaise: runningInterest,
        paymentMethod: ev.entry.paymentMethod,
        ledgerTransactionId: ev.entry.ledgerTransactionId,
        voucherId: ev.entry.voucherId,
        allocations: ev.entry.allocations,
        actorUserId: ev.entry.actorUserId,
      };
    });

    const filtered = timeline.filter((row) => {
      if (query.fromDate && row.effectiveDate < query.fromDate) return false;
      if (query.toDate && row.effectiveDate > query.toDate) return false;
      if (query.eventType && row.eventType !== query.eventType) return false;
      return true;
    });

    const { page, limit, skip } = normalizePagination(query.page, query.limit);
    const paged = filtered.slice(skip, skip + limit);
    return {
      items: paged,
      meta: buildPaginationMeta(page, limit, filtered.length),
      message: 'Borrowing statement retrieved successfully',
    };
  }

  /**
   * Authoritative Group Borrowing Summary combining agreement liabilities, receivables, and live cash.
   */
  async getGroupBorrowingSummary(groupId: string): Promise<GroupBorrowingSummaryView> {
    const groupObjectId = assertValidObjectId(groupId, 'group ID');
    const balance = await this.ledgerService.getGroupFundBalance(groupId);

    const [borrowingDocs, lendingDocs, interestDues] = await Promise.all([
      this.borrowingModel.find({ borrowingGroupId: groupObjectId }).exec(),
      this.borrowingModel.find({ lendingGroupId: groupObjectId }).exec(),
      this.interestDueModel.find({ borrowingGroupId: groupObjectId }).exec(),
    ]);

    const todayIst = this.clock.getTodayIstIsoDate();
    const nonCancelledBorrowings = borrowingDocs.filter(
      (b) => b.agreementStatus !== BorrowingAgreementStatus.CANCELLED,
    );

    const totalApprovedBorrowingPaise = nonCancelledBorrowings.reduce(
      (sum, b) => sum + b.approvedPrincipalPaise,
      0,
    );
    const totalActualExternalBorrowingReceivedPaise = nonCancelledBorrowings
      .filter((b) => b.sourceType === BorrowingSourceType.EXTERNAL)
      .reduce((sum, b) => sum + b.totalReceivedPrincipalPaise, 0);
    const totalActualInterGroupBorrowingReceivedPaise = nonCancelledBorrowings
      .filter((b) => b.sourceType === BorrowingSourceType.INTERNAL_GROUP)
      .reduce((sum, b) => sum + b.totalReceivedPrincipalPaise, 0);
    const remainingApprovedDrawdownPaise = nonCancelledBorrowings.reduce(
      (sum, b) => sum + (b.drawdownClosed ? 0 : b.undrawnApprovedPrincipalPaise),
      0,
    );
    const totalPrincipalRepaidPaise = nonCancelledBorrowings.reduce(
      (sum, b) => sum + b.totalPrincipalRepaidPaise,
      0,
    );
    const outstandingExternalPrincipalPaise = nonCancelledBorrowings
      .filter((b) => b.sourceType === BorrowingSourceType.EXTERNAL)
      .reduce((sum, b) => sum + b.outstandingPrincipalPaise, 0);
    const outstandingInterGroupPrincipalPayablePaise = nonCancelledBorrowings
      .filter((b) => b.sourceType === BorrowingSourceType.INTERNAL_GROUP)
      .reduce((sum, b) => sum + b.outstandingPrincipalPaise, 0);

    const interGroupPrincipalReceivablePaise = lendingDocs
      .filter((b) => b.agreementStatus !== BorrowingAgreementStatus.CANCELLED)
      .reduce((sum, b) => sum + b.outstandingPrincipalPaise, 0);

    const totalInterestAccruedPaise = interestDues.reduce((sum, d) => sum + d.interestDuePaise, 0);
    const totalInterestPaidPaise = interestDues.reduce((sum, d) => sum + d.interestPaidPaise, 0);
    const outstandingInterestPayablePaise = interestDues.reduce(
      (sum, d) => sum + d.interestOutstandingPaise,
      0,
    );
    const overdueInterestPaise = interestDues
      .filter((d) => d.interestOutstandingPaise > 0 && todayIst > d.dueDate)
      .reduce((sum, d) => sum + d.interestOutstandingPaise, 0);

    const lendingDues = await this.interestDueModel.find({ lendingGroupId: groupObjectId }).exec();
    const interGroupInterestReceivablePaise = lendingDues.reduce(
      (sum, d) => sum + d.interestOutstandingPaise,
      0,
    );

    const activeBorrowingCount = nonCancelledBorrowings.filter(
      (b) => b.agreementStatus !== BorrowingAgreementStatus.CLOSED,
    ).length;
    const closedBorrowingCount = nonCancelledBorrowings.filter(
      (b) => b.agreementStatus === BorrowingAgreementStatus.CLOSED,
    ).length;

    return {
      groupId: balance.groupId,
      groupCode: balance.groupCode,
      groupName: balance.groupName,
      totalApprovedBorrowingPaise,
      totalActualExternalBorrowingReceivedPaise,
      totalActualInterGroupBorrowingReceivedPaise,
      remainingApprovedDrawdownPaise,
      totalPrincipalRepaidPaise,
      outstandingExternalPrincipalPaise,
      outstandingInterGroupPrincipalPayablePaise,
      interGroupPrincipalReceivablePaise,
      totalInterestAccruedPaise,
      totalInterestPaidPaise,
      outstandingInterestPayablePaise,
      overdueInterestPaise,
      interGroupInterestReceivablePaise,
      actualGroupCashPaise: balance.actualCashBalancePaise,
      reservedFundsPaise: balance.reservedFundsPaise,
      availableFundsPaise: balance.availableFundsPaise,
      activeBorrowingCount,
      closedBorrowingCount,
    };
  }

  async buildBorrowingView(doc: BorrowingDocument): Promise<BorrowingDetailsView> {
    const [source, borrowingGroup, lendingGroup, receipts, repayments, interestDues] =
      await Promise.all([
        doc.fundingSourceId ? this.sourceModel.findById(doc.fundingSourceId).exec() : null,
        this.groupModel.findById(doc.borrowingGroupId).exec(),
        doc.lendingGroupId ? this.groupModel.findById(doc.lendingGroupId).exec() : null,
        this.receiptModel.find({ borrowingId: doc._id }).exec(),
        this.repaymentModel.find({ borrowingId: doc._id }).exec(),
        this.interestDueModel.find({ borrowingId: doc._id }).exec(),
      ]);

    const currentPeriod = this.clock.getCurrentIstYearMonth();
    const todayIst = this.clock.getTodayIstIsoDate();
    const currentDates = resolveInterestPeriodDates(currentPeriod, doc.interestDueDay);

    const recBefore = receipts
      .filter((r) => r.receivedDate < currentDates.periodStart)
      .reduce((sum, r) => sum + r.receivedAmountPaise, 0);
    const repBefore = repayments
      .filter((r) => r.repaymentDate < currentDates.periodStart)
      .reduce((sum, r) => sum + r.repaymentAmountPaise, 0);
    const currentMonthOpeningPrincipalPaise = Math.max(0, recBefore - repBefore);

    const existingCurrentDue = interestDues.find((d) => d.interestPeriod === currentPeriod);
    const currentMonthInterestDuePaise = existingCurrentDue
      ? existingCurrentDue.interestDuePaise
      : currentMonthOpeningPrincipalPaise > 0
        ? calculatePeriodBorrowingInterest({
            openingPrincipalPaise: currentMonthOpeningPrincipalPaise,
            interestType: doc.interestType,
            monthlyInterestRateBps: doc.monthlyInterestRateBps,
            originalMonthlyInterestPaise: doc.originalMonthlyInterestPaise,
            fixedInterestReferencePrincipalPaise: doc.fixedInterestReferencePrincipalPaise,
          }).interestDuePaise
        : 0;

    const totalInterestAccruedPaise = interestDues.reduce((sum, d) => sum + d.interestDuePaise, 0);
    const totalInterestPaidPaise = interestDues.reduce((sum, d) => sum + d.interestPaidPaise, 0);
    const totalInterestOutstandingPaise = interestDues.reduce(
      (sum, d) => sum + d.interestOutstandingPaise,
      0,
    );
    const totalOverdueInterestPaise = interestDues
      .filter(
        (d) =>
          d.interestOutstandingPaise > 0 &&
          d.status !== InterestPaymentStatus.PAID &&
          todayIst > d.dueDate,
      )
      .reduce((sum, d) => sum + d.interestOutstandingPaise, 0);

    return {
      id: doc._id.toString(),
      borrowingCode: doc.borrowingCode,
      borrowingGroupId: doc.borrowingGroupId.toString(),
      termId: doc.termId ? doc.termId.toString() : null,
      sourceType: doc.sourceType,
      fundingSourceId: doc.fundingSourceId ? doc.fundingSourceId.toString() : null,
      lendingGroupId: doc.lendingGroupId ? doc.lendingGroupId.toString() : null,
      approvedPrincipalPaise: doc.approvedPrincipalPaise,
      totalReceivedPrincipalPaise: doc.totalReceivedPrincipalPaise,
      undrawnApprovedPrincipalPaise: doc.undrawnApprovedPrincipalPaise,
      availableDrawdownPaise: doc.drawdownClosed ? 0 : doc.undrawnApprovedPrincipalPaise,
      totalPrincipalRepaidPaise: doc.totalPrincipalRepaidPaise,
      outstandingPrincipalPaise: doc.outstandingPrincipalPaise,
      interestType: doc.interestType,
      interestCalculationMethod: doc.interestCalculationMethod,
      monthlyInterestRateBps: doc.monthlyInterestRateBps ?? null,
      originalMonthlyInterestPaise: doc.originalMonthlyInterestPaise ?? null,
      fixedInterestReferencePrincipalPaise: doc.fixedInterestReferencePrincipalPaise ?? null,
      firstMonthInterestPolicy: doc.firstMonthInterestPolicy,
      interestPeriodType: doc.interestPeriodType,
      interestDueDay: doc.interestDueDay,
      interestDueDateConvention: doc.interestDueDateConvention,
      interestRoundingPolicy: doc.interestRoundingPolicy,
      principalRepaymentEffect: doc.principalRepaymentEffect,
      purpose: doc.purpose ?? null,
      relatedPayoutRequestIds: (doc.relatedPayoutRequestIds ?? []).map((oid) => oid.toString()),
      receiptStatus: doc.receiptStatus,
      repaymentStatus: doc.repaymentStatus,
      agreementStatus: doc.agreementStatus,
      drawdownClosed: doc.drawdownClosed,
      drawdownClosedAt: doc.drawdownClosedAt ?? null,
      drawdownClosureReason: doc.drawdownClosureReason ?? null,
      receiptCount: doc.receiptCount,
      repaymentCount: doc.repaymentCount,
      interestPaymentCount: doc.interestPaymentCount,
      currentMonthOpeningPrincipalPaise,
      currentMonthInterestDuePaise,
      currentMonthInterestDueDate: currentDates.dueDate,
      totalInterestAccruedPaise,
      totalInterestPaidPaise,
      totalInterestOutstandingPaise,
      totalOverdueInterestPaise,
      fundingSourceSummary: source
        ? {
            id: source._id.toString(),
            fundingSourceCode: source.fundingSourceCode,
            name: source.name,
            sourceType: source.sourceType,
            status: source.status,
          }
        : null,
      borrowingGroupSummary: borrowingGroup
        ? {
            id: borrowingGroup._id.toString(),
            groupCode: borrowingGroup.groupCode,
            name: borrowingGroup.name,
          }
        : null,
      lendingGroupSummary: lendingGroup
        ? {
            id: lendingGroup._id.toString(),
            groupCode: lendingGroup.groupCode,
            name: lendingGroup.name,
          }
        : null,
      agreedAt: doc.agreedAt,
      approvedAt: doc.approvedAt ?? null,
      firstReceivedAt: doc.firstReceivedAt ?? null,
      lastReceivedAt: doc.lastReceivedAt ?? null,
      cancelledAt: doc.cancelledAt ?? null,
      cancellationReason: doc.cancellationReason ?? null,
      closedAt: doc.closedAt ?? null,
      closureReason: doc.closureReason ?? null,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
    };
  }

  toSafeReceipt(doc: BorrowingReceiptDocument): SafeBorrowingReceipt {
    return {
      id: doc._id.toString(),
      borrowingReceiptCode: doc.borrowingReceiptCode,
      borrowingId: doc.borrowingId.toString(),
      borrowingGroupId: doc.borrowingGroupId.toString(),
      sourceType: doc.sourceType,
      fundingSourceId: doc.fundingSourceId ? doc.fundingSourceId.toString() : null,
      lendingGroupId: doc.lendingGroupId ? doc.lendingGroupId.toString() : null,
      receivedAmountPaise: doc.receivedAmountPaise,
      receivedDate: doc.receivedDate,
      receivedPeriod: doc.receivedPeriod,
      interestEffectiveFromPeriod: doc.interestEffectiveFromPeriod,
      totalReceivedBeforePaise: doc.totalReceivedBeforePaise,
      totalReceivedAfterPaise: doc.totalReceivedAfterPaise,
      outstandingPrincipalBeforePaise: doc.outstandingPrincipalBeforePaise,
      outstandingPrincipalAfterPaise: doc.outstandingPrincipalAfterPaise,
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

  /**
   * Status-aware editing of a borrowing agreement with full before/after audit trail.
   * Historical financial terms (principal, rate) cannot be modified once money has been drawn.
   */
  async update(
    id: string,
    dto: UpdateBorrowingDto,
    actorUserId: string,
  ): Promise<BorrowingDetailsView> {
    const objectId = assertValidObjectId(id, 'borrowing ID');
    const reason = dto.editReason.trim();
    if (reason.length < 3) {
      throw new BadRequestException('A valid edit reason (min 3 characters) is required.');
    }

    await runInTransaction(this.connection, async (session) => {
      const doc = await this.borrowingModel.findById(objectId, null, { session }).exec();
      if (!doc) {
        throw new NotFoundException('Borrowing agreement not found.');
      }

      if (
        doc.agreementStatus === BorrowingAgreementStatus.CLOSED ||
        doc.agreementStatus === BorrowingAgreementStatus.CANCELLED
      ) {
        throw new BadRequestException(
          `Cannot edit borrowing agreement in ${doc.agreementStatus} status.`,
        );
      }

      const hasDrawdown = doc.totalReceivedPrincipalPaise > 0;
      const beforeState = {
        approvedPrincipalPaise: doc.approvedPrincipalPaise,
        monthlyInterestRateBps: doc.monthlyInterestRateBps,
        originalMonthlyInterestPaise: doc.originalMonthlyInterestPaise,
        interestDueDay: doc.interestDueDay,
        purpose: doc.purpose,
        agreementStatus: doc.agreementStatus,
      };

      const changingFinancialTerms =
        dto.approvedPrincipalPaise !== undefined ||
        dto.monthlyInterestRateBps !== undefined ||
        dto.originalMonthlyInterestPaise !== undefined;

      if (hasDrawdown && changingFinancialTerms) {
        throw new BadRequestException(
          'Principal and interest rate cannot be modified after cash has already been drawn. You may only update purpose or due day.',
        );
      }

      if (!hasDrawdown && dto.approvedPrincipalPaise !== undefined) {
        assertSafePositivePaise(dto.approvedPrincipalPaise, 'approvedPrincipalPaise');
        doc.approvedPrincipalPaise = dto.approvedPrincipalPaise;
        doc.undrawnApprovedPrincipalPaise = dto.approvedPrincipalPaise;
        if (doc.interestType === BorrowingInterestType.FIXED_AMOUNT) {
          doc.fixedInterestReferencePrincipalPaise = dto.approvedPrincipalPaise;
        }
      }

      if (!hasDrawdown && dto.monthlyInterestRateBps !== undefined) {
        if (doc.interestType !== BorrowingInterestType.PERCENTAGE) {
          throw new BadRequestException(
            'monthlyInterestRateBps can only be updated for PERCENTAGE agreements.',
          );
        }
        this.validateInterestConfig(
          BorrowingInterestType.PERCENTAGE,
          dto.monthlyInterestRateBps,
          undefined,
        );
        doc.monthlyInterestRateBps = dto.monthlyInterestRateBps;
      }

      if (!hasDrawdown && dto.originalMonthlyInterestPaise !== undefined) {
        if (doc.interestType !== BorrowingInterestType.FIXED_AMOUNT) {
          throw new BadRequestException(
            'originalMonthlyInterestPaise can only be updated for FIXED_AMOUNT agreements.',
          );
        }
        this.validateInterestConfig(
          BorrowingInterestType.FIXED_AMOUNT,
          undefined,
          dto.originalMonthlyInterestPaise,
        );
        doc.originalMonthlyInterestPaise = dto.originalMonthlyInterestPaise;
      }

      if (dto.interestDueDay !== undefined) {
        doc.interestDueDay = dto.interestDueDay;
      }

      if (dto.purpose !== undefined) {
        doc.purpose = dto.purpose.trim() || null;
      }

      doc.updatedBy = new Types.ObjectId(actorUserId);
      doc.borrowingLockVersion += 1;
      await doc.save({ session });

      await this.auditService.record(
        {
          action: AuditAction.BORROWING_UPDATED,
          entityType: AuditEntityType.BORROWING,
          entityId: doc._id.toString(),
          actorUserId,
          actorRole: UserRole.ADMIN,
          groupId: doc.borrowingGroupId.toString(),
          beforeState,
          afterState: {
            approvedPrincipalPaise: doc.approvedPrincipalPaise,
            monthlyInterestRateBps: doc.monthlyInterestRateBps,
            originalMonthlyInterestPaise: doc.originalMonthlyInterestPaise,
            interestDueDay: doc.interestDueDay,
            purpose: doc.purpose,
            agreementStatus: doc.agreementStatus,
            editReason: reason,
          },
        },
        session,
      );
    });

    return this.findById(id);
  }

  private validateInterestConfig(
    interestType: BorrowingInterestType,
    monthlyInterestRateBps?: number,
    originalMonthlyInterestPaise?: number,
  ): void {
    if (interestType === BorrowingInterestType.PERCENTAGE) {
      if (monthlyInterestRateBps === undefined || monthlyInterestRateBps === null) {
        throw new BadRequestException(
          'monthlyInterestRateBps is required when interestType is PERCENTAGE.',
        );
      }
      if (
        !Number.isSafeInteger(monthlyInterestRateBps) ||
        monthlyInterestRateBps < 100 ||
        monthlyInterestRateBps > 10000
      ) {
        throw new BadRequestException(
          'Monthly interest rate must be between 1% (100 bps) and 100% (10000 bps).',
        );
      }
      if (originalMonthlyInterestPaise !== undefined && originalMonthlyInterestPaise !== null) {
        throw new BadRequestException(
          'originalMonthlyInterestPaise must not be provided when interestType is PERCENTAGE.',
        );
      }
    } else {
      if (originalMonthlyInterestPaise === undefined || originalMonthlyInterestPaise === null) {
        throw new BadRequestException(
          'originalMonthlyInterestPaise is required when interestType is FIXED_AMOUNT.',
        );
      }
      if (!Number.isSafeInteger(originalMonthlyInterestPaise) || originalMonthlyInterestPaise < 0) {
        throw new BadRequestException(
          'originalMonthlyInterestPaise must be a non-negative integer.',
        );
      }
      if (monthlyInterestRateBps !== undefined && monthlyInterestRateBps !== null) {
        throw new BadRequestException(
          'monthlyInterestRateBps must not be provided when interestType is FIXED_AMOUNT.',
        );
      }
    }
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
