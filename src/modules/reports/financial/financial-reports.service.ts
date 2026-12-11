import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  BorrowingInterestDue,
  BorrowingInterestDueDocument,
} from '@/modules/borrowing-interest/schemas/borrowing-interest-due.schema';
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
  FundChitSettlementStatus,
  PenaltyStatus,
} from '@/modules/fund-chit/common/enums/fund-chit.enum';
import {
  FundAgreement,
  FundAgreementDocument,
} from '@/modules/fund-chit/fund-agreements/schemas/fund-agreement.schema';
import {
  FundInterestDue,
  FundInterestDueDocument,
} from '@/modules/fund-chit/fund-interest/schemas/fund-interest-due.schema';
import {
  FundChitObligation,
  FundChitObligationDocument,
} from '@/modules/fund-chit/obligations/schemas/fund-chit-obligation.schema';
import {
  FundChitPenalty,
  FundChitPenaltyDocument,
} from '@/modules/fund-chit/penalties/schemas/fund-chit-penalty.schema';
import {
  FundChitSettlement,
  FundChitSettlementDocument,
} from '@/modules/fund-chit/settlements/schemas/fund-chit-settlement.schema';
import {
  FundingSource,
  FundingSourceDocument,
} from '@/modules/funding-sources/schemas/funding-source.schema';
import { Group, GroupDocument } from '@/modules/groups/schemas/group.schema';
import { AccountCode, LedgerTransactionType } from '@/modules/ledger/enums/ledger.enum';
import {
  FinancialLedger,
  FinancialLedgerDocument,
} from '@/modules/ledger/schemas/financial-ledger.schema';
import { MaturityDisbursementStatus } from '@/modules/maturity-settlements/enums/maturity-settlement.enum';
import {
  MaturitySettlement,
  MaturitySettlementDocument,
} from '@/modules/maturity-settlements/schemas/maturity-settlement.schema';
import { Member, MemberDocument } from '@/modules/members/schemas/member.schema';
import { ObligationPaymentStatus } from '@/modules/obligations/enums/obligation-payment-status.enum';
import {
  MonthlyObligation,
  MonthlyObligationDocument,
} from '@/modules/obligations/schemas/monthly-obligation.schema';
import { Receipt, ReceiptDocument } from '@/modules/receipts/schemas/receipt.schema';
import { CommonReportQueryDto } from '@/modules/reports/dto/common-report-query.dto';
import { ReportsService } from '@/modules/reports/reports.service';
import { ReportingFoundationService } from '@/modules/reports/services/reporting-foundation.service';
import { ReportEnvelope } from '@/modules/reports/types/report-metadata.types';
import {
  addIsoDays,
  classifyOverdueBucket,
  enumerateTrendBuckets,
} from '@/modules/reports/utils/reporting.util';

const ACCOUNT_DISPLAY_NAMES: Record<AccountCode, string> = {
  [AccountCode.CASH_BANK]: 'Cash & Bank (Combined)',
  [AccountCode.MEMBER_CONTRIBUTION_RECEIVABLE]: 'Member Contribution Receivable',
  [AccountCode.MEMBER_FUND_PRINCIPAL_RECEIVABLE]: 'Member Fund Principal Receivable',
  [AccountCode.FUND_INTEREST_RECEIVABLE]: 'Fund Interest Receivable',
  [AccountCode.PENALTY_RECEIVABLE]: 'Penalty Receivable',
  [AccountCode.INTER_GROUP_RECEIVABLE]: 'Inter-Group Principal Receivable',
  [AccountCode.INTER_GROUP_INTEREST_RECEIVABLE]: 'Inter-Group Interest Receivable',
  [AccountCode.MEMBER_CONTRIBUTION_LIABILITY]: 'Member Contribution Liability (Pool)',
  [AccountCode.MEMBER_SAVINGS_LIABILITY]: 'Member Savings Liability',
  [AccountCode.MEMBER_PAYOUT_OBLIGATION]: 'Member Payout Obligation',
  [AccountCode.APPROVED_SAVINGS_BENEFIT_LIABILITY]: 'Approved Savings Benefit Liability',
  [AccountCode.MEMBER_MATURITY_SETTLEMENT_PAYABLE]: 'Member Maturity Settlement Payable',
  [AccountCode.EXTERNAL_BORROWING_LIABILITY]: 'External Borrowing Principal Liability',
  [AccountCode.INTER_GROUP_PAYABLE]: 'Inter-Group Principal Payable',
  [AccountCode.INTEREST_PAYABLE]: 'External Borrowing Interest Payable',
  [AccountCode.INTER_GROUP_INTEREST_PAYABLE]: 'Inter-Group Interest Payable',
  [AccountCode.APPROVED_ADJUSTMENT]: 'Approved Financial Adjustments',
  [AccountCode.INTER_GROUP_INTEREST_INCOME]: 'Inter-Group Interest Income',
  [AccountCode.FUND_INTEREST_INCOME]: 'Fund Interest Income',
  [AccountCode.PENALTY_INCOME]: 'Penalty Income',
  [AccountCode.FINANCING_EXPENSE]: 'External Borrowing Interest Expense',
  [AccountCode.INTER_GROUP_FINANCING_EXPENSE]: 'Inter-Group Financing Expense',
  [AccountCode.MEMBER_BENEFIT_EXPENSE]: 'Member Benefit Expense',
  [AccountCode.GROUP_OPERATING_EXPENSE]: 'Group Operating Expense',
};

const ASSET_ACCOUNTS = new Set<AccountCode>([
  AccountCode.CASH_BANK,
  AccountCode.MEMBER_CONTRIBUTION_RECEIVABLE,
  AccountCode.MEMBER_FUND_PRINCIPAL_RECEIVABLE,
  AccountCode.FUND_INTEREST_RECEIVABLE,
  AccountCode.PENALTY_RECEIVABLE,
  AccountCode.INTER_GROUP_RECEIVABLE,
  AccountCode.INTER_GROUP_INTEREST_RECEIVABLE,
]);

