import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  FundChitBenefitApproval,
  FundChitBenefitApprovalDocument,
} from '@/modules/fund-chit/benefit-approvals/schemas/fund-chit-benefit-approval.schema';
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
  PenaltyStatus,
  SavingsObligationPaymentStatus,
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
  FundChitPenaltyAdjustment,
  FundChitPenaltyAdjustmentDocument,
} from '@/modules/fund-chit/penalties/schemas/fund-chit-penalty-adjustment.schema';
import {
  FundChitPenalty,
  FundChitPenaltyDocument,
} from '@/modules/fund-chit/penalties/schemas/fund-chit-penalty.schema';
import {
  FundPrincipalRepayment,
  FundPrincipalRepaymentDocument,
} from '@/modules/fund-chit/principal-repayments/schemas/fund-principal-repayment.schema';
import { FundChitReportsService } from '@/modules/fund-chit/reports/fund-chit-reports.service';
import {
  FundChitMaturityCalculation,
  FundChitMaturityCalculationDocument,
} from '@/modules/fund-chit/savings-interest/schemas/fund-chit-maturity-calculation.schema';
import {
  FundChitSettlement,
  FundChitSettlementDocument,
} from '@/modules/fund-chit/settlements/schemas/fund-chit-settlement.schema';
import {
  FundChitTerm,
  FundChitTermDocument,
} from '@/modules/fund-chit/terms/schemas/fund-chit-term.schema';
import { Member, MemberDocument } from '@/modules/members/schemas/member.schema';
import { PaymentStatus } from '@/modules/payments/enums/payment.enum';
import { CommonReportQueryDto } from '@/modules/reports/dto/common-report-query.dto';
import { ReportingFoundationService } from '@/modules/reports/services/reporting-foundation.service';
import { ReportEnvelope } from '@/modules/reports/types/report-metadata.types';
import { classifyOverdueBucket } from '@/modules/reports/utils/reporting.util';

@Injectable()
export class FundChitReportsFacadeService {
  constructor(
    private readonly foundation: ReportingFoundationService,
    private readonly fcReportsService: FundChitReportsService,
    @InjectModel(Member.name) private readonly memberModel: Model<MemberDocument>,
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
    @InjectModel(FundChitPenaltyAdjustment.name)
    private readonly fcPenaltyAdjModel: Model<FundChitPenaltyAdjustmentDocument>,
    @InjectModel(FundRequest.name) private readonly fcRequestModel: Model<FundRequestDocument>,
    @InjectModel(FundAgreement.name)
    private readonly fcAgreementModel: Model<FundAgreementDocument>,
    @InjectModel(FundDisbursement.name)
    private readonly fcDisbursementModel: Model<FundDisbursementDocument>,
    @InjectModel(FundInterestDue.name)
    private readonly fcInterestDueModel: Model<FundInterestDueDocument>,
    @InjectModel(FundPrincipalRepayment.name)
    private readonly fcRepaymentModel: Model<FundPrincipalRepaymentDocument>,
    @InjectModel(FundChitMaturityCalculation.name)
    private readonly fcCalcModel: Model<FundChitMaturityCalculationDocument>,
    @InjectModel(FundChitBenefitApproval.name)
    private readonly fcApprovalModel: Model<FundChitBenefitApprovalDocument>,
    @InjectModel(FundChitSettlement.name)
    private readonly fcSettlementModel: Model<FundChitSettlementDocument>,
    @InjectModel(FundChitEarlyExitRequest.name)
    private readonly fcEarlyExitModel: Model<FundChitEarlyExitRequestDocument>,
  ) {}

  private buildScope(query: CommonReportQueryDto): Record<string, Types.ObjectId> {
    const scope: Record<string, Types.ObjectId> = {};
    if (query.groupId) scope.groupId = new Types.ObjectId(query.groupId);
    if (query.termId) scope.termId = new Types.ObjectId(query.termId);
    if (query.memberId) scope.memberId = new Types.ObjectId(query.memberId);
    if (query.enrollmentId) scope.enrollmentId = new Types.ObjectId(query.enrollmentId);
    return scope;
  }

  async getGroupsReport(query: CommonReportQueryDto): Promise<ReportEnvelope> {
    const window = this.foundation.resolveWindow(query);
    const raw = await this.fcReportsService.getGroupsReport({
      groupId: query.groupId,
    });
    const groups = (raw.groups as Array<Record<string, unknown>>) ?? [];
    return this.foundation.envelope({
      reportType: 'FUND_CHIT_GROUPS',
      asOfDate: window.asOfDate,
      filters: { groupId: query.groupId ?? null },
      summary: { groupCount: groups.length },
      data: groups,
    });
  }

