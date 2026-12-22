import { BadRequestException, Injectable, Optional } from '@nestjs/common';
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
import { DashboardSnapshotService } from '@/modules/reports/services/dashboard-snapshot.service';
import { ReportingFoundationService } from '@/modules/reports/services/reporting-foundation.service';
import { ReportEnvelope, ResolvedDateWindow } from '@/modules/reports/types/report-metadata.types';
import { addIsoDays, enumerateTrendBuckets } from '@/modules/reports/utils/reporting.util';

export interface AdminDashboardGroupOption {
  id: string;
  groupCode: string;
  name: string;
  type: GroupType;
  status: GroupStatus;
}

export interface AdminDashboardOverview {
  version: number;
  generatedAt: string;
  asOfDate: string;
  filters: Record<string, unknown>;
  groupOptions: AdminDashboardGroupOption[];
  operationalSummary: ReportEnvelope;
  financialSummary: ReportEnvelope;
  collectionTrends: ReportEnvelope;
  cashFlowTrends: ReportEnvelope;
  incomeExpenseTrends: ReportEnvelope;
  actionItems: ReportEnvelope;
  recentTransactions: ReportEnvelope;
}

interface PreResolvedAdminContext {
  window: ResolvedDateWindow;
  groupIds: Types.ObjectId[];
  groups: GroupDocument[];
  groupMap: Map<string, GroupDocument>;
}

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
    @Optional() private readonly snapshotService?: DashboardSnapshotService,
  ) { }

  /**
   * Consolidated single-request Admin Dashboard snapshot.
   * Resolves matching groups once and executes all section aggregations in parallel under a shared cutoff.
   */
  async getAdminOverview(query: DashboardQueryDto): Promise<AdminDashboardOverview> {
    const window = this.foundation.resolveWindow(query);
    const matching = await this.foundation.resolveMatchingGroupIds(query);
    const preResolved: PreResolvedAdminContext = {
      window,
      groupIds: matching.groupIds,
      groups: matching.groups,
      groupMap: matching.groupMap,
    };

    const actionItemsQuery: DashboardQueryDto = {
      groupType: query.groupType,
      groupId: query.groupId,
      limit: 10,
    };
    const recentTxQuery: DashboardQueryDto = {
      groupType: query.groupType,
      groupId: query.groupId,
      datePreset: query.datePreset,
      fromDate: query.fromDate,
      toDate: query.toDate,
      asOfDate: query.asOfDate,
      financialYear: query.financialYear,
      limit: 8,
    };

    const [
      version,
      allGroupsForDropdown,
      operationalSummary,
      financialSummary,
      collectionTrends,
      cashFlowTrends,
      incomeExpenseTrends,
      actionItems,
      recentTransactions,
    ] = await Promise.all([
      this.snapshotService ? this.snapshotService.getVersion() : Promise.resolve(1),
      this.groupModel
        .find({}, { _id: 1, groupCode: 1, name: 1, type: 1, status: 1 })
        .sort({ createdAt: -1 })
        .limit(200)
        .lean()
        .exec(),
      this.getOperationalSummary(query, preResolved),
      this.getFinancialSummary(query, preResolved),
      this.getCollectionTrends(query, preResolved),
      this.getCashFlowTrends(query, preResolved),
      this.getIncomeExpenseTrends(query, preResolved),
      this.getActionItems(actionItemsQuery, preResolved),
      this.getRecentTransactions(recentTxQuery, preResolved),
    ]);

    return {
      version,
      generatedAt: this.foundation.clock.getNow().toISOString(),
      asOfDate: window.asOfDate,
      filters: {
        groupType: query.groupType ?? 'ALL',
        groupId: query.groupId ?? null,
        datePreset: query.datePreset ?? 'ALL_TIME',
        granularity: query.granularity ?? TrendGranularity.MONTHLY,
      },
      groupOptions: allGroupsForDropdown.map((g) => ({
        id: g._id.toString(),
        groupCode: g.groupCode,
        name: g.name,
        type: g.type,
        status: g.status,
      })),
      operationalSummary,
      financialSummary,
      collectionTrends,
      cashFlowTrends,
      incomeExpenseTrends,
      actionItems,
      recentTransactions,
    };
  }

  async getOperationalSummary(
    query: DashboardQueryDto,
    preResolved?: PreResolvedAdminContext,
  ): Promise<ReportEnvelope> {
    const window = preResolved?.window ?? this.foundation.resolveWindow(query);
    const { groupIds } = preResolved ?? (await this.foundation.resolveMatchingGroupIds(query));

    const [
      memberAgg,
      regularGroupsAgg,
      fcGroupsCount,
      fcTermsAgg,
      regEnrollAgg,
      fcEnrollAgg,
      payoutRequestAgg,
      fcRequestAgg,
      regMaturityAgg,
      fcMaturityAgg,
      fcOblReviews,
      fcCalcs,
      fcExpenses,
      fcEarlyExits,
    ] = await Promise.all([
      this.memberModel
        .aggregate<{
          total: number;
          active: number;
          withLogin: number;
        }>([
          {
            $group: {
              _id: null,
              total: { $sum: 1 },
              active: { $sum: { $cond: [{ $eq: ['$status', MemberStatus.ACTIVE] }, 1, 0] } },
              withLogin: { $sum: { $cond: [{ $ne: ['$userId', null] }, 1, 0] } },
            },
          },
        ])
        .exec(),
      this.groupModel
        .aggregate<{ _id: GroupStatus; count: number }>([
          { $match: { _id: { $in: groupIds }, type: GroupType.FIXED_CHIT } },
          { $group: { _id: '$status', count: { $sum: 1 } } },
        ])
        .exec(),
      this.fcGroupModel.countDocuments({ _id: { $in: groupIds } }).exec(),
      this.fcTermModel
        .aggregate<{ _id: FundChitTermStatus; count: number }>([
          { $match: { groupId: { $in: groupIds } } },
          { $group: { _id: '$status', count: { $sum: 1 } } },
        ])
        .exec(),
      this.enrollmentModel
        .aggregate<{
          counts: Array<{ total: number; active: number }>;
          members: Array<{ _id: Types.ObjectId }>;
        }>([
          { $match: { groupId: { $in: groupIds } } },
          {
            $facet: {
              counts: [
                {
                  $group: {
                    _id: null,
                    total: { $sum: 1 },
                    active: {
                      $sum: { $cond: [{ $eq: ['$status', EnrollmentStatus.ACTIVE] }, 1, 0] },
                    },
                  },
                },
              ],
              members: [
                { $match: { status: { $ne: EnrollmentStatus.CANCELLED } } },
                { $group: { _id: '$memberId' } },
              ],
            },
          },
        ])
        .exec(),
      this.fcEnrollmentModel
        .aggregate<{
          counts: Array<{ total: number; active: number }>;
          members: Array<{ _id: Types.ObjectId }>;
        }>([
          { $match: { groupId: { $in: groupIds } } },
          {
            $facet: {
              counts: [
                {
                  $group: {
                    _id: null,
                    total: { $sum: 1 },
                    active: {
                      $sum: {
                        $cond: [{ $eq: ['$status', FundChitEnrollmentStatus.ACTIVE] }, 1, 0],
                      },
                    },
                  },
                },
              ],
              members: [
                { $match: { status: { $ne: FundChitEnrollmentStatus.CANCELLED } } },
                { $group: { _id: '$memberId' } },
              ],
            },
          },
        ])
        .exec(),
      this.payoutRequestModel
        .countDocuments({
          groupId: { $in: groupIds },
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
      this.fcRequestModel
        .countDocuments({
          groupId: { $in: groupIds },
          status: {
            $in: [
              FundRequestStatus.PENDING,
              FundRequestStatus.UNDER_REVIEW,
              FundRequestStatus.PROPOSED,
              FundRequestStatus.AWAITING_MEMBER_ACCEPTANCE,
              FundRequestStatus.ACCEPTED,
              FundRequestStatus.APPROVED,
              FundRequestStatus.AWAITING_FUNDS,
            ],
          },
        })
        .exec(),
      this.maturityModel
        .aggregate<{ _id: null; pending: number; reviewRequired: number }>([
          { $match: { groupId: { $in: groupIds } } },
          {
            $group: {
              _id: null,
              pending: {
                $sum: {
                  $cond: [
                    { $ne: ['$disbursementStatus', MaturityDisbursementStatus.DISBURSED] },
                    1,
                    0,
                  ],
                },
              },
              reviewRequired: {
                $sum: {
                  $cond: [{ $eq: ['$reviewStatus', MaturityReviewStatus.REVIEW_REQUIRED] }, 1, 0],
                },
              },
            },
          },
        ])
        .exec(),
      this.fcSettlementModel
        .aggregate<{ _id: null; pending: number; reviewRequired: number }>([
          { $match: { groupId: { $in: groupIds } } },
          {
            $group: {
              _id: null,
              pending: {
                $sum: {
                  $cond: [{ $ne: ['$settlementStatus', FundChitSettlementStatus.SETTLED] }, 1, 0],
                },
              },
              reviewRequired: {
                $sum: {
                  $cond: [{ $eq: ['$reviewStatus', LateReviewStatus.REVIEW_REQUIRED] }, 1, 0],
                },
              },
            },
          },
        ])
        .exec(),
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
    for (const m of regEnrollAgg[0]?.members ?? []) {
      distinctMemberIds.add(m._id.toString());
    }
    for (const m of fcEnrollAgg[0]?.members ?? []) {
      distinctMemberIds.add(m._id.toString());
    }

    const memStats = memberAgg[0] ?? { total: 0, active: 0, withLogin: 0 };
    const regGroupCountByStatus = new Map(regularGroupsAgg.map((r) => [r._id, r.count]));
    const totalRegularChitGroups = regularGroupsAgg.reduce((s, r) => s + r.count, 0);
    const fcTermCountByStatus = new Map(fcTermsAgg.map((t) => [t._id, t.count]));

    const regCounts = regEnrollAgg[0]?.counts[0] ?? { total: 0, active: 0 };
    const fcCounts = fcEnrollAgg[0]?.counts[0] ?? { total: 0, active: 0 };
    const regMat = regMaturityAgg[0] ?? { pending: 0, reviewRequired: 0 };
    const fcMat = fcMaturityAgg[0] ?? { pending: 0, reviewRequired: 0 };

    const summary = {
      totalRegisteredMembers: memStats.total,
      activeMembers: memStats.active,
      inactiveMembers: Math.max(0, memStats.total - memStats.active),
      membersWithLoginAccess: memStats.withLogin,
      totalDistinctEnrolledMembers: distinctMemberIds.size,
      totalRegularChitGroups,
      activeRegularChitGroups: regGroupCountByStatus.get(GroupStatus.ACTIVE) ?? 0,
      totalFundChitGroups: fcGroupsCount,
      activeFundChitTerms: fcTermCountByStatus.get(FundChitTermStatus.ACTIVE) ?? 0,
      maturedTerms: fcTermCountByStatus.get(FundChitTermStatus.MATURED) ?? 0,
      financiallyClosedTerms: fcTermCountByStatus.get(FundChitTermStatus.FINANCIALLY_CLOSED) ?? 0,
      totalEnrollments: regCounts.total + fcCounts.total,
      activeEnrollments: regCounts.active + fcCounts.active,
      enrollmentBreakdown: {
        regularChitTotal: regCounts.total,
        regularChitActive: regCounts.active,
        fundChitTotal: fcCounts.total,
        fundChitActive: fcCounts.active,
      },
      pendingPayoutRequests: payoutRequestAgg,
      pendingFundRequests: fcRequestAgg,
      pendingMaturitySettlements: regMat.pending + fcMat.pending,
      pendingFinancialReviews:
        fcOblReviews +
        fcCalcs +
        fcExpenses +
        fcEarlyExits +
        regMat.reviewRequired +
        fcMat.reviewRequired,
    };

    return this.foundation.envelope({
      reportType: 'ADMIN_OPERATIONAL_DASHBOARD',
      asOfDate: window.asOfDate,
      filters: { groupType: query.groupType ?? 'ALL', groupId: query.groupId ?? null },
      summary,
      data: [summary],
    });
  }

  async getFinancialSummary(
    query: DashboardQueryDto,
    preResolved?: PreResolvedAdminContext,
  ): Promise<ReportEnvelope> {
    const window = preResolved?.window ?? this.foundation.resolveWindow(query);
    const todayIst = this.foundation.clock.getTodayIstIsoDate();
    const currentMonthYm = todayIst.slice(0, 7);
    const { groupIds } = preResolved ?? (await this.foundation.resolveMatchingGroupIds(query));

    // const warnings: string[] = [
    //   'Chart of accounts uses provisional operational cash-clearing classifications; CASH_BANK combines cash and bank into one ledger account.',
    // ];

    const openingCutoff = window.fromDate ? addIsoDays(window.fromDate, -1) : null;
    const isHistoricalCutoff = window.asOfDate < todayIst;
    const useLiveReserved = window.asOfDate >= todayIst;

    const [
      openingLedger,
      periodLedger,
      closingLedger,
      activeReservedSum,
      historicalReservations,
      regPaymentsTodaySum,
      fcPaymentsTodaySum,
      fcIntTodaySum,
      fcPenTodaySum,
      regPaymentsMonthSum,
      fcPaymentsMonthSum,
      fcIntMonthSum,
      fcPenMonthSum,
      regOblsSum,
      fcOblsSum,
      fcPenaltiesSum,
      fcAgreementsSum,
      borrowingsSum,
      approvedBorrowingFacilitySum,
      receivedBorrowingPrincipalSum,
      undrawnApprovedBorrowingSum,
      borrowingDuesSum,
      regMaturitiesSum,
      fcSettlementsSum,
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
      useLiveReserved
        ? this.aggregateSum(
          this.reservationModel,
          { groupId: { $in: groupIds }, status: FundReservationStatus.ACTIVE },
          '$reservedAmountPaise',
        )
        : Promise.resolve(0),
      useLiveReserved
        ? Promise.resolve([])
        : this.reservationModel
          .find(
            { groupId: { $in: groupIds } },
            {
              reservedAmountPaise: 1,
              reservedAt: 1,
              releasedAt: 1,
              consumedAt: 1,
              lastAdjustedAt: 1,
            },
          )
          .lean()
          .exec(),
      this.aggregateSum(
        this.paymentModel,
        { groupId: { $in: groupIds }, paymentDate: todayIst, status: PaymentStatus.CONFIRMED },
        '$receivedAmountPaise',
      ),
      this.aggregateSum(
        this.fcPaymentModel,
        { groupId: { $in: groupIds }, paymentDate: todayIst, status: PaymentStatus.CONFIRMED },
        '$receivedAmountPaise',
      ),
      this.aggregateSum(
        this.fcInterestPayModel,
        { groupId: { $in: groupIds }, paymentDate: todayIst },
        '$paidAmountPaise',
      ),
      this.aggregateSum(
        this.fcPenaltyPayModel,
        { groupId: { $in: groupIds }, paymentDate: todayIst },
        '$receivedAmountPaise',
      ),
      this.aggregateSum(
        this.paymentModel,
        {
          groupId: { $in: groupIds },
          paymentDate: { $gte: `${currentMonthYm}-01`, $lte: `${currentMonthYm}-31` },
          status: PaymentStatus.CONFIRMED,
        },
        '$receivedAmountPaise',
      ),
      this.aggregateSum(
        this.fcPaymentModel,
        {
          groupId: { $in: groupIds },
          paymentDate: { $gte: `${currentMonthYm}-01`, $lte: `${currentMonthYm}-31` },
          status: PaymentStatus.CONFIRMED,
        },
        '$receivedAmountPaise',
      ),
      this.aggregateSum(
        this.fcInterestPayModel,
        {
          groupId: { $in: groupIds },
          paymentDate: { $gte: `${currentMonthYm}-01`, $lte: `${currentMonthYm}-31` },
        },
        '$paidAmountPaise',
      ),
      this.aggregateSum(
        this.fcPenaltyPayModel,
        {
          groupId: { $in: groupIds },
          paymentDate: { $gte: `${currentMonthYm}-01`, $lte: `${currentMonthYm}-31` },
        },
        '$receivedAmountPaise',
      ),
      this.aggregateSum(
        this.obligationModel,
        { groupId: { $in: groupIds } },
        { $max: [0, { $subtract: ['$totalDuePaise', '$paidAmountPaise'] }] },
      ),
      this.aggregateSum(
        this.fcObligationModel,
        { groupId: { $in: groupIds } },
        '$outstandingAmountPaise',
      ),
      this.aggregateSum(
        this.fcPenaltyModel,
        { groupId: { $in: groupIds }, status: { $ne: PenaltyStatus.WAIVED } },
        '$outstandingPenaltyAmountPaise',
      ),
      isHistoricalCutoff
        ? Promise.resolve(0)
        : this.aggregateSum(
          this.fcAgreementModel,
          { groupId: { $in: groupIds } },
          '$outstandingPrincipalPaise',
        ),
      isHistoricalCutoff
        ? Promise.resolve(0)
        : this.aggregateSum(
          this.borrowingModel,
          {
            borrowingGroupId: { $in: groupIds },
            sourceType: BorrowingSourceType.EXTERNAL,
            agreementStatus: { $ne: BorrowingAgreementStatus.CANCELLED },
          },
          '$outstandingPrincipalPaise',
        ),
      isHistoricalCutoff
        ? Promise.resolve(0)
        : this.aggregateSum(
          this.borrowingModel,
          {
            borrowingGroupId: { $in: groupIds },
            sourceType: BorrowingSourceType.EXTERNAL,
            agreementStatus: {
              $in: [
                BorrowingAgreementStatus.APPROVED,
                BorrowingAgreementStatus.ACTIVE,
                BorrowingAgreementStatus.CLOSED,
              ],
            },
          },
          '$approvedPrincipalPaise',
        ),
      isHistoricalCutoff
        ? Promise.resolve(0)
        : this.aggregateSum(
          this.borrowingModel,
          {
            borrowingGroupId: { $in: groupIds },
            sourceType: BorrowingSourceType.EXTERNAL,
            agreementStatus: { $ne: BorrowingAgreementStatus.CANCELLED },
          },
          '$totalReceivedPrincipalPaise',
        ),
      isHistoricalCutoff
        ? Promise.resolve(0)
        : this.aggregateSum(
          this.borrowingModel,
          {
            borrowingGroupId: { $in: groupIds },
            sourceType: BorrowingSourceType.EXTERNAL,
            drawdownClosed: { $ne: true },
            agreementStatus: {
              $in: [BorrowingAgreementStatus.APPROVED, BorrowingAgreementStatus.ACTIVE],
            },
          },
          '$undrawnApprovedPrincipalPaise',
        ),
      isHistoricalCutoff
        ? Promise.resolve(0)
        : this.aggregateSum(
          this.borrowingInterestDueModel,
          {
            borrowingGroupId: { $in: groupIds },
            sourceType: BorrowingSourceType.EXTERNAL,
          },
          '$interestOutstandingPaise',
        ),
      isHistoricalCutoff
        ? Promise.resolve(0)
        : this.aggregateSum(
          this.maturityModel,
          {
            groupId: { $in: groupIds },
            disbursementStatus: { $ne: MaturityDisbursementStatus.DISBURSED },
          },
          '$grossEntitlementPaise',
        ),
      isHistoricalCutoff
        ? Promise.resolve(0)
        : this.aggregateSum(
          this.fcSettlementModel,
          {
            groupId: { $in: groupIds },
            settlementStatus: { $ne: FundChitSettlementStatus.SETTLED },
          },
          '$pendingSettlementPaise',
        ),
    ]);

    const openingCashBalancePaise = openingLedger
      ? openingLedger.cashInflowsPaise - openingLedger.cashOutflowsPaise
      : 0;
    const closingCashBalancePaise =
      closingLedger.cashInflowsPaise - closingLedger.cashOutflowsPaise;

    let reservedFundsPaise = activeReservedSum;
    if (!useLiveReserved) {
      const cutoffEnd = new Date(`${window.asOfDate}T23:59:59.999+05:30`);
      const hadAdjustments = historicalReservations.some((r) => r.lastAdjustedAt !== null);
      // if (hadAdjustments) {
      //   warnings.push(
      //     `Historical reserved funds as of ${window.asOfDate} reflect latest adjusted reservation amounts because historical reservation adjustment deltas are not separately journaled.`,
      //   );
      // }
      reservedFundsPaise = historicalReservations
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
      regPaymentsTodaySum + fcPaymentsTodaySum + fcIntTodaySum + fcPenTodaySum;

    const currentMonthActualCollectionsPaise =
      regPaymentsMonthSum + fcPaymentsMonthSum + fcIntMonthSum + fcPenMonthSum;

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

    const outstandingMemberDuesPaise = regOblsSum + fcOblsSum + fcPenaltiesSum;

    const outstandingMemberFundPrincipalPaise = isHistoricalCutoff
      ? (closingLedger.byAccount.get(AccountCode.MEMBER_FUND_PRINCIPAL_RECEIVABLE)
        ?.netDebitMinusCreditPaise ?? 0)
      : fcAgreementsSum;

    const outstandingExternalBorrowingPrincipalPaise = isHistoricalCutoff
      ? (closingLedger.byAccount.get(AccountCode.EXTERNAL_BORROWING_LIABILITY)
        ?.netCreditMinusDebitPaise ?? 0)
      : borrowingsSum;

    const outstandingBorrowingInterestPaise = isHistoricalCutoff
      ? (closingLedger.byAccount.get(AccountCode.INTEREST_PAYABLE)?.netCreditMinusDebitPaise ?? 0)
      : borrowingDuesSum;

    const pendingMaturityLiabilitiesPaise = isHistoricalCutoff
      ? (closingLedger.byAccount.get(AccountCode.MEMBER_MATURITY_SETTLEMENT_PAYABLE)
        ?.netCreditMinusDebitPaise ?? 0)
      : regMaturitiesSum + fcSettlementsSum;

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
        approvedExternalBorrowingFacilityPaise: approvedBorrowingFacilitySum,
        receivedExternalBorrowingPrincipalPaise: receivedBorrowingPrincipalSum,
        undrawnApprovedExternalBorrowingPaise: undrawnApprovedBorrowingSum,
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
      // warnings,
    });
  }

  async getCollectionTrends(
    query: DashboardQueryDto,
    preResolved?: PreResolvedAdminContext,
  ): Promise<ReportEnvelope> {
    const window = preResolved?.window ?? this.foundation.resolveWindow(query);
    const granularity = query.granularity ?? TrendGranularity.MONTHLY;
    const { groupIds } = preResolved ?? (await this.foundation.resolveMatchingGroupIds(query));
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

      const [cycles, fcOblAgg] = await Promise.all([
        this.fcCycleModel
          .find(cycleFilter, { termId: 1, cycleNumber: 1, collectionDate: 1 })
          .sort({ cycleNumber: 1 })
          .lean()
          .exec(),
        this.fcObligationModel
          .aggregate<{
            _id: { termId: Types.ObjectId; cycleNumber: number };
            expectedPaise: number;
            actualPaise: number;
            outstandingPaise: number;
          }>([
            {
              $match: query.termId
                ? { termId: new Types.ObjectId(query.termId) }
                : { groupId: { $in: groupIds } },
            },
            {
              $group: {
                _id: { termId: '$termId', cycleNumber: '$cycleNumber' },
                expectedPaise: { $sum: '$scheduledAmountPaise' },
                actualPaise: { $sum: '$paidAmountPaise' },
                outstandingPaise: { $sum: '$outstandingAmountPaise' },
              },
            },
          ])
          .exec(),
      ]);

      const oblMap = new Map(
        fcOblAgg.map((r) => [`${r._id.termId.toString()}:${r._id.cycleNumber}`, r]),
      );

      const series = cycles.map((c) => {
        const agg = oblMap.get(`${c.termId.toString()}:${c.cycleNumber}`);
        return {
          periodKey: `CYCLE-${c.cycleNumber}`,
          label: `Cycle ${c.cycleNumber} (${c.collectionDate})`,
          cycleNumber: c.cycleNumber,
          collectionDate: c.collectionDate,
          expectedCollectionsPaise: agg?.expectedPaise ?? 0,
          actualCollectionsPaise: agg?.actualPaise ?? 0,
          outstandingCollectionsPaise: agg?.outstandingPaise ?? 0,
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

    const [regOblByDate, fcOblByDate, regPayByDate, fcPayByDate] = await Promise.all([
      this.obligationModel
        .aggregate<{ _id: string; expected: number; outstanding: number }>([
          { $match: { groupId: { $in: groupIds }, dueDate: { $gte: fromDate, $lte: toDate } } },
          {
            $group: {
              _id: '$dueDate',
              expected: { $sum: '$totalDuePaise' },
              outstanding: {
                $sum: { $max: [0, { $subtract: ['$totalDuePaise', '$paidAmountPaise'] }] },
              },
            },
          },
        ])
        .exec(),
      this.fcObligationModel
        .aggregate<{ _id: string; expected: number; outstanding: number }>([
          {
            $match: {
              groupId: { $in: groupIds },
              collectionDate: { $gte: fromDate, $lte: toDate },
            },
          },
          {
            $group: {
              _id: '$collectionDate',
              expected: { $sum: '$scheduledAmountPaise' },
              outstanding: { $sum: '$outstandingAmountPaise' },
            },
          },
        ])
        .exec(),
      this.paymentModel
        .aggregate<{ _id: string; actual: number }>([
          {
            $match: {
              groupId: { $in: groupIds },
              paymentDate: { $gte: fromDate, $lte: toDate },
              status: PaymentStatus.CONFIRMED,
            },
          },
          { $group: { _id: '$paymentDate', actual: { $sum: '$receivedAmountPaise' } } },
        ])
        .exec(),
      this.fcPaymentModel
        .aggregate<{ _id: string; actual: number }>([
          {
            $match: {
              groupId: { $in: groupIds },
              paymentDate: { $gte: fromDate, $lte: toDate },
              status: PaymentStatus.CONFIRMED,
            },
          },
          { $group: { _id: '$paymentDate', actual: { $sum: '$receivedAmountPaise' } } },
        ])
        .exec(),
    ]);

    const series = buckets.map((b) => {
      let expectedCollectionsPaise = 0;
      let actualCollectionsPaise = 0;
      let outstandingCollectionsPaise = 0;

      for (const r of regOblByDate) {
        if (r._id >= b.startDate && r._id <= b.endDate) {
          expectedCollectionsPaise += r.expected;
          outstandingCollectionsPaise += r.outstanding;
        }
      }
      for (const r of fcOblByDate) {
        if (r._id >= b.startDate && r._id <= b.endDate) {
          expectedCollectionsPaise += r.expected;
          outstandingCollectionsPaise += r.outstanding;
        }
      }
      for (const r of regPayByDate) {
        if (r._id >= b.startDate && r._id <= b.endDate) {
          actualCollectionsPaise += r.actual;
        }
      }
      for (const r of fcPayByDate) {
        if (r._id >= b.startDate && r._id <= b.endDate) {
          actualCollectionsPaise += r.actual;
        }
      }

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

  async getCashFlowTrends(
    query: DashboardQueryDto,
    preResolved?: PreResolvedAdminContext,
  ): Promise<ReportEnvelope> {
    const window = preResolved?.window ?? this.foundation.resolveWindow(query);
    const granularity = query.granularity ?? TrendGranularity.MONTHLY;
    const { groupIds } = preResolved ?? (await this.foundation.resolveMatchingGroupIds(query));
    const todayIst = this.foundation.clock.getTodayIstIsoDate();
    const fromDate = window.fromDate ?? `${todayIst.slice(0, 4)}-01-01`;
    const toDate = window.toDate ?? todayIst;

    if (granularity === TrendGranularity.CYCLE) {
      throw new BadRequestException(
        'Cash flow trends support DAILY, WEEKLY, MONTHLY, or YEARLY granularity.',
      );
    }

    const buckets = enumerateTrendBuckets(fromDate, toDate, granularity);
    const termObjectId = query.termId ? new Types.ObjectId(query.termId) : null;

    const entryMatch: Record<string, unknown> = {
      'entries.groupId': { $in: groupIds },
      'entries.accountCode': AccountCode.CASH_BANK,
    };
    if (termObjectId) {
      entryMatch['entries.termId'] = termObjectId;
    }

    const [openingLedger, perTxCashRows] = await Promise.all([
      this.foundation.aggregateLedgerAsOf({
        asOfDate: addIsoDays(fromDate, -1),
        groupIds,
        termId: query.termId,
        excludeInterGroupEliminations: !query.groupId,
      }),
      this.ledgerModel
        .aggregate<{
          _id: Types.ObjectId;
          effectiveDate: string;
          transactionType: LedgerTransactionType;
          txIn: number;
          txOut: number;
        }>([
          {
            $match: {
              effectiveDate: { $gte: fromDate, $lte: toDate },
              'entries.groupId': { $in: groupIds },
              ...(termObjectId ? { 'entries.termId': termObjectId } : {}),
            },
          },
          { $unwind: '$entries' },
          { $match: entryMatch },
          {
            $group: {
              _id: '$_id',
              effectiveDate: { $first: '$effectiveDate' },
              transactionType: { $first: '$transactionType' },
              txIn: { $sum: '$entries.debitPaise' },
              txOut: { $sum: '$entries.creditPaise' },
            },
          },
          { $sort: { effectiveDate: 1 } },
        ])
        .exec(),
    ]);

    const dailyCashMap = new Map<string, { inflows: number; outflows: number }>();
    for (const row of perTxCashRows) {
      const isInternal =
        !query.groupId &&
        (row.transactionType === LedgerTransactionType.INTER_GROUP_BORROWING_TRANSFER ||
          row.transactionType === LedgerTransactionType.INTER_GROUP_PRINCIPAL_REPAYMENT ||
          row.transactionType === LedgerTransactionType.INTER_GROUP_INTEREST_PAYMENT);

      const cur = dailyCashMap.get(row.effectiveDate) ?? { inflows: 0, outflows: 0 };
      if (isInternal) {
        const net = row.txIn - row.txOut;
        if (net > 0) cur.inflows += net;
        if (net < 0) cur.outflows += Math.abs(net);
      } else {
        cur.inflows += row.txIn;
        cur.outflows += row.txOut;
      }
      dailyCashMap.set(row.effectiveDate, cur);
    }

    const dailyEntries = Array.from(dailyCashMap.entries());
    let runningCash = openingLedger.cashInflowsPaise - openingLedger.cashOutflowsPaise;

    const series = buckets.map((b) => {
      const openingCashPaise = runningCash;
      let cashInflowsPaise = 0;
      let cashOutflowsPaise = 0;

      for (const [dateKey, totals] of dailyEntries) {
        if (dateKey >= b.startDate && dateKey <= b.endDate) {
          cashInflowsPaise += totals.inflows;
          cashOutflowsPaise += totals.outflows;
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

  async getIncomeExpenseTrends(
    query: DashboardQueryDto,
    preResolved?: PreResolvedAdminContext,
  ): Promise<ReportEnvelope> {
    const window = preResolved?.window ?? this.foundation.resolveWindow(query);
    const granularity = query.granularity ?? TrendGranularity.MONTHLY;
    const { groupIds } = preResolved ?? (await this.foundation.resolveMatchingGroupIds(query));
    const todayIst = this.foundation.clock.getTodayIstIsoDate();
    const fromDate = window.fromDate ?? `${todayIst.slice(0, 4)}-01-01`;
    const toDate = window.toDate ?? todayIst;

    if (granularity === TrendGranularity.CYCLE) {
      throw new BadRequestException(
        'Income/expense trends support DAILY, WEEKLY, MONTHLY, or YEARLY granularity.',
      );
    }

    const buckets = enumerateTrendBuckets(fromDate, toDate, granularity);
    const termObjectId = query.termId ? new Types.ObjectId(query.termId) : null;
    const pnlAccounts = [
      AccountCode.FUND_INTEREST_INCOME,
      AccountCode.PENALTY_INCOME,
      AccountCode.FINANCING_EXPENSE,
      AccountCode.GROUP_OPERATING_EXPENSE,
      AccountCode.MEMBER_BENEFIT_EXPENSE,
    ];

    const entryMatch: Record<string, unknown> = {
      'entries.groupId': { $in: groupIds },
      'entries.accountCode': { $in: pnlAccounts },
    };
    if (termObjectId) {
      entryMatch['entries.termId'] = termObjectId;
    }

    const aggRows = await this.ledgerModel
      .aggregate<{
        _id: { effectiveDate: string; accountCode: AccountCode };
        totalDebit: number;
        totalCredit: number;
      }>([
        {
          $match: {
            effectiveDate: { $gte: fromDate, $lte: toDate },
            'entries.groupId': { $in: groupIds },
            ...(termObjectId ? { 'entries.termId': termObjectId } : {}),
          },
        },
        { $unwind: '$entries' },
        { $match: entryMatch },
        {
          $group: {
            _id: { effectiveDate: '$effectiveDate', accountCode: '$entries.accountCode' },
            totalDebit: { $sum: '$entries.debitPaise' },
            totalCredit: { $sum: '$entries.creditPaise' },
          },
        },
      ])
      .exec();

    const series = buckets.map((b) => {
      let recognizedInterestIncomePaise = 0;
      let penaltyIncomePaise = 0;
      let borrowingInterestExpensePaise = 0;
      let groupExpensesPaise = 0;
      let memberBenefitExpensePaise = 0;

      for (const row of aggRows) {
        const d = row._id.effectiveDate;
        if (d < b.startDate || d > b.endDate) continue;
        const code = row._id.accountCode;
        if (code === AccountCode.FUND_INTEREST_INCOME) {
          recognizedInterestIncomePaise += row.totalCredit - row.totalDebit;
        } else if (code === AccountCode.PENALTY_INCOME) {
          penaltyIncomePaise += row.totalCredit - row.totalDebit;
        } else if (code === AccountCode.FINANCING_EXPENSE) {
          borrowingInterestExpensePaise += row.totalDebit - row.totalCredit;
        } else if (code === AccountCode.GROUP_OPERATING_EXPENSE) {
          groupExpensesPaise += row.totalDebit - row.totalCredit;
        } else if (code === AccountCode.MEMBER_BENEFIT_EXPENSE) {
          memberBenefitExpensePaise += row.totalDebit - row.totalCredit;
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
    const approvedFacilityPaise = borrowings.reduce(
      (s, b) =>
        s +
        (b.agreementStatus === BorrowingAgreementStatus.APPROVED ||
          b.agreementStatus === BorrowingAgreementStatus.ACTIVE ||
          b.agreementStatus === BorrowingAgreementStatus.CLOSED
          ? b.approvedPrincipalPaise
          : 0),
      0,
    );
    const undrawnApprovedPrincipalPaise = borrowings.reduce(
      (s, b) => s + (b.drawdownClosed ? 0 : b.undrawnApprovedPrincipalPaise),
      0,
    );

    const summary = {
      agreementCount: borrowings.length,
      approvedFacilityPaise,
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

  async getActionItems(
    query: DashboardQueryDto,
    preResolved?: PreResolvedAdminContext,
  ): Promise<ReportEnvelope> {
    const window = preResolved?.window ?? this.foundation.resolveWindow(query);
    const todayIst = this.foundation.clock.getTodayIstIsoDate();
    const upcomingEnd = addIsoDays(todayIst, 14);
    const { groupIds } = preResolved ?? (await this.foundation.resolveMatchingGroupIds(query));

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

  async getRecentTransactions(
    query: DashboardQueryDto,
    preResolved?: PreResolvedAdminContext,
  ): Promise<ReportEnvelope> {
    const window = preResolved?.window ?? this.foundation.resolveWindow(query);
    const { groupIds, groupMap } =
      preResolved ?? (await this.foundation.resolveMatchingGroupIds(query));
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
      .find(filter, {
        transactionCode: 1,
        transactionType: 1,
        effectiveDate: 1,
        postedAt: 1,
        referenceType: 1,
        referenceId: 1,
        termId: 1,
        reversalOfTransactionId: 1,
        'entries.groupId': 1,
        'entries.debitPaise': 1,
      })
      .sort({ postedAt: -1, createdAt: -1 })
      .limit(limit)
      .lean()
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

  private async aggregateSum(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    model: Model<any>,
    match: Record<string, unknown>,
    sumExpression: string | Record<string, unknown>,
  ): Promise<number> {
    const rows = await model
      .aggregate<{ total: number }>([
        { $match: match },
        { $group: { _id: null, total: { $sum: sumExpression } } },
      ])
      .exec();
    return rows[0]?.total ?? 0;
  }
}

function fcSettlementsNeedingApprovalCount(settlements: FundChitSettlementDocument[]): number {
  return settlements.filter(
    (s) =>
      s.settlementStatus === FundChitSettlementStatus.CALCULATION_PENDING ||
      s.settlementStatus === FundChitSettlementStatus.REVIEW_REQUIRED,
  ).length;
}