const LIABILITY_ACCOUNTS = new Set<AccountCode>([
  AccountCode.MEMBER_CONTRIBUTION_LIABILITY,
  AccountCode.MEMBER_SAVINGS_LIABILITY,
  AccountCode.MEMBER_PAYOUT_OBLIGATION,
  AccountCode.APPROVED_SAVINGS_BENEFIT_LIABILITY,
  AccountCode.MEMBER_MATURITY_SETTLEMENT_PAYABLE,
  AccountCode.EXTERNAL_BORROWING_LIABILITY,
  AccountCode.INTER_GROUP_PAYABLE,
  AccountCode.INTEREST_PAYABLE,
  AccountCode.INTER_GROUP_INTEREST_PAYABLE,
]);

@Injectable()
export class FinancialReportsService {
  constructor(
    private readonly foundation: ReportingFoundationService,
    private readonly legacyReportsService: ReportsService,
    @InjectModel(Group.name) private readonly groupModel: Model<GroupDocument>,
    @InjectModel(Member.name) private readonly memberModel: Model<MemberDocument>,
    @InjectModel(FinancialLedger.name)
    private readonly ledgerModel: Model<FinancialLedgerDocument>,
    @InjectModel(Receipt.name) private readonly receiptModel: Model<ReceiptDocument>,
    @InjectModel(MonthlyObligation.name)
    private readonly regOblModel: Model<MonthlyObligationDocument>,
    @InjectModel(MaturitySettlement.name)
    private readonly regMaturityModel: Model<MaturitySettlementDocument>,
    @InjectModel(FundChitObligation.name)
    private readonly fcOblModel: Model<FundChitObligationDocument>,
    @InjectModel(FundAgreement.name)
    private readonly fcAgreementModel: Model<FundAgreementDocument>,
    @InjectModel(FundInterestDue.name)
    private readonly fcInterestDueModel: Model<FundInterestDueDocument>,
    @InjectModel(FundChitPenalty.name)
    private readonly fcPenaltyModel: Model<FundChitPenaltyDocument>,
    @InjectModel(FundChitSettlement.name)
    private readonly fcSettlementModel: Model<FundChitSettlementDocument>,
    @InjectModel(FundingSource.name)
    private readonly fundingSourceModel: Model<FundingSourceDocument>,
    @InjectModel(Borrowing.name) private readonly borrowingModel: Model<BorrowingDocument>,
    @InjectModel(BorrowingReceipt.name)
    private readonly borrowingReceiptModel: Model<BorrowingReceiptDocument>,
    @InjectModel(BorrowingInterestDue.name)
    private readonly borrowingInterestDueModel: Model<BorrowingInterestDueDocument>,
    @InjectModel(InterestPayment.name)
    private readonly borrowingInterestPayModel: Model<InterestPaymentDocument>,
    @InjectModel(PrincipalRepayment.name)
    private readonly borrowingRepayModel: Model<PrincipalRepaymentDocument>,
  ) {}

  async getFundingSourcesReport(query: CommonReportQueryDto): Promise<ReportEnvelope> {
    const window = this.foundation.resolveWindow(query);
    const [sources, borrowings, dues, payments] = await Promise.all([
      this.fundingSourceModel.find({}).sort({ name: 1 }).exec(),
      this.borrowingModel
        .find({
          sourceType: BorrowingSourceType.EXTERNAL,
          ...(query.groupId ? { borrowingGroupId: new Types.ObjectId(query.groupId) } : {}),
        })
        .exec(),
      this.borrowingInterestDueModel.find({ sourceType: BorrowingSourceType.EXTERNAL }).exec(),
      this.borrowingInterestPayModel.find({ sourceType: BorrowingSourceType.EXTERNAL }).exec(),
    ]);

    const rows = sources.map((src) => {
      const srcBorrowings = borrowings.filter(
        (b) => b.fundingSourceId && b.fundingSourceId.equals(src._id),
      );
      const bIds = new Set(srcBorrowings.map((b) => b._id.toString()));
      const srcDues = dues.filter((d) => bIds.has(d.borrowingId.toString()));
      const srcPays = payments.filter((p) => bIds.has(p.borrowingId.toString()));

      const nonCancelled = srcBorrowings.filter(
        (b) => b.agreementStatus !== BorrowingAgreementStatus.CANCELLED,
      );

      return {
        fundingSourceId: src._id.toString(),
        fundingSourceCode: src.fundingSourceCode,
        name: src.name,
        sourceType: src.sourceType,
        status: src.status,
        agreementCount: srcBorrowings.length,
        approvedPrincipalPaise: nonCancelled.reduce((s, b) => s + b.approvedPrincipalPaise, 0),
        actualReceivedPrincipalPaise: nonCancelled.reduce(
          (s, b) => s + b.totalReceivedPrincipalPaise,
          0,
        ),
        principalRepaidPaise: nonCancelled.reduce((s, b) => s + b.totalPrincipalRepaidPaise, 0),
        outstandingPrincipalPaise: nonCancelled.reduce(
          (s, b) => s + b.outstandingPrincipalPaise,
          0,
        ),
        interestAccruedPaise: srcDues.reduce((s, d) => s + d.interestDuePaise, 0),
        interestPaidPaise: srcPays.reduce((s, p) => s + p.paidAmountPaise, 0),
        outstandingInterestPaise: srcDues.reduce((s, d) => s + d.interestOutstandingPaise, 0),
      };
    });

    return this.foundation.envelope({
      reportType: 'BORROWING_FUNDING_SOURCES',
      asOfDate: window.asOfDate,
      filters: { groupId: query.groupId ?? null },
      summary: {
        fundingSourceCount: rows.length,
        totalOutstandingPrincipalPaise: rows.reduce((s, r) => s + r.outstandingPrincipalPaise, 0),
        totalOutstandingInterestPaise: rows.reduce((s, r) => s + r.outstandingInterestPaise, 0),
      },
      data: rows,
    });
  }