  async getTermsReport(query: CommonReportQueryDto): Promise<ReportEnvelope> {
    const window = this.foundation.resolveWindow(query);
    const raw = await this.fcReportsService.getTermsReport({
      groupId: query.groupId,
      termId: query.termId,
    });
    const terms = (raw.terms as Array<Record<string, unknown>>) ?? [];
    return this.foundation.envelope({
      reportType: 'FUND_CHIT_TERMS',
      asOfDate: window.asOfDate,
      filters: { groupId: query.groupId ?? null, termId: query.termId ?? null },
      summary: { termCount: terms.length },
      data: terms,
    });
  }

  /**
   * Cycle-wise Fund Chit collection report using actual stored lunar/monthly collection dates.
   */
  async getCollectionsReport(query: CommonReportQueryDto): Promise<ReportEnvelope> {
    const window = this.foundation.resolveWindow(query);
    const todayIst = this.foundation.clock.getTodayIstIsoDate();
    const scope = this.buildScope(query);

    const cycleFilter: Record<string, unknown> = { isContinuationCycle: false };
    if (query.groupId) cycleFilter.groupId = new Types.ObjectId(query.groupId);
    if (query.termId) cycleFilter.termId = new Types.ObjectId(query.termId);
    if (query.cycleNumber) cycleFilter.cycleNumber = query.cycleNumber;
    if (window.fromDate || window.toDate) {
      const range: Record<string, string> = {};
      if (window.fromDate) range.$gte = window.fromDate;
      if (window.toDate) range.$lte = window.toDate;
      cycleFilter.collectionDate = range;
    }

    const [cycles, obligations, allocs, penalties, payments, terms, groups] = await Promise.all([
      this.fcCycleModel.find(cycleFilter).sort({ termId: 1, cycleNumber: 1 }).exec(),
      this.fcObligationModel
        .find({
          ...scope,
          ...(query.cycleNumber ? { cycleNumber: query.cycleNumber } : {}),
        })
        .exec(),
      this.fcAllocModel.find({}).exec(),
      this.fcPenaltyModel.find({ ...scope, sourceType: 'SAVINGS_INSTALLMENT' }).exec(),
      this.fcPaymentModel
        .find({
          ...scope,
          status: PaymentStatus.CONFIRMED,
          ...(window.fromDate || window.toDate
            ? {
                paymentDate: {
                  ...(window.fromDate ? { $gte: window.fromDate } : {}),
                  ...(window.toDate ? { $lte: window.toDate } : {}),
                },
              }
            : {}),
        })
        .exec(),
      this.fcTermModel.find({}).exec(),
      this.fcGroupModel.find({}).exec(),
    ]);

    const termMap = new Map(terms.map((t) => [t._id.toString(), t]));
    const groupMap = new Map(groups.map((g) => [g._id.toString(), g]));
    const allocsByObl = new Map<string, { advancePaise: number; regularPaise: number }>();
    for (const a of allocs) {
      const oid = a.obligationId.toString();
      const prev = allocsByObl.get(oid) ?? { advancePaise: 0, regularPaise: 0 };
      if (a.isAdvanceAllocation) prev.advancePaise += a.allocatedAmountPaise;
      else prev.regularPaise += a.allocatedAmountPaise;
      allocsByObl.set(oid, prev);
    }

    const cycleMap = new Map<string, FundChitCycleDocument[]>();
    for (const c of cycles) {
      const tid = c.termId.toString();
      const list = cycleMap.get(tid) ?? [];
      list.push(c);
      cycleMap.set(tid, list);
    }

    const rows = cycles.map((c, idx) => {
      const term = termMap.get(c.termId.toString());
      const group = groupMap.get(c.groupId.toString());
      const termCycles = cycleMap.get(c.termId.toString()) ?? [];
      const pos = termCycles.findIndex((tc) => tc._id.equals(c._id));
      const nextCycleDate =
        pos >= 0 && pos + 1 < termCycles.length ? termCycles[pos + 1]!.collectionDate : null;

      const cycleObls = obligations.filter(
        (o) => o.termId.equals(c.termId) && o.cycleNumber === c.cycleNumber,
      );
      const cycleOblIds = new Set(cycleObls.map((o) => o._id.toString()));

      let advanceSavingsAllocationPaise = 0;
      for (const o of cycleObls) {
        advanceSavingsAllocationPaise += allocsByObl.get(o._id.toString())?.advancePaise ?? 0;
      }

      const cyclePenalties = penalties.filter((p) =>
        cycleOblIds.has(p.sourceObligationId.toString()),
      );

      // Actual cash received during the cycle window [c.collectionDate, nextCycleDate)
      const actualCashReceivedInCyclePeriodPaise = payments
        .filter(
          (p) =>
            p.termId.equals(c.termId) &&
            p.paymentDate >= c.collectionDate &&
            (!nextCycleDate || p.paymentDate < nextCycleDate),
        )
        .reduce((s, p) => s + p.receivedAmountPaise, 0);

      return {
        rowIndex: idx + 1,
        groupId: c.groupId.toString(),
        groupName: group?.groupName ?? null,
        termId: c.termId.toString(),
        termCode: term?.termCode ?? null,
        collectionSchedule: term?.collectionSchedule ?? null,
        cycleNumber: c.cycleNumber,
        collectionDate: c.collectionDate,
        normalDueDate: c.normalDueDate,
        scheduledSavingsPaise: cycleObls.reduce((s, o) => s + o.scheduledAmountPaise, 0),
        actualAllocatedSavingsPaise: cycleObls.reduce((s, o) => s + o.paidAmountPaise, 0),
        advanceSavingsAllocationPaise,
        outstandingSavingsPaise: cycleObls.reduce((s, o) => s + o.outstandingAmountPaise, 0),
        paidCount: cycleObls.filter((o) => o.paymentStatus === SavingsObligationPaymentStatus.PAID)
          .length,
        partialPaymentCount: cycleObls.filter(
          (o) => o.paymentStatus === SavingsObligationPaymentStatus.PARTIALLY_PAID,
        ).length,
        unpaidCount: cycleObls.filter(
          (o) => o.paymentStatus === SavingsObligationPaymentStatus.UNPAID,
        ).length,
        overdueCount: cycleObls.filter(
          (o) => o.outstandingAmountPaise > 0 && todayIst > o.effectivePaymentDeadline,
        ).length,
        applicablePenaltiesPaise: cyclePenalties.reduce(
          (s, p) => s + p.assessedPenaltyAmountPaise,
          0,
        ),
        actualCashReceivedDuringCyclePeriodPaise: actualCashReceivedInCyclePeriodPaise,
      };
    });

    const summary = {
      cycleCount: rows.length,
      totalScheduledSavingsPaise: rows.reduce((s, r) => s + r.scheduledSavingsPaise, 0),
      totalAllocatedSavingsPaise: rows.reduce((s, r) => s + r.actualAllocatedSavingsPaise, 0),
      totalAdvanceAllocatedPaise: rows.reduce((s, r) => s + r.advanceSavingsAllocationPaise, 0),
      totalOutstandingSavingsPaise: rows.reduce((s, r) => s + r.outstandingSavingsPaise, 0),
      totalCashReceivedInPeriodPaise: payments.reduce((s, p) => s + p.receivedAmountPaise, 0),
    };

    return this.foundation.envelope({
      reportType: 'FUND_CHIT_CYCLE_COLLECTIONS',
      asOfDate: window.asOfDate,
      filters: {
        groupId: query.groupId ?? null,
        termId: query.termId ?? null,
        cycleNumber: query.cycleNumber ?? null,
        fromDate: window.fromDate,
        toDate: window.toDate,
      },
      summary,
      data: rows,
    });
  }

