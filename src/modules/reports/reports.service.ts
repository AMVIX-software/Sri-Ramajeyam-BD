import { Injectable, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { FilterQuery, Model } from 'mongoose';
import { BusinessClockService } from '@/common/services/business-clock.service';
import { getLastDayOfYearMonth } from '@/common/utils/date.util';
import { assertValidObjectId } from '@/common/utils/mongo-error.util';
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
  BorrowingAgreementStatus,
  BorrowingSourceType,
} from '@/modules/borrowings/enums/borrowing.enum';
import {
  BorrowingReceipt,
  BorrowingReceiptDocument,
} from '@/modules/borrowings/schemas/borrowing-receipt.schema';
import { Borrowing, BorrowingDocument } from '@/modules/borrowings/schemas/borrowing.schema';
import {
  FundingSource,
  FundingSourceDocument,
} from '@/modules/funding-sources/schemas/funding-source.schema';
import { Group, GroupDocument } from '@/modules/groups/schemas/group.schema';
import { AccountCode, LedgerTransactionType } from '@/modules/ledger/enums/ledger.enum';
import { LedgerService } from '@/modules/ledger/ledger.service';
import {
  FinancialLedger,
  FinancialLedgerDocument,
} from '@/modules/ledger/schemas/financial-ledger.schema';
import { Receipt, ReceiptDocument } from '@/modules/receipts/schemas/receipt.schema';
import { BorrowingReportQueryDto } from '@/modules/reports/dto/report-query.dto';

export interface ReconciliationCheckResult {
  isHealthy: boolean;
  checkedAtIst: string;
  agreementDiscrepancies: Array<{ borrowingCode: string; issue: string }>;
  interestDiscrepancies: Array<{ reference: string; issue: string }>;
  ledgerDiscrepancies: Array<{ transactionCode: string; issue: string }>;
  interGroupEliminationDiscrepancies: Array<{ accountPair: string; differencePaise: number }>;
  voucherDiscrepancies: Array<{ code: string; issue: string }>;
}

@Injectable()
export class ReportsService {
  private readonly clock: BusinessClockService;

  constructor(
    @InjectModel(Borrowing.name) private readonly borrowingModel: Model<BorrowingDocument>,
    @InjectModel(BorrowingReceipt.name)
    private readonly receiptModel: Model<BorrowingReceiptDocument>,
    @InjectModel(BorrowingInterestDue.name)
    private readonly interestDueModel: Model<BorrowingInterestDueDocument>,
    @InjectModel(InterestPayment.name)
    private readonly interestPaymentModel: Model<InterestPaymentDocument>,
    @InjectModel(InterestPaymentAllocation.name)
    private readonly allocationModel: Model<InterestPaymentAllocationDocument>,
    @InjectModel(PrincipalRepayment.name)
    private readonly repaymentModel: Model<PrincipalRepaymentDocument>,
    @InjectModel(FundingSource.name)
    private readonly sourceModel: Model<FundingSourceDocument>,
    @InjectModel(Group.name) private readonly groupModel: Model<GroupDocument>,
    @InjectModel(FinancialLedger.name)
    private readonly ledgerModel: Model<FinancialLedgerDocument>,
    @InjectModel(Receipt.name) private readonly voucherModel: Model<ReceiptDocument>,
    private readonly ledgerService: LedgerService,
    @Optional() clock?: BusinessClockService,
  ) {
    this.clock = clock ?? new BusinessClockService();
  }