  async getCashBookReport(query: CommonReportQueryDto): Promise<ReportEnvelope> {
    const window = this.foundation.resolveWindow(query);
    const { groupIds, groupMap } = await this.foundation.resolveMatchingGroupIds(query);
    const groupIdSet = new Set(groupIds.map((id) => id.toString()));

    const warnings = [
      'Ledger account 1001_CASH_BANK combines Cash and Bank into a single account; separate bank vs cash-in-hand balances are not tracked in the chart of accounts.',
    ];

    const openingLedger = window.fromDate
      ? await this.foundation.aggregateLedgerAsOf({
          asOfDate: addIsoDays(window.fromDate, -1),
          groupIds,
          termId: query.termId,
          excludeInterGroupEliminations: false,
        })
      : null;

    const openingCashPaise = openingLedger
      ? openingLedger.cashInflowsPaise - openingLedger.cashOutflowsPaise
      : 0;

    const txFilter: Record<string, unknown> = {
      'entries.accountCode': AccountCode.CASH_BANK,
      'entries.groupId': { $in: groupIds },
    };
    if (query.termId) {
      txFilter['entries.termId'] = new Types.ObjectId(query.termId);
    }
    if (window.fromDate || window.asOfDate) {
      const range: Record<string, string> = {};
      if (window.fromDate) range.$gte = window.fromDate;
      if (window.asOfDate) range.$lte = window.asOfDate;
      txFilter.effectiveDate = range;
    }

    const [txDocs, receipts] = await Promise.all([
      this.ledgerModel.find(txFilter).sort({ effectiveDate: 1, postedAt: 1, _id: 1 }).exec(),
      this.receiptModel.find({}, { receiptNumber: 1, paymentMethod: 1, memberName: 1 }).exec(),
    ]);

    const receiptByRef = new Map<string, ReceiptDocument>();
    for (const r of receipts) {
      const ltx = r.voucherSnapshot?.ledgerTransactionId;
      if (typeof ltx === 'string') receiptByRef.set(ltx, r);
      if (r.paymentId) receiptByRef.set(r.paymentId.toString(), r);
      if (r.payoutId) receiptByRef.set(r.payoutId.toString(), r);
    }

    let runningBalancePaise = openingCashPaise;
    let totalInflowsPaise = 0;
    let totalOutflowsPaise = 0;
    const rows: Array<Record<string, unknown>> = [];

    for (const tx of txDocs) {
      for (const e of tx.entries) {
        if (e.accountCode !== AccountCode.CASH_BANK) continue;
        if (!groupIdSet.has(e.groupId.toString())) continue;
        if (query.termId && e.termId?.toString() !== query.termId) continue;

        const inflow = e.debitPaise;
        const outflow = e.creditPaise;
        if (inflow === 0 && outflow === 0) continue;

        runningBalancePaise += inflow - outflow;
        totalInflowsPaise += inflow;
        totalOutflowsPaise += outflow;
        const g = groupMap.get(e.groupId.toString());
        const rcp = receiptByRef.get(tx._id.toString()) ?? receiptByRef.get(tx.referenceId);

        rows.push({
          transactionDate: tx.effectiveDate,
          postedAt: tx.postedAt,
          transactionCode: tx.transactionCode,
          transactionCategory: tx.transactionType,
          groupId: e.groupId.toString(),
          groupCode: g?.groupCode ?? null,
          groupName: g?.name ?? null,
          termId: e.termId ? e.termId.toString() : null,
          partyLabel: rcp?.memberName ?? null,
          paymentMethod: rcp?.paymentMethod ?? null,
          referenceType: tx.referenceType,
          referenceId: tx.referenceId,
          receiptNumber: rcp?.receiptNumber ?? null,
          cashInflowPaise: inflow,
          cashOutflowPaise: outflow,
          runningCashBalancePaise: runningBalancePaise,
          isReversal: tx.reversalOfTransactionId !== null,
        });
      }
    }

    const { items, pagination } = this.foundation.paginateAndSort(rows, query, [
      'transactionDate',
      'cashInflowPaise',
      'cashOutflowPaise',
    ]);

    return this.foundation.envelope({
      reportType: 'FINANCIAL_CASH_BOOK',
      asOfDate: window.asOfDate,
      filters: {
        fromDate: window.fromDate,
        toDate: window.toDate,
        groupId: query.groupId ?? null,
        termId: query.termId ?? null,
      },
      summary: {
        openingCashPaise,
        actualCashInflowsPaise: totalInflowsPaise,
        actualCashOutflowsPaise: totalOutflowsPaise,
        closingCashPaise: openingCashPaise + totalInflowsPaise - totalOutflowsPaise,
        entryCount: rows.length,
      },
      data: items,
      pagination,
      warnings,
    });
  }