  async getOutstandingSavingsReport(query: CommonReportQueryDto): Promise<ReportEnvelope> {
    const window = this.foundation.resolveWindow(query);
    const scope = this.buildScope(query);
    const [obls, members, groups, enrollments] = await Promise.all([
      this.fcObligationModel
        .find({ ...scope, outstandingAmountPaise: { $gt: 0 } })
        .sort({ cycleNumber: 1 })
        .exec(),
      this.memberModel.find({}, { memberCode: 1, name: 1 }).exec(),
      this.fcGroupModel.find({}).exec(),
      this.fcEnrollmentModel.find({}, { enrollmentCode: 1 }).exec(),
    ]);

    const memberMap = new Map(members.map((m) => [m._id.toString(), m]));
    const groupMap = new Map(groups.map((g) => [g._id.toString(), g]));
    const enrollMap = new Map(enrollments.map((e) => [e._id.toString(), e]));

    const rows = obls.map((o) => {
      const aging = classifyOverdueBucket(o.effectivePaymentDeadline, window.asOfDate);
      return {
        obligationCode: o.obligationCode,
        groupId: o.groupId.toString(),
        groupName: groupMap.get(o.groupId.toString())?.groupName ?? null,
        termId: o.termId.toString(),
        enrollmentId: o.enrollmentId.toString(),
        enrollmentCode: enrollMap.get(o.enrollmentId.toString())?.enrollmentCode ?? null,
        memberId: o.memberId.toString(),
        memberCode: memberMap.get(o.memberId.toString())?.memberCode ?? null,
        memberName: memberMap.get(o.memberId.toString())?.name ?? null,
        cycleNumber: o.cycleNumber,
        collectionDate: o.collectionDate,
        effectivePaymentDeadline: o.effectivePaymentDeadline,
        scheduledAmountPaise: o.scheduledAmountPaise,
        paidAmountPaise: o.paidAmountPaise,
        outstandingAmountPaise: o.outstandingAmountPaise,
        agingBucket: aging.bucket,
        daysOverdue: aging.daysOverdue,
      };
    });

    return this.foundation.envelope({
      reportType: 'FUND_CHIT_OUTSTANDING_SAVINGS',
      asOfDate: window.asOfDate,
      filters: { groupId: query.groupId ?? null, termId: query.termId ?? null },
      summary: {
        outstandingObligationCount: rows.length,
        totalOutstandingSavingsPaise: rows.reduce((s, r) => s + r.outstandingAmountPaise, 0),
        overdueCount: rows.filter((r) => r.daysOverdue > 0).length,
      },
      data: rows,
    });
  }

