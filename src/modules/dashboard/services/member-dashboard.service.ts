import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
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

  async getSummary(actor: AuthenticatedUser, query: DashboardQueryDto): Promise<ReportEnvelope> {
    const member = await this.foundation.resolveMemberForActor(actor);
    const window = this.foundation.resolveWindow(query);
    const todayIst = this.foundation.clock.getTodayIstIsoDate();

    const [
      regEnrollments,
      fcEnrollments,
      regObls,
      fcObls,
      regPayments,
      fcPayments,
      fcAllocs,
      fcPenalties,
      regPayouts,
      regPayoutReqs,
      regMaturities,
      fcAgreements,
      fcInterestDues,
      fcCalcs,
      fcApprovals,
      fcSettlements,
      receipts,
    ] = await Promise.all([
      this.enrollmentModel.find({ memberId: member._id }).exec(),
      this.fcEnrollmentModel.find({ memberId: member._id }).exec(),
      this.obligationModel.find({ memberId: member._id }).exec(),
      this.fcObligationModel.find({ memberId: member._id }).exec(),
      this.paymentModel
        .find({ memberId: member._id, status: PaymentStatus.CONFIRMED })
        .sort({ paymentDate: -1 })
        .exec(),
      this.fcPaymentModel
        .find({ memberId: member._id, status: PaymentStatus.CONFIRMED })
        .sort({ paymentDate: -1 })
        .exec(),
      this.fcAllocModel.find({ isAdvanceAllocation: true }).exec(),
      this.fcPenaltyModel
        .find({ memberId: member._id, status: { $ne: PenaltyStatus.WAIVED } })
        .exec(),
      this.payoutModel.find({ memberId: member._id, status: PayoutRecordStatus.COMPLETED }).exec(),
      this.payoutRequestModel.find({ memberId: member._id }).exec(),
      this.maturityModel.find({ memberId: member._id }).exec(),
      this.fcAgreementModel.find({ memberId: member._id }).exec(),
      this.fcInterestDueModel.find({ memberId: member._id }).exec(),
      this.fcCalcModel.find({ memberId: member._id }).sort({ createdAt: -1 }).exec(),
      this.fcApprovalModel.find({ memberId: member._id }).exec(),
      this.fcSettlementModel.find({ memberId: member._id }).exec(),
      this.receiptModel.find({ memberId: member._id }).sort({ issuedAt: -1 }).limit(10).exec(),
    ]);

    const fcEnrollIds = new Set(fcEnrollments.map((e) => e._id.toString()));
    const totalAdvanceSavingsPaise = fcAllocs
      .filter((a) => fcEnrollIds.has(a.enrollmentId.toString()))
      .reduce((s, a) => s + a.allocatedAmountPaise, 0);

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
      regPayments.reduce((s, p) => s + p.receivedAmountPaise, 0) +
      fcPayments.reduce((s, p) => s + p.receivedAmountPaise, 0);

    const totalOutstandingInstallmentsPaise =
      regObls.reduce((s, o) => s + Math.max(0, o.totalDuePaise - o.paidAmountPaise), 0) +
      fcObls.reduce((s, o) => s + o.outstandingAmountPaise, 0);

    const totalPendingPenaltiesPaise = fcPenalties.reduce(
      (s, p) => s + p.outstandingPenaltyAmountPaise,
      0,
    );

    const regularChitPayoutReceivedPaise = regPayouts.reduce((s, p) => s + p.payoutAmountPaise, 0);
    const regularChitPayoutStatusSummary = {
      receivedCount: regEnrollments.filter(
        (e) => e.payoutStatus === EnrollmentPayoutStatus.RECEIVED,
      ).length,
      notReceivedCount: regEnrollments.filter(
        (e) => e.payoutStatus === EnrollmentPayoutStatus.NOT_RECEIVED,
      ).length,
      pendingRequestsCount: regPayoutReqs.filter((r) =>
        [
          PayoutRequestStatus.PENDING,
          PayoutRequestStatus.APPROVED,
          PayoutRequestStatus.AWAITING_FUNDS,
          PayoutRequestStatus.RESERVED,
        ].includes(r.status),
      ).length,
    };

    // Latest calculation per enrollment for estimated eligible savings interest
    const latestCalcByEnroll = new Map<string, FundChitMaturityCalculationDocument>();
    for (const c of fcCalcs) {
      const eid = c.enrollmentId.toString();
      if (!latestCalcByEnroll.has(eid)) {
        latestCalcByEnroll.set(eid, c);
      }
    }
    const estimatedEligibleSavingsInterestPaise = Array.from(latestCalcByEnroll.values()).reduce(
      (s, c) => s + c.maximumCalculatedInterestPaise,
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
      recentTransactionsCount: regPayments.length + fcPayments.length,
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

    const [
      regEnrollments,
      fcEnrollments,
      regGroups,
      fcGroups,
      fcTerms,
      fcCycles,
      regObls,
      fcObls,
      fcAllocs,
      fcPenalties,
      regPayoutReqs,
      regMaturities,
      fcAgreements,
      fcSettlements,
    ] = await Promise.all([
      this.enrollmentModel.find({ memberId: member._id }).sort({ createdAt: -1 }).exec(),
      this.fcEnrollmentModel.find({ memberId: member._id }).sort({ createdAt: -1 }).exec(),
      this.groupModel.find({ type: GroupType.FIXED_CHIT }).exec(),
      this.fcGroupModel.find({}).exec(),
      this.fcTermModel.find({}).exec(),
      this.fcCycleModel.find({ isContinuationCycle: false }).sort({ cycleNumber: 1 }).exec(),
      this.obligationModel.find({ memberId: member._id }).sort({ monthNumber: 1 }).exec(),
      this.fcObligationModel.find({ memberId: member._id }).sort({ cycleNumber: 1 }).exec(),
      this.fcAllocModel.find({ isAdvanceAllocation: true }).exec(),
      this.fcPenaltyModel
        .find({ memberId: member._id, status: { $ne: PenaltyStatus.WAIVED } })
        .exec(),
      this.payoutRequestModel.find({ memberId: member._id }).exec(),
      this.maturityModel.find({ memberId: member._id }).exec(),
      this.fcAgreementModel.find({ memberId: member._id }).exec(),
      this.fcSettlementModel.find({ memberId: member._id }).exec(),
    ]);

    const regGroupMap = new Map(regGroups.map((g) => [g._id.toString(), g]));
    const fcGroupMap = new Map(fcGroups.map((g) => [g._id.toString(), g]));
    const fcTermMap = new Map(fcTerms.map((t) => [t._id.toString(), t]));

    const regRows = regEnrollments.map((e) => {
      const g = regGroupMap.get(e.groupId.toString());
      const obls = regObls.filter((o) => o.enrollmentId.equals(e._id));
      const dueToDateObls = obls.filter((o) => o.dueDate <= todayIst);
      const nextObl = obls.find((o) => o.paidAmountPaise < o.totalDuePaise) ?? null;
      const latestReq = regPayoutReqs.find((r) => r.enrollmentId.equals(e._id)) ?? null;
      const maturity = regMaturities.find((m) => m.enrollmentId.equals(e._id)) ?? null;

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
        enrollmentId: e._id.toString(),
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
      const g = fcGroupMap.get(e.groupId.toString());
      const t = fcTermMap.get(e.termId.toString());
      const termCycles = fcCycles.filter((c) => c.termId.equals(e.termId));
      const obls = fcObls.filter((o) => o.enrollmentId.equals(e._id));
      const dueToDateObls = obls.filter((o) => o.collectionDate <= todayIst);
      const nextObl = obls.find((o) => o.outstandingAmountPaise > 0) ?? null;
      const advPaise = fcAllocs
        .filter((a) => a.enrollmentId.equals(e._id))
        .reduce((s, a) => s + a.allocatedAmountPaise, 0);
      const penalties = fcPenalties.filter((p) => p.enrollmentId.equals(e._id));
      const ags = fcAgreements.filter((a) => a.enrollmentId.equals(e._id));
      const settlement = fcSettlements.find((s) => s.enrollmentId.equals(e._id)) ?? null;

      const totalDuration = t?.durationCycles ?? 0;
      const completedCycles = termCycles.filter((c) => c.collectionDate <= todayIst).length;

      return {
        enrollmentId: e._id.toString(),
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