  async getCashFlowReport(query: CommonReportQueryDto): Promise<ReportEnvelope> {
    const window = this.foundation.resolveWindow(query);
    const { groupIds } = await this.foundation.resolveMatchingGroupIds(query);
    const isConsolidated = !query.groupId;

    const agg = await this.foundation.aggregateLedgerAsOf({
      fromDate: window.fromDate,
      asOfDate: window.asOfDate,
      groupIds,
      termId: query.termId,
      excludeInterGroupEliminations: isConsolidated,
    });

    const tx = (t: LedgerTransactionType): { inflowsPaise: number; outflowsPaise: number } =>
      agg.byTxTypeCash.get(t) ?? { inflowsPaise: 0, outflowsPaise: 0 };

    const inflows = {
      regularChitContributionsPaise:
        tx(LedgerTransactionType.MEMBER_PAYMENT_COLLECTION).inflowsPaise -
        tx(LedgerTransactionType.MEMBER_PAYMENT_REVERSAL).outflowsPaise,
      fundChitSavingsPaise:
        tx(LedgerTransactionType.FUND_CHIT_SAVINGS_COLLECTION).inflowsPaise -
        tx(LedgerTransactionType.FUND_CHIT_SAVINGS_REVERSAL).outflowsPaise,
      memberFundPrincipalRepaymentsPaise: tx(LedgerTransactionType.FUND_CHIT_PRINCIPAL_REPAYMENT)
        .inflowsPaise,
      fundInterestCollectionsPaise: tx(LedgerTransactionType.FUND_CHIT_INTEREST_COLLECTION)
        .inflowsPaise,
      penaltyCollectionsPaise: tx(LedgerTransactionType.FUND_CHIT_PENALTY_COLLECTION).inflowsPaise,
      externalBorrowingReceiptsPaise: tx(LedgerTransactionType.EXTERNAL_BORROWING_RECEIPT)
        .inflowsPaise,
      totalInflowsPaise: agg.cashInflowsPaise,
    };

    const outflows = {
      regularChitPayoutsPaise: tx(LedgerTransactionType.MEMBER_PAYOUT_DISBURSEMENT).outflowsPaise,
      fundDistributionsPaise: tx(LedgerTransactionType.FUND_CHIT_FUND_DISTRIBUTION).outflowsPaise,
      externalPrincipalRepaymentsPaise: tx(LedgerTransactionType.BORROWING_PRINCIPAL_REPAYMENT)
        .outflowsPaise,
      externalInterestPaymentsPaise: tx(LedgerTransactionType.BORROWING_INTEREST_PAYMENT)
        .outflowsPaise,
      maturityAndEarlyExitSettlementsPaise:
        tx(LedgerTransactionType.MATURITY_PAYOUT_DISBURSEMENT).outflowsPaise +
        tx(LedgerTransactionType.FUND_CHIT_SETTLEMENT_PAYMENT).outflowsPaise,
      groupExpensesPaise: tx(LedgerTransactionType.FUND_CHIT_EXPENSE).outflowsPaise,
      totalOutflowsPaise: agg.cashOutflowsPaise,
    };

    const interGroupTransfers = {
      principalTransferVolumePaise: tx(LedgerTransactionType.INTER_GROUP_BORROWING_TRANSFER)
        .inflowsPaise,
      principalRepaymentVolumePaise: tx(LedgerTransactionType.INTER_GROUP_PRINCIPAL_REPAYMENT)
        .inflowsPaise,
      interestPaymentVolumePaise: tx(LedgerTransactionType.INTER_GROUP_INTEREST_PAYMENT)
        .inflowsPaise,
      eliminatedFromConsolidatedCashFlow: isConsolidated,
    };

    const todayIst = this.foundation.clock.getTodayIstIsoDate();
    const fromDate = window.fromDate ?? `${todayIst.slice(0, 4)}-01-01`;
    const toDate = window.toDate ?? todayIst;
    const buckets = enumerateTrendBuckets(
      fromDate,
      toDate,
      query.granularity ?? ('MONTHLY' as never),
    );

    const ledgerDocs = await this.ledgerModel
      .find({
        'entries.accountCode': AccountCode.CASH_BANK,
        'entries.groupId': { $in: groupIds },
        effectiveDate: { $gte: fromDate, $lte: toDate },
      })
      .exec();
    const groupIdSet = new Set(groupIds.map((id) => id.toString()));

    const periodBreakdown = buckets.map((b) => {
      let periodIn = 0;
      let periodOut = 0;
      for (const doc of ledgerDocs) {
        if (doc.effectiveDate < b.startDate || doc.effectiveDate > b.endDate) continue;
        const isInternal =
          isConsolidated &&
          (doc.transactionType === LedgerTransactionType.INTER_GROUP_BORROWING_TRANSFER ||
            doc.transactionType === LedgerTransactionType.INTER_GROUP_PRINCIPAL_REPAYMENT ||
            doc.transactionType === LedgerTransactionType.INTER_GROUP_INTEREST_PAYMENT);
        let dIn = 0;
        let dOut = 0;
        for (const e of doc.entries) {
          if (e.accountCode !== AccountCode.CASH_BANK || !groupIdSet.has(e.groupId.toString())) {
            continue;
          }
          dIn += e.debitPaise;
          dOut += e.creditPaise;
        }
        if (isInternal) {
          const net = dIn - dOut;
          if (net > 0) periodIn += net;
          if (net < 0) periodOut += Math.abs(net);
        } else {
          periodIn += dIn;
          periodOut += dOut;
        }
      }
      return {
        periodKey: b.periodKey,
        label: b.label,
        inflowsPaise: periodIn,
        outflowsPaise: periodOut,
        netCashFlowPaise: periodIn - periodOut,
      };
    });

    return this.foundation.envelope({
      reportType: 'FINANCIAL_CASH_FLOW',
      asOfDate: window.asOfDate,
      filters: {
        fromDate: window.fromDate,
        toDate: window.toDate,
        groupId: query.groupId ?? null,
        isConsolidated,
      },
      summary: {
        inflows,
        outflows,
        netCashMovementPaise: agg.cashInflowsPaise - agg.cashOutflowsPaise,
        interGroupTransfers,
      },
      data: periodBreakdown,
    });
  }