  async getFundDistributionsReport(query: CommonReportQueryDto): Promise<ReportEnvelope> {
    const window = this.foundation.resolveWindow(query);
    const scope = this.buildScope(query);
    const [agreements, requests, disbursements, members, groups, enrollments] = await Promise.all([
      this.fcAgreementModel
        .find({
          ...scope,
          ...(query.fundAgreementStatus ? { agreementStatus: query.fundAgreementStatus } : {}),
        })
        .sort({ createdAt: -1 })
        .exec(),
      this.fcRequestModel.find(scope).exec(),
      this.fcDisbursementModel
        .find({
          ...scope,
          ...(window.fromDate || window.toDate
            ? {
                distributionDate: {
                  ...(window.fromDate ? { $gte: window.fromDate } : {}),
                  ...(window.toDate ? { $lte: window.toDate } : {}),
                },
              }
            : {}),
        })
        .sort({ distributionDate: -1 })
        .exec(),
      this.memberModel.find({}, { memberCode: 1, name: 1 }).exec(),
      this.fcGroupModel.find({}).exec(),
      this.fcEnrollmentModel.find({}, { enrollmentCode: 1 }).exec(),
    ]);

    const reqMap = new Map(requests.map((r) => [r._id.toString(), r]));
    const agMap = new Map(agreements.map((a) => [a._id.toString(), a]));
    const memberMap = new Map(members.map((m) => [m._id.toString(), m]));
    const groupMap = new Map(groups.map((g) => [g._id.toString(), g]));
    const enrollMap = new Map(enrollments.map((e) => [e._id.toString(), e]));

    const agreementSummaries = agreements.map((ag) => {
      const req = reqMap.get(ag.fundRequestId.toString());
      return {
        fundRequestCode: req?.requestCode ?? null,
        agreementCode: ag.agreementCode,
        memberId: ag.memberId.toString(),
        memberCode: memberMap.get(ag.memberId.toString())?.memberCode ?? null,
        memberName: memberMap.get(ag.memberId.toString())?.name ?? null,
        enrollmentId: ag.enrollmentId.toString(),
        enrollmentCode: enrollMap.get(ag.enrollmentId.toString())?.enrollmentCode ?? null,
        groupId: ag.groupId.toString(),
        groupName: groupMap.get(ag.groupId.toString())?.groupName ?? null,
        termId: ag.termId.toString(),
        requestedAmountPaise: req?.requestedAmountPaise ?? null,
        approvedAmountPaise: ag.approvedPrincipalPaise,
        actualDistributedAmountPaise: ag.totalDistributedPrincipalPaise,
        remainingUndistributedAmountPaise: ag.drawdownClosed ? 0 : ag.undistributedPrincipalPaise,
        interestType: ag.interestType,
        interestRateBps: ag.interestRateBps,
        fixedInterestPaise: ag.originalFixedInterestPaise,
        outstandingPrincipalPaise: ag.outstandingPrincipalPaise,
        principalRepaidPaise: ag.totalPrincipalRepaidPaise,
        memberAcceptanceStatus: req?.memberAcceptanceStatus ?? null,
        agreementStatus: ag.agreementStatus,
      };
    });

    const distributionRows = disbursements.map((d) => {
      const ag = agMap.get(d.fundAgreementId.toString());
      const req = ag ? reqMap.get(ag.fundRequestId.toString()) : null;
      return {
        distributionCode: d.distributionCode,
        fundRequestCode: req?.requestCode ?? null,
        agreementCode: ag?.agreementCode ?? null,
        memberId: d.memberId.toString(),
        memberName: memberMap.get(d.memberId.toString())?.name ?? null,
        enrollmentCode: enrollMap.get(d.enrollmentId.toString())?.enrollmentCode ?? null,
        groupName: groupMap.get(d.groupId.toString())?.groupName ?? null,
        termId: d.termId.toString(),
        approvedAmountPaise: ag?.approvedPrincipalPaise ?? null,
        actualDistributedAmountPaise: d.distributedAmountPaise,
        distributionDate: d.distributionDate,
        distributionCycleNumber: d.distributionCycleNumber,
        interestEffectiveFromCycleNumber: d.interestEffectiveFromCycleNumber,
      };
    });

    return this.foundation.envelope({
      reportType: 'FUND_CHIT_DISTRIBUTIONS',
      asOfDate: window.asOfDate,
      filters: { groupId: query.groupId ?? null, termId: query.termId ?? null },
      summary: {
        agreementCount: agreementSummaries.length,
        distributionCount: distributionRows.length,
        totalApprovedPrincipalPaise: agreements.reduce((s, a) => s + a.approvedPrincipalPaise, 0),
        totalActualDistributedPaise: disbursements.reduce(
          (s, d) => s + d.distributedAmountPaise,
          0,
        ),
        totalOutstandingPrincipalPaise: agreements.reduce(
          (s, a) => s + a.outstandingPrincipalPaise,
          0,
        ),
        agreementSummaries,
      },
      data: distributionRows,
    });
  }

