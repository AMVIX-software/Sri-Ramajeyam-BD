import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { AuthenticatedUser } from '@/common/types/authenticated-user.types';
import { calculateEndMonth, generateScheduleDueDate } from '@/common/utils/date.util';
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
import { GroupType } from '@/modules/groups/enums/group-type.enum';
import { Group, GroupDocument } from '@/modules/groups/schemas/group.schema';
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
import { PayoutRequestStatus } from '@/modules/payout-requests/enums/payout-request-status.enum';
import {
  PayoutRequest,
  PayoutRequestDocument,
} from '@/modules/payout-requests/schemas/payout-request.schema';
import { PayoutRecordStatus } from '@/modules/payouts/enums/payout.enum';
import { Payout, PayoutDocument } from '@/modules/payouts/schemas/payout.schema';
import { Receipt, ReceiptDocument } from '@/modules/receipts/schemas/receipt.schema';
import { ReportingFoundationService } from '@/modules/reports/services/reporting-foundation.service';
import { ReportEnvelope } from '@/modules/reports/types/report-metadata.types';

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
  ) {}

  /**
   * Phase 10C: every query is scoped to the authenticated member (or to the member's own
   * enrollment / group / term ids), uses lean() + projection, and payment totals are summed
   * in MongoDB. Output values and response shape are unchanged from the Phase 10B version.
   */
  async getSummary(actor: AuthenticatedUser, query: DashboardQueryDto): Promise<ReportEnvelope> {
    const member = await this.foundation.resolveMemberForActor(actor);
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
    const memberId = member._id;

    // Stage 1: member-scoped records only.
    const [
      regEnrollments,
      fcEnrollments,
      regObls,
      fcObls,
      fcPenalties,
      regPayoutReqs,
      regMaturities,
      fcAgreements,
      fcSettlements,
    ] = await Promise.all([
      this.enrollmentModel
        .find({ memberId }, { enrollmentCode: 1, groupId: 1, payoutStatus: 1, status: 1 })
        .sort({ createdAt: -1 })
        .lean()
        .exec(),
      this.fcEnrollmentModel
        .find(
          { memberId },
          { enrollmentCode: 1, groupId: 1, termId: 1, savingsAmountPaise: 1, status: 1 },
        )
        .sort({ createdAt: -1 })
        .lean()
        .exec(),
      this.obligationModel
        .find({ memberId }, { enrollmentId: 1, dueDate: 1, totalDuePaise: 1, paidAmountPaise: 1 })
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
      this.payoutRequestModel.find({ memberId }, { enrollmentId: 1, status: 1 }).lean().exec(),
      this.maturityModel
        .find({ memberId }, { enrollmentId: 1, disbursementStatus: 1 })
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
                startMonth: 1,
                durationMonths: 1,
                dueDay: 1,
                baseContributionPaise: 1,
              },
            )
            .lean()
            .exec()
        : Promise.resolve([]),
      fcGroupIds.length
        ? this.fcGroupModel
            .find({ _id: { $in: fcGroupIds } }, { groupCode: 1, groupName: 1 })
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
    const firstReqByEnroll = firstBy(regPayoutReqs, (r) => r.enrollmentId.toString());
    const maturityByEnroll = firstBy(regMaturities, (m) => m.enrollmentId.toString());
    const settlementByEnroll = firstBy(fcSettlements, (s) => s.enrollmentId.toString());

    const regRows = regEnrollments.map((e) => {
      const eid = e._id.toString();
      const g = regGroupMap.get(e.groupId.toString());
      const obls = regOblsByEnroll.get(eid) ?? [];
      const dueToDateObls = obls.filter((o) => o.dueDate <= todayIst);
      const nextObl = obls.find((o) => o.paidAmountPaise < o.totalDuePaise) ?? null;
      const latestReq = firstReqByEnroll.get(eid) ?? null;
      const maturity = maturityByEnroll.get(eid) ?? null;

      const totalDuration = g?.durationMonths ?? 0;
      const completedMonths = g
        ? Math.max(
            0,
            Math.min(
              totalDuration,
              this.foundation.clock.resolveGroupTermState(g.startMonth, g.durationMonths)
                .calendarMonthIndex,
            ),
          )
        : 0;
      const endMonth = g ? calculateEndMonth(g.startMonth, g.durationMonths) : null;
      const expectedMaturityDate =
        g && endMonth ? generateScheduleDueDate(g.startMonth, g.durationMonths, g.dueDay) : null;

      return {
        enrollmentId: eid,
        enrollmentCode: e.enrollmentCode,
        groupId: e.groupId.toString(),
        groupCode: g?.groupCode ?? null,
        groupName: g?.name ?? 'Unknown Group',
        groupType: GroupType.FIXED_CHIT,
        termInfo: null,
        startDate: g ? `${g.startMonth}-${String(g.dueDay).padStart(2, '0')}` : null,
        expectedMaturityDate,
        totalDuration,
        completedCyclesOrMonths: completedMonths,
        remainingCyclesOrMonths: Math.max(0, totalDuration - completedMonths),
        fixedContributionOrSavingsPaise: g?.baseContributionPaise ?? 0,
        scheduledAmountDueToDatePaise: dueToDateObls.reduce((s, o) => s + o.totalDuePaise, 0),
        actualAmountPaidToDatePaise: obls.reduce((s, o) => s + o.paidAmountPaise, 0),
        outstandingAmountDuePaise: obls.reduce(
          (s, o) => s + Math.max(0, o.totalDuePaise - o.paidAmountPaise),
          0,
        ),
        advancePaymentsPaise: 0,
        nextCollectionDate: nextObl?.dueDate ?? null,
        nextDueAmountPaise: nextObl
          ? Math.max(0, nextObl.totalDuePaise - nextObl.paidAmountPaise)
          : 0,
        applicablePenaltyPaise: 0,
        payoutOrFundStatus:
          e.payoutStatus === EnrollmentPayoutStatus.RECEIVED
            ? 'PAYOUT_RECEIVED'
            : (latestReq?.status ?? e.payoutStatus),
        maturityStatus: maturity?.disbursementStatus ?? 'NOT_MATURED',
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

      return {
        enrollmentId: eid,
        enrollmentCode: e.enrollmentCode,
        groupId: e.groupId.toString(),
        groupCode: g?.groupCode ?? null,
        groupName: g?.groupName ?? 'Unknown Fund Chit Group',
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
        startDate: t?.startDate ?? null,
        expectedMaturityDate: t?.expectedEndDate ?? null,
        totalDuration,
        completedCyclesOrMonths: completedCycles,
        remainingCyclesOrMonths: Math.max(0, totalDuration - completedCycles),
        fixedContributionOrSavingsPaise: e.savingsAmountPaise,
        scheduledAmountDueToDatePaise: dueToDateObls.reduce(
          (s, o) => s + o.scheduledAmountPaise,
          0,
        ),
        actualAmountPaidToDatePaise: obls.reduce((s, o) => s + o.paidAmountPaise, 0),
        outstandingAmountDuePaise: obls.reduce((s, o) => s + o.outstandingAmountPaise, 0),
        advancePaymentsPaise: advPaise,
        nextCollectionDate: nextObl?.collectionDate ?? null,
        nextDueAmountPaise: nextObl?.outstandingAmountPaise ?? 0,
        applicablePenaltyPaise: penalties.reduce((s, p) => s + p.outstandingPenaltyAmountPaise, 0),
        payoutOrFundStatus: ags.length > 0 ? (ags[0]?.agreementStatus ?? 'NONE') : 'NO_FUND_TAKEN',
        maturityStatus: settlement?.settlementStatus ?? 'NOT_MATURED',
        enrollmentStatus: e.status,
      };
    });

    const rows = [...regRows, ...fcRows];
    return this.foundation.envelope({
      reportType: 'MEMBER_ENROLLMENT_SUMMARIES',
      asOfDate: window.asOfDate,
      filters: { memberId: member._id.toString() },
      summary: {
        totalEnrollments: rows.length,
        regularChitCount: regRows.length,
        fundChitCount: fcRows.length,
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
  ): Promise<ReportEnvelope> {
    const member = await this.foundation.resolveMemberForActor(actor);
    const window = this.foundation.resolveWindow(query);
    const todayIst = this.foundation.clock.getTodayIstIsoDate();

    const [regObls, fcObls, fcIntDues, fcPenalties] = await Promise.all([
      this.obligationModel
        .find({
          memberId: member._id,
          paymentStatus: { $ne: ObligationPaymentStatus.PAID },
        })
        .sort({ dueDate: 1 })
        .exec(),
      this.fcObligationModel
        .find({ memberId: member._id, outstandingAmountPaise: { $gt: 0 } })
        .sort({ collectionDate: 1 })
        .exec(),
      this.fcInterestDueModel
        .find({ memberId: member._id, outstandingInterestPaise: { $gt: 0 } })
        .sort({ effectivePaymentDeadline: 1 })
        .exec(),
      this.fcPenaltyModel
        .find({
          memberId: member._id,
          status: { $ne: PenaltyStatus.WAIVED },
          outstandingPenaltyAmountPaise: { $gt: 0 },
        })
        .sort({ assessmentDate: 1 })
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
  ): Promise<ReportEnvelope> {
    const member = await this.foundation.resolveMemberForActor(actor);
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
        .find({ memberId: member._id })
        .sort({ paymentDate: -1 })
        .limit(limit)
        .exec(),
      this.payoutModel
        .find({ memberId: member._id })
        .sort({ disbursementDate: -1 })
        .limit(limit)
        .exec(),
      this.fcPaymentModel
        .find({ memberId: member._id })
        .sort({ paymentDate: -1 })
        .limit(limit)
        .exec(),
      this.fcDisbursementModel
        .find({ memberId: member._id })
        .sort({ distributionDate: -1 })
        .limit(limit)
        .exec(),
      this.fcInterestPayModel
        .find({ memberId: member._id })
        .sort({ paymentDate: -1 })
        .limit(limit)
        .exec(),
      this.fcRepaymentModel
        .find({ memberId: member._id })
        .sort({ repaymentDate: -1 })
        .limit(limit)
        .exec(),
      this.fcPenaltyPayModel
        .find({ memberId: member._id })
        .sort({ paymentDate: -1 })
        .limit(limit)
        .exec(),
      this.fcSettlementPayModel
        .find({ memberId: member._id })
        .sort({ paymentDate: -1 })
        .limit(limit)
        .exec(),
      this.receiptModel.find({ memberId: member._id }).sort({ issuedAt: -1 }).limit(limit).exec(),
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
