import { BadRequestException, Injectable } from '@nestjs/common';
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
import { DashboardQueryDto } from '@/modules/dashboard/dto/dashboard-query.dto';
import { EnrollmentStatus } from '@/modules/enrollments/enums/enrollment-status.enum';
import { Enrollment, EnrollmentDocument } from '@/modules/enrollments/schemas/enrollment.schema';
import {
  FundChitCycle,
  FundChitCycleDocument,
} from '@/modules/fund-chit/calendar/schemas/fund-chit-cycle.schema';
import {
  FundChitPayment,
  FundChitPaymentDocument,
} from '@/modules/fund-chit/collections/schemas/fund-chit-payment.schema';
import {
  EarlyExitRequestStatus,
  FundChitEnrollmentStatus,
  FundChitExpenseApprovalStatus,
  FundChitSettlementStatus,
  FundChitTermStatus,
  FundRequestStatus,
  LateReviewStatus,
  PenaltyStatus,
} from '@/modules/fund-chit/common/enums/fund-chit.enum';
import {
  FundChitEarlyExitRequest,
  FundChitEarlyExitRequestDocument,
} from '@/modules/fund-chit/early-exit/schemas/fund-chit-early-exit-request.schema';
import {
  FundChitEnrollment,
  FundChitEnrollmentDocument,
} from '@/modules/fund-chit/enrollments/schemas/fund-chit-enrollment.schema';
import {
  FundChitExpense,
  FundChitExpenseDocument,
} from '@/modules/fund-chit/expenses/schemas/fund-chit-expense.schema';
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
  FundInterestPayment,
  FundInterestPaymentDocument,
} from '@/modules/fund-chit/fund-interest/schemas/fund-interest-payment.schema';
import {
  FundRequest,
  FundRequestDocument,
} from '@/modules/fund-chit/fund-requests/schemas/fund-request.schema';
import {
  FundChitGroup,
  FundChitGroupDocument,
} from '@/modules/fund-chit/groups/schemas/fund-chit-group.schema';
import {
  FundChitObligation,
  FundChitObligationDocument,
} from '@/modules/fund-chit/obligations/schemas/fund-chit-obligation.schema';
import {
  FundChitPenaltyPayment,
  FundChitPenaltyPaymentDocument,
} from '@/modules/fund-chit/penalties/schemas/fund-chit-penalty-payment.schema';
import {
  FundChitPenalty,
  FundChitPenaltyDocument,
} from '@/modules/fund-chit/penalties/schemas/fund-chit-penalty.schema';
import {
  FundPrincipalRepayment,
  FundPrincipalRepaymentDocument,
} from '@/modules/fund-chit/principal-repayments/schemas/fund-principal-repayment.schema';
import {
  FundChitMaturityCalculation,
  FundChitMaturityCalculationDocument,
} from '@/modules/fund-chit/savings-interest/schemas/fund-chit-maturity-calculation.schema';
import {
  FundChitSettlementPayment,
  FundChitSettlementPaymentDocument,
} from '@/modules/fund-chit/settlements/schemas/fund-chit-settlement-payment.schema';
import {
  FundChitSettlement,
  FundChitSettlementDocument,
} from '@/modules/fund-chit/settlements/schemas/fund-chit-settlement.schema';
import {
  FundChitTerm,
  FundChitTermDocument,
} from '@/modules/fund-chit/terms/schemas/fund-chit-term.schema';
import { FundReservationStatus } from '@/modules/fund-reservations/enums/fund-reservation.enum';
import {
  FundReservation,
  FundReservationDocument,
} from '@/modules/fund-reservations/schemas/fund-reservation.schema';
import { GroupStatus } from '@/modules/groups/enums/group-status.enum';
import { GroupType } from '@/modules/groups/enums/group-type.enum';
import { Group, GroupDocument } from '@/modules/groups/schemas/group.schema';
import { AccountCode, LedgerTransactionType } from '@/modules/ledger/enums/ledger.enum';
import {
  FinancialLedger,
  FinancialLedgerDocument,
} from '@/modules/ledger/schemas/financial-ledger.schema';
import {
  MaturityDisbursementStatus,
  MaturityReviewStatus,
} from '@/modules/maturity-settlements/enums/maturity-settlement.enum';
import {
  MaturitySettlement,
  MaturitySettlementDocument,
} from '@/modules/maturity-settlements/schemas/maturity-settlement.schema';
import { MemberStatus } from '@/modules/members/enums/member-status.enum';
import { Member, MemberDocument } from '@/modules/members/schemas/member.schema';
import { ObligationPaymentStatus } from '@/modules/obligations/enums/obligation-payment-status.enum';
import {
  MonthlyObligation,
  MonthlyObligationDocument,
} from '@/modules/obligations/schemas/monthly-obligation.schema';
import { PaymentStatus } from '@/modules/payments/enums/payment.enum';
import { Payment, PaymentDocument } from '@/modules/payments/schemas/payment.schema';
import { PayoutRequestStatus } from '@/modules/payout-requests/enums/payout-request-status.enum';
import {
  PayoutRequest,
  PayoutRequestDocument,
} from '@/modules/payout-requests/schemas/payout-request.schema';
import { PayoutRecordStatus } from '@/modules/payouts/enums/payout.enum';
import { Payout, PayoutDocument } from '@/modules/payouts/schemas/payout.schema';
import { TrendGranularity } from '@/modules/reports/enums/report.enum';
import { ReportingFoundationService } from '@/modules/reports/services/reporting-foundation.service';
import { ReportEnvelope } from '@/modules/reports/types/report-metadata.types';
import { addIsoDays, enumerateTrendBuckets } from '@/modules/reports/utils/reporting.util';

@Injectable()
export class AdminDashboardService {
  constructor(
    private readonly foundation: ReportingFoundationService,
    @InjectModel(Member.name) private readonly memberModel: Model<MemberDocument>,
    @InjectModel(Group.name) private readonly groupModel: Model<GroupDocument>,
    @InjectModel(Enrollment.name) private readonly enrollmentModel: Model<EnrollmentDocument>,
    @InjectModel(MonthlyObligation.name)
    private readonly obligationModel: Model<MonthlyObligationDocument>,
    @InjectModel(Payment.name) private readonly paymentModel: Model<PaymentDocument>,
    @InjectModel(PayoutRequest.name)
    private readonly payoutRequestModel: Model<PayoutRequestDocument>,
    @InjectModel(Payout.name) private readonly payoutModel: Model<PayoutDocument>,
    @InjectModel(MaturitySettlement.name)
    private readonly maturityModel: Model<MaturitySettlementDocument>,
    @InjectModel(FundReservation.name)
    private readonly reservationModel: Model<FundReservationDocument>,
    @InjectModel(FinancialLedger.name)
    private readonly ledgerModel: Model<FinancialLedgerDocument>,
    @InjectModel(Borrowing.name) private readonly borrowingModel: Model<BorrowingDocument>,
    @InjectModel(BorrowingReceipt.name)
    private readonly borrowingReceiptModel: Model<BorrowingReceiptDocument>,
    @InjectModel(BorrowingInterestDue.name)
    private readonly borrowingInterestDueModel: Model<BorrowingInterestDueDocument>,
    @InjectModel(InterestPayment.name)
    private readonly borrowingInterestPayModel: Model<InterestPaymentDocument>,
    @InjectModel(PrincipalRepayment.name)
    private readonly borrowingRepayModel: Model<PrincipalRepaymentDocument>,
    @InjectModel(FundChitGroup.name) private readonly fcGroupModel: Model<FundChitGroupDocument>,
    @InjectModel(FundChitTerm.name) private readonly fcTermModel: Model<FundChitTermDocument>,
    @InjectModel(FundChitCycle.name) private readonly fcCycleModel: Model<FundChitCycleDocument>,
    @InjectModel(FundChitEnrollment.name)
    private readonly fcEnrollmentModel: Model<FundChitEnrollmentDocument>,
    @InjectModel(FundChitObligation.name)
    private readonly fcObligationModel: Model<FundChitObligationDocument>,
    @InjectModel(FundChitPayment.name)
    private readonly fcPaymentModel: Model<FundChitPaymentDocument>,
    @InjectModel(FundChitPenalty.name)
    private readonly fcPenaltyModel: Model<FundChitPenaltyDocument>,
    @InjectModel(FundChitPenaltyPayment.name)
    private readonly fcPenaltyPayModel: Model<FundChitPenaltyPaymentDocument>,
    @InjectModel(FundRequest.name) private readonly fcRequestModel: Model<FundRequestDocument>,
    @InjectModel(FundAgreement.name)
    private readonly fcAgreementModel: Model<FundAgreementDocument>,
    @InjectModel(FundDisbursement.name)
    private readonly fcDisbursementModel: Model<FundDisbursementDocument>,
    @InjectModel(FundInterestDue.name)
    private readonly fcInterestDueModel: Model<FundInterestDueDocument>,
    @InjectModel(FundInterestPayment.name)
    private readonly fcInterestPayModel: Model<FundInterestPaymentDocument>,
    @InjectModel(FundPrincipalRepayment.name)
    private readonly fcRepaymentModel: Model<FundPrincipalRepaymentDocument>,
    @InjectModel(FundChitMaturityCalculation.name)
    private readonly fcCalcModel: Model<FundChitMaturityCalculationDocument>,
    @InjectModel(FundChitSettlement.name)
    private readonly fcSettlementModel: Model<FundChitSettlementDocument>,
    @InjectModel(FundChitSettlementPayment.name)
    private readonly fcSettlementPayModel: Model<FundChitSettlementPaymentDocument>,
    @InjectModel(FundChitEarlyExitRequest.name)
    private readonly fcEarlyExitModel: Model<FundChitEarlyExitRequestDocument>,
    @InjectModel(FundChitExpense.name)
    private readonly fcExpenseModel: Model<FundChitExpenseDocument>,
  ) {}