  async getFundInterestReport(query: CommonReportQueryDto): Promise<ReportEnvelope> {
    const window = this.foundation.resolveWindow(query);
    const scope = this.buildScope(query);
    const [dues, agreements, members, penalties, enrollments] = await Promise.all([
      this.fcInterestDueModel
        .find({
          ...scope,
          ...(query.cycleNumber ? { interestCycleNumber: query.cycleNumber } : {}),
        })
        .sort({ interestCycleNumber: 1 })
        .exec(),
      this.fcAgreementModel.find(scope).exec(),
      this.memberModel.find({}, { memberCode: 1, name: 1 }).exec(),
      this.fcPenaltyModel
        .find({
          ...scope,
          sourceType: 'FUND_INTEREST',
          status: { $ne: PenaltyStatus.WAIVED },
        })
        .exec(),
      this.fcEnrollmentModel.find({}, { enrollmentCode: 1 }).exec(),
    ]);

    const agMap = new Map(agreements.map((a) => [a._id.toString(), a]));
    const memberMap = new Map(members.map((m) => [m._id.toString(), m]));
    const enrollMap = new Map(enrollments.map((e) => [e._id.toString(), e]));
    const penBySource = new Map<string, number>();
    for (const p of penalties) {
      const sid = p.sourceObligationId.toString();
      penBySource.set(sid, (penBySource.get(sid) ?? 0) + p.outstandingPenaltyAmountPaise);
    }

    const rows = dues.map((d) => {
      const ag = agMap.get(d.fundAgreementId.toString());
      return {
        interestDueCode: d.interestDueCode,
        agreementCode: ag?.agreementCode ?? null,
        memberId: d.memberId.toString(),
        memberCode: memberMap.get(d.memberId.toString())?.memberCode ?? null,
        memberName: memberMap.get(d.memberId.toString())?.name ?? null,
        enrollmentCode: enrollMap.get(d.enrollmentId.toString())?.enrollmentCode ?? null,
        interestCycleNumber: d.interestCycleNumber,
        cycleDate: d.cycleDate,
        openingPrincipalPaise: d.openingPrincipalPaise,
        interestType: d.interestType,
        appliedRateBps: d.appliedRateBps,
        appliedFixedInterestPaise: d.appliedFixedInterestPaise,
        fixedReferencePrincipalPaise: d.referencePrincipalPaise,
        rawInterestNumerator: d.rawInterestNumerator,
        rawInterestDenominator: d.rawInterestDenominator,
        roundedInterestPaise: d.roundedInterestPaise,
        paidInterestPaise: d.paidInterestPaise,
        settlementAdjustmentPaise: d.settlementAdjustmentPaise,
        outstandingInterestPaise: d.outstandingInterestPaise,
        dueDate: d.normalDueDate,
        effectivePaymentDeadline: d.effectivePaymentDeadline,
        isOverdue: d.outstandingInterestPaise > 0 && window.asOfDate > d.effectivePaymentDeadline,
        penaltyOutstandingPaise: penBySource.get(d._id.toString()) ?? 0,
        termsVersion: d.termsVersion,
      };
    });

    return this.foundation.envelope({
      reportType: 'FUND_CHIT_FUND_INTEREST',
      asOfDate: window.asOfDate,
      filters: { groupId: query.groupId ?? null, termId: query.termId ?? null },
      summary: {
        dueCount: rows.length,
        totalAccruedInterestPaise: rows.reduce((s, r) => s + r.roundedInterestPaise, 0),
        totalCollectedInterestPaise: rows.reduce((s, r) => s + r.paidInterestPaise, 0),
        totalOutstandingInterestPaise: rows.reduce((s, r) => s + r.outstandingInterestPaise, 0),
      },
      data: rows,
    });
  }

  async getPrincipalRepaymentsReport(query: CommonReportQueryDto): Promise<ReportEnvelope> {
    const window = this.foundation.resolveWindow(query);
    const raw = await this.fcReportsService.getPrincipalRepaymentsReport({
      groupId: query.groupId,
      termId: query.termId,
      memberId: query.memberId,
      enrollmentId: query.enrollmentId,
      fromDate: window.fromDate ?? undefined,
      toDate: window.toDate ?? undefined,
    });
    const rows = (raw.repayments as Array<Record<string, unknown>>) ?? [];
    return this.foundation.envelope({
      reportType: 'FUND_CHIT_PRINCIPAL_REPAYMENTS',
      asOfDate: window.asOfDate,
      filters: {
        groupId: query.groupId ?? null,
        termId: query.termId ?? null,
        fromDate: window.fromDate,
        toDate: window.toDate,
      },
      summary: {
        repaymentCount: raw.repaymentCount,
        totalPrincipalRepaidPaise: raw.totalPrincipalRepaidPaise,
      },
      data: rows,
    });
  }

