import { Injectable, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { AuthenticatedUser } from '@/common/types/authenticated-user.types';
import { calculateEndMonth, generateScheduleDueDate } from '@/common/utils/date.util';
import { MemberDocument } from '@/modules/members/schemas/member.schema';
import { DashboardQueryDto } from '@/modules/dashboard/dto/dashboard-query.dto';
import {
  EnrollmentPayoutStatus,
  EnrollmentStatus,
} from '@/modules/enrollments/enums/enrollment-status.enum';
import { Enrollment, EnrollmentDocument } from '@/modules/enrollments/schemas/enrollment.schema';
import {
  FundChitCycle,
  FundChitCycleDocument,
} from '@/modules/fund-chit/calendar/schemas/fund-chit-cycle.schema';
import {
  FundChitPaymentAllocation,
  FundChitPaymentAllocationDocument,
} from '@/modules/fund-chit/collections/schemas/fund-chit-payment-allocation.schema';
import {
  FundChitPayment,
  FundChitPaymentDocument,
} from '@/modules/fund-chit/collections/schemas/fund-chit-payment.schema';
import {
  FundChitEnrollmentStatus,
  FundChitSettlementStatus,
  PenaltyStatus,
} from '@/modules/fund-chit/common/enums/fund-chit.enum';
import {
  FundChitBenefitApproval,
  FundChitBenefitApprovalDocument,
} from '@/modules/fund-chit/benefit-approvals/schemas/fund-chit-benefit-approval.schema';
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
  FundInterestPayment,
  FundInterestPaymentDocument,
} from '@/modules/fund-chit/fund-interest/schemas/fund-interest-payment.schema';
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
import { GroupStatus } from '@/modules/groups/enums/group-status.enum';
import { GroupType } from '@/modules/groups/enums/group-type.enum';
import { Group, GroupDocument } from '@/modules/groups/schemas/group.schema';
import {
  calculateMonthlyContribution,
  calculatePayoutAmount,
  FixedChitConfig,
} from '@/modules/groups/utils/chit-calculator.util';
import { MaturityDisbursementStatus } from '@/modules/maturity-settlements/enums/maturity-settlement.enum';
import {
  MaturitySettlement,
  MaturitySettlementDocument,
} from '@/modules/maturity-settlements/schemas/maturity-settlement.schema';
import { ObligationPaymentStatus } from '@/modules/obligations/enums/obligation-payment-status.enum';
import {
  MonthlyObligation,
  MonthlyObligationDocument,
} from '@/modules/obligations/schemas/monthly-obligation.schema';
import { PaymentStatus } from '@/modules/payments/enums/payment.enum';
import { Payment, PaymentDocument } from '@/modules/payments/schemas/payment.schema';
import {
  ACTIVE_PAYOUT_REQUEST_STATUSES,
  PayoutRequestStatus,
} from '@/modules/payout-requests/enums/payout-request-status.enum';
import {
  PayoutRequest,
  PayoutRequestDocument,
} from '@/modules/payout-requests/schemas/payout-request.schema';
import { PayoutRecordStatus } from '@/modules/payouts/enums/payout.enum';
import { Payout, PayoutDocument } from '@/modules/payouts/schemas/payout.schema';
import { Receipt, ReceiptDocument } from '@/modules/receipts/schemas/receipt.schema';
import { DashboardSnapshotService } from '@/modules/reports/services/dashboard-snapshot.service';
import { ReportingFoundationService } from '@/modules/reports/services/reporting-foundation.service';
import { ReportEnvelope } from '@/modules/reports/types/report-metadata.types';

export interface MemberDashboardOverview {
  version: number;
  generatedAt: string;
  asOfDate: string;
  summary: ReportEnvelope;
  upcomingPayments: ReportEnvelope;
  recentTransactions: ReportEnvelope;
}

@Injectable()
export class MemberDashboardService {
  constructor(
    private readonly foundation: ReportingFoundationService,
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
    @InjectModel(Receipt.name) private readonly receiptModel: Model<ReceiptDocument>,
    @InjectModel(FundChitGroup.name) private readonly fcGroupModel: Model<FundChitGroupDocument>,
    @InjectModel(FundChitTerm.name) private readonly fcTermModel: Model<FundChitTermDocument>,
    @InjectModel(FundChitCycle.name) private readonly fcCycleModel: Model<FundChitCycleDocument>,
    @InjectModel(FundChitEnrollment.name)
    private readonly fcEnrollmentModel: Model<FundChitEnrollmentDocument>,
    @InjectModel(FundChitObligation.name)
    private readonly fcObligationModel: Model<FundChitObligationDocument>,
    @InjectModel(FundChitPayment.name)
    private readonly fcPaymentModel: Model<FundChitPaymentDocument>,
    @InjectModel(FundChitPaymentAllocation.name)
    private readonly fcAllocModel: Model<FundChitPaymentAllocationDocument>,
    @InjectModel(FundChitPenalty.name)
    private readonly fcPenaltyModel: Model<FundChitPenaltyDocument>,
    @InjectModel(FundChitPenaltyPayment.name)
    private readonly fcPenaltyPayModel: Model<FundChitPenaltyPaymentDocument>,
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
    @InjectModel(FundChitBenefitApproval.name)
    private readonly fcApprovalModel: Model<FundChitBenefitApprovalDocument>,
    @InjectModel(FundChitSettlement.name)
    private readonly fcSettlementModel: Model<FundChitSettlementDocument>,
    @InjectModel(FundChitSettlementPayment.name)
    private readonly fcSettlementPayModel: Model<FundChitSettlementPaymentDocument>,
    @Optional() private readonly snapshotService?: DashboardSnapshotService,
  ) {}

  /**
   * Consolidated single-request Member Dashboard snapshot.
   * Resolves the authenticated member once and executes summary, upcoming dues, and recent activity in parallel.
   */
  async getMemberOverview(
    actor: AuthenticatedUser,
    query: DashboardQueryDto,
  ): Promise<MemberDashboardOverview> {
    const member = await this.foundation.resolveMemberForActor(actor);
    const window = this.foundation.resolveWindow(query);

    const [version, summary, upcomingPayments, recentTransactions] = await Promise.all([
      this.snapshotService ? this.snapshotService.getVersion() : Promise.resolve(1),
      this.getSummary(actor, query, member),
      this.getUpcomingPayments(actor, query, member),
      this.getRecentTransactions(actor, query, member),
    ]);

    return {
      version,
      generatedAt: this.foundation.clock.getNow().toISOString(),
      asOfDate: window.asOfDate,
      summary,
      upcomingPayments,
      recentTransactions,
    };
  }