  async getOperationalSummary(query: DashboardQueryDto): Promise<ReportEnvelope> {
    const window = this.foundation.resolveWindow(query);
    const { groupIds } = await this.foundation.resolveMatchingGroupIds(query);

    const [
      members,
      regularGroups,
      fcGroups,
      fcTerms,
      regEnrollments,
      fcEnrollments,
      payoutRequests,
      fcRequests,
      regMaturity,
      fcMaturity,
      fcOblReviews,
      fcCalcs,
      fcExpenses,
      fcEarlyExits,
    ] = await Promise.all([
      this.memberModel.find({}, { status: 1, userId: 1 }).exec(),
      this.groupModel.find({ _id: { $in: groupIds }, type: GroupType.FIXED_CHIT }).exec(),
      this.fcGroupModel.find({ _id: { $in: groupIds } }).exec(),
      this.fcTermModel.find({ groupId: { $in: groupIds } }).exec(),
      this.enrollmentModel.find({ groupId: { $in: groupIds } }).exec(),
      this.fcEnrollmentModel.find({ groupId: { $in: groupIds } }).exec(),
      this.payoutRequestModel.find({ groupId: { $in: groupIds } }).exec(),
      this.fcRequestModel.find({ groupId: { $in: groupIds } }).exec(),
      this.maturityModel.find({ groupId: { $in: groupIds } }).exec(),
      this.fcSettlementModel.find({ groupId: { $in: groupIds } }).exec(),
      this.fcObligationModel
        .countDocuments({
          groupId: { $in: groupIds },
          latePaymentReviewStatus: LateReviewStatus.REVIEW_REQUIRED,
        })
        .exec(),
      this.fcCalcModel
        .countDocuments({
          groupId: { $in: groupIds },
          pendingEligibilityReviews: { $gt: 0 },
        })
        .exec(),
      this.fcExpenseModel
        .countDocuments({
          groupId: { $in: groupIds },
          approvalStatus: FundChitExpenseApprovalStatus.PENDING,
        })
        .exec(),
      this.fcEarlyExitModel
        .countDocuments({
          groupId: { $in: groupIds },
          status: EarlyExitRequestStatus.PENDING,
        })
        .exec(),
    ]);

    const distinctMemberIds = new Set<string>();
    for (const e of regEnrollments) {
      if (e.status !== EnrollmentStatus.CANCELLED) {
        distinctMemberIds.add(e.memberId.toString());
      }
    }
    for (const e of fcEnrollments) {
      if (e.status !== FundChitEnrollmentStatus.CANCELLED) {
        distinctMemberIds.add(e.memberId.toString());
      }
    }

    const activeRegEnrollments = regEnrollments.filter((e) => e.status === EnrollmentStatus.ACTIVE);
    const activeFcEnrollments = fcEnrollments.filter(
      (e) => e.status === FundChitEnrollmentStatus.ACTIVE,
    );

    const pendingPayoutRequests = payoutRequests.filter((p) =>
      [
        PayoutRequestStatus.PENDING,
        PayoutRequestStatus.APPROVED,
        PayoutRequestStatus.AWAITING_FUNDS,
        PayoutRequestStatus.RESERVED,
      ].includes(p.status),
    ).length;

    const pendingFundRequests = fcRequests.filter((r) =>
      [
        FundRequestStatus.PENDING,
        FundRequestStatus.UNDER_REVIEW,
        FundRequestStatus.PROPOSED,
        FundRequestStatus.AWAITING_MEMBER_ACCEPTANCE,
        FundRequestStatus.ACCEPTED,
        FundRequestStatus.APPROVED,
        FundRequestStatus.AWAITING_FUNDS,
      ].includes(r.status),
    ).length;

    const pendingRegMaturity = regMaturity.filter(
      (m) => m.disbursementStatus !== MaturityDisbursementStatus.DISBURSED,
    ).length;
    const pendingFcMaturity = fcMaturity.filter(
      (s) => s.settlementStatus !== FundChitSettlementStatus.SETTLED,
    ).length;

    const pendingMaturityReviews =
      regMaturity.filter((m) => m.reviewStatus === MaturityReviewStatus.REVIEW_REQUIRED).length +
      fcMaturity.filter((s) => s.reviewStatus === LateReviewStatus.REVIEW_REQUIRED).length;

    const summary = {
      totalRegisteredMembers: members.length,
      activeMembers: members.filter((m) => m.status === MemberStatus.ACTIVE).length,
      inactiveMembers: members.filter((m) => m.status !== MemberStatus.ACTIVE).length,
      membersWithLoginAccess: members.filter((m) => m.userId !== null).length,
      totalDistinctEnrolledMembers: distinctMemberIds.size,
      totalRegularChitGroups: regularGroups.length,
      activeRegularChitGroups: regularGroups.filter((g) => g.status === GroupStatus.ACTIVE).length,
      totalFundChitGroups: fcGroups.length,
      activeFundChitTerms: fcTerms.filter((t) => t.status === FundChitTermStatus.ACTIVE).length,
      maturedTerms: fcTerms.filter((t) => t.status === FundChitTermStatus.MATURED).length,
      financiallyClosedTerms: fcTerms.filter(
        (t) => t.status === FundChitTermStatus.FINANCIALLY_CLOSED,
      ).length,
      totalEnrollments: regEnrollments.length + fcEnrollments.length,
      activeEnrollments: activeRegEnrollments.length + activeFcEnrollments.length,
      enrollmentBreakdown: {
        regularChitTotal: regEnrollments.length,
        regularChitActive: activeRegEnrollments.length,
        fundChitTotal: fcEnrollments.length,
        fundChitActive: activeFcEnrollments.length,
      },
      pendingPayoutRequests,
      pendingFundRequests,
      pendingMaturitySettlements: pendingRegMaturity + pendingFcMaturity,
      pendingFinancialReviews:
        fcOblReviews + fcCalcs + fcExpenses + fcEarlyExits + pendingMaturityReviews,
    };

    return this.foundation.envelope({
      reportType: 'ADMIN_OPERATIONAL_DASHBOARD',
      asOfDate: window.asOfDate,
      filters: { groupType: query.groupType ?? 'ALL', groupId: query.groupId ?? null },
      summary,
      data: [summary],
    });
  }