  async getPenaltiesReport(query: CommonReportQueryDto): Promise<ReportEnvelope> {
    const window = this.foundation.resolveWindow(query);
    const scope = this.buildScope(query);
    const [penalties, adjustments, members, groups, enrollments] = await Promise.all([
      this.fcPenaltyModel.find(scope).sort({ assessmentDate: -1 }).exec(),
      this.fcPenaltyAdjModel
        .find(query.termId ? { termId: new Types.ObjectId(query.termId) } : {})
        .exec(),
      this.memberModel.find({}, { memberCode: 1, name: 1 }).exec(),
      this.fcGroupModel.find({}).exec(),
      this.fcEnrollmentModel.find({}, { enrollmentCode: 1 }).exec(),
    ]);

    const memberMap = new Map(members.map((m) => [m._id.toString(), m]));
    const groupMap = new Map(groups.map((g) => [g._id.toString(), g]));
    const enrollMap = new Map(enrollments.map((e) => [e._id.toString(), e]));
    const adjByPen = new Map<string, FundChitPenaltyAdjustmentDocument[]>();
    for (const a of adjustments) {
      const pid = a.penaltyId.toString();
      const list = adjByPen.get(pid) ?? [];
      list.push(a);
      adjByPen.set(pid, list);
    }

    const rows = penalties.map((p) => {
      const adjs = adjByPen.get(p._id.toString()) ?? [];
      return {
        penaltyCode: p.penaltyCode,
        memberId: p.memberId.toString(),
        memberCode: memberMap.get(p.memberId.toString())?.memberCode ?? null,
        memberName: memberMap.get(p.memberId.toString())?.name ?? null,
        enrollmentId: p.enrollmentId.toString(),
        enrollmentCode: enrollMap.get(p.enrollmentId.toString())?.enrollmentCode ?? null,
        groupId: p.groupId.toString(),
        groupName: groupMap.get(p.groupId.toString())?.groupName ?? null,
        termId: p.termId.toString(),
        sourceObligationId: p.sourceObligationId.toString(),
        sourceType: p.sourceType,
        assessmentCycleNumber: p.assessmentCycleNumber,
        assessmentDate: p.assessmentDate,
        originalPenaltyPaise: p.assessedPenaltyAmountPaise,
        paidPenaltyPaise: p.paidPenaltyAmountPaise,
        waivedOrReducedPenaltyPaise: p.waivedPenaltyAmountPaise,
        settlementOffsetAmountPaise: p.settlementOffsetAmountPaise,
        outstandingPenaltyPaise: p.outstandingPenaltyAmountPaise,
        status: p.status,
        adjustmentHistory: adjs.map((a) => ({
          adjustmentType: a.adjustmentType,
          adjustmentAmountPaise: a.adjustmentAmountPaise,
          reason: a.reason,
          approvedBy: a.approvedBy.toString(),
          approvedAt: a.approvedAt,
        })),
      };
    });

    return this.foundation.envelope({
      reportType: 'FUND_CHIT_PENALTIES',
      asOfDate: window.asOfDate,
      filters: { groupId: query.groupId ?? null, termId: query.termId ?? null },
      summary: {
        penaltyCount: rows.length,
        totalOriginalPenaltyPaise: rows.reduce((s, r) => s + r.originalPenaltyPaise, 0),
        totalPaidPenaltyPaise: rows.reduce((s, r) => s + r.paidPenaltyPaise, 0),
        totalWaivedPenaltyPaise: rows.reduce((s, r) => s + r.waivedOrReducedPenaltyPaise, 0),
        totalOutstandingPenaltyPaise: rows
          .filter((r) => r.status !== PenaltyStatus.WAIVED)
          .reduce((s, r) => s + r.outstandingPenaltyPaise, 0),
      },
      data: rows,
    });
  }