  async getBorrowingsReport(query: BorrowingReportQueryDto): Promise<Record<string, unknown>> {
    const filter = this.buildBorrowingFilter(query);
    const docs = await this.borrowingModel.find(filter).sort({ createdAt: -1 }).exec();
    const sources = await this.sourceModel.find({}).exec();
    const groups = await this.groupModel.find({}).exec();
    const sourceMap = new Map(sources.map((s) => [s._id.toString(), s]));
    const groupMap = new Map(groups.map((g) => [g._id.toString(), g]));

    const nonCancelled = docs.filter(
      (b) => b.agreementStatus !== BorrowingAgreementStatus.CANCELLED,
    );

    return {
      totals: {
        agreementCount: docs.length,
        activeCount: docs.filter((d) => d.agreementStatus === BorrowingAgreementStatus.ACTIVE)
          .length,
        closedCount: docs.filter((d) => d.agreementStatus === BorrowingAgreementStatus.CLOSED)
          .length,
        totalApprovedPrincipalPaise: nonCancelled.reduce((s, d) => s + d.approvedPrincipalPaise, 0),
        totalReceivedPrincipalPaise: nonCancelled.reduce(
          (s, d) => s + d.totalReceivedPrincipalPaise,
          0,
        ),
        totalPrincipalRepaidPaise: nonCancelled.reduce(
          (s, d) => s + d.totalPrincipalRepaidPaise,
          0,
        ),
        totalOutstandingPrincipalPaise: nonCancelled.reduce(
          (s, d) => s + d.outstandingPrincipalPaise,
          0,
        ),
        totalRemainingAvailableDrawdownPaise: nonCancelled.reduce(
          (s, d) => s + (d.drawdownClosed ? 0 : d.undrawnApprovedPrincipalPaise),
          0,
        ),
      },
      items: docs.map((d) => ({
        id: d._id.toString(),
        borrowingCode: d.borrowingCode,
        sourceType: d.sourceType,
        borrowingGroup: groupMap.get(d.borrowingGroupId.toString())?.name ?? null,
        fundingSource: d.fundingSourceId
          ? (sourceMap.get(d.fundingSourceId.toString())?.name ?? null)
          : null,
        lendingGroup: d.lendingGroupId
          ? (groupMap.get(d.lendingGroupId.toString())?.name ?? null)
          : null,
        approvedPrincipalPaise: d.approvedPrincipalPaise,
        totalReceivedPrincipalPaise: d.totalReceivedPrincipalPaise,
        totalPrincipalRepaidPaise: d.totalPrincipalRepaidPaise,
        outstandingPrincipalPaise: d.outstandingPrincipalPaise,
        availableDrawdownPaise: d.drawdownClosed ? 0 : d.undrawnApprovedPrincipalPaise,
        interestType: d.interestType,
        agreementStatus: d.agreementStatus,
        receiptStatus: d.receiptStatus,
        repaymentStatus: d.repaymentStatus,
      })),
    };
  }