  async getProfitLossReport(query: CommonReportQueryDto): Promise<ReportEnvelope> {
    const window = this.foundation.resolveWindow(query);
    const { groupIds } = await this.foundation.resolveMatchingGroupIds(query);
    const isConsolidated = !query.groupId;

    const ledger = await this.foundation.aggregateLedgerAsOf({
      fromDate: window.fromDate,
      asOfDate: window.asOfDate,
      groupIds,
      termId: query.termId,
      excludeInterGroupEliminations: isConsolidated,
    });

    const netCredit = (code: AccountCode): number =>
      ledger.byAccount.get(code)?.netCreditMinusDebitPaise ?? 0;
    const netDebit = (code: AccountCode): number =>
      ledger.byAccount.get(code)?.netDebitMinusCreditPaise ?? 0;

    const recognizedFundInterestIncomePaise = netCredit(AccountCode.FUND_INTEREST_INCOME);
    const recognizedPenaltyIncomePaise = netCredit(AccountCode.PENALTY_INCOME);
    const recognizedInternalInterestIncomePaise = isConsolidated
      ? 0
      : netCredit(AccountCode.INTER_GROUP_INTEREST_INCOME);
    const totalRecognizedIncomePaise =
      recognizedFundInterestIncomePaise +
      recognizedPenaltyIncomePaise +
      recognizedInternalInterestIncomePaise;

    const externalBorrowingInterestExpensePaise = netDebit(AccountCode.FINANCING_EXPENSE);
    const internalBorrowingInterestExpensePaise = isConsolidated
      ? 0
      : netDebit(AccountCode.INTER_GROUP_FINANCING_EXPENSE);
    const groupOperatingExpensesPaise = netDebit(AccountCode.GROUP_OPERATING_EXPENSE);
    const recognizedOperatingExpensesPaise =
      externalBorrowingInterestExpensePaise +
      internalBorrowingInterestExpensePaise +
      groupOperatingExpensesPaise;

    const profitBeforeMemberBenefitsPaise =
      totalRecognizedIncomePaise - recognizedOperatingExpensesPaise;
    const recognizedMemberBenefitExpensePaise = netDebit(AccountCode.MEMBER_BENEFIT_EXPENSE);
    const netProfitOrLossPaise =
      profitBeforeMemberBenefitsPaise - recognizedMemberBenefitExpensePaise;

    // Collected cash income & cash expenses shown separately (never mixed into accrual profit!)
    const collectedFundInterestPaise =
      ledger.byTxTypeCash.get(LedgerTransactionType.FUND_CHIT_INTEREST_COLLECTION)?.inflowsPaise ??
      0;
    const collectedPenaltiesPaise =
      ledger.byTxTypeCash.get(LedgerTransactionType.FUND_CHIT_PENALTY_COLLECTION)?.inflowsPaise ??
      0;
    const actualCashInterestPaidPaise =
      ledger.byTxTypeCash.get(LedgerTransactionType.BORROWING_INTEREST_PAYMENT)?.outflowsPaise ?? 0;
    const actualCashOperatingExpensesPaise =
      ledger.byTxTypeCash.get(LedgerTransactionType.FUND_CHIT_EXPENSE)?.outflowsPaise ?? 0;

    const summary = {
      reportClassification: 'MANAGEMENT_REPORT_PENDING_ACCOUNTANT_REVIEW',
      accountingBasis: 'ACCRUAL_BASIS',
      eliminatedInternalInterest: isConsolidated,
      accrualProfitAndLoss: {
        recognizedIncome: {
          fundInterestIncomePaise: recognizedFundInterestIncomePaise,
          penaltyIncomePaise: recognizedPenaltyIncomePaise,
          interGroupInterestIncomePaise: recognizedInternalInterestIncomePaise,
          totalRecognizedIncomePaise,
        },
        recognizedExpenses: {
          externalBorrowingInterestExpensePaise,
          interGroupFinancingExpensePaise: internalBorrowingInterestExpensePaise,
          groupOperatingExpensesPaise,
          totalExpensesBeforeBenefitsPaise: recognizedOperatingExpensesPaise,
        },
        profitBeforeMemberBenefitsPaise,
        recognizedMemberBenefitsPaise: recognizedMemberBenefitExpensePaise,
        netProfitOrLossPaise,
      },
      cashBasisReferenceOnly: {
        note: 'Cash basis figures below are informational only and NOT mixed with accrual P&L.',
        actualCollectedInterestPaise: collectedFundInterestPaise,
        actualCollectedPenaltiesPaise: collectedPenaltiesPaise,
        actualCashBorrowingInterestPaidPaise: actualCashInterestPaidPaise,
        actualCashGroupExpensesPaidPaise: actualCashOperatingExpensesPaise,
      },
      outstandingAsOfCutoff: {
        fundInterestReceivablePaise: netDebit(AccountCode.FUND_INTEREST_RECEIVABLE),
        penaltyReceivablePaise: netDebit(AccountCode.PENALTY_RECEIVABLE),
        externalBorrowingInterestPayablePaise: netCredit(AccountCode.INTEREST_PAYABLE),
      },
    };

    return this.foundation.envelope({
      reportType: 'FINANCIAL_PROFIT_AND_LOSS',
      asOfDate: window.asOfDate,
      filters: {
        fromDate: window.fromDate,
        toDate: window.toDate,
        groupId: query.groupId ?? null,
        termId: query.termId ?? null,
      },
      summary,
      data: [summary],
      warnings: [
        'Provisional management Profit & Loss report pending formal accountant sign-off. Savings collections, Regular Chit pool contributions, principal repayments, and borrowing receipts are excluded from income.',
      ],
    });
  }

  async getIncomeExpensesReport(query: CommonReportQueryDto): Promise<ReportEnvelope> {
    const res = await this.getProfitLossReport(query);
    return {
      ...res,
      reportType: 'FINANCIAL_INCOME_AND_EXPENSES',
    };
  }