  async getMemberBenefitsReport(query: CommonReportQueryDto): Promise<ReportEnvelope> {
    const window = this.foundation.resolveWindow(query);
    const scope = this.buildScope(query);
    const [calcs, approvals, enrollments, members] = await Promise.all([
      this.fcCalcModel.find(scope).sort({ createdAt: -1 }).exec(),
      this.fcApprovalModel.find(scope).sort({ approvedAt: -1 }).exec(),
      this.fcEnrollmentModel.find(scope).exec(),
      this.memberModel.find({}, { memberCode: 1, name: 1 }).exec(),
    ]);

    const calcByEnroll = new Map<string, FundChitMaturityCalculationDocument>();
    for (const c of calcs) {
      if (!calcByEnroll.has(c.enrollmentId.toString())) {
        calcByEnroll.set(c.enrollmentId.toString(), c);
      }
    }
    const approvalByEnroll = new Map<string, FundChitBenefitApprovalDocument>();
    for (const a of approvals) {
      if (!approvalByEnroll.has(a.enrollmentId.toString())) {
        approvalByEnroll.set(a.enrollmentId.toString(), a);
      }
    }
    const memberMap = new Map(members.map((m) => [m._id.toString(), m]));

    const rows = enrollments.map((e) => {
      const calc = calcByEnroll.get(e._id.toString());
      const app = approvalByEnroll.get(e._id.toString());
      const originalWeights = calc
        ? calc.installmentBreakdown.reduce((s, item) => s + item.originalEligibilityWeight, 0)
        : 0;
      const reviewedWeights = calc
        ? calc.installmentBreakdown.reduce((s, item) => s + item.approvedEligibilityWeight, 0)
        : 0;
      return {
        enrollmentId: e._id.toString(),
        enrollmentCode: e.enrollmentCode,
        memberId: e.memberId.toString(),
        memberCode: memberMap.get(e.memberId.toString())?.memberCode ?? null,
        memberName: memberMap.get(e.memberId.toString())?.name ?? null,
        fixedSavingsPerCyclePaise: e.savingsAmountPaise,
        totalScheduledSavingsPaise: e.totalScheduledSavingsPaise,
        actualPaidSavingsPaise: calc?.totalPaidSavingsPaise ?? null,
        outstandingSavingsPaise: calc?.outstandingSavingsPaise ?? null,
        originalEligibleCycleWeights: originalWeights,
        adminReviewedEligibleWeights: reviewedWeights,
        maximumCalculatedInterestPaise: calc?.maximumCalculatedInterestPaise ?? 0,
        approvedBenefitPaise: app?.approvedBenefitPaise ?? null,
        approvalMethod: app?.approvalMethod ?? null,
        distributionPercentageBps: app?.distributionPercentageBps ?? null,
        approvalReason: app?.reason ?? null,
        pendingEligibilityReviews: calc?.pendingEligibilityReviews ?? 0,
      };
    });

    return this.foundation.envelope({
      reportType: 'FUND_CHIT_MEMBER_BENEFITS',
      asOfDate: window.asOfDate,
      filters: { groupId: query.groupId ?? null, termId: query.termId ?? null },
      summary: {
        enrollmentCount: rows.length,
        totalMaximumCalculatedInterestPaise: rows.reduce(
          (s, r) => s + r.maximumCalculatedInterestPaise,
          0,
        ),
        totalApprovedBenefitPaise: rows.reduce((s, r) => s + (r.approvedBenefitPaise ?? 0), 0),
        pendingEligibilityReviewsTotal: rows.reduce((s, r) => s + r.pendingEligibilityReviews, 0),
        note: 'Difference between maximum calculated interest and approved benefit is NOT automatically realized group profit.',
      },
      data: rows,
    });
  }

  async getMaturityReport(query: CommonReportQueryDto): Promise<ReportEnvelope> {
    const window = this.foundation.resolveWindow(query);
    const scope = this.buildScope(query);
    const [settlements, members, groups, enrollments] = await Promise.all([
      this.fcSettlementModel
        .find({ ...scope, settlementType: 'MATURITY' })
        .sort({ createdAt: -1 })
        .exec(),
      this.memberModel.find({}, { memberCode: 1, name: 1 }).exec(),
      this.fcGroupModel.find({}).exec(),
      this.fcEnrollmentModel.find({}, { enrollmentCode: 1 }).exec(),
    ]);

    const memberMap = new Map(members.map((m) => [m._id.toString(), m]));
    const groupMap = new Map(groups.map((g) => [g._id.toString(), g]));
    const enrollMap = new Map(enrollments.map((e) => [e._id.toString(), e]));

    const rows = settlements.map((st) => ({
      settlementCode: st.settlementCode,
      memberId: st.memberId.toString(),
      memberCode: memberMap.get(st.memberId.toString())?.memberCode ?? null,
      memberName: memberMap.get(st.memberId.toString())?.name ?? null,
      enrollmentId: st.enrollmentId.toString(),
      enrollmentCode: enrollMap.get(st.enrollmentId.toString())?.enrollmentCode ?? null,
      groupId: st.groupId.toString(),
      groupName: groupMap.get(st.groupId.toString())?.groupName ?? null,
      termId: st.termId.toString(),
      totalScheduledSavingsPaise: st.scheduledSavingsPaise,
      actualPaidSavingsPaise: st.paidSavingsPaise,
      pendingSavingsPaise: st.outstandingSavingsPaise,
      approvedSavingsBenefitPaise: st.approvedBenefitPaise,
      grossScheduledMaturityPaise: st.grossScheduledMaturityPaise,
      savingsDeductionPaise: st.savingsDeductionPaise,
      actualFundPrincipalDeductionPaise: st.fundPrincipalDeductionPaise,
      actualFundInterestDeductionPaise: st.fundInterestDeductionPaise,
      actualPenaltyDeductionPaise: st.penaltyDeductionPaise,
      additionalApprovedSettlementInterestPaise: st.additionalSettlementInterestPaise,
      netMaturityPayablePaise: st.netMaturityPayablePaise,
      actualAmountSettledPaise: st.totalSettlementPaidPaise,
      pendingSettlementPaise: st.pendingSettlementPaise,
      remainingRecoveryPaise: st.remainingRecoveryPaise,
      offsetsPosted: st.offsetsPosted,
      settlementStatus: st.settlementStatus,
    }));

    return this.foundation.envelope({
      reportType: 'FUND_CHIT_MATURITY',
      asOfDate: window.asOfDate,
      filters: { groupId: query.groupId ?? null, termId: query.termId ?? null },
      summary: {
        settlementCount: rows.length,
        totalGrossScheduledMaturityPaise: rows.reduce(
          (s, r) => s + r.grossScheduledMaturityPaise,
          0,
        ),
        totalNetMaturityPayablePaise: rows.reduce((s, r) => s + r.netMaturityPayablePaise, 0),
        totalActualSettledPaise: rows.reduce((s, r) => s + r.actualAmountSettledPaise, 0),
        totalPendingSettlementPaise: rows.reduce((s, r) => s + r.pendingSettlementPaise, 0),
        totalRemainingRecoveryPaise: rows.reduce((s, r) => s + r.remainingRecoveryPaise, 0),
      },
      data: rows,
    });
  }