  async getFinancialSummary(query: DashboardQueryDto): Promise<ReportEnvelope> {
    const window = this.foundation.resolveWindow(query);
    const todayIst = this.foundation.clock.getTodayIstIsoDate();
    const currentMonthYm = todayIst.slice(0, 7);
    const { groupIds } = await this.foundation.resolveMatchingGroupIds(query);

    const warnings: string[] = [
      'Chart of accounts uses provisional operational cash-clearing classifications; CASH_BANK combines cash and bank into one ledger account.',
    ];

    const openingCutoff = window.fromDate ? addIsoDays(window.fromDate, -1) : null;

    const [
      openingLedger,
      periodLedger,
      closingLedger,
      reservations,
      regPaymentsToday,
      fcPaymentsToday,
      fcIntToday,
      fcPenToday,
      regPaymentsMonth,
      fcPaymentsMonth,
      fcIntMonth,
      fcPenMonth,
      regObls,
      fcObls,
      fcPenalties,
      fcAgreements,
      borrowings,
      borrowingDues,
      regMaturities,
      fcSettlements,
    ] = await Promise.all([
      openingCutoff
        ? this.foundation.aggregateLedgerAsOf({
            asOfDate: openingCutoff,
            groupIds,
            termId: query.termId,
            excludeInterGroupEliminations: !query.groupId,
          })
        : Promise.resolve(null),
      this.foundation.aggregateLedgerAsOf({
        fromDate: window.fromDate,
        asOfDate: window.asOfDate,
        groupIds,
        termId: query.termId,
        excludeInterGroupEliminations: !query.groupId,
      }),
      this.foundation.aggregateLedgerAsOf({
        asOfDate: window.asOfDate,
        groupIds,
        termId: query.termId,
        excludeInterGroupEliminations: !query.groupId,
      }),
      this.reservationModel.find({ groupId: { $in: groupIds } }).exec(),
      this.paymentModel
        .find(
          { groupId: { $in: groupIds }, paymentDate: todayIst, status: PaymentStatus.CONFIRMED },
          { receivedAmountPaise: 1 },
        )
        .exec(),
      this.fcPaymentModel
        .find(
          { groupId: { $in: groupIds }, paymentDate: todayIst, status: PaymentStatus.CONFIRMED },
          { receivedAmountPaise: 1 },
        )
        .exec(),
      this.fcInterestPayModel
        .find({ groupId: { $in: groupIds }, paymentDate: todayIst }, { paidAmountPaise: 1 })
        .exec(),
      this.fcPenaltyPayModel
        .find({ groupId: { $in: groupIds }, paymentDate: todayIst }, { receivedAmountPaise: 1 })
        .exec(),
      this.paymentModel
        .find(
          {
            groupId: { $in: groupIds },
            paymentDate: { $gte: `${currentMonthYm}-01`, $lte: `${currentMonthYm}-31` },
            status: PaymentStatus.CONFIRMED,
          },
          { receivedAmountPaise: 1 },
        )
        .exec(),
      this.fcPaymentModel
        .find(
          {
            groupId: { $in: groupIds },
            paymentDate: { $gte: `${currentMonthYm}-01`, $lte: `${currentMonthYm}-31` },
            status: PaymentStatus.CONFIRMED,
          },
          { receivedAmountPaise: 1 },
        )
        .exec(),
      this.fcInterestPayModel
        .find(
          {
            groupId: { $in: groupIds },
            paymentDate: { $gte: `${currentMonthYm}-01`, $lte: `${currentMonthYm}-31` },
          },
          { paidAmountPaise: 1 },
        )
        .exec(),
      this.fcPenaltyPayModel
        .find(
          {
            groupId: { $in: groupIds },
            paymentDate: { $gte: `${currentMonthYm}-01`, $lte: `${currentMonthYm}-31` },
          },
          { receivedAmountPaise: 1 },
        )
        .exec(),
      this.obligationModel
        .find({ groupId: { $in: groupIds } }, { totalDuePaise: 1, paidAmountPaise: 1 })
        .exec(),
      this.fcObligationModel
        .find({ groupId: { $in: groupIds } }, { outstandingAmountPaise: 1 })
        .exec(),
      this.fcPenaltyModel
        .find(
          { groupId: { $in: groupIds }, status: { $ne: PenaltyStatus.WAIVED } },
          { outstandingPenaltyAmountPaise: 1 },
        )
        .exec(),
      this.fcAgreementModel
        .find({ groupId: { $in: groupIds } }, { outstandingPrincipalPaise: 1 })
        .exec(),
      this.borrowingModel
        .find({
          borrowingGroupId: { $in: groupIds },
          sourceType: BorrowingSourceType.EXTERNAL,
          agreementStatus: { $ne: BorrowingAgreementStatus.CANCELLED },
        })
        .exec(),
      this.borrowingInterestDueModel
        .find({
          borrowingGroupId: { $in: groupIds },
          sourceType: BorrowingSourceType.EXTERNAL,
        })
        .exec(),
      this.maturityModel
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

    const openingCashBalancePaise = openingLedger
      ? openingLedger.cashInflowsPaise - openingLedger.cashOutflowsPaise
      : 0;
    const closingCashBalancePaise =
      closingLedger.cashInflowsPaise - closingLedger.cashOutflowsPaise;

    // Reserved funds: active if asOfDate >= todayIst; reconstructed if historical cutoff
    let reservedFundsPaise = 0;
    if (window.asOfDate >= todayIst) {
      reservedFundsPaise = reservations
        .filter((r) => r.status === FundReservationStatus.ACTIVE)
        .reduce((s, r) => s + r.reservedAmountPaise, 0);
    } else {
      const cutoffEnd = new Date(`${window.asOfDate}T23:59:59.999+05:30`);
      const hadAdjustments = reservations.some((r) => r.lastAdjustedAt !== null);
      if (hadAdjustments) {
        warnings.push(
          `Historical reserved funds as of ${window.asOfDate} reflect latest adjusted reservation amounts because historical reservation adjustment deltas are not separately journaled.`,
        );
      }
      reservedFundsPaise = reservations
        .filter(
          (r) =>
            r.reservedAt <= cutoffEnd &&
            (!r.releasedAt || r.releasedAt > cutoffEnd) &&
            (!r.consumedAt || r.consumedAt > cutoffEnd),
        )
        .reduce((s, r) => s + r.reservedAmountPaise, 0);
    }

    const availableCashBalancePaise = closingCashBalancePaise - reservedFundsPaise;

    const txCash = (t: LedgerTransactionType): { inflowsPaise: number; outflowsPaise: number } =>
      periodLedger.byTxTypeCash.get(t) ?? { inflowsPaise: 0, outflowsPaise: 0 };

    // Regular chit collections net of reversals
    const regularChitCollectionsPaise =
      txCash(LedgerTransactionType.MEMBER_PAYMENT_COLLECTION).inflowsPaise -
      txCash(LedgerTransactionType.MEMBER_PAYMENT_REVERSAL).outflowsPaise;
    const fundChitSavingsCollectionsPaise =
      txCash(LedgerTransactionType.FUND_CHIT_SAVINGS_COLLECTION).inflowsPaise -
      txCash(LedgerTransactionType.FUND_CHIT_SAVINGS_REVERSAL).outflowsPaise;
    const fundInterestCollectionsPaise = txCash(
      LedgerTransactionType.FUND_CHIT_INTEREST_COLLECTION,
    ).inflowsPaise;
    const principalRepaymentsReceivedPaise = txCash(
      LedgerTransactionType.FUND_CHIT_PRINCIPAL_REPAYMENT,
    ).inflowsPaise;
    const penaltyCollectionsPaise = txCash(
      LedgerTransactionType.FUND_CHIT_PENALTY_COLLECTION,
    ).inflowsPaise;
    const externalBorrowingReceiptsPaise = txCash(
      LedgerTransactionType.EXTERNAL_BORROWING_RECEIPT,
    ).inflowsPaise;

    const regularChitPayoutsPaise = txCash(
      LedgerTransactionType.MEMBER_PAYOUT_DISBURSEMENT,
    ).outflowsPaise;
    const fundDistributionsPaise = txCash(
      LedgerTransactionType.FUND_CHIT_FUND_DISTRIBUTION,
    ).outflowsPaise;
    const externalPrincipalRepaymentsPaise = txCash(
      LedgerTransactionType.BORROWING_PRINCIPAL_REPAYMENT,
    ).outflowsPaise;
    const externalInterestPaymentsPaise = txCash(
      LedgerTransactionType.BORROWING_INTEREST_PAYMENT,
    ).outflowsPaise;
    const groupExpensesPaise = txCash(LedgerTransactionType.FUND_CHIT_EXPENSE).outflowsPaise;
    const maturitySettlementPaymentsPaise =
      txCash(LedgerTransactionType.MATURITY_PAYOUT_DISBURSEMENT).outflowsPaise +
      txCash(LedgerTransactionType.FUND_CHIT_SETTLEMENT_PAYMENT).outflowsPaise;

    const todaysActualCollectionsPaise =
      regPaymentsToday.reduce((s, p) => s + p.receivedAmountPaise, 0) +
      fcPaymentsToday.reduce((s, p) => s + p.receivedAmountPaise, 0) +
      fcIntToday.reduce((s, p) => s + p.paidAmountPaise, 0) +
      fcPenToday.reduce((s, p) => s + p.receivedAmountPaise, 0);

    const currentMonthActualCollectionsPaise =
      regPaymentsMonth.reduce((s, p) => s + p.receivedAmountPaise, 0) +
      fcPaymentsMonth.reduce((s, p) => s + p.receivedAmountPaise, 0) +
      fcIntMonth.reduce((s, p) => s + p.paidAmountPaise, 0) +
      fcPenMonth.reduce((s, p) => s + p.receivedAmountPaise, 0);

    const accNetCredit = (code: AccountCode): number =>
      periodLedger.byAccount.get(code)?.netCreditMinusDebitPaise ?? 0;
    const accNetDebit = (code: AccountCode): number =>
      periodLedger.byAccount.get(code)?.netDebitMinusCreditPaise ?? 0;

    const recognizedInterestIncomePaise = accNetCredit(AccountCode.FUND_INTEREST_INCOME);
    const recognizedPenaltyIncomePaise = accNetCredit(AccountCode.PENALTY_INCOME);
    const borrowingInterestExpensePaise = accNetDebit(AccountCode.FINANCING_EXPENSE);
    const recognizedOperatingExpensePaise = accNetDebit(AccountCode.GROUP_OPERATING_EXPENSE);
    const recognizedMemberBenefitExpensePaise = accNetDebit(AccountCode.MEMBER_BENEFIT_EXPENSE);
    const profitOrLossPaise =
      recognizedInterestIncomePaise +
      recognizedPenaltyIncomePaise -
      borrowingInterestExpensePaise -
      recognizedOperatingExpensePaise -
      recognizedMemberBenefitExpensePaise;

    const outstandingMemberDuesPaise =
      regObls.reduce((s, o) => s + Math.max(0, o.totalDuePaise - o.paidAmountPaise), 0) +
      fcObls.reduce((s, o) => s + o.outstandingAmountPaise, 0) +
      fcPenalties.reduce((s, p) => s + p.outstandingPenaltyAmountPaise, 0);

    // As-of outstanding balances from ledger when historical date differs from today
    const isHistoricalCutoff = window.asOfDate < todayIst;
    const outstandingMemberFundPrincipalPaise = isHistoricalCutoff
      ? (closingLedger.byAccount.get(AccountCode.MEMBER_FUND_PRINCIPAL_RECEIVABLE)
          ?.netDebitMinusCreditPaise ?? 0)
      : fcAgreements.reduce((s, a) => s + a.outstandingPrincipalPaise, 0);

    const outstandingExternalBorrowingPrincipalPaise = isHistoricalCutoff
      ? (closingLedger.byAccount.get(AccountCode.EXTERNAL_BORROWING_LIABILITY)
          ?.netCreditMinusDebitPaise ?? 0)
      : borrowings.reduce((s, b) => s + b.outstandingPrincipalPaise, 0);

    const outstandingBorrowingInterestPaise = isHistoricalCutoff
      ? (closingLedger.byAccount.get(AccountCode.INTEREST_PAYABLE)?.netCreditMinusDebitPaise ?? 0)
      : borrowingDues.reduce((s, d) => s + d.interestOutstandingPaise, 0);

    const pendingMaturityLiabilitiesPaise = isHistoricalCutoff
      ? (closingLedger.byAccount.get(AccountCode.MEMBER_MATURITY_SETTLEMENT_PAYABLE)
          ?.netCreditMinusDebitPaise ?? 0)
      : regMaturities.reduce((s, m) => s + m.grossEntitlementPaise, 0) +
        fcSettlements.reduce((s, st) => s + st.pendingSettlementPaise, 0);

    const summary = {
      accountingBasis: 'OPERATIONAL_CASH_CLEARING_AND_ACCRUAL_MANAGEMENT',
      period: {
        preset: window.preset,
        fromDate: window.fromDate,
        toDate: window.toDate,
        asOfDate: window.asOfDate,
        financialYear: window.financialYear,
      },
      actualTotalCashBalancePaise: closingCashBalancePaise,
      reservedFundsPaise,
      availableCashBalancePaise,
      openingCashBalancePaise,
      closingCashBalancePaise,
      todaysActualCollectionsPaise,
      currentMonthActualCollectionsPaise,
      cashInflows: {
        regularChitCollectionsPaise,
        fundChitSavingsCollectionsPaise,
        fundInterestCollectionsPaise,
        principalRepaymentsReceivedPaise,
        penaltyCollectionsPaise,
        externalBorrowingReceiptsPaise,
        totalCashInflowsPaise: periodLedger.cashInflowsPaise,
        eliminatedInterGroupTransferVolumePaise: periodLedger.internalTransferCashVolumePaise,
      },
      cashOutflows: {
        regularChitPayoutsPaise,
        fundDistributionsPaise,
        externalPrincipalRepaymentsPaise,
        externalInterestPaymentsPaise,
        groupExpensesPaise,
        maturitySettlementPaymentsPaise,
        totalCashOutflowsPaise: periodLedger.cashOutflowsPaise,
      },
      outstandingPositionsAsOfCutoff: {
        outstandingMemberDuesPaise,
        outstandingMemberFundPrincipalPaise,
        outstandingExternalBorrowingPrincipalPaise,
        outstandingBorrowingInterestPaise,
        pendingMaturityLiabilitiesPaise,
      },
      profitAndLossSummary: {
        basis: 'ACCRUAL_MANAGEMENT_REPORT',
        recognizedInterestIncomePaise,
        recognizedPenaltyIncomePaise,
        borrowingInterestExpensePaise,
        groupExpensesPaise: recognizedOperatingExpensePaise,
        recognizedMemberBenefitsPaise: recognizedMemberBenefitExpensePaise,
        profitOrLossPaise,
      },
    };

    return this.foundation.envelope({
      reportType: 'ADMIN_FINANCIAL_DASHBOARD',
      asOfDate: window.asOfDate,
      filters: {
        groupType: query.groupType ?? 'ALL',
        groupId: query.groupId ?? null,
        termId: query.termId ?? null,
        fromDate: window.fromDate,
        toDate: window.toDate,
      },
      summary,
      data: [summary],
      warnings,
    });
  }

  async getCollectionTrends(query: DashboardQueryDto): Promise<ReportEnvelope> {
    const window = this.foundation.resolveWindow(query);
    const granularity = query.granularity ?? TrendGranularity.MONTHLY;
    const { groupIds } = await this.foundation.resolveMatchingGroupIds(query);
    const todayIst = this.foundation.clock.getTodayIstIsoDate();

    if (granularity === TrendGranularity.CYCLE) {
      if (!query.termId && !query.groupId) {
        throw new BadRequestException(
          'Cycle-based collection trends require a termId or Fund Chit groupId.',
        );
      }
      const cycleFilter: Record<string, unknown> = { isContinuationCycle: false };
      if (query.termId) cycleFilter.termId = new Types.ObjectId(query.termId);
      else cycleFilter.groupId = { $in: groupIds };

      const [cycles, fcObls] = await Promise.all([
        this.fcCycleModel.find(cycleFilter).sort({ cycleNumber: 1 }).exec(),
        this.fcObligationModel
          .find(
            query.termId
              ? { termId: new Types.ObjectId(query.termId) }
              : { groupId: { $in: groupIds } },
          )
          .exec(),
      ]);

      const series = cycles.map((c) => {
        const matching = fcObls.filter(
          (o) => o.termId.equals(c.termId) && o.cycleNumber === c.cycleNumber,
        );
        const expectedPaise = matching.reduce((s, o) => s + o.scheduledAmountPaise, 0);
        const actualPaise = matching.reduce((s, o) => s + o.paidAmountPaise, 0);
        const outstandingPaise = matching.reduce((s, o) => s + o.outstandingAmountPaise, 0);
        return {
          periodKey: `CYCLE-${c.cycleNumber}`,
          label: `Cycle ${c.cycleNumber} (${c.collectionDate})`,
          cycleNumber: c.cycleNumber,
          collectionDate: c.collectionDate,
          expectedCollectionsPaise: expectedPaise,
          actualCollectionsPaise: actualPaise,
          outstandingCollectionsPaise: outstandingPaise,
        };
      });

      return this.foundation.envelope({
        reportType: 'ADMIN_COLLECTION_TRENDS',
        asOfDate: window.asOfDate,
        filters: { granularity, groupId: query.groupId ?? null, termId: query.termId ?? null },
        summary: {
          granularity,
          pointCount: series.length,
          totalExpectedPaise: series.reduce((s, r) => s + r.expectedCollectionsPaise, 0),
          totalActualPaise: series.reduce((s, r) => s + r.actualCollectionsPaise, 0),
          totalOutstandingPaise: series.reduce((s, r) => s + r.outstandingCollectionsPaise, 0),
        },
        data: series,
      });
    }

    const fromDate = window.fromDate ?? `${todayIst.slice(0, 4)}-01-01`;
    const toDate = window.toDate ?? todayIst;
    const buckets = enumerateTrendBuckets(fromDate, toDate, granularity);

    const [regObls, fcObls, regPays, fcPays] = await Promise.all([
      this.obligationModel
        .find({ groupId: { $in: groupIds }, dueDate: { $gte: fromDate, $lte: toDate } })
        .exec(),
      this.fcObligationModel
        .find({ groupId: { $in: groupIds }, collectionDate: { $gte: fromDate, $lte: toDate } })
        .exec(),
      this.paymentModel
        .find({
          groupId: { $in: groupIds },
          paymentDate: { $gte: fromDate, $lte: toDate },
          status: PaymentStatus.CONFIRMED,
        })
        .exec(),
      this.fcPaymentModel
        .find({
          groupId: { $in: groupIds },
          paymentDate: { $gte: fromDate, $lte: toDate },
          status: PaymentStatus.CONFIRMED,
        })
        .exec(),
    ]);

    const series = buckets.map((b) => {
      const regExp = regObls.filter((o) => o.dueDate >= b.startDate && o.dueDate <= b.endDate);
      const fcExp = fcObls.filter(
        (o) => o.collectionDate >= b.startDate && o.collectionDate <= b.endDate,
      );
      const regAct = regPays.filter(
        (p) => p.paymentDate >= b.startDate && p.paymentDate <= b.endDate,
      );
      const fcAct = fcPays.filter(
        (p) => p.paymentDate >= b.startDate && p.paymentDate <= b.endDate,
      );

      const expectedCollectionsPaise =
        regExp.reduce((s, o) => s + o.totalDuePaise, 0) +
        fcExp.reduce((s, o) => s + o.scheduledAmountPaise, 0);
      const actualCollectionsPaise =
        regAct.reduce((s, p) => s + p.receivedAmountPaise, 0) +
        fcAct.reduce((s, p) => s + p.receivedAmountPaise, 0);
      const outstandingCollectionsPaise =
        regExp.reduce((s, o) => s + Math.max(0, o.totalDuePaise - o.paidAmountPaise), 0) +
        fcExp.reduce((s, o) => s + o.outstandingAmountPaise, 0);

      return {
        periodKey: b.periodKey,
        label: b.label,
        startDate: b.startDate,
        endDate: b.endDate,
        expectedCollectionsPaise,
        actualCollectionsPaise,
        outstandingCollectionsPaise,
      };
    });

    return this.foundation.envelope({
      reportType: 'ADMIN_COLLECTION_TRENDS',
      asOfDate: window.asOfDate,
      filters: { granularity, fromDate, toDate, groupType: query.groupType ?? 'ALL' },
      summary: {
        granularity,
        pointCount: series.length,
        totalExpectedPaise: series.reduce((s, r) => s + r.expectedCollectionsPaise, 0),
        totalActualPaise: series.reduce((s, r) => s + r.actualCollectionsPaise, 0),
        totalOutstandingPaise: series.reduce((s, r) => s + r.outstandingCollectionsPaise, 0),
      },
      data: series,
    });
  }

  async getCashFlowTrends(query: DashboardQueryDto): Promise<ReportEnvelope> {
    const window = this.foundation.resolveWindow(query);
    const granularity = query.granularity ?? TrendGranularity.MONTHLY;
    const { groupIds } = await this.foundation.resolveMatchingGroupIds(query);
    const todayIst = this.foundation.clock.getTodayIstIsoDate();
    const fromDate = window.fromDate ?? `${todayIst.slice(0, 4)}-01-01`;
    const toDate = window.toDate ?? todayIst;

    if (granularity === TrendGranularity.CYCLE) {
      throw new BadRequestException(
        'Cash flow trends support DAILY, WEEKLY, MONTHLY, or YEARLY granularity.',
      );
    }

    const buckets = enumerateTrendBuckets(fromDate, toDate, granularity);
    const openingLedger = await this.foundation.aggregateLedgerAsOf({
      asOfDate: addIsoDays(fromDate, -1),
      groupIds,
      termId: query.termId,
      excludeInterGroupEliminations: !query.groupId,
    });

    const ledgerDocs = await this.ledgerModel
      .find({
        effectiveDate: { $gte: fromDate, $lte: toDate },
        'entries.groupId': { $in: groupIds },
        ...(query.termId ? { 'entries.termId': new Types.ObjectId(query.termId) } : {}),
      })
      .sort({ effectiveDate: 1 })
      .exec();

    const groupIdSet = new Set(groupIds.map((id) => id.toString()));
    let runningCash = openingLedger.cashInflowsPaise - openingLedger.cashOutflowsPaise;

    const series = buckets.map((b) => {
      const openingCashPaise = runningCash;
      let cashInflowsPaise = 0;
      let cashOutflowsPaise = 0;

      for (const tx of ledgerDocs) {
        if (tx.effectiveDate < b.startDate || tx.effectiveDate > b.endDate) continue;
        const isInternal =
          !query.groupId &&
          (tx.transactionType === LedgerTransactionType.INTER_GROUP_BORROWING_TRANSFER ||
            tx.transactionType === LedgerTransactionType.INTER_GROUP_PRINCIPAL_REPAYMENT ||
            tx.transactionType === LedgerTransactionType.INTER_GROUP_INTEREST_PAYMENT);

        let txIn = 0;
        let txOut = 0;
        for (const e of tx.entries) {
          if (!groupIdSet.has(e.groupId.toString())) continue;
          if (query.termId && e.termId?.toString() !== query.termId) continue;
          if (e.accountCode === AccountCode.CASH_BANK) {
            txIn += e.debitPaise;
            txOut += e.creditPaise;
          }
        }
        if (isInternal) {
          const net = txIn - txOut;
          if (net > 0) cashInflowsPaise += net;
          if (net < 0) cashOutflowsPaise += Math.abs(net);
        } else {
          cashInflowsPaise += txIn;
          cashOutflowsPaise += txOut;
        }
      }

      const closingCashPaise = openingCashPaise + cashInflowsPaise - cashOutflowsPaise;
      runningCash = closingCashPaise;
      return {
        periodKey: b.periodKey,
        label: b.label,
        startDate: b.startDate,
        endDate: b.endDate,
        openingCashPaise,
        cashInflowsPaise,
        cashOutflowsPaise,
        closingCashPaise,
      };
    });

    return this.foundation.envelope({
      reportType: 'ADMIN_CASH_FLOW_TRENDS',
      asOfDate: window.asOfDate,
      filters: { granularity, fromDate, toDate, groupId: query.groupId ?? null },
      summary: {
        granularity,
        openingCashPaise: openingLedger.cashInflowsPaise - openingLedger.cashOutflowsPaise,
        totalInflowsPaise: series.reduce((s, r) => s + r.cashInflowsPaise, 0),
        totalOutflowsPaise: series.reduce((s, r) => s + r.cashOutflowsPaise, 0),
        closingCashPaise: runningCash,
      },
      data: series,
    });
  }

  async getIncomeExpenseTrends(query: DashboardQueryDto): Promise<ReportEnvelope> {
    const window = this.foundation.resolveWindow(query);
    const granularity = query.granularity ?? TrendGranularity.MONTHLY;
    const { groupIds } = await this.foundation.resolveMatchingGroupIds(query);
    const todayIst = this.foundation.clock.getTodayIstIsoDate();
    const fromDate = window.fromDate ?? `${todayIst.slice(0, 4)}-01-01`;
    const toDate = window.toDate ?? todayIst;

    if (granularity === TrendGranularity.CYCLE) {
      throw new BadRequestException(
        'Income/expense trends support DAILY, WEEKLY, MONTHLY, or YEARLY granularity.',
      );
    }

    const buckets = enumerateTrendBuckets(fromDate, toDate, granularity);
    const ledgerDocs = await this.ledgerModel
      .find({
        effectiveDate: { $gte: fromDate, $lte: toDate },
        'entries.groupId': { $in: groupIds },
        ...(query.termId ? { 'entries.termId': new Types.ObjectId(query.termId) } : {}),
      })
      .exec();

    const groupIdSet = new Set(groupIds.map((id) => id.toString()));

    const series = buckets.map((b) => {
      let recognizedInterestIncomePaise = 0;
      let penaltyIncomePaise = 0;
      let borrowingInterestExpensePaise = 0;
      let groupExpensesPaise = 0;
      let memberBenefitExpensePaise = 0;

      for (const tx of ledgerDocs) {
        if (tx.effectiveDate < b.startDate || tx.effectiveDate > b.endDate) continue;
        for (const e of tx.entries) {
          if (!groupIdSet.has(e.groupId.toString())) continue;
          if (query.termId && e.termId?.toString() !== query.termId) continue;

          if (e.accountCode === AccountCode.FUND_INTEREST_INCOME) {
            recognizedInterestIncomePaise += e.creditPaise - e.debitPaise;
          } else if (e.accountCode === AccountCode.PENALTY_INCOME) {
            penaltyIncomePaise += e.creditPaise - e.debitPaise;
          } else if (e.accountCode === AccountCode.FINANCING_EXPENSE) {
            borrowingInterestExpensePaise += e.debitPaise - e.creditPaise;
          } else if (e.accountCode === AccountCode.GROUP_OPERATING_EXPENSE) {
            groupExpensesPaise += e.debitPaise - e.creditPaise;
          } else if (e.accountCode === AccountCode.MEMBER_BENEFIT_EXPENSE) {
            memberBenefitExpensePaise += e.debitPaise - e.creditPaise;
          }
        }
      }

      const netProfitOrLossPaise =
        recognizedInterestIncomePaise +
        penaltyIncomePaise -
        borrowingInterestExpensePaise -
        groupExpensesPaise -
        memberBenefitExpensePaise;

      return {
        periodKey: b.periodKey,
        label: b.label,
        startDate: b.startDate,
        endDate: b.endDate,
        recognizedInterestIncomePaise,
        penaltyIncomePaise,
        borrowingInterestExpensePaise,
        groupExpensesPaise,
        memberBenefitExpensePaise,
        netProfitOrLossPaise,
      };
    });

    return this.foundation.envelope({
      reportType: 'ADMIN_INCOME_EXPENSE_TRENDS',
      asOfDate: window.asOfDate,
      filters: { granularity, fromDate, toDate, groupId: query.groupId ?? null },
      summary: {
        accountingBasis: 'ACCRUAL_MANAGEMENT_REPORT',
        totalInterestIncomePaise: series.reduce((s, r) => s + r.recognizedInterestIncomePaise, 0),
        totalPenaltyIncomePaise: series.reduce((s, r) => s + r.penaltyIncomePaise, 0),
        totalBorrowingInterestExpensePaise: series.reduce(
          (s, r) => s + r.borrowingInterestExpensePaise,
          0,
        ),
        totalGroupExpensesPaise: series.reduce((s, r) => s + r.groupExpensesPaise, 0),
        totalMemberBenefitsPaise: series.reduce((s, r) => s + r.memberBenefitExpensePaise, 0),
        netProfitOrLossPaise: series.reduce((s, r) => s + r.netProfitOrLossPaise, 0),
      },
      data: series,
      warnings: [
        'Provisional accrual management view; internal inter-group interest is excluded from consolidated net profit.',
      ],
    });
  }

  async getGroupPerformance(query: DashboardQueryDto): Promise<ReportEnvelope> {
    const window = this.foundation.resolveWindow(query);
    const { groups } = await this.foundation.resolveMatchingGroupIds(query);

    const regGroups = groups.filter((g) => g.type === GroupType.FIXED_CHIT);
    const fcGroups = groups.filter(
      (g) => g.type === GroupType.FUND_CHIT || g.type === GroupType.AMAVASAI_SAVINGS,
    );

    const regIds = regGroups.map((g) => g._id);
    const fcIds = fcGroups.map((g) => g._id);

    const [regObls, regPayouts, regReqs, fcObls, fcDisb, fcRepay, fcIntPay, fcSettlePay, fcTerms] =
      await Promise.all([
        this.obligationModel.find({ groupId: { $in: regIds } }).exec(),
        this.payoutModel
          .find({ groupId: { $in: regIds }, status: PayoutRecordStatus.COMPLETED })
          .exec(),
        this.payoutRequestModel
          .find({
            groupId: { $in: regIds },
            status: {
              $in: [
                PayoutRequestStatus.PENDING,
                PayoutRequestStatus.APPROVED,
                PayoutRequestStatus.AWAITING_FUNDS,
                PayoutRequestStatus.RESERVED,
              ],
            },
          })
          .exec(),
        this.fcObligationModel.find({ groupId: { $in: fcIds } }).exec(),
        this.fcDisbursementModel.find({ groupId: { $in: fcIds } }).exec(),
        this.fcRepaymentModel.find({ groupId: { $in: fcIds } }).exec(),
        this.fcInterestPayModel.find({ groupId: { $in: fcIds } }).exec(),
        this.fcSettlementPayModel.find({ groupId: { $in: fcIds } }).exec(),
        this.fcTermModel.find({ groupId: { $in: fcIds } }).exec(),
      ]);

    const regularChitOverview = {
      groupCount: regGroups.length,
      paidContributionsPaise: regObls.reduce((s, o) => s + o.paidAmountPaise, 0),
      outstandingContributionsPaise: regObls.reduce(
        (s, o) => s + Math.max(0, o.totalDuePaise - o.paidAmountPaise),
        0,
      ),
      payoutsPaise: regPayouts.reduce((s, p) => s + p.payoutAmountPaise, 0),
      pendingPayoutRequestsCount: regReqs.length,
    };

    const fundChitOverview = {
      groupCount: fcGroups.length,
      termCount: fcTerms.length,
      savingsCollectionsPaise: fcObls.reduce((s, o) => s + o.paidAmountPaise, 0),
      outstandingSavingsPaise: fcObls.reduce((s, o) => s + o.outstandingAmountPaise, 0),
      fundDistributionsPaise: fcDisb.reduce((s, d) => s + d.distributedAmountPaise, 0),
      principalRepaymentsPaise: fcRepay.reduce((s, r) => s + r.repaymentAmountPaise, 0),
      interestCollectionsPaise: fcIntPay.reduce((s, i) => s + i.paidAmountPaise, 0),
      maturityPaymentsPaise: fcSettlePay.reduce((s, p) => s + p.paidAmountPaise, 0),
    };

    const rows = [
      ...regGroups.map((g) => {
        const obls = regObls.filter((o) => o.groupId.equals(g._id));
        const pays = regPayouts.filter((p) => p.groupId.equals(g._id));
        const reqs = regReqs.filter((r) => r.groupId.equals(g._id));
        return {
          groupId: g._id.toString(),
          groupCode: g.groupCode,
          groupName: g.name,
          groupType: g.type,
          status: g.status,
          paidContributionsPaise: obls.reduce((s, o) => s + o.paidAmountPaise, 0),
          outstandingContributionsPaise: obls.reduce(
            (s, o) => s + Math.max(0, o.totalDuePaise - o.paidAmountPaise),
            0,
          ),
          payoutsPaise: pays.reduce((s, p) => s + p.payoutAmountPaise, 0),
          pendingPayoutRequestsCount: reqs.length,
        };
      }),
      ...fcGroups.map((g) => {
        const obls = fcObls.filter((o) => o.groupId.equals(g._id));
        const disb = fcDisb.filter((d) => d.groupId.equals(g._id));
        const rep = fcRepay.filter((r) => r.groupId.equals(g._id));
        const ints = fcIntPay.filter((i) => i.groupId.equals(g._id));
        const mats = fcSettlePay.filter((m) => m.groupId.equals(g._id));
        return {
          groupId: g._id.toString(),
          groupCode: g.groupCode,
          groupName: g.name,
          groupType: GroupType.FUND_CHIT,
          status: g.status,
          savingsCollectionsPaise: obls.reduce((s, o) => s + o.paidAmountPaise, 0),
          outstandingSavingsPaise: obls.reduce((s, o) => s + o.outstandingAmountPaise, 0),
          fundDistributionsPaise: disb.reduce((s, d) => s + d.distributedAmountPaise, 0),
          principalRepaymentsPaise: rep.reduce((s, r) => s + r.repaymentAmountPaise, 0),
          interestCollectionsPaise: ints.reduce((s, i) => s + i.paidAmountPaise, 0),
          maturityPaymentsPaise: mats.reduce((s, m) => s + m.paidAmountPaise, 0),
        };
      }),
    ];

    return this.foundation.envelope({
      reportType: 'ADMIN_GROUP_PERFORMANCE',
      asOfDate: window.asOfDate,
      filters: { groupType: query.groupType ?? 'ALL', groupId: query.groupId ?? null },
      summary: { regularChitOverview, fundChitOverview },
      data: rows,
    });
  }

  async getBorrowingSummary(query: DashboardQueryDto): Promise<ReportEnvelope> {
    const window = this.foundation.resolveWindow(query);
    const todayIst = this.foundation.clock.getTodayIstIsoDate();
    const { groupIds } = await this.foundation.resolveMatchingGroupIds(query);

    const [borrowings, receipts, repayments, dues, intPayments] = await Promise.all([
      this.borrowingModel
        .find({
          borrowingGroupId: { $in: groupIds },
          sourceType: BorrowingSourceType.EXTERNAL,
          agreementStatus: { $ne: BorrowingAgreementStatus.CANCELLED },
        })
        .exec(),
      this.borrowingReceiptModel
        .find({
          borrowingGroupId: { $in: groupIds },
          sourceType: BorrowingSourceType.EXTERNAL,
          receivedDate: { $lte: window.asOfDate },
        })
        .exec(),
      this.borrowingRepayModel
        .find({
          borrowingGroupId: { $in: groupIds },
          sourceType: BorrowingSourceType.EXTERNAL,
          repaymentDate: { $lte: window.asOfDate },
        })
        .exec(),
      this.borrowingInterestDueModel
        .find({
          borrowingGroupId: { $in: groupIds },
          sourceType: BorrowingSourceType.EXTERNAL,
          periodStart: { $lte: window.asOfDate },
        })
        .exec(),
      this.borrowingInterestPayModel
        .find({
          borrowingGroupId: { $in: groupIds },
          sourceType: BorrowingSourceType.EXTERNAL,
          paymentDate: { $lte: window.asOfDate },
        })
        .exec(),
    ]);

    const externalPrincipalReceivedPaise = receipts.reduce((s, r) => s + r.receivedAmountPaise, 0);
    const principalRepaidPaise = repayments.reduce((s, r) => s + r.repaymentAmountPaise, 0);
    const outstandingPrincipalPaise = externalPrincipalReceivedPaise - principalRepaidPaise;
    const interestAccruedPaise = dues.reduce((s, d) => s + d.interestDuePaise, 0);
    const interestPaidPaise = intPayments.reduce((s, p) => s + p.paidAmountPaise, 0);
    const outstandingInterestPaise = Math.max(0, interestAccruedPaise - interestPaidPaise);
    const overdueInterestPaise = dues
      .filter((d) => d.interestOutstandingPaise > 0 && todayIst > d.dueDate)
      .reduce((s, d) => s + d.interestOutstandingPaise, 0);
    const undrawnApprovedPrincipalPaise = borrowings.reduce(
      (s, b) => s + (b.drawdownClosed ? 0 : b.undrawnApprovedPrincipalPaise),
      0,
    );

    const summary = {
      agreementCount: borrowings.length,
      externalPrincipalReceivedPaise,
      principalRepaidPaise,
      outstandingPrincipalPaise,
      undrawnApprovedPrincipalPaise,
      interestAccruedPaise,
      interestPaidPaise,
      outstandingInterestPaise,
      overdueInterestPaise,
    };

    const items = borrowings.map((b) => ({
      borrowingId: b._id.toString(),
      borrowingCode: b.borrowingCode,
      borrowingGroupId: b.borrowingGroupId.toString(),
      approvedPrincipalPaise: b.approvedPrincipalPaise,
      receivedPrincipalPaise: b.totalReceivedPrincipalPaise,
      repaidPrincipalPaise: b.totalPrincipalRepaidPaise,
      outstandingPrincipalPaise: b.outstandingPrincipalPaise,
      undrawnPrincipalPaise: b.drawdownClosed ? 0 : b.undrawnApprovedPrincipalPaise,
      agreementStatus: b.agreementStatus,
    }));

    return this.foundation.envelope({
      reportType: 'ADMIN_BORROWING_DASHBOARD',
      asOfDate: window.asOfDate,
      filters: { groupId: query.groupId ?? null },
      summary,
      data: items,
    });
  }

  async getActionItems(query: DashboardQueryDto): Promise<ReportEnvelope> {
    const window = this.foundation.resolveWindow(query);
    const todayIst = this.foundation.clock.getTodayIstIsoDate();
    const upcomingEnd = addIsoDays(todayIst, 14);
    const { groupIds } = await this.foundation.resolveMatchingGroupIds(query);

    const [
      regOblDueToday,
      fcOblDueToday,
      overdueFcObls,
      overdueRegObls,
      overdueFcInt,
      overdueBorrowInt,
      upcomingCycles,
      pendingPayoutReqs,
      awaitingFundsPayouts,
      pendingFundReqs,
      approvedFundAgreements,
      pendingPenaltyReviews,
      pendingCalcReviews,
      activeTerms,
      maturingRegGroups,
      pendingRegMaturities,
      pendingFcMaturities,
      pendingEarlyExits,
      unbalancedLedgerCount,
    ] = await Promise.all([
      this.obligationModel
        .find({
          groupId: { $in: groupIds },
          dueDate: todayIst,
          paymentStatus: { $ne: ObligationPaymentStatus.PAID },
        })
        .limit(20)
        .exec(),
      this.fcObligationModel
        .find({
          groupId: { $in: groupIds },
          collectionDate: todayIst,
          outstandingAmountPaise: { $gt: 0 },
        })
        .limit(20)
        .exec(),
      this.fcObligationModel
        .find({
          groupId: { $in: groupIds },
          effectivePaymentDeadline: { $lt: todayIst },
          outstandingAmountPaise: { $gt: 0 },
        })
        .limit(50)
        .exec(),
      this.obligationModel
        .find({
          groupId: { $in: groupIds },
          dueDate: { $lt: todayIst },
          paymentStatus: { $ne: ObligationPaymentStatus.PAID },
        })
        .limit(50)
        .exec(),
      this.fcInterestDueModel
        .find({
          groupId: { $in: groupIds },
          effectivePaymentDeadline: { $lt: todayIst },
          outstandingInterestPaise: { $gt: 0 },
        })
        .limit(50)
        .exec(),
      this.borrowingInterestDueModel
        .find({
          borrowingGroupId: { $in: groupIds },
          dueDate: { $lt: todayIst },
          interestOutstandingPaise: { $gt: 0 },
        })
        .limit(50)
        .exec(),
      this.fcCycleModel
        .find({
          groupId: { $in: groupIds },
          collectionDate: { $gte: todayIst, $lte: upcomingEnd },
        })
        .sort({ collectionDate: 1 })
        .limit(20)
        .exec(),
      this.payoutRequestModel
        .find({ groupId: { $in: groupIds }, status: PayoutRequestStatus.PENDING })
        .limit(20)
        .exec(),
      this.payoutRequestModel
        .find({
          groupId: { $in: groupIds },
          status: { $in: [PayoutRequestStatus.APPROVED, PayoutRequestStatus.AWAITING_FUNDS] },
        })
        .limit(20)
        .exec(),
      this.fcRequestModel
        .find({
          groupId: { $in: groupIds },
          status: {
            $in: [
              FundRequestStatus.PENDING,
              FundRequestStatus.PROPOSED,
              FundRequestStatus.AWAITING_MEMBER_ACCEPTANCE,
            ],
          },
        })
        .limit(20)
        .exec(),
      this.fcAgreementModel
        .find({
          groupId: { $in: groupIds },
          undistributedPrincipalPaise: { $gt: 0 },
          drawdownClosed: false,
          agreementStatus: { $nin: ['CLOSED', 'CANCELLED'] },
        })
        .limit(20)
        .exec(),
      this.fcObligationModel
        .find({
          groupId: { $in: groupIds },
          latePaymentReviewStatus: LateReviewStatus.REVIEW_REQUIRED,
        })
        .limit(20)
        .exec(),
      this.fcCalcModel
        .find({ groupId: { $in: groupIds }, pendingEligibilityReviews: { $gt: 0 } })
        .limit(20)
        .exec(),
      this.fcTermModel
        .find({
          groupId: { $in: groupIds },
          status: FundChitTermStatus.ACTIVE,
          expectedEndDate: { $ne: null, $lte: addIsoDays(todayIst, 45) },
        })
        .exec(),
      this.groupModel
        .find({ _id: { $in: groupIds }, type: GroupType.FIXED_CHIT, status: GroupStatus.ACTIVE })
        .exec(),
      this.maturityModel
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
      this.fcEarlyExitModel
        .find({ groupId: { $in: groupIds }, status: EarlyExitRequestStatus.PENDING })
        .exec(),
      this.ledgerModel
        .aggregate<{ _id: string }>([
          {
            $project: {
              totalDebit: { $sum: '$entries.debitPaise' },
              totalCredit: { $sum: '$entries.creditPaise' },
            },
          },
          { $match: { $expr: { $ne: ['$totalDebit', '$totalCredit'] } } },
        ])
        .exec(),
    ]);

    const regApproaching = maturingRegGroups.filter((g) => {
      const state = this.foundation.clock.resolveGroupTermState(g.startMonth, g.durationMonths);
      return state.calendarMonthIndex >= Math.max(1, g.durationMonths - 1);
    });

    const pendingBenefitApprovals = fcSettlementsNeedingApprovalCount(pendingFcMaturities);

    const counts = {
      collectionsDueToday: regOblDueToday.length + fcOblDueToday.length,
      overdueSavingsInstallments: overdueFcObls.length,
      overdueRegularChitContributions: overdueRegObls.length,
      overdueFundInterest: overdueFcInt.length,
      overdueBorrowingInterest: overdueBorrowInt.length,
      upcomingCollectionDates: upcomingCycles.length,
      pendingPayoutApprovals: pendingPayoutReqs.length,
      approvedPayoutsAwaitingFunds: awaitingFundsPayouts.length,
      pendingFundRequestAcceptance: pendingFundReqs.length,
      approvedFundsAwaitingDistribution: approvedFundAgreements.length,
      pendingPenaltyReviews: pendingPenaltyReviews.length,
      pendingSavingsInterestReviews: pendingCalcReviews.length,
      pendingMaturityBenefitApprovals: pendingBenefitApprovals,
      pendingMaturitySettlements: pendingRegMaturities.length + pendingFcMaturities.length,
      pendingEarlyExitRequests: pendingEarlyExits.length,
      groupsApproachingMaturity: activeTerms.length + regApproaching.length,
      financialReconciliationDiscrepancies: unbalancedLedgerCount.length,
    };

    const actionItems = [
      ...overdueFcObls.slice(0, 10).map((o) => ({
        category: 'OVERDUE_SAVINGS_INSTALLMENT',
        entityId: o._id.toString(),
        referenceCode: o.obligationCode,
        dueDate: o.effectivePaymentDeadline,
        amountPaise: o.outstandingAmountPaise,
      })),
      ...overdueRegObls.slice(0, 10).map((o) => ({
        category: 'OVERDUE_REGULAR_CONTRIBUTION',
        entityId: o._id.toString(),
        referenceCode: o.obligationCode,
        dueDate: o.dueDate,
        amountPaise: Math.max(0, o.totalDuePaise - o.paidAmountPaise),
      })),
      ...pendingPayoutReqs.slice(0, 10).map((p) => ({
        category: 'PENDING_PAYOUT_APPROVAL',
        entityId: p._id.toString(),
        referenceCode: p.requestCode,
        dueDate: null,
        amountPaise: p.quotedPayoutAmountPaise,
      })),
      ...pendingEarlyExits.slice(0, 10).map((e) => ({
        category: 'PENDING_EARLY_EXIT',
        entityId: e._id.toString(),
        referenceCode: e.requestCode,
        dueDate: e.requestDate,
        amountPaise: e.paidSavingsAtRequestPaise,
      })),
      ...upcomingCycles.slice(0, 10).map((c) => ({
        category: 'UPCOMING_COLLECTION_DATE',
        entityId: c._id.toString(),
        referenceCode: `CYCLE-${c.cycleNumber}`,
        dueDate: c.collectionDate,
        amountPaise: 0,
      })),
    ];

    return this.foundation.envelope({
      reportType: 'ADMIN_ACTION_ITEMS',
      asOfDate: window.asOfDate,
      filters: { groupId: query.groupId ?? null },
      summary: { counts, totalActionCount: Object.values(counts).reduce((a, b) => a + b, 0) },
      data: actionItems,
    });
  }

  async getRecentTransactions(query: DashboardQueryDto): Promise<ReportEnvelope> {
    const window = this.foundation.resolveWindow(query);
    const { groupIds, groupMap } = await this.foundation.resolveMatchingGroupIds(query);
    const limit = Math.min(query.limit ?? 20, 100);

    const filter: Record<string, unknown> = { 'entries.groupId': { $in: groupIds } };
    if (query.termId) {
      filter['entries.termId'] = new Types.ObjectId(query.termId);
    }
    if (window.fromDate || window.asOfDate) {
      const range: Record<string, string> = {};
      if (window.fromDate) range.$gte = window.fromDate;
      if (window.asOfDate) range.$lte = window.asOfDate;
      filter.effectiveDate = range;
    }

    const docs = await this.ledgerModel
      .find(filter)
      .sort({ postedAt: -1, createdAt: -1 })
      .limit(limit)
      .exec();

    const rows = docs.map((tx) => {
      const totalAmountPaise = tx.entries.reduce((s, e) => s + e.debitPaise, 0);
      const firstGroupId = tx.entries[0]?.groupId?.toString() ?? null;
      const group = firstGroupId ? groupMap.get(firstGroupId) : null;
      return {
        id: tx._id.toString(),
        transactionCode: tx.transactionCode,
        transactionType: tx.transactionType,
        effectiveDate: tx.effectiveDate,
        postedAt: tx.postedAt,
        referenceType: tx.referenceType,
        referenceId: tx.referenceId,
        groupId: firstGroupId,
        groupCode: group?.groupCode ?? null,
        groupName: group?.name ?? null,
        termId: tx.termId ? tx.termId.toString() : null,
        totalAmountPaise,
        isReversal: tx.reversalOfTransactionId !== null,
      };
    });

    return this.foundation.envelope({
      reportType: 'ADMIN_RECENT_TRANSACTIONS',
      asOfDate: window.asOfDate,
      filters: { limit, groupId: query.groupId ?? null },
      summary: { count: rows.length },
      data: rows,
    });
  }
}

function fcSettlementsNeedingApprovalCount(settlements: FundChitSettlementDocument[]): number {
  return settlements.filter(
    (s) =>
      s.settlementStatus === FundChitSettlementStatus.CALCULATION_PENDING ||
      s.settlementStatus === FundChitSettlementStatus.REVIEW_REQUIRED,
  ).length;
}