  async getMonthlyBorrowingsReport(
    query: BorrowingReportQueryDto,
  ): Promise<Record<string, unknown>> {
    const month = query.month ?? this.clock.getCurrentIstYearMonth();
    const monthStart = `${month}-01`;
    const monthEnd = getLastDayOfYearMonth(month);

    const borrowingFilter = this.buildBorrowingFilter(query);
    const borrowings = await this.borrowingModel.find(borrowingFilter).exec();
    const borrowingIds = borrowings.map((b) => b._id);

    const [allReceipts, allRepayments, allDues, allIntPayments, sources] = await Promise.all([
      this.receiptModel.find({ borrowingId: { $in: borrowingIds } }).exec(),
      this.repaymentModel.find({ borrowingId: { $in: borrowingIds } }).exec(),
      this.interestDueModel.find({ borrowingId: { $in: borrowingIds } }).exec(),
      this.interestPaymentModel.find({ borrowingId: { $in: borrowingIds } }).exec(),
      this.sourceModel.find({}).exec(),
    ]);
    const sourceMap = new Map(sources.map((s) => [s._id.toString(), s]));
    const todayIst = this.clock.getTodayIstIsoDate();

    let openingPrincipalPaise = 0;
    let newExternalBorrowingReceiptsPaise = 0;
    let newInterGroupBorrowingReceiptsPaise = 0;
    let totalPrincipalRepaidInMonthPaise = 0;
    let remainingApprovedAvailabilityPaise = 0;

    const bySource = new Map<
      string,
      {
        label: string;
        sourceType: string;
        receiptsInMonthPaise: number;
        repaymentsInMonthPaise: number;
        closingPrincipalPaise: number;
      }
    >();

    for (const b of borrowings) {
      if (b.agreementStatus === BorrowingAgreementStatus.CANCELLED) continue;
      remainingApprovedAvailabilityPaise += b.drawdownClosed ? 0 : b.undrawnApprovedPrincipalPaise;

      const bRec = allReceipts.filter((r) => r.borrowingId.equals(b._id));
      const bRep = allRepayments.filter((r) => r.borrowingId.equals(b._id));

      const recBefore = bRec
        .filter((r) => r.receivedDate < monthStart)
        .reduce((s, r) => s + r.receivedAmountPaise, 0);
      const repBefore = bRep
        .filter((r) => r.repaymentDate < monthStart)
        .reduce((s, r) => s + r.repaymentAmountPaise, 0);
      const openP = recBefore - repBefore;

      const recInMonth = bRec
        .filter((r) => r.receivedDate >= monthStart && r.receivedDate <= monthEnd)
        .reduce((s, r) => s + r.receivedAmountPaise, 0);
      const repInMonth = bRep
        .filter((r) => r.repaymentDate >= monthStart && r.repaymentDate <= monthEnd)
        .reduce((s, r) => s + r.repaymentAmountPaise, 0);
      const closeP = openP + recInMonth - repInMonth;

      openingPrincipalPaise += openP;
      if (b.sourceType === BorrowingSourceType.EXTERNAL) {
        newExternalBorrowingReceiptsPaise += recInMonth;
      } else {
        newInterGroupBorrowingReceiptsPaise += recInMonth;
      }
      totalPrincipalRepaidInMonthPaise += repInMonth;

      const key = b.fundingSourceId
        ? `SRC:${b.fundingSourceId.toString()}`
        : `GRP:${b.lendingGroupId?.toString() ?? 'UNKNOWN'}`;
      const label = b.fundingSourceId
        ? (sourceMap.get(b.fundingSourceId.toString())?.name ?? 'External Source')
        : 'Inter-Group Funding';
      const prev = bySource.get(key) ?? {
        label,
        sourceType: b.sourceType,
        receiptsInMonthPaise: 0,
        repaymentsInMonthPaise: 0,
        closingPrincipalPaise: 0,
      };
      prev.receiptsInMonthPaise += recInMonth;
      prev.repaymentsInMonthPaise += repInMonth;
      prev.closingPrincipalPaise += closeP;
      bySource.set(key, prev);
    }

    const closingPrincipalPaise =
      openingPrincipalPaise +
      newExternalBorrowingReceiptsPaise +
      newInterGroupBorrowingReceiptsPaise -
      totalPrincipalRepaidInMonthPaise;

    // Interest figures for the requested month
    const duesAccruedInMonth = allDues.filter((d) => d.interestPeriod === month);
    const interestAccruedInMonthPaise = duesAccruedInMonth.reduce(
      (s, d) => s + d.interestDuePaise,
      0,
    );
    const interestPaidInMonthPaise = allIntPayments
      .filter((p) => p.paymentDate >= monthStart && p.paymentDate <= monthEnd)
      .reduce((s, p) => s + p.paidAmountPaise, 0);
    const overdueInterestAsOfTodayPaise = allDues
      .filter((d) => d.interestOutstandingPaise > 0 && todayIst > d.dueDate)
      .reduce((s, d) => s + d.interestOutstandingPaise, 0);

    // Internal lending flows from the queried group's perspective (when groupId is given)
    let internalLendingInMonthPaise = 0;
    let internalPrincipalReceivedInMonthPaise = 0;
    let internalInterestReceivedInMonthPaise = 0;
    if (query.groupId) {
      const gObjId = assertValidObjectId(query.groupId, 'groupId');
      const [lendReceipts, lendRepays, lendIntPays] = await Promise.all([
        this.receiptModel
          .find({
            lendingGroupId: gObjId,
            receivedDate: { $gte: monthStart, $lte: monthEnd },
          })
          .exec(),
        this.repaymentModel
          .find({
            lendingGroupId: gObjId,
            repaymentDate: { $gte: monthStart, $lte: monthEnd },
          })
          .exec(),
        this.interestPaymentModel
          .find({
            lendingGroupId: gObjId,
            paymentDate: { $gte: monthStart, $lte: monthEnd },
          })
          .exec(),
      ]);
      internalLendingInMonthPaise = lendReceipts.reduce((s, r) => s + r.receivedAmountPaise, 0);
      internalPrincipalReceivedInMonthPaise = lendRepays.reduce(
        (s, r) => s + r.repaymentAmountPaise,
        0,
      );
      internalInterestReceivedInMonthPaise = lendIntPays.reduce((s, p) => s + p.paidAmountPaise, 0);
    }

    return {
      month,
      periodStart: monthStart,
      periodEnd: monthEnd,
      openingBorrowingPrincipalPaise: openingPrincipalPaise,
      newExternalBorrowingReceiptsPaise,
      newInterGroupBorrowingReceiptsPaise,
      totalPrincipalRepaidInMonthPaise,
      closingOutstandingPrincipalPaise: closingPrincipalPaise,
      interestAccruedInMonthPaise,
      interestPaidInMonthPaise,
      closingOutstandingInterestPaise: allDues.reduce((s, d) => s + d.interestOutstandingPaise, 0),
      overdueInterestPaise: overdueInterestAsOfTodayPaise,
      internalLendingInMonthPaise,
      internalPrincipalRepaymentsReceivedInMonthPaise: internalPrincipalReceivedInMonthPaise,
      internalInterestPaymentsReceivedInMonthPaise: internalInterestReceivedInMonthPaise,
      remainingApprovedAvailabilityPaise,
      fundingSourceBreakdown: Array.from(bySource.values()),
    };
  }