  async getFinancialPositionReport(query: CommonReportQueryDto): Promise<ReportEnvelope> {
    const window = this.foundation.resolveWindow(query);
    const { groupIds } = await this.foundation.resolveMatchingGroupIds(query);
    const isConsolidated = !query.groupId;

    const ledger = await this.foundation.aggregateLedgerAsOf({
      asOfDate: window.asOfDate,
      groupIds,
      termId: query.termId,
      excludeInterGroupEliminations: isConsolidated,
    });

    const assets: Array<{ accountCode: string; accountName: string; balancePaise: number }> = [];
    const liabilities: Array<{ accountCode: string; accountName: string; balancePaise: number }> =
      [];
    const unclassified: Array<{
      accountCode: string;
      accountName: string;
      netDebitMinusCreditPaise: number;
    }> = [];

    let totalAssetsPaise = 0;
    let totalLiabilitiesPaise = 0;
    let totalIncomePaise = 0;
    let totalExpensePaise = 0;

    for (const [code, row] of ledger.byAccount.entries()) {
      if (
        isConsolidated &&
        (code === AccountCode.INTER_GROUP_RECEIVABLE ||
          code === AccountCode.INTER_GROUP_PAYABLE ||
          code === AccountCode.INTER_GROUP_INTEREST_RECEIVABLE ||
          code === AccountCode.INTER_GROUP_INTEREST_PAYABLE ||
          code === AccountCode.INTER_GROUP_INTEREST_INCOME ||
          code === AccountCode.INTER_GROUP_FINANCING_EXPENSE)
      ) {
        continue;
      }

      if (ASSET_ACCOUNTS.has(code)) {
        assets.push({
          accountCode: code,
          accountName: ACCOUNT_DISPLAY_NAMES[code],
          balancePaise: row.netDebitMinusCreditPaise,
        });
        totalAssetsPaise += row.netDebitMinusCreditPaise;
      } else if (LIABILITY_ACCOUNTS.has(code)) {
        liabilities.push({
          accountCode: code,
          accountName: ACCOUNT_DISPLAY_NAMES[code],
          balancePaise: row.netCreditMinusDebitPaise,
        });
        totalLiabilitiesPaise += row.netCreditMinusDebitPaise;
      } else if (
        code === AccountCode.FUND_INTEREST_INCOME ||
        code === AccountCode.PENALTY_INCOME ||
        code === AccountCode.INTER_GROUP_INTEREST_INCOME
      ) {
        totalIncomePaise += row.netCreditMinusDebitPaise;
      } else if (
        code === AccountCode.FINANCING_EXPENSE ||
        code === AccountCode.INTER_GROUP_FINANCING_EXPENSE ||
        code === AccountCode.MEMBER_BENEFIT_EXPENSE ||
        code === AccountCode.GROUP_OPERATING_EXPENSE
      ) {
        totalExpensePaise += row.netDebitMinusCreditPaise;
      } else {
        unclassified.push({
          accountCode: code,
          accountName: ACCOUNT_DISPLAY_NAMES[code] ?? code,
          netDebitMinusCreditPaise: row.netDebitMinusCreditPaise,
        });
      }
    }

    const recognizedNetSurplusOrDeficitPaise = totalIncomePaise - totalExpensePaise;
    const rows = [
      ...assets.map((a) => ({ section: 'ASSET', ...a })),
      ...liabilities.map((l) => ({ section: 'LIABILITY', ...l })),
      ...unclassified.map((u) => ({
        section: 'UNCLASSIFIED_OR_ADJUSTMENT',
        accountCode: u.accountCode,
        accountName: u.accountName,
        balancePaise: u.netDebitMinusCreditPaise,
      })),
    ];

    return this.foundation.envelope({
      reportType: 'FINANCIAL_POSITION_PROVISIONAL',
      asOfDate: window.asOfDate,
      filters: { groupId: query.groupId ?? null, termId: query.termId ?? null },
      summary: {
        reportStatus: 'PROVISIONAL_MANAGEMENT_FINANCIAL_POSITION',
        totalAssetsPaise,
        totalLiabilitiesPaise,
        recognizedRetainedSurplusOrDeficitPaise: recognizedNetSurplusOrDeficitPaise,
        unclassifiedAccountBalances: unclassified,
      },
      data: rows,
      warnings: [
        'Provisional Financial Position generated from operational cash-clearing and accrual ledger accounts. Formal statutory Balance Sheet requires accountant sign-off and opening equity/capital mapping.',
      ],
    });
  }