  /**
   * Phase 10C: every query is scoped to the authenticated member (or to the member's own
   * enrollment / group / term ids), uses lean() + projection, and payment totals are summed
   * in MongoDB. Output values and response shape are unchanged from the Phase 10B version.
   */
  async getSummary(
    actor: AuthenticatedUser,
    query: DashboardQueryDto,
    preResolvedMember?: MemberDocument,
  ): Promise<ReportEnvelope> {
    const member = preResolvedMember ?? (await this.foundation.resolveMemberForActor(actor));
    const window = this.foundation.resolveWindow(query);
    const todayIst = this.foundation.clock.getTodayIstIsoDate();
    const memberId = member._id;

    const [
      regEnrollments,
      fcEnrollments,
      regObls,
      fcObls,
      regPaymentTotals,
      fcPaymentTotals,
      fcPenalties,
      regPayoutTotals,
      pendingPayoutRequestsCount,
      regMaturities,
      fcAgreements,
      fcInterestDues,
      fcCalcs,
      fcApprovals,
      fcSettlements,
      receipts,
    ] = await Promise.all([
      this.enrollmentModel.find({ memberId }, { status: 1, payoutStatus: 1 }).lean().exec(),
      this.fcEnrollmentModel.find({ memberId }, { status: 1 }).lean().exec(),
      this.obligationModel
        .find({ memberId }, { totalDuePaise: 1, paidAmountPaise: 1, paymentStatus: 1 })
        .lean()
        .exec(),
      this.fcObligationModel.find({ memberId }, { outstandingAmountPaise: 1 }).lean().exec(),
      this.sumAndCount(
        this.paymentModel,
        { memberId, status: PaymentStatus.CONFIRMED },
        '$receivedAmountPaise',
      ),
      this.sumAndCount(
        this.fcPaymentModel,
        { memberId, status: PaymentStatus.CONFIRMED },
        '$receivedAmountPaise',
      ),
      this.fcPenaltyModel
        .find(
          { memberId, status: { $ne: PenaltyStatus.WAIVED } },
          { outstandingPenaltyAmountPaise: 1 },
        )
        .lean()
        .exec(),
      this.sumAndCount(
        this.payoutModel,
        { memberId, status: PayoutRecordStatus.COMPLETED },
        '$payoutAmountPaise',
      ),
      this.payoutRequestModel
        .countDocuments({
          memberId,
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
      this.maturityModel
        .find({ memberId }, { disbursementStatus: 1, grossEntitlementPaise: 1 })
        .lean()
        .exec(),
      this.fcAgreementModel
        .find({ memberId }, { outstandingPrincipalPaise: 1, totalPrincipalRepaidPaise: 1 })
        .lean()
        .exec(),
      this.fcInterestDueModel.find({ memberId }, { outstandingInterestPaise: 1 }).lean().exec(),
      this.fcCalcModel
        .find({ memberId }, { enrollmentId: 1, maximumCalculatedInterestPaise: 1 })
        .sort({ createdAt: -1 })
        .lean()
        .exec(),
      this.fcApprovalModel.find({ memberId }, { approvedBenefitPaise: 1 }).lean().exec(),
      this.fcSettlementModel
        .find({ memberId }, { settlementStatus: 1, pendingSettlementPaise: 1 })
        .lean()
        .exec(),
      this.receiptModel
        .find(
          { memberId },
          {
            receiptNumber: 1,
            receiptType: 1,
            receivedAmountPaise: 1,
            paymentDate: 1,
            status: 1,
          },
        )
        .sort({ issuedAt: -1 })
        .limit(10)
        .lean()
        .exec(),
    ]);

    // Advance allocations: only this member's Fund Chit enrollments (index enrollmentId_1_cycleNumber_1).
    const totalAdvanceSavingsPaise = await this.sumAdvanceAllocations(
      fcEnrollments.map((e) => e._id),
    ).then((m) => Array.from(m.values()).reduce((s, v) => s + v, 0));

    const activeRegularChitEnrollments = regEnrollments.filter(
      (e) => e.status === EnrollmentStatus.ACTIVE,
    ).length;
    const activeFundChitEnrollments = fcEnrollments.filter(
      (e) => e.status === FundChitEnrollmentStatus.ACTIVE,
    ).length;
    const completedEnrollments =
      regEnrollments.filter((e) => e.status === EnrollmentStatus.COMPLETED).length +
      fcEnrollments.filter((e) =>
        [FundChitEnrollmentStatus.SETTLED, FundChitEnrollmentStatus.EARLY_EXITED].includes(
          e.status,
        ),
      ).length;

    const totalActualSavingsAndContributionsPaidPaise =
      regPaymentTotals.total + fcPaymentTotals.total;

    const totalOutstandingInstallmentsPaise =
      regObls.reduce((s, o) => s + Math.max(0, o.totalDuePaise - o.paidAmountPaise), 0) +
      fcObls.reduce((s, o) => s + o.outstandingAmountPaise, 0);

    const totalPendingPenaltiesPaise = fcPenalties.reduce(
      (s, p) => s + p.outstandingPenaltyAmountPaise,
      0,
    );

    const regularChitPayoutReceivedPaise = regPayoutTotals.total;
    const regularChitPayoutStatusSummary = {
      receivedCount: regEnrollments.filter(
        (e) => e.payoutStatus === EnrollmentPayoutStatus.RECEIVED,
      ).length,
      notReceivedCount: regEnrollments.filter(
        (e) => e.payoutStatus === EnrollmentPayoutStatus.NOT_RECEIVED,
      ).length,
      pendingRequestsCount: pendingPayoutRequestsCount,
    };

    // Latest calculation per enrollment for estimated eligible savings interest
    const latestCalcByEnroll = new Map<string, number>();
    for (const c of fcCalcs) {
      const eid = c.enrollmentId.toString();
      if (!latestCalcByEnroll.has(eid)) {
        latestCalcByEnroll.set(eid, c.maximumCalculatedInterestPaise);
      }
    }
    const estimatedEligibleSavingsInterestPaise = Array.from(latestCalcByEnroll.values()).reduce(
      (s, v) => s + v,
      0,
    );
    const approvedMaturityBenefitPaise = fcApprovals.reduce(
      (s, a) => s + a.approvedBenefitPaise,
      0,
    );
    const pendingMaturitySettlementPaise =
      regMaturities
        .filter((m) => m.disbursementStatus !== MaturityDisbursementStatus.DISBURSED)
        .reduce((s, m) => s + m.grossEntitlementPaise, 0) +
      fcSettlements
        .filter((st) => st.settlementStatus !== FundChitSettlementStatus.SETTLED)
        .reduce((s, st) => s + st.pendingSettlementPaise, 0);

    const upcomingPaymentsCount =
      regObls.filter((o) => o.paymentStatus !== ObligationPaymentStatus.PAID).length +
      fcObls.filter((o) => o.outstandingAmountPaise > 0).length +
      fcInterestDues.filter((d) => d.outstandingInterestPaise > 0).length +
      fcPenalties.filter((p) => p.outstandingPenaltyAmountPaise > 0).length;

    const summary = {
      memberProfile: {
        id: member._id.toString(),
        memberCode: member.memberCode,
        name: member.name,
        phoneNumber: member.phoneNumber,
        status: member.status,
        joinedAt: member.joinedAt,
      },
      totalEnrollments: regEnrollments.length + fcEnrollments.length,
      activeRegularChitEnrollments,
      activeFundChitEnrollments,
      completedEnrollments,
      totalActualSavingsAndContributionsPaidPaise,
      totalOutstandingInstallmentsPaise,
      totalAdvanceSavingsPaise,
      totalPendingPenaltiesPaise,
      regularChitPayoutStatus: regularChitPayoutStatusSummary,
      regularChitPayoutReceivedPaise,
      fundAgreementsCount: fcAgreements.length,
      fundPrincipalOutstandingPaise: fcAgreements.reduce(
        (s, a) => s + a.outstandingPrincipalPaise,
        0,
      ),
      fundInterestOutstandingPaise: fcInterestDues.reduce(
        (s, d) => s + d.outstandingInterestPaise,
        0,
      ),
      principalRepaidPaise: fcAgreements.reduce((s, a) => s + a.totalPrincipalRepaidPaise, 0),
      estimatedEligibleSavingsInterestPaise,
      estimatedBenefitDisclaimer:
        'Estimated eligible savings interest is calculated from eligibility weights and is NOT guaranteed income until approved by admin.',
      approvedMaturityBenefitPaise,
      pendingMaturitySettlementPaise,
      upcomingPaymentsCount,
      recentTransactionsCount: regPaymentTotals.count + fcPaymentTotals.count,
      recentReceiptsCount: receipts.length,
      recentReceipts: receipts.map((r) => ({
        id: r._id.toString(),
        receiptNumber: r.receiptNumber,
        receiptType: r.receiptType,
        amountPaise: r.receivedAmountPaise,
        paymentDate: r.paymentDate,
        status: r.status,
      })),
      asOfDate: todayIst,
    };

    return this.foundation.envelope({
      reportType: 'MEMBER_DASHBOARD_SUMMARY',
      asOfDate: window.asOfDate,
      filters: { memberId: member._id.toString() },
      summary,
      data: [summary],
    });
  }

  async getEnrollments(
    actor: AuthenticatedUser,
    query: DashboardQueryDto,
  ): Promise<ReportEnvelope> {
    const member = await this.foundation.resolveMemberForActor(actor);
    const window = this.foundation.resolveWindow(query);
    const todayIst = this.foundation.clock.getTodayIstIsoDate();
    const currentIstMonth = this.foundation.clock.getCurrentIstYearMonth();
    const memberId = member._id;

    // Stage 1: member-scoped records only.
    const [
      regEnrollments,
      fcEnrollments,
      regObls,
      fcObls,
      fcPenalties,
      regPayoutReqs,
      regPayouts,
      regMaturities,
      fcAgreements,
      fcSettlements,
    ] = await Promise.all([
      this.enrollmentModel
        .find(
          { memberId },
          {
            enrollmentCode: 1,
            enrollmentNumber: 1,
            joiningMonthNumber: 1,
            groupId: 1,
            payoutStatus: 1,
            confirmedPayoutMonth: 1,
            confirmedPayoutDate: 1,
            confirmedPayoutAmountPaise: 1,
            payoutId: 1,
            status: 1,
          },
        )
        .sort({ groupId: 1, enrollmentNumber: 1, createdAt: 1 })
        .lean()
        .exec(),
      this.fcEnrollmentModel
        .find(
          { memberId },
          {
            enrollmentCode: 1,
            enrollmentNumber: 1,
            groupId: 1,
            termId: 1,
            savingsAmountPaise: 1,
            status: 1,
          },
        )
        .sort({ createdAt: -1 })
        .lean()
        .exec(),
      this.obligationModel
        .find(
          { memberId },
          {
            enrollmentId: 1,
            monthNumber: 1,
            obligationMonth: 1,
            dueDate: 1,
            baseContributionPaise: 1,
            additionalContributionPaise: 1,
            totalDuePaise: 1,
            paidAmountPaise: 1,
            paymentStatus: 1,
          },
        )
        .sort({ monthNumber: 1 })
        .lean()
        .exec(),
      this.fcObligationModel
        .find(
          { memberId },
          {
            enrollmentId: 1,
            collectionDate: 1,
            scheduledAmountPaise: 1,
            paidAmountPaise: 1,
            outstandingAmountPaise: 1,
          },
        )
        .sort({ cycleNumber: 1 })
        .lean()
        .exec(),
      this.fcPenaltyModel
        .find(
          { memberId, status: { $ne: PenaltyStatus.WAIVED } },
          { enrollmentId: 1, outstandingPenaltyAmountPaise: 1 },
        )
        .lean()
        .exec(),
      this.payoutRequestModel
        .find(
          { memberId },
          {
            enrollmentId: 1,
            requestCode: 1,
            status: 1,
            requestedGroupMonth: 1,
            quotedPayoutAmountPaise: 1,
            approvedPayoutAmountPaise: 1,
            confirmedApplicableAmountPaise: 1,
            requestedAt: 1,
          },
        )
        .sort({ requestedAt: -1 })
        .lean()
        .exec(),
      this.payoutModel
        .find(
          { memberId, status: PayoutRecordStatus.COMPLETED },
          {
            enrollmentId: 1,
            payoutCode: 1,
            payoutAmountPaise: 1,
            applicablePayoutGroupMonth: 1,
            disbursementDate: 1,
            receiptId: 1,
          },
        )
        .lean()
        .exec(),
      this.maturityModel
        .find(
          { memberId },
          {
            enrollmentId: 1,
            settlementCode: 1,
            grossEntitlementPaise: 1,
            reviewStatus: 1,
            disbursementStatus: 1,
            receiptId: 1,
          },
        )
        .lean()
        .exec(),
      this.fcAgreementModel
        .find({ memberId }, { enrollmentId: 1, agreementStatus: 1 })
        .lean()
        .exec(),
      this.fcSettlementModel
        .find({ memberId }, { enrollmentId: 1, settlementStatus: 1 })
        .lean()
        .exec(),
    ]);

    // Stage 2: reference data restricted to the ids the member is actually enrolled in.
    const regGroupIds = uniqueIds(regEnrollments.map((e) => e.groupId));
    const fcGroupIds = uniqueIds(fcEnrollments.map((e) => e.groupId));
    const fcTermIds = uniqueIds(fcEnrollments.map((e) => e.termId));

    const [regGroups, fcGroups, fcTerms, fcCycles, advanceByEnrollment] = await Promise.all([
      regGroupIds.length
        ? this.groupModel
            .find(
              { _id: { $in: regGroupIds }, type: GroupType.FIXED_CHIT },
              {
                groupCode: 1,
                name: 1,
                status: 1,
                startMonth: 1,
                durationMonths: 1,
                dueDay: 1,
                initialPayoutPaise: 1,
                baseContributionPaise: 1,
                monthlyInterestPaise: 1,
              },
            )
            .lean()
            .exec()
        : Promise.resolve([]),
      fcGroupIds.length
        ? this.fcGroupModel
            .find({ _id: { $in: fcGroupIds } }, { groupCode: 1, groupName: 1, status: 1 })
            .lean()
            .exec()
        : Promise.resolve([]),
      fcTermIds.length
        ? this.fcTermModel
            .find(
              { _id: { $in: fcTermIds } },
              {
                termCode: 1,
                termNumber: 1,
                collectionSchedule: 1,
                status: 1,
                startDate: 1,
                expectedEndDate: 1,
                durationCycles: 1,
              },
            )
            .lean()
            .exec()
        : Promise.resolve([]),
      fcTermIds.length
        ? this.fcCycleModel
            .find(
              { termId: { $in: fcTermIds }, isContinuationCycle: false },
              { termId: 1, collectionDate: 1 },
            )
            .lean()
            .exec()
        : Promise.resolve([]),
      this.sumAdvanceAllocations(fcEnrollments.map((e) => e._id)),
    ]);

    const regGroupMap = new Map(regGroups.map((g) => [g._id.toString(), g]));
    const fcGroupMap = new Map(fcGroups.map((g) => [g._id.toString(), g]));
    const fcTermMap = new Map(fcTerms.map((t) => [t._id.toString(), t]));
    const completedCyclesByTerm = new Map<string, number>();
    for (const c of fcCycles) {
      if (c.collectionDate <= todayIst) {
        const k = c.termId.toString();
        completedCyclesByTerm.set(k, (completedCyclesByTerm.get(k) ?? 0) + 1);
      }
    }
    const regOblsByEnroll = groupBy(regObls, (o) => o.enrollmentId.toString());
    const fcOblsByEnroll = groupBy(fcObls, (o) => o.enrollmentId.toString());
    const penaltiesByEnroll = groupBy(fcPenalties, (p) => p.enrollmentId.toString());
    const agreementsByEnroll = groupBy(fcAgreements, (a) => a.enrollmentId.toString());
    const regReqsByEnroll = groupBy(regPayoutReqs, (r) => r.enrollmentId.toString());
    const regPayoutByEnroll = firstBy(regPayouts, (p) => p.enrollmentId.toString());
    const maturityByEnroll = firstBy(regMaturities, (m) => m.enrollmentId.toString());
    const settlementByEnroll = firstBy(fcSettlements, (s) => s.enrollmentId.toString());

    const regRows = regEnrollments.map((e) => {
      const eid = e._id.toString();
      const g = regGroupMap.get(e.groupId.toString());
      const obls = regOblsByEnroll.get(eid) ?? [];
      const dueToDateObls = obls.filter((o) => o.dueDate <= todayIst);
      const nextObl = obls.find((o) => o.paidAmountPaise < o.totalDuePaise) ?? null;
      const enrollReqs = regReqsByEnroll.get(eid) ?? [];
      const activeReq =
        enrollReqs.find((r) => ACTIVE_PAYOUT_REQUEST_STATUSES.includes(r.status)) ?? null;
      const latestReq = activeReq ?? enrollReqs[0] ?? null;
      const completedPayout = regPayoutByEnroll.get(eid) ?? null;
      const maturity = maturityByEnroll.get(eid) ?? null;

      const totalDuration = g?.durationMonths ?? 0;
      const termState = g
        ? this.foundation.clock.resolveGroupTermState(g.startMonth, g.durationMonths)
        : null;
      const completedMonths = termState
        ? Math.max(0, Math.min(totalDuration, termState.calendarMonthIndex))
        : 0;
      const endMonth = g ? calculateEndMonth(g.startMonth, g.durationMonths) : null;
      const expectedMaturityDate =
        g && endMonth ? generateScheduleDueDate(g.startMonth, g.durationMonths, g.dueDay) : null;

      const fixedConfig: FixedChitConfig | null =
        g &&
        g.initialPayoutPaise !== null &&
        g.baseContributionPaise !== null &&
        g.monthlyInterestPaise !== null
          ? {
              initialPayoutPaise: g.initialPayoutPaise,
              baseContributionPaise: g.baseContributionPaise,
              monthlyInterestPaise: g.monthlyInterestPaise,
              durationMonths: g.durationMonths,
              startMonth: g.startMonth,
              dueDay: g.dueDay,
            }
          : null;

      const currentMonthNumber =
        termState && termState.isWithinTerm ? termState.calendarMonthIndex : null;
      const currentMonthObl =
        obls.find((o) =>
          currentMonthNumber !== null
            ? o.monthNumber === currentMonthNumber
            : o.obligationMonth === currentIstMonth,
        ) ?? null;

      const currentMonthDuePaise = currentMonthObl?.totalDuePaise ?? 0;
      const currentMonthPaidPaise = currentMonthObl?.paidAmountPaise ?? 0;
      const currentMonthOutstandingPaise = Math.max(
        0,
        currentMonthDuePaise - currentMonthPaidPaise,
      );

      const previousMonthsOutstandingPaise = obls
        .filter((o) =>
          currentMonthNumber !== null
            ? o.monthNumber < currentMonthNumber
            : o.obligationMonth < currentIstMonth,
        )
        .reduce((s, o) => s + Math.max(0, o.totalDuePaise - o.paidAmountPaise), 0);

      const totalOutstandingPaise = obls.reduce(
        (s, o) => s + Math.max(0, o.totalDuePaise - o.paidAmountPaise),
        0,
      );

      let currentMonthContributionPaise = g?.baseContributionPaise ?? 0;
      if (fixedConfig && e.status === EnrollmentStatus.ACTIVE) {
        const effectiveMonth = Math.min(
          fixedConfig.durationMonths,
          Math.max(1, termState?.calendarMonthIndex ?? 1),
        );
        currentMonthContributionPaise = calculateMonthlyContribution(
          fixedConfig,
          effectiveMonth,
          e.confirmedPayoutMonth ?? null,
        );
      }

      const currentApplicablePayoutPaise =
        fixedConfig && termState?.isWithinTerm
          ? calculatePayoutAmount(fixedConfig, termState.calendarMonthIndex)
          : null;

      const canRequestPayout =
        e.status === EnrollmentStatus.ACTIVE &&
        g?.status === GroupStatus.ACTIVE &&
        e.payoutStatus !== EnrollmentPayoutStatus.RECEIVED &&
        e.confirmedPayoutMonth === null &&
        activeReq === null &&
        Boolean(termState?.isWithinTerm);

      return {
        enrollmentId: eid,
        enrollmentCode: e.enrollmentCode,
        enrollmentNumber: e.enrollmentNumber,
        joiningMonthNumber: e.joiningMonthNumber,
        groupId: e.groupId.toString(),
        groupCode: g?.groupCode ?? null,
        groupName: g?.name ?? 'Unknown Group',
        groupStatus: g?.status ?? 'ACTIVE',
        groupType: GroupType.FIXED_CHIT,
        termInfo: null,
        startMonth: g?.startMonth ?? null,
        endMonth,
        startDate: g ? `${g.startMonth}-${String(g.dueDay).padStart(2, '0')}` : null,
        expectedMaturityDate,
        totalDuration,
        completedCyclesOrMonths: completedMonths,
        remainingCyclesOrMonths: Math.max(0, totalDuration - completedMonths),
        fixedContributionOrSavingsPaise: g?.baseContributionPaise ?? 0,
        monthlyInterestPaise: g?.monthlyInterestPaise ?? 0,
        currentMonthNumber,
        currentMonthContributionPaise,
        currentMonthDuePaise,
        currentMonthPaidPaise,
        currentMonthOutstandingPaise,
        previousMonthsOutstandingPaise,
        scheduledAmountDueToDatePaise: dueToDateObls.reduce((s, o) => s + o.totalDuePaise, 0),
        actualAmountPaidToDatePaise: obls.reduce((s, o) => s + o.paidAmountPaise, 0),
        outstandingAmountDuePaise: totalOutstandingPaise,
        advancePaymentsPaise: 0,
        nextCollectionDate: nextObl?.dueDate ?? null,
        nextDueAmountPaise: nextObl
          ? Math.max(0, nextObl.totalDuePaise - nextObl.paidAmountPaise)
          : 0,
        applicablePenaltyPaise: 0,
        payoutStatus: e.payoutStatus,
        confirmedPayoutMonth:
          e.confirmedPayoutMonth ?? completedPayout?.applicablePayoutGroupMonth ?? null,
        confirmedPayoutDate: e.confirmedPayoutDate ?? completedPayout?.disbursementDate ?? null,
        confirmedPayoutAmountPaise:
          e.confirmedPayoutAmountPaise ?? completedPayout?.payoutAmountPaise ?? null,
        payoutId: e.payoutId?.toString() ?? completedPayout?._id.toString() ?? null,
        payoutCode: completedPayout?.payoutCode ?? null,
        payoutReceiptId: completedPayout?.receiptId?.toString() ?? null,
        currentApplicablePayoutPaise,
        canRequestPayout,
        activePayoutRequest: activeReq
          ? {
              requestId: activeReq._id.toString(),
              requestCode: activeReq.requestCode,
              status: activeReq.status,
              requestedGroupMonth: activeReq.requestedGroupMonth,
              quotedPayoutAmountPaise: activeReq.quotedPayoutAmountPaise,
              currentApplicablePayoutPaise:
                currentApplicablePayoutPaise ??
                activeReq.confirmedApplicableAmountPaise ??
                activeReq.approvedPayoutAmountPaise ??
                activeReq.quotedPayoutAmountPaise,
            }
          : null,
        payoutOrFundStatus:
          e.payoutStatus === EnrollmentPayoutStatus.RECEIVED
            ? 'PAYOUT_RECEIVED'
            : (latestReq?.status ?? e.payoutStatus),
        maturityStatus: maturity?.disbursementStatus ?? 'NOT_MATURED',
        maturitySettlement: maturity
          ? {
              settlementCode: maturity.settlementCode,
              grossEntitlementPaise: maturity.grossEntitlementPaise,
              reviewStatus: maturity.reviewStatus,
              disbursementStatus: maturity.disbursementStatus,
              receiptId: maturity.receiptId?.toString() ?? null,
            }
          : null,
        enrollmentStatus: e.status,
      };
    });

    const fcRows = fcEnrollments.map((e) => {
      const eid = e._id.toString();
      const g = fcGroupMap.get(e.groupId.toString());
      const t = fcTermMap.get(e.termId.toString());
      const obls = fcOblsByEnroll.get(eid) ?? [];
      const dueToDateObls = obls.filter((o) => o.collectionDate <= todayIst);
      const nextObl = obls.find((o) => o.outstandingAmountPaise > 0) ?? null;
      const advPaise = advanceByEnrollment.get(eid) ?? 0;
      const penalties = penaltiesByEnroll.get(eid) ?? [];
      const ags = agreementsByEnroll.get(eid) ?? [];
      const settlement = settlementByEnroll.get(eid) ?? null;

      const totalDuration = t?.durationCycles ?? 0;
      const completedCycles = completedCyclesByTerm.get(e.termId.toString()) ?? 0;
      const totalOutstanding = obls.reduce((s, o) => s + o.outstandingAmountPaise, 0);
      const currentCycleObl = dueToDateObls[dueToDateObls.length - 1] ?? null;
      const currentMonthDuePaise = currentCycleObl?.scheduledAmountPaise ?? 0;
      const currentMonthPaidPaise = currentCycleObl?.paidAmountPaise ?? 0;
      const currentMonthOutstandingPaise = currentCycleObl?.outstandingAmountPaise ?? 0;
      const previousMonthsOutstandingPaise = Math.max(
        0,
        dueToDateObls.reduce((s, o) => s + o.outstandingAmountPaise, 0) -
          currentMonthOutstandingPaise,
      );

      return {
        enrollmentId: eid,
        enrollmentCode: e.enrollmentCode,
        enrollmentNumber: e.enrollmentNumber,
        joiningMonthNumber: 1,
        groupId: e.groupId.toString(),
        groupCode: g?.groupCode ?? null,
        groupName: g?.groupName ?? 'Unknown Fund Chit Group',
        groupStatus: t?.status ?? g?.status ?? 'ACTIVE',
        groupType: GroupType.FUND_CHIT,
        termInfo: t
          ? {
              termId: t._id.toString(),
              termCode: t.termCode,
              termNumber: t.termNumber,
              collectionSchedule: t.collectionSchedule,
              status: t.status,
            }
          : null,
        startMonth: null,
        endMonth: null,
        startDate: t?.startDate ?? null,
        expectedMaturityDate: t?.expectedEndDate ?? null,
        totalDuration,
        completedCyclesOrMonths: completedCycles,
        remainingCyclesOrMonths: Math.max(0, totalDuration - completedCycles),
        fixedContributionOrSavingsPaise: e.savingsAmountPaise,
        monthlyInterestPaise: 0,
        currentMonthNumber: completedCycles || null,
        currentMonthContributionPaise: e.savingsAmountPaise,
        currentMonthDuePaise,
        currentMonthPaidPaise,
        currentMonthOutstandingPaise,
        previousMonthsOutstandingPaise,
        scheduledAmountDueToDatePaise: dueToDateObls.reduce(
          (s, o) => s + o.scheduledAmountPaise,
          0,
        ),
        actualAmountPaidToDatePaise: obls.reduce((s, o) => s + o.paidAmountPaise, 0),
        outstandingAmountDuePaise: totalOutstanding,
        advancePaymentsPaise: advPaise,
        nextCollectionDate: nextObl?.collectionDate ?? null,
        nextDueAmountPaise: nextObl?.outstandingAmountPaise ?? 0,
        applicablePenaltyPaise: penalties.reduce((s, p) => s + p.outstandingPenaltyAmountPaise, 0),
        payoutStatus: 'NOT_RECEIVED',
        confirmedPayoutMonth: null,
        confirmedPayoutDate: null,
        confirmedPayoutAmountPaise: null,
        payoutId: null,
        payoutCode: null,
        payoutReceiptId: null,
        currentApplicablePayoutPaise: null,
        canRequestPayout: false,
        activePayoutRequest: null,
        payoutOrFundStatus: ags.length > 0 ? (ags[0]?.agreementStatus ?? 'NONE') : 'NO_FUND_TAKEN',
        maturityStatus: settlement?.settlementStatus ?? 'NOT_MATURED',
        maturitySettlement: null,
        enrollmentStatus: e.status,
      };
    });

    const rows = [...regRows, ...fcRows];
    const groupsMap = new Map<
      string,
      {
        groupId: string;
        groupCode: string | null;
        groupName: string;
        groupType: GroupType;
        groupStatus: string;
        termInfo: (typeof fcRows)[number]['termInfo'];
        startDate: string | null;
        expectedMaturityDate: string | null;
        durationMonths: number;
        completedCyclesOrMonths: number;
        totalEnrollments: number;
        activeEnrollments: number;
        monthlyBaseContributionPaise: number;
        currentMonthContributionPaise: number;
        currentMonthDuePaise: number;
        currentMonthPaidPaise: number;
        currentMonthOutstandingPaise: number;
        previousMonthsOutstandingPaise: number;
        scheduledAmountDueToDatePaise: number;
        actualAmountPaidToDatePaise: number;
        totalOutstandingPaise: number;
        advancePaymentsPaise: number;
        applicablePenaltyPaise: number;
        payoutSummary: {
          receivedCount: number;
          notReceivedCount: number;
          activeRequestCount: number;
        };
        enrollments: typeof rows;
      }
    >();

    for (const row of rows) {
      const key = `${row.groupType}:${row.groupId}`;
      const isActive =
        row.groupType === GroupType.FIXED_CHIT
          ? row.enrollmentStatus === EnrollmentStatus.ACTIVE
          : row.enrollmentStatus === FundChitEnrollmentStatus.ACTIVE;

      let groupEntry = groupsMap.get(key);
      if (!groupEntry) {
        groupEntry = {
          groupId: row.groupId,
          groupCode: row.groupCode,
          groupName: row.groupName,
          groupType: row.groupType,
          groupStatus: row.groupStatus,
          termInfo: row.termInfo,
          startDate: row.startDate,
          expectedMaturityDate: row.expectedMaturityDate,
          durationMonths: row.totalDuration,
          completedCyclesOrMonths: row.completedCyclesOrMonths,
          totalEnrollments: 0,
          activeEnrollments: 0,
          monthlyBaseContributionPaise: 0,
          currentMonthContributionPaise: 0,
          currentMonthDuePaise: 0,
          currentMonthPaidPaise: 0,
          currentMonthOutstandingPaise: 0,
          previousMonthsOutstandingPaise: 0,
          scheduledAmountDueToDatePaise: 0,
          actualAmountPaidToDatePaise: 0,
          totalOutstandingPaise: 0,
          advancePaymentsPaise: 0,
          applicablePenaltyPaise: 0,
          payoutSummary: {
            receivedCount: 0,
            notReceivedCount: 0,
            activeRequestCount: 0,
          },
          enrollments: [],
        };
        groupsMap.set(key, groupEntry);
      }

      groupEntry.totalEnrollments += 1;
      if (isActive) {
        groupEntry.activeEnrollments += 1;
        groupEntry.monthlyBaseContributionPaise += row.fixedContributionOrSavingsPaise;
        groupEntry.currentMonthContributionPaise += row.currentMonthContributionPaise;
      }
      groupEntry.currentMonthDuePaise += row.currentMonthDuePaise;
      groupEntry.currentMonthPaidPaise += row.currentMonthPaidPaise;
      groupEntry.currentMonthOutstandingPaise += row.currentMonthOutstandingPaise;
      groupEntry.previousMonthsOutstandingPaise += row.previousMonthsOutstandingPaise;
      groupEntry.scheduledAmountDueToDatePaise += row.scheduledAmountDueToDatePaise;
      groupEntry.actualAmountPaidToDatePaise += row.actualAmountPaidToDatePaise;
      groupEntry.totalOutstandingPaise += row.outstandingAmountDuePaise;
      groupEntry.advancePaymentsPaise += row.advancePaymentsPaise;
      groupEntry.applicablePenaltyPaise += row.applicablePenaltyPaise;

      if (row.groupType === GroupType.FIXED_CHIT) {
        if (row.payoutStatus === (EnrollmentPayoutStatus.RECEIVED as string)) {
          groupEntry.payoutSummary.receivedCount += 1;
        } else {
          groupEntry.payoutSummary.notReceivedCount += 1;
        }
        if (row.activePayoutRequest) {
          groupEntry.payoutSummary.activeRequestCount += 1;
        }
      }

      groupEntry.enrollments.push(row);
    }

    const groupedGroups = Array.from(groupsMap.values());

    return this.foundation.envelope({
      reportType: 'MEMBER_ENROLLMENT_SUMMARIES',
      asOfDate: window.asOfDate,
      filters: { memberId: member._id.toString() },
      summary: {
        totalEnrollments: rows.length,
        distinctGroupCount: groupedGroups.length,
        regularChitCount: regRows.length,
        fundChitCount: fcRows.length,
        groups: groupedGroups,
      },
      data: rows,
    });
  }

  /** Integer-paise $sum + count computed in MongoDB (no documents loaded into memory). */
  private async sumAndCount(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    model: Model<any>,
    match: Record<string, unknown>,
    field: string,
  ): Promise<{ total: number; count: number }> {
    const rows = await model
      .aggregate<{ total: number; count: number }>([
        { $match: match },
        { $group: { _id: null, total: { $sum: field }, count: { $sum: 1 } } },
      ])
      .exec();
    return { total: rows[0]?.total ?? 0, count: rows[0]?.count ?? 0 };
  }

  /** Advance-allocation paise per enrollment, restricted to the given enrollment ids. */
  private async sumAdvanceAllocations(
    enrollmentIds: Types.ObjectId[],
  ): Promise<Map<string, number>> {
    const result = new Map<string, number>();
    if (enrollmentIds.length === 0) {
      return result;
    }
    const rows = await this.fcAllocModel
      .aggregate<{ _id: Types.ObjectId; total: number }>([
        { $match: { enrollmentId: { $in: enrollmentIds }, isAdvanceAllocation: true } },
        { $group: { _id: '$enrollmentId', total: { $sum: '$allocatedAmountPaise' } } },
      ])
      .exec();
    for (const r of rows) {
      result.set(r._id.toString(), r.total);
    }
    return result;
  }

  async getUpcomingPayments(
    actor: AuthenticatedUser,
    query: DashboardQueryDto,
    preResolvedMember?: MemberDocument,
  ): Promise<ReportEnvelope> {
    const member = preResolvedMember ?? (await this.foundation.resolveMemberForActor(actor));
    const window = this.foundation.resolveWindow(query);
    const todayIst = this.foundation.clock.getTodayIstIsoDate();

    const [regObls, fcObls, fcIntDues, fcPenalties] = await Promise.all([
      this.obligationModel
        .find(
          {
            memberId: member._id,
            paymentStatus: { $ne: ObligationPaymentStatus.PAID },
          },
          {
            obligationCode: 1,
            groupId: 1,
            enrollmentId: 1,
            dueDate: 1,
            totalDuePaise: 1,
            paidAmountPaise: 1,
          },
        )
        .sort({ dueDate: 1 })
        .lean()
        .exec(),
      this.fcObligationModel
        .find(
          { memberId: member._id, outstandingAmountPaise: { $gt: 0 } },
          {
            obligationCode: 1,
            groupId: 1,
            enrollmentId: 1,
            effectivePaymentDeadline: 1,
            outstandingAmountPaise: 1,
          },
        )
        .sort({ collectionDate: 1 })
        .lean()
        .exec(),
      this.fcInterestDueModel
        .find(
          { memberId: member._id, outstandingInterestPaise: { $gt: 0 } },
          {
            interestDueCode: 1,
            groupId: 1,
            enrollmentId: 1,
            effectivePaymentDeadline: 1,
            outstandingInterestPaise: 1,
          },
        )
        .sort({ effectivePaymentDeadline: 1 })
        .lean()
        .exec(),
      this.fcPenaltyModel
        .find(
          {
            memberId: member._id,
            status: { $ne: PenaltyStatus.WAIVED },
            outstandingPenaltyAmountPaise: { $gt: 0 },
          },
          {
            penaltyCode: 1,
            groupId: 1,
            enrollmentId: 1,
            assessmentDate: 1,
            outstandingPenaltyAmountPaise: 1,
          },
        )
        .sort({ assessmentDate: 1 })
        .lean()
        .exec(),
    ]);

    const items = [
      ...regObls.map((o) => ({
        category: 'REGULAR_CHIT_CONTRIBUTION',
        referenceCode: o.obligationCode,
        groupId: o.groupId.toString(),
        enrollmentId: o.enrollmentId.toString(),
        dueDate: o.dueDate,
        outstandingAmountPaise: Math.max(0, o.totalDuePaise - o.paidAmountPaise),
        isOverdue: todayIst > o.dueDate,
      })),
      ...fcObls.map((o) => ({
        category: 'FUND_CHIT_SAVINGS',
        referenceCode: o.obligationCode,
        groupId: o.groupId.toString(),
        enrollmentId: o.enrollmentId.toString(),
        dueDate: o.effectivePaymentDeadline,
        outstandingAmountPaise: o.outstandingAmountPaise,
        isOverdue: todayIst > o.effectivePaymentDeadline,
      })),
      ...fcIntDues.map((d) => ({
        category: 'FUND_INTEREST',
        referenceCode: d.interestDueCode,
        groupId: d.groupId.toString(),
        enrollmentId: d.enrollmentId.toString(),
        dueDate: d.effectivePaymentDeadline,
        outstandingAmountPaise: d.outstandingInterestPaise,
        isOverdue: todayIst > d.effectivePaymentDeadline,
      })),
      ...fcPenalties.map((p) => ({
        category: 'PENALTY',
        referenceCode: p.penaltyCode,
        groupId: p.groupId.toString(),
        enrollmentId: p.enrollmentId.toString(),
        dueDate: p.assessmentDate,
        outstandingAmountPaise: p.outstandingPenaltyAmountPaise,
        isOverdue: true,
      })),
    ].sort((a, b) => a.dueDate.localeCompare(b.dueDate));

    return this.foundation.envelope({
      reportType: 'MEMBER_UPCOMING_PAYMENTS',
      asOfDate: window.asOfDate,
      filters: { memberId: member._id.toString() },
      summary: {
        totalItems: items.length,
        overdueCount: items.filter((i) => i.isOverdue).length,
        totalDuePaise: items.reduce((s, i) => s + i.outstandingAmountPaise, 0),
      },
      data: items,
    });
  }

  async getRecentTransactions(
    actor: AuthenticatedUser,
    query: DashboardQueryDto,
    preResolvedMember?: MemberDocument,
  ): Promise<ReportEnvelope> {
    const member = preResolvedMember ?? (await this.foundation.resolveMemberForActor(actor));
    const window = this.foundation.resolveWindow(query);
    const limit = Math.min(query.limit ?? 20, 100);

    const [
      regPayments,
      regPayouts,
      fcPayments,
      fcDisb,
      fcIntPays,
      fcRepays,
      fcPenPays,
      fcSettlePays,
      receipts,
    ] = await Promise.all([
      this.paymentModel
        .find(
          { memberId: member._id },
          {
            paymentDate: 1,
            paymentCode: 1,
            receivedAmountPaise: 1,
            status: 1,
            paymentMethod: 1,
            groupId: 1,
          },
        )
        .sort({ paymentDate: -1 })
        .limit(limit)
        .lean()
        .exec(),
      this.payoutModel
        .find(
          { memberId: member._id },
          {
            disbursementDate: 1,
            payoutCode: 1,
            payoutAmountPaise: 1,
            status: 1,
            paymentMethod: 1,
            groupId: 1,
            receiptId: 1,
          },
        )
        .sort({ disbursementDate: -1 })
        .limit(limit)
        .lean()
        .exec(),
      this.fcPaymentModel
        .find(
          { memberId: member._id },
          {
            paymentDate: 1,
            paymentCode: 1,
            receivedAmountPaise: 1,
            status: 1,
            paymentMethod: 1,
            groupId: 1,
            receiptId: 1,
          },
        )
        .sort({ paymentDate: -1 })
        .limit(limit)
        .lean()
        .exec(),
      this.fcDisbursementModel
        .find(
          { memberId: member._id },
          {
            distributionDate: 1,
            distributionCode: 1,
            distributedAmountPaise: 1,
            status: 1,
            paymentMethod: 1,
            groupId: 1,
            receiptId: 1,
          },
        )
        .sort({ distributionDate: -1 })
        .limit(limit)
        .lean()
        .exec(),
      this.fcInterestPayModel
        .find(
          { memberId: member._id },
          {
            paymentDate: 1,
            paymentCode: 1,
            paidAmountPaise: 1,
            paymentMethod: 1,
            groupId: 1,
            receiptId: 1,
          },
        )
        .sort({ paymentDate: -1 })
        .limit(limit)
        .lean()
        .exec(),
      this.fcRepaymentModel
        .find(
          { memberId: member._id },
          {
            repaymentDate: 1,
            repaymentCode: 1,
            repaymentAmountPaise: 1,
            paymentMethod: 1,
            groupId: 1,
            receiptId: 1,
          },
        )
        .sort({ repaymentDate: -1 })
        .limit(limit)
        .lean()
        .exec(),
      this.fcPenaltyPayModel
        .find(
          { memberId: member._id },
          {
            paymentDate: 1,
            paymentCode: 1,
            receivedAmountPaise: 1,
            paymentMethod: 1,
            groupId: 1,
            receiptId: 1,
          },
        )
        .sort({ paymentDate: -1 })
        .limit(limit)
        .lean()
        .exec(),
      this.fcSettlementPayModel
        .find(
          { memberId: member._id },
          {
            paymentDate: 1,
            paymentCode: 1,
            paidAmountPaise: 1,
            paymentMethod: 1,
            groupId: 1,
            receiptId: 1,
          },
        )
        .sort({ paymentDate: -1 })
        .limit(limit)
        .lean()
        .exec(),
      this.receiptModel
        .find({ memberId: member._id }, { receiptNumber: 1 })
        .sort({ issuedAt: -1 })
        .limit(limit)
        .lean()
        .exec(),
    ]);

    const receiptMap = new Map<string, string>();
    for (const r of receipts) {
      receiptMap.set(r._id.toString(), r.receiptNumber);
    }

    const txRows = [
      ...regPayments.map((p) => ({
        date: p.paymentDate,
        category: 'REGULAR_CHIT_PAYMENT',
        code: p.paymentCode,
        amountPaise: p.receivedAmountPaise,
        direction: 'OUTFLOW_FROM_MEMBER',
        status: p.status,
        paymentMethod: p.paymentMethod,
        groupId: p.groupId.toString(),
        receiptNumber: null as string | null,
      })),
      ...regPayouts.map((p) => ({
        date: p.disbursementDate,
        category: 'REGULAR_CHIT_PAYOUT',
        code: p.payoutCode,
        amountPaise: p.payoutAmountPaise,
        direction: 'INFLOW_TO_MEMBER',
        status: p.status,
        paymentMethod: p.paymentMethod,
        groupId: p.groupId.toString(),
        receiptNumber: receiptMap.get(p.receiptId.toString()) ?? null,
      })),
      ...fcPayments.map((p) => ({
        date: p.paymentDate,
        category: 'FUND_CHIT_SAVINGS_PAYMENT',
        code: p.paymentCode,
        amountPaise: p.receivedAmountPaise,
        direction: 'OUTFLOW_FROM_MEMBER',
        status: p.status,
        paymentMethod: p.paymentMethod,
        groupId: p.groupId.toString(),
        receiptNumber: receiptMap.get(p.receiptId.toString()) ?? null,
      })),
      ...fcDisb.map((d) => ({
        date: d.distributionDate,
        category: 'FUND_DISTRIBUTION',
        code: d.distributionCode,
        amountPaise: d.distributedAmountPaise,
        direction: 'INFLOW_TO_MEMBER',
        status: d.status,
        paymentMethod: d.paymentMethod,
        groupId: d.groupId.toString(),
        receiptNumber: receiptMap.get(d.receiptId.toString()) ?? null,
      })),
      ...fcIntPays.map((i) => ({
        date: i.paymentDate,
        category: 'FUND_INTEREST_PAYMENT',
        code: i.paymentCode,
        amountPaise: i.paidAmountPaise,
        direction: 'OUTFLOW_FROM_MEMBER',
        status: 'CONFIRMED',
        paymentMethod: i.paymentMethod,
        groupId: i.groupId.toString(),
        receiptNumber: receiptMap.get(i.receiptId.toString()) ?? null,
      })),
      ...fcRepays.map((r) => ({
        date: r.repaymentDate,
        category: 'FUND_PRINCIPAL_REPAYMENT',
        code: r.repaymentCode,
        amountPaise: r.repaymentAmountPaise,
        direction: 'OUTFLOW_FROM_MEMBER',
        status: 'CONFIRMED',
        paymentMethod: r.paymentMethod,
        groupId: r.groupId.toString(),
        receiptNumber: receiptMap.get(r.receiptId.toString()) ?? null,
      })),
      ...fcPenPays.map((p) => ({
        date: p.paymentDate,
        category: 'PENALTY_PAYMENT',
        code: p.paymentCode,
        amountPaise: p.receivedAmountPaise,
        direction: 'OUTFLOW_FROM_MEMBER',
        status: 'CONFIRMED',
        paymentMethod: p.paymentMethod,
        groupId: p.groupId.toString(),
        receiptNumber: receiptMap.get(p.receiptId.toString()) ?? null,
      })),
      ...fcSettlePays.map((s) => ({
        date: s.paymentDate,
        category: 'MATURITY_SETTLEMENT_PAYMENT',
        code: s.paymentCode,
        amountPaise: s.paidAmountPaise,
        direction: 'INFLOW_TO_MEMBER',
        status: 'CONFIRMED',
        paymentMethod: s.paymentMethod,
        groupId: s.groupId.toString(),
        receiptNumber: receiptMap.get(s.receiptId.toString()) ?? null,
      })),
    ]
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, limit);

    return this.foundation.envelope({
      reportType: 'MEMBER_RECENT_TRANSACTIONS',
      asOfDate: window.asOfDate,
      filters: { memberId: member._id.toString(), limit },
      summary: { count: txRows.length },
      data: txRows,
    });
  }

  async getFinancialSummary(
    actor: AuthenticatedUser,
    query: DashboardQueryDto,
  ): Promise<ReportEnvelope> {
    const summaryRes = await this.getSummary(actor, query);
    return {
      ...summaryRes,
      reportType: 'MEMBER_FINANCIAL_SUMMARY',
    };
  }
}

function uniqueIds(ids: Types.ObjectId[]): Types.ObjectId[] {
  const seen = new Map<string, Types.ObjectId>();
  for (const id of ids) {
    seen.set(id.toString(), id);
  }
  return Array.from(seen.values());
}

function groupBy<T>(items: T[], key: (item: T) => string): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const k = key(item);
    const list = map.get(k);
    if (list) {
      list.push(item);
    } else {
      map.set(k, [item]);
    }
  }
  return map;
}

function firstBy<T>(items: T[], key: (item: T) => string): Map<string, T> {
  const map = new Map<string, T>();
  for (const item of items) {
    const k = key(item);
    if (!map.has(k)) {
      map.set(k, item);
    }
  }
  return map;
}