  async getInterestReport(query: BorrowingReportQueryDto): Promise<Record<string, unknown>> {
    const dueFilter: FilterQuery<BorrowingInterestDueDocument> = {};
    if (query.groupId) {
      dueFilter.borrowingGroupId = assertValidObjectId(query.groupId, 'groupId');
    }
    if (query.borrowingId) {
      dueFilter.borrowingId = assertValidObjectId(query.borrowingId, 'borrowingId');
    }
    if (query.sourceType) {
      dueFilter.sourceType = query.sourceType;
    }
    if (query.month) {
      dueFilter.interestPeriod = query.month;
    }
    if (query.interestStatus) {
      dueFilter.status = query.interestStatus;
    }

    const [dues, payments, allocations] = await Promise.all([
      this.interestDueModel.find(dueFilter).sort({ interestPeriod: 1, dueDate: 1 }).exec(),
      this.interestPaymentModel
        .find(
          query.groupId ? { borrowingGroupId: assertValidObjectId(query.groupId, 'groupId') } : {},
        )
        .sort({ paymentDate: -1 })
        .exec(),
      this.allocationModel
        .find(
          query.groupId ? { borrowingGroupId: assertValidObjectId(query.groupId, 'groupId') } : {},
        )
        .exec(),
    ]);

    const todayIst = this.clock.getTodayIstIsoDate();

    return {
      summary: {
        totalDuePaise: dues.reduce((s, d) => s + d.interestDuePaise, 0),
        totalPaidPaise: dues.reduce((s, d) => s + d.interestPaidPaise, 0),
        totalOutstandingPaise: dues.reduce((s, d) => s + d.interestOutstandingPaise, 0),
        overdueInterestPaise: dues
          .filter((d) => d.interestOutstandingPaise > 0 && todayIst > d.dueDate)
          .reduce((s, d) => s + d.interestOutstandingPaise, 0),
        obligationCount: dues.length,
        paymentCount: payments.length,
      },
      obligations: dues.map((d) => ({
        id: d._id.toString(),
        interestDueCode: d.interestDueCode,
        borrowingId: d.borrowingId.toString(),
        borrowingGroupId: d.borrowingGroupId.toString(),
        interestPeriod: d.interestPeriod,
        dueDate: d.dueDate,
        openingPrincipalPaise: d.openingPrincipalPaise,
        interestType: d.interestType,
        appliedRateBps: d.appliedRateBps ?? null,
        originalMonthlyInterestPaise: d.originalMonthlyInterestPaise ?? null,
        fixedInterestReferencePrincipalPaise: d.fixedInterestReferencePrincipalPaise ?? null,
        rawInterestNumerator: d.rawInterestNumerator,
        rawInterestDenominator: d.rawInterestDenominator,
        interestDuePaise: d.interestDuePaise,
        interestPaidPaise: d.interestPaidPaise,
        interestOutstandingPaise: d.interestOutstandingPaise,
        status: d.status,
        isOverdue: d.interestOutstandingPaise > 0 && todayIst > d.dueDate,
      })),
      allocationHistory: allocations.map((a) => ({
        interestPaymentId: a.interestPaymentId.toString(),
        interestObligationId: a.interestObligationId.toString(),
        borrowingId: a.borrowingId.toString(),
        interestPeriod: a.interestPeriod,
        allocatedAmountPaise: a.allocatedAmountPaise,
      })),
    };
  }