  async getOutstandingDuesReport(query: CommonReportQueryDto): Promise<ReportEnvelope> {
    const window = this.foundation.resolveWindow(query);
    const { groupIds } = await this.foundation.resolveMatchingGroupIds(query);

    const [
      regObls,
      fcObls,
      fcAgreements,
      fcInterestDues,
      fcPenalties,
      borrowings,
      borrowingDues,
      regMaturities,
      fcSettlements,
    ] = await Promise.all([
      this.regOblModel
        .find({
          groupId: { $in: groupIds },
          paymentStatus: { $ne: ObligationPaymentStatus.PAID },
        })
        .exec(),
      this.fcOblModel
        .find({ groupId: { $in: groupIds }, outstandingAmountPaise: { $gt: 0 } })
        .exec(),
      this.fcAgreementModel
        .find({ groupId: { $in: groupIds }, outstandingPrincipalPaise: { $gt: 0 } })
        .exec(),
      this.fcInterestDueModel
        .find({ groupId: { $in: groupIds }, outstandingInterestPaise: { $gt: 0 } })
        .exec(),
      this.fcPenaltyModel
        .find({
          groupId: { $in: groupIds },
          status: { $ne: PenaltyStatus.WAIVED },
          outstandingPenaltyAmountPaise: { $gt: 0 },
        })
        .exec(),
      this.borrowingModel
        .find({
          borrowingGroupId: { $in: groupIds },
          sourceType: BorrowingSourceType.EXTERNAL,
          outstandingPrincipalPaise: { $gt: 0 },
        })
        .exec(),
      this.borrowingInterestDueModel
        .find({
          borrowingGroupId: { $in: groupIds },
          sourceType: BorrowingSourceType.EXTERNAL,
          interestOutstandingPaise: { $gt: 0 },
        })
        .exec(),
      this.regMaturityModel
        .find({
          groupId: { $in: groupIds },
          disbursementStatus: { $ne: MaturityDisbursementStatus.DISBURSED },
        })
        .exec(),
      this.fcSettlementModel
        .find({
          groupId: { $in: groupIds },
          settlementStatus: { $ne: FundChitSettlementStatus.SETTLED },
        })
        .exec(),
    ]);

    const items: Array<Record<string, unknown>> = [];

    for (const o of regObls) {
      const amount = Math.max(0, o.totalDuePaise - o.paidAmountPaise);
      if (amount <= 0) continue;
      const aging = classifyOverdueBucket(o.dueDate, window.asOfDate);
      items.push({
        direction: 'RECEIVABLE',
        category: 'REGULAR_CHIT_CONTRIBUTION_DUE',
        referenceCode: o.obligationCode,
        groupId: o.groupId.toString(),
        dueDate: o.dueDate,
        outstandingPaise: amount,
        agingBucket: aging.bucket,
        daysOverdue: aging.daysOverdue,
      });
    }

    for (const o of fcObls) {
      const aging = classifyOverdueBucket(o.effectivePaymentDeadline, window.asOfDate);
      items.push({
        direction: 'RECEIVABLE',
        category: 'FUND_CHIT_SAVINGS_DUE',
        referenceCode: o.obligationCode,
        groupId: o.groupId.toString(),
        dueDate: o.effectivePaymentDeadline,
        outstandingPaise: o.outstandingAmountPaise,
        agingBucket: aging.bucket,
        daysOverdue: aging.daysOverdue,
      });
    }

    for (const ag of fcAgreements) {
      // Member fund principal has no fixed contractual repayment deadline -> never falsely classified overdue
      const aging = classifyOverdueBucket(null, window.asOfDate);
      items.push({
        direction: 'RECEIVABLE',
        category: 'MEMBER_FUND_PRINCIPAL_OUTSTANDING',
        referenceCode: ag.agreementCode,
        groupId: ag.groupId.toString(),
        dueDate: null,
        outstandingPaise: ag.outstandingPrincipalPaise,
        agingBucket: aging.bucket,
        daysOverdue: 0,
      });
    }

    for (const d of fcInterestDues) {
      const aging = classifyOverdueBucket(d.effectivePaymentDeadline, window.asOfDate);
      items.push({
        direction: 'RECEIVABLE',
        category: 'FUND_INTEREST_OUTSTANDING',
        referenceCode: d.interestDueCode,
        groupId: d.groupId.toString(),
        dueDate: d.effectivePaymentDeadline,
        outstandingPaise: d.outstandingInterestPaise,
        agingBucket: aging.bucket,
        daysOverdue: aging.daysOverdue,
      });
    }

    for (const p of fcPenalties) {
      const aging = classifyOverdueBucket(p.assessmentDate, window.asOfDate);
      items.push({
        direction: 'RECEIVABLE',
        category: 'PENALTY_OUTSTANDING',
        referenceCode: p.penaltyCode,
        groupId: p.groupId.toString(),
        dueDate: p.assessmentDate,
        outstandingPaise: p.outstandingPenaltyAmountPaise,
        agingBucket: aging.bucket,
        daysOverdue: aging.daysOverdue,
      });
    }

    for (const b of borrowings) {
      const aging = classifyOverdueBucket(null, window.asOfDate);
      items.push({
        direction: 'PAYABLE',
        category: 'EXTERNAL_BORROWING_PRINCIPAL',
        referenceCode: b.borrowingCode,
        groupId: b.borrowingGroupId.toString(),
        dueDate: null,
        outstandingPaise: b.outstandingPrincipalPaise,
        agingBucket: aging.bucket,
        daysOverdue: 0,
      });
    }

    for (const bd of borrowingDues) {
      const aging = classifyOverdueBucket(bd.dueDate, window.asOfDate);
      items.push({
        direction: 'PAYABLE',
        category: 'EXTERNAL_BORROWING_INTEREST',
        referenceCode: bd.interestDueCode,
        groupId: bd.borrowingGroupId.toString(),
        dueDate: bd.dueDate,
        outstandingPaise: bd.interestOutstandingPaise,
        agingBucket: aging.bucket,
        daysOverdue: aging.daysOverdue,
      });
    }

    for (const m of regMaturities) {
      const aging = classifyOverdueBucket(m.maturityDate, window.asOfDate);
      items.push({
        direction: 'PAYABLE',
        category: 'PENDING_MATURITY_SETTLEMENT',
        referenceCode: m.settlementCode,
        groupId: m.groupId.toString(),
        dueDate: m.maturityDate,
        outstandingPaise: m.grossEntitlementPaise,
        agingBucket: aging.bucket,
        daysOverdue: aging.daysOverdue,
      });
    }

    for (const st of fcSettlements) {
      if (st.pendingSettlementPaise <= 0) continue;
      items.push({
        direction: 'PAYABLE',
        category:
          String(st.settlementType) === 'EARLY_EXIT'
            ? 'PENDING_EARLY_EXIT_REFUND'
            : 'PENDING_MATURITY_SETTLEMENT',
        referenceCode: st.settlementCode,
        groupId: st.groupId.toString(),
        dueDate: null,
        outstandingPaise: st.pendingSettlementPaise,
        agingBucket: classifyOverdueBucket(null, window.asOfDate).bucket,
        daysOverdue: 0,
      });
    }

    const receivables = items.filter((i) => i.direction === 'RECEIVABLE');
    const payables = items.filter((i) => i.direction === 'PAYABLE');

    const sumCat = (cat: string): number =>
      items.filter((i) => i.category === cat).reduce((s, i) => s + Number(i.outstandingPaise), 0);

    return this.foundation.envelope({
      reportType: 'FINANCIAL_OUTSTANDING_DUES',
      asOfDate: window.asOfDate,
      filters: { groupId: query.groupId ?? null },
      summary: {
        receivablesOwedToBusiness: {
          regularChitContributionDuesPaise: sumCat('REGULAR_CHIT_CONTRIBUTION_DUE'),
          fundChitSavingsDuesPaise: sumCat('FUND_CHIT_SAVINGS_DUE'),
          memberFundPrincipalOutstandingPaise: sumCat('MEMBER_FUND_PRINCIPAL_OUTSTANDING'),
          fundInterestOutstandingPaise: sumCat('FUND_INTEREST_OUTSTANDING'),
          penaltyOutstandingPaise: sumCat('PENALTY_OUTSTANDING'),
          totalReceivablesPaise: receivables.reduce((s, i) => s + Number(i.outstandingPaise), 0),
        },
        payablesOwedByBusiness: {
          externalBorrowingPrincipalPaise: sumCat('EXTERNAL_BORROWING_PRINCIPAL'),
          externalBorrowingInterestPaise: sumCat('EXTERNAL_BORROWING_INTEREST'),
          pendingMaturitySettlementsPaise: sumCat('PENDING_MATURITY_SETTLEMENT'),
          pendingEarlyExitRefundsPaise: sumCat('PENDING_EARLY_EXIT_REFUND'),
          totalPayablesPaise: payables.reduce((s, i) => s + Number(i.outstandingPaise), 0),
        },
      },
      data: items,
    });
  }

  async getReceivablesReport(query: CommonReportQueryDto): Promise<ReportEnvelope> {
    const full = await this.getOutstandingDuesReport(query);
    const receivables = full.data.filter((d) => d.direction === 'RECEIVABLE');
    return {
      ...full,
      reportType: 'FINANCIAL_RECEIVABLES',
      summary: (full.summary as { receivablesOwedToBusiness: Record<string, unknown> })
        .receivablesOwedToBusiness,
      data: receivables,
    };
  }