  async getEarlyExitsReport(query: CommonReportQueryDto): Promise<ReportEnvelope> {
    const window = this.foundation.resolveWindow(query);
    const scope = this.buildScope(query);
    const [requests, settlements, members, enrollments] = await Promise.all([
      this.fcEarlyExitModel.find(scope).sort({ createdAt: -1 }).exec(),
      this.fcSettlementModel.find({ ...scope, settlementType: 'EARLY_EXIT' }).exec(),
      this.memberModel.find({}, { memberCode: 1, name: 1 }).exec(),
      this.fcEnrollmentModel.find({}, { enrollmentCode: 1 }).exec(),
    ]);

    const settleById = new Map(settlements.map((s) => [s._id.toString(), s]));
    const memberMap = new Map(members.map((m) => [m._id.toString(), m]));
    const enrollMap = new Map(enrollments.map((e) => [e._id.toString(), e]));

    const rows = requests.map((r) => {
      const st = r.settlementId ? settleById.get(r.settlementId.toString()) : null;
      return {
        requestCode: r.requestCode,
        enrollmentId: r.enrollmentId.toString(),
        enrollmentCode: enrollMap.get(r.enrollmentId.toString())?.enrollmentCode ?? null,
        memberName: memberMap.get(r.memberId.toString())?.name ?? null,
        exitRequestDate: r.requestDate,
        completedCycles: r.completedCyclesAtRequest,
        actualPaidSavingsPaise: r.paidSavingsAtRequestPaise,
        approvedEarlyExitInterestPaise: r.approvedEarlyExitInterestPaise ?? 0,
        earlyExitPenaltyPaise: r.earlyExitPenaltyPaise ?? st?.earlyExitPenaltyPaise ?? 0,
        actualLiabilityDeductionsPaise: st
          ? st.fundPrincipalDeductionPaise +
            st.fundInterestDeductionPaise +
            st.penaltyDeductionPaise
          : 0,
        netRefundPayablePaise: st?.netMaturityPayablePaise ?? 0,
        actualRefundPaidPaise: st?.totalSettlementPaidPaise ?? 0,
        outstandingRefundPaise: st?.pendingSettlementPaise ?? 0,
        remainingRecoveryPaise: st?.remainingRecoveryPaise ?? 0,
        status: r.status,
      };
    });

    return this.foundation.envelope({
      reportType: 'FUND_CHIT_EARLY_EXITS',
      asOfDate: window.asOfDate,
      filters: { groupId: query.groupId ?? null, termId: query.termId ?? null },
      summary: {
        requestCount: rows.length,
        totalNetRefundPayablePaise: rows.reduce((s, r) => s + r.netRefundPayablePaise, 0),
        totalActualRefundPaidPaise: rows.reduce((s, r) => s + r.actualRefundPaidPaise, 0),
        totalOutstandingRefundPaise: rows.reduce((s, r) => s + r.outstandingRefundPaise, 0),
      },
      data: rows,
    });
  }

  async getRenewalsReport(query: CommonReportQueryDto): Promise<ReportEnvelope> {
    const window = this.foundation.resolveWindow(query);
    const raw = await this.fcReportsService.getRenewalsReport({ groupId: query.groupId });
    const rows = (raw.renewals as Array<Record<string, unknown>>) ?? [];
    return this.foundation.envelope({
      reportType: 'FUND_CHIT_RENEWALS',
      asOfDate: window.asOfDate,
      filters: { groupId: query.groupId ?? null },
      summary: { renewalCount: rows.length },
      data: rows,
    });
  }
}