  async getPrincipalRepaymentsReport(
    query: BorrowingReportQueryDto,
  ): Promise<Record<string, unknown>> {
    const repFilter: FilterQuery<PrincipalRepaymentDocument> = {};
    if (query.groupId) {
      repFilter.borrowingGroupId = assertValidObjectId(query.groupId, 'groupId');
    }
    if (query.borrowingId) {
      repFilter.borrowingId = assertValidObjectId(query.borrowingId, 'borrowingId');
    }
    if (query.sourceType) {
      repFilter.sourceType = query.sourceType;
    }
    if (query.fromDate || query.toDate) {
      const range: Record<string, string> = {};
      if (query.fromDate) range.$gte = query.fromDate;
      if (query.toDate) range.$lte = query.toDate;
      repFilter.repaymentDate = range;
    }

    const [repayments, borrowings] = await Promise.all([
      this.repaymentModel.find(repFilter).sort({ repaymentDate: -1, createdAt: -1 }).exec(),
      this.borrowingModel.find(this.buildBorrowingFilter(query)).exec(),
    ]);

    return {
      summary: {
        totalPrincipalRepaidPaise: repayments.reduce((s, r) => s + r.repaymentAmountPaise, 0),
        repaymentCount: repayments.length,
        outstandingPrincipalPaise: borrowings.reduce((s, b) => s + b.outstandingPrincipalPaise, 0),
        fullyRepaidBorrowingCount: borrowings.filter(
          (b) => b.totalReceivedPrincipalPaise > 0 && b.outstandingPrincipalPaise === 0,
        ).length,
      },
      repayments: repayments.map((r) => ({
        id: r._id.toString(),
        repaymentCode: r.repaymentCode,
        borrowingId: r.borrowingId.toString(),
        borrowingGroupId: r.borrowingGroupId.toString(),
        sourceType: r.sourceType,
        repaymentDate: r.repaymentDate,
        repaymentAmountPaise: r.repaymentAmountPaise,
        principalBeforePaise: r.principalBeforePaise,
        principalAfterPaise: r.principalAfterPaise,
        interestEffectFromPeriod: r.interestEffectFromPeriod,
        ledgerTransactionId: r.ledgerTransactionId.toString(),
        voucherId: r.voucherId.toString(),
      })),
    };
  }

  async getInterGroupFundingReport(
    query: BorrowingReportQueryDto,
  ): Promise<Record<string, unknown>> {
    const filter: FilterQuery<BorrowingDocument> = {
      sourceType: BorrowingSourceType.INTERNAL_GROUP,
    };
    if (query.groupId) {
      const gid = assertValidObjectId(query.groupId, 'groupId');
      filter.$or = [{ borrowingGroupId: gid }, { lendingGroupId: gid }];
    }

    const docs = await this.borrowingModel.find(filter).sort({ createdAt: -1 }).exec();
    const groups = await this.groupModel.find({}).exec();
    const groupMap = new Map(groups.map((g) => [g._id.toString(), g]));

    return {
      agreementCount: docs.length,
      totalTransferredPrincipalPaise: docs.reduce((s, d) => s + d.totalReceivedPrincipalPaise, 0),
      totalRepaidPrincipalPaise: docs.reduce((s, d) => s + d.totalPrincipalRepaidPaise, 0),
      totalOutstandingPrincipalPaise: docs.reduce((s, d) => s + d.outstandingPrincipalPaise, 0),
      agreements: docs.map((d) => ({
        id: d._id.toString(),
        borrowingCode: d.borrowingCode,
        lendingGroup: groupMap.get(d.lendingGroupId?.toString() ?? '')?.groupCode ?? null,
        borrowingGroup: groupMap.get(d.borrowingGroupId.toString())?.groupCode ?? null,
        approvedPrincipalPaise: d.approvedPrincipalPaise,
        totalReceivedPrincipalPaise: d.totalReceivedPrincipalPaise,
        outstandingPrincipalPaise: d.outstandingPrincipalPaise,
        agreementStatus: d.agreementStatus,
      })),
    };
  }

  async getFinancialLiabilitiesReport(
    query: BorrowingReportQueryDto,
  ): Promise<Record<string, unknown>> {
    const groups = await this.groupModel
      .find(query.groupId ? { _id: assertValidObjectId(query.groupId, 'groupId') } : {})
      .exec();

    const perGroup = await Promise.all(
      groups.map(async (g) => {
        const balance = await this.ledgerService.getGroupFundBalance(g._id.toString());
        return {
          groupId: g._id.toString(),
          groupCode: g.groupCode,
          groupName: g.name,
          actualCashBalancePaise: balance.actualCashBalancePaise,
          reservedFundsPaise: balance.reservedFundsPaise,
          availableFundsPaise: balance.availableFundsPaise,
          outstandingExternalPrincipalPaise: balance.outstandingExternalPrincipalPaise,
          outstandingInterGroupPayablePaise: balance.outstandingInterGroupPayablePaise,
          interGroupPrincipalReceivablePaise: balance.interGroupPrincipalReceivablePaise,
          outstandingInterestPayablePaise: balance.outstandingInterestPayablePaise,
          interGroupInterestReceivablePaise: balance.interGroupInterestReceivablePaise,
        };
      }),
    );

    return {
      groups: perGroup,
    };
  }