  async getPayablesReport(query: CommonReportQueryDto): Promise<ReportEnvelope> {
    const full = await this.getOutstandingDuesReport(query);
    const payables = full.data.filter((d) => d.direction === 'PAYABLE');
    return {
      ...full,
      reportType: 'FINANCIAL_PAYABLES',
      summary: (full.summary as { payablesOwedByBusiness: Record<string, unknown> })
        .payablesOwedByBusiness,
      data: payables,
    };
  }

  async getTrialBalanceReport(query: CommonReportQueryDto): Promise<ReportEnvelope> {
    const window = this.foundation.resolveWindow(query);
    const { groupIds } = await this.foundation.resolveMatchingGroupIds(query);

    const ledger = await this.foundation.aggregateLedgerAsOf({
      fromDate: window.fromDate,
      asOfDate: window.asOfDate,
      groupIds,
      termId: query.termId,
      excludeInterGroupEliminations: false,
    });

    const rows = Array.from(ledger.byAccount.values())
      .sort((a, b) => a.accountCode.localeCompare(b.accountCode))
      .map((r) => ({
        accountCode: r.accountCode,
        accountName: ACCOUNT_DISPLAY_NAMES[r.accountCode] ?? r.accountCode,
        totalDebitsPaise: r.totalDebitsPaise,
        totalCreditsPaise: r.totalCreditsPaise,
        netDebitBalancePaise: r.netDebitMinusCreditPaise > 0 ? r.netDebitMinusCreditPaise : 0,
        netCreditBalancePaise: r.netCreditMinusDebitPaise > 0 ? r.netCreditMinusDebitPaise : 0,
      }));

    const totalDebitsPaise = rows.reduce((s, r) => s + r.totalDebitsPaise, 0);
    const totalCreditsPaise = rows.reduce((s, r) => s + r.totalCreditsPaise, 0);
    const isBalanced = totalDebitsPaise === totalCreditsPaise;

    return this.foundation.envelope({
      reportType: 'FINANCIAL_TRIAL_BALANCE',
      asOfDate: window.asOfDate,
      filters: {
        fromDate: window.fromDate,
        toDate: window.toDate,
        groupId: query.groupId ?? null,
        termId: query.termId ?? null,
      },
      summary: {
        accountCount: rows.length,
        totalDebitsPaise,
        totalCreditsPaise,
        variancePaise: totalDebitsPaise - totalCreditsPaise,
        isBalanced,
      },
      data: rows,
      warnings: isBalanced
        ? []
        : [
            `CRITICAL: Trial balance is unbalanced by ${totalDebitsPaise - totalCreditsPaise} paise.`,
          ],
    });
  }

  async getLedgerReport(query: CommonReportQueryDto): Promise<ReportEnvelope> {
    const window = this.foundation.resolveWindow(query);
    const { groupIds, groupMap } = await this.foundation.resolveMatchingGroupIds(query);
    const groupIdSet = new Set(groupIds.map((id) => id.toString()));

    const filter: Record<string, unknown> = { 'entries.groupId': { $in: groupIds } };
    if (query.termId) filter['entries.termId'] = new Types.ObjectId(query.termId);
    if (query.accountCode) filter['entries.accountCode'] = query.accountCode;
    if (window.fromDate || window.asOfDate) {
      const range: Record<string, string> = {};
      if (window.fromDate) range.$gte = window.fromDate;
      if (window.asOfDate) range.$lte = window.asOfDate;
      filter.effectiveDate = range;
    }

    const docs = await this.ledgerModel
      .find(filter)
      .sort({ effectiveDate: -1, postedAt: -1 })
      .exec();

    const rows: Array<Record<string, unknown>> = [];
    let totalDebitsPaise = 0;
    let totalCreditsPaise = 0;

    for (const tx of docs) {
      for (const e of tx.entries) {
        if (!groupIdSet.has(e.groupId.toString())) continue;
        if (query.termId && e.termId?.toString() !== query.termId) continue;
        if (query.accountCode && String(e.accountCode) !== query.accountCode) continue;

        totalDebitsPaise += e.debitPaise;
        totalCreditsPaise += e.creditPaise;
        const g = groupMap.get(e.groupId.toString());
        rows.push({
          transactionCode: tx.transactionCode,
          transactionDate: tx.effectiveDate,
          postedAt: tx.postedAt,
          sourceModule: tx.transactionType,
          referenceType: tx.referenceType,
          sourceReference: tx.referenceId,
          groupId: e.groupId.toString(),
          groupCode: g?.groupCode ?? null,
          groupName: g?.name ?? null,
          termId: e.termId ? e.termId.toString() : null,
          accountCode: e.accountCode,
          accountName: ACCOUNT_DISPLAY_NAMES[e.accountCode] ?? e.accountCode,
          debitPaise: e.debitPaise,
          creditPaise: e.creditPaise,
          postedStatus: 'POSTED',
          reversalReference: tx.reversalOfTransactionId
            ? tx.reversalOfTransactionId.toString()
            : null,
        });
      }
    }

    const { items, pagination } = this.foundation.paginateAndSort(rows, query, [
      'transactionDate',
      'debitPaise',
      'creditPaise',
      'accountCode',
    ]);

    return this.foundation.envelope({
      reportType: 'FINANCIAL_LEDGER',
      asOfDate: window.asOfDate,
      filters: {
        fromDate: window.fromDate,
        toDate: window.toDate,
        groupId: query.groupId ?? null,
        termId: query.termId ?? null,
        accountCode: query.accountCode ?? null,
      },
      summary: {
        entryLineCount: rows.length,
        totalDebitsPaise,
        totalCreditsPaise,
        isBalanced: totalDebitsPaise === totalCreditsPaise,
      },
      data: items,
      pagination,
    });
  }

  async getConsolidatedReport(query: CommonReportQueryDto): Promise<ReportEnvelope> {
    const window = this.foundation.resolveWindow(query);
    const data = await this.legacyReportsService.getConsolidatedReport();
    return this.foundation.envelope({
      reportType: 'FINANCIAL_CONSOLIDATED',
      asOfDate: window.asOfDate,
      filters: {},
      summary: data,
      data: [data],
    });
  }
}