  /**
   * Consolidated Financial Report across all groups.
   * Eliminates reciprocal inter-group principal receivables/payables, interest receivables/payables,
   * interest income/expenses, and internal cash transfers, flagging unmatched balances cleanly.
   */
  async getConsolidatedReport(): Promise<Record<string, unknown>> {
    const groups = await this.groupModel.find({}).exec();
    const balances = await Promise.all(
      groups.map((g) => this.ledgerService.getGroupFundBalance(g._id.toString())),
    );

    const accountRows = await this.ledgerModel.aggregate<{
      _id: { accountCode: AccountCode; transactionType: LedgerTransactionType };
      totalDebits: number;
      totalCredits: number;
    }>([
      { $unwind: '$entries' },
      {
        $group: {
          _id: { accountCode: '$entries.accountCode', transactionType: '$transactionType' },
          totalDebits: { $sum: '$entries.debitPaise' },
          totalCredits: { $sum: '$entries.creditPaise' },
        },
      },
    ]);

    let externalBorrowingsReceivedPaise = 0;
    let externalPrincipalRepaidPaise = 0;
    let externalInterestExpensePaise = 0;
    let externalInterestPaidPaise = 0;
    let externalInterestPayableNet = 0;

    let interGroupReceivableNet = 0;
    let interGroupPayableNet = 0;
    let interGroupInterestReceivableNet = 0;
    let interGroupInterestPayableNet = 0;
    let interGroupInterestIncomeNet = 0;
    let interGroupFinancingExpenseNet = 0;
    let interGroupTransferCashInflows = 0;
    let interGroupTransferCashOutflows = 0;

    for (const row of accountRows) {
      const { accountCode, transactionType } = row._id;
      if (accountCode === AccountCode.EXTERNAL_BORROWING_LIABILITY) {
        externalBorrowingsReceivedPaise += row.totalCredits;
        externalPrincipalRepaidPaise += row.totalDebits;
      } else if (accountCode === AccountCode.FINANCING_EXPENSE) {
        externalInterestExpensePaise += row.totalDebits - row.totalCredits;
      } else if (accountCode === AccountCode.INTEREST_PAYABLE) {
        externalInterestPayableNet += row.totalCredits - row.totalDebits;
        if (transactionType === LedgerTransactionType.BORROWING_INTEREST_PAYMENT) {
          externalInterestPaidPaise += row.totalDebits;
        }
      } else if (accountCode === AccountCode.INTER_GROUP_RECEIVABLE) {
        interGroupReceivableNet += row.totalDebits - row.totalCredits;
      } else if (accountCode === AccountCode.INTER_GROUP_PAYABLE) {
        interGroupPayableNet += row.totalCredits - row.totalDebits;
      } else if (accountCode === AccountCode.INTER_GROUP_INTEREST_RECEIVABLE) {
        interGroupInterestReceivableNet += row.totalDebits - row.totalCredits;
      } else if (accountCode === AccountCode.INTER_GROUP_INTEREST_PAYABLE) {
        interGroupInterestPayableNet += row.totalCredits - row.totalDebits;
      } else if (accountCode === AccountCode.INTER_GROUP_INTEREST_INCOME) {
        interGroupInterestIncomeNet += row.totalCredits - row.totalDebits;
      } else if (accountCode === AccountCode.INTER_GROUP_FINANCING_EXPENSE) {
        interGroupFinancingExpenseNet += row.totalDebits - row.totalCredits;
      } else if (
        accountCode === AccountCode.CASH_BANK &&
        transactionType === LedgerTransactionType.INTER_GROUP_BORROWING_TRANSFER
      ) {
        interGroupTransferCashInflows += row.totalDebits;
        interGroupTransferCashOutflows += row.totalCredits;
      }
    }

    const reconciliationErrors: Array<{ check: string; variancePaise: number }> = [];
    if (interGroupReceivableNet !== interGroupPayableNet) {
      reconciliationErrors.push({
        check: 'INTER_GROUP_PRINCIPAL_RECEIVABLE_VS_PAYABLE',
        variancePaise: interGroupReceivableNet - interGroupPayableNet,
      });
    }
    if (interGroupInterestReceivableNet !== interGroupInterestPayableNet) {
      reconciliationErrors.push({
        check: 'INTER_GROUP_INTEREST_RECEIVABLE_VS_PAYABLE',
        variancePaise: interGroupInterestReceivableNet - interGroupInterestPayableNet,
      });
    }
    if (interGroupInterestIncomeNet !== interGroupFinancingExpenseNet) {
      reconciliationErrors.push({
        check: 'INTER_GROUP_INTEREST_INCOME_VS_EXPENSE',
        variancePaise: interGroupInterestIncomeNet - interGroupFinancingExpenseNet,
      });
    }
    if (interGroupTransferCashInflows !== interGroupTransferCashOutflows) {
      reconciliationErrors.push({
        check: 'INTER_GROUP_TRANSFER_NET_CASH',
        variancePaise: interGroupTransferCashInflows - interGroupTransferCashOutflows,
      });
    }

    const aggregateActualCashPaise = balances.reduce((s, b) => s + b.actualCashBalancePaise, 0);
    const aggregateReservedFundsPaise = balances.reduce((s, b) => s + b.reservedFundsPaise, 0);

    return {
      isReconciled: reconciliationErrors.length === 0,
      reconciliationErrors,
      groupCount: groups.length,
      consolidatedCash: {
        aggregateActualCashPaise,
        aggregateReservedFundsPaise,
        aggregateAvailableCashPaise: aggregateActualCashPaise - aggregateReservedFundsPaise,
      },
      externalBorrowings: {
        totalExternalPrincipalReceivedPaise: externalBorrowingsReceivedPaise,
        totalExternalPrincipalRepaidPaise: externalPrincipalRepaidPaise,
        outstandingExternalBorrowingLiabilityPaise:
          externalBorrowingsReceivedPaise - externalPrincipalRepaidPaise,
        externalInterestExpensePaise,
        externalInterestPaidPaise,
        externalInterestPayablePaise: externalInterestPayableNet,
      },
      eliminatedInternalBalances: {
        eliminatedInterGroupPrincipalPaise: interGroupPayableNet,
        eliminatedInterGroupInterestPayablePaise: interGroupInterestPayableNet,
        eliminatedInterGroupInterestIncomeAndExpensePaise: interGroupInterestIncomeNet,
        eliminatedInterGroupTransferVolumePaise: interGroupTransferCashInflows,
      },
    };
  }

  /**
   * Read-only financial reconciliation diagnostics across borrowings, receipts, repayments,
   * interest accruals, allocations, ledger balance, and vouchers.
   */
  async runDryRunReconciliation(): Promise<ReconciliationCheckResult> {
    const [
      borrowings,
      receipts,
      repayments,
      dues,
      allocations,
      ledgerEntries,
      vouchers,
      consolidated,
    ] = await Promise.all([
      this.borrowingModel.find({}).exec(),
      this.receiptModel.find({}).exec(),
      this.repaymentModel.find({}).exec(),
      this.interestDueModel.find({}).exec(),
      this.allocationModel.find({}).exec(),
      this.ledgerModel.find({}).exec(),
      this.voucherModel.find({ borrowingId: { $ne: null } }).exec(),
      this.getConsolidatedReport(),
    ]);

    const agreementDiscrepancies: Array<{ borrowingCode: string; issue: string }> = [];
    const interestDiscrepancies: Array<{ reference: string; issue: string }> = [];
    const ledgerDiscrepancies: Array<{ transactionCode: string; issue: string }> = [];
    const voucherDiscrepancies: Array<{ code: string; issue: string }> = [];

    for (const b of borrowings) {
      const bRec = receipts.filter((r) => r.borrowingId.equals(b._id));
      const bRep = repayments.filter((r) => r.borrowingId.equals(b._id));
      const recSum = bRec.reduce((s, r) => s + r.receivedAmountPaise, 0);
      const repSum = bRep.reduce((s, r) => s + r.repaymentAmountPaise, 0);

      if (b.totalReceivedPrincipalPaise !== recSum) {
        agreementDiscrepancies.push({
          borrowingCode: b.borrowingCode,
          issue: `totalReceivedPrincipalPaise (${b.totalReceivedPrincipalPaise}) !== sum(receipts) (${recSum})`,
        });
      }
      if (b.totalPrincipalRepaidPaise !== repSum) {
        agreementDiscrepancies.push({
          borrowingCode: b.borrowingCode,
          issue: `totalPrincipalRepaidPaise (${b.totalPrincipalRepaidPaise}) !== sum(repayments) (${repSum})`,
        });
      }
      if (b.outstandingPrincipalPaise !== recSum - repSum) {
        agreementDiscrepancies.push({
          borrowingCode: b.borrowingCode,
          issue: `outstandingPrincipalPaise (${b.outstandingPrincipalPaise}) !== received - repaid (${recSum - repSum})`,
        });
      }
      if (b.undrawnApprovedPrincipalPaise !== b.approvedPrincipalPaise - recSum) {
        agreementDiscrepancies.push({
          borrowingCode: b.borrowingCode,
          issue: `undrawnApprovedPrincipalPaise (${b.undrawnApprovedPrincipalPaise}) !== approved - received`,
        });
      }
    }

    for (const d of dues) {
      const allocSum = allocations
        .filter((a) => a.interestObligationId.equals(d._id))
        .reduce((s, a) => s + a.allocatedAmountPaise, 0);
      if (d.interestPaidPaise !== allocSum) {
        interestDiscrepancies.push({
          reference: d.interestDueCode,
          issue: `interestPaidPaise (${d.interestPaidPaise}) !== sum(allocations) (${allocSum})`,
        });
      }
      if (d.interestOutstandingPaise !== d.interestDuePaise - d.interestPaidPaise) {
        interestDiscrepancies.push({
          reference: d.interestDueCode,
          issue: `interestOutstandingPaise (${d.interestOutstandingPaise}) !== due - paid`,
        });
      }
    }

    const ledgerIdSet = new Set(ledgerEntries.map((l) => l._id.toString()));
    for (const tx of ledgerEntries) {
      const deb = tx.entries.reduce((s, e) => s + e.debitPaise, 0);
      const cred = tx.entries.reduce((s, e) => s + e.creditPaise, 0);
      if (deb !== cred || deb <= 0) {
        ledgerDiscrepancies.push({
          transactionCode: tx.transactionCode,
          issue: `Unbalanced ledger transaction debit=${deb}, credit=${cred}`,
        });
      }
    }

    for (const v of vouchers) {
      const rawTxId = v.voucherSnapshot?.ledgerTransactionId;
      const txId = typeof rawTxId === 'string' ? rawTxId : '';
      if (!txId || !ledgerIdSet.has(txId)) {
        voucherDiscrepancies.push({
          code: v.receiptNumber,
          issue: `Voucher references missing ledger transaction ${txId}`,
        });
      }
    }

    const rawErrors = (
      consolidated as { reconciliationErrors: Array<{ check: string; variancePaise: number }> }
    ).reconciliationErrors;

    const interGroupEliminationDiscrepancies = rawErrors.map((e) => ({
      accountPair: e.check,
      differencePaise: e.variancePaise,
    }));

    const isHealthy =
      agreementDiscrepancies.length === 0 &&
      interestDiscrepancies.length === 0 &&
      ledgerDiscrepancies.length === 0 &&
      interGroupEliminationDiscrepancies.length === 0 &&
      voucherDiscrepancies.length === 0;

    return {
      isHealthy,
      checkedAtIst: this.clock.getTodayIstIsoDate(),
      agreementDiscrepancies,
      interestDiscrepancies,
      ledgerDiscrepancies,
      interGroupEliminationDiscrepancies,
      voucherDiscrepancies,
    };
  }

  private buildBorrowingFilter(query: BorrowingReportQueryDto): FilterQuery<BorrowingDocument> {
    const filter: FilterQuery<BorrowingDocument> = {};
    if (query.groupId) {
      filter.borrowingGroupId = assertValidObjectId(query.groupId, 'groupId');
    }
    if (query.fundingSourceId) {
      filter.fundingSourceId = assertValidObjectId(query.fundingSourceId, 'fundingSourceId');
    }
    if (query.borrowingId) {
      filter._id = assertValidObjectId(query.borrowingId, 'borrowingId');
    }
    if (query.sourceType) filter.sourceType = query.sourceType;
    if (query.agreementStatus) filter.agreementStatus = query.agreementStatus;
    return filter;
  }
}
