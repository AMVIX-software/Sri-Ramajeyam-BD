import { Injectable, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { FilterQuery, Model, Types } from 'mongoose';
import { BusinessClockService } from '@/common/services/business-clock.service';
import { assertValidObjectId } from '@/common/utils/mongo-error.util';
import { Borrowing, BorrowingDocument } from '@/modules/borrowings/schemas/borrowing.schema';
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
  FundAgreementStatus,
  FundChitEnrollmentStatus,
  FundChitExpenseApprovalStatus,
  FundChitSettlementStatus,
  PenaltyStatus,
  SettlementType,
} from '@/modules/fund-chit/common/enums/fund-chit.enum';
import { FundChitCommonService } from '@/modules/fund-chit/common/services/fund-chit-common.service';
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
  FundInterestPaymentAllocation,
  FundInterestPaymentAllocationDocument,
} from '@/modules/fund-chit/fund-interest/schemas/fund-interest-payment-allocation.schema';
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
import {
  FundChitReportQueryDto,
  MemberStatementQueryDto,
} from '@/modules/fund-chit/reports/dto/fund-chit-report.dto';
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
import { AccountCode } from '@/modules/ledger/enums/ledger.enum';
import { LedgerService } from '@/modules/ledger/ledger.service';
import {
  FinancialLedger,
  FinancialLedgerDocument,
} from '@/modules/ledger/schemas/financial-ledger.schema';
import { Receipt, ReceiptDocument } from '@/modules/receipts/schemas/receipt.schema';

@Injectable()
export class FundChitReportsService {
  private readonly clock: BusinessClockService;

  constructor(
    @InjectModel(FundChitGroup.name)
    private readonly fcGroupModel: Model<FundChitGroupDocument>,
    @InjectModel(FundChitTerm.name) private readonly termModel: Model<FundChitTermDocument>,
    @InjectModel(FundChitCycle.name) private readonly cycleModel: Model<FundChitCycleDocument>,
    @InjectModel(FundChitEnrollment.name)
    private readonly enrollmentModel: Model<FundChitEnrollmentDocument>,
    @InjectModel(FundChitObligation.name)
    private readonly obligationModel: Model<FundChitObligationDocument>,
    @InjectModel(FundChitPayment.name)
    private readonly paymentModel: Model<FundChitPaymentDocument>,
    @InjectModel(FundChitPaymentAllocation.name)
    private readonly paymentAllocModel: Model<FundChitPaymentAllocationDocument>,
    @InjectModel(FundChitPenalty.name)
    private readonly penaltyModel: Model<FundChitPenaltyDocument>,
    @InjectModel(FundChitPenaltyAdjustment.name)
    private readonly penaltyAdjModel: Model<FundChitPenaltyAdjustmentDocument>,
    @InjectModel(FundRequest.name) private readonly requestModel: Model<FundRequestDocument>,
    @InjectModel(FundAgreement.name)
    private readonly agreementModel: Model<FundAgreementDocument>,
    @InjectModel(FundDisbursement.name)
    private readonly disbursementModel: Model<FundDisbursementDocument>,
    @InjectModel(FundInterestDue.name)
    private readonly interestDueModel: Model<FundInterestDueDocument>,
    @InjectModel(FundInterestPayment.name)
    private readonly interestPaymentModel: Model<FundInterestPaymentDocument>,
    @InjectModel(FundInterestPaymentAllocation.name)
    private readonly interestAllocModel: Model<FundInterestPaymentAllocationDocument>,
    @InjectModel(FundPrincipalRepayment.name)
    private readonly repaymentModel: Model<FundPrincipalRepaymentDocument>,
    @InjectModel(FundChitMaturityCalculation.name)
    private readonly calcModel: Model<FundChitMaturityCalculationDocument>,
    @InjectModel(FundChitBenefitApproval.name)
    private readonly approvalModel: Model<FundChitBenefitApprovalDocument>,
    @InjectModel(FundChitSettlement.name)
    private readonly settlementModel: Model<FundChitSettlementDocument>,
    @InjectModel(FundChitSettlementPayment.name)
    private readonly settlementPaymentModel: Model<FundChitSettlementPaymentDocument>,
    @InjectModel(FundChitEarlyExitRequest.name)
    private readonly earlyExitModel: Model<FundChitEarlyExitRequestDocument>,
    @InjectModel(FundChitExpense.name)
    private readonly expenseModel: Model<FundChitExpenseDocument>,
    @InjectModel(Borrowing.name) private readonly borrowingModel: Model<BorrowingDocument>,
    @InjectModel(FinancialLedger.name)
    private readonly ledgerModel: Model<FinancialLedgerDocument>,
    @InjectModel(Receipt.name) private readonly receiptModel: Model<ReceiptDocument>,
    private readonly commonService: FundChitCommonService,
    private readonly ledgerService: LedgerService,
    @Optional() clock?: BusinessClockService,
  ) {
    this.clock = clock ?? new BusinessClockService();
  }

  async getGroupsReport(query: FundChitReportQueryDto): Promise<Record<string, unknown>> {
    const groupFilter: FilterQuery<FundChitGroupDocument> = {};
    if (query.groupId) {
      groupFilter._id = assertValidObjectId(query.groupId, 'groupId');
    }

    const groups = await this.fcGroupModel.find(groupFilter).sort({ createdAt: -1 }).exec();
    const todayIst = this.clock.getTodayIstIsoDate();

    const rows = [];
    for (const g of groups) {
      const terms = await this.termModel.find({ groupId: g._id }).sort({ termNumber: -1 }).exec();
      const currentTermId = g.currentTermId;
      const currentTerm = currentTermId
        ? (terms.find((t) => t._id.equals(currentTermId)) ?? terms[0] ?? null)
        : (terms[0] ?? null);

      const [
        cycles,
        enrollments,
        obligations,
        agreements,
        interestDues,
        penalties,
        expenses,
        approvals,
        settlements,
        borrowings,
        groupBalance,
        termBalance,
        paymentAllocs,
      ] = await Promise.all([
        currentTerm
          ? this.cycleModel.find({ termId: currentTerm._id, isContinuationCycle: false }).exec()
          : [],
        this.enrollmentModel.find({ groupId: g._id }).exec(),
        this.obligationModel.find({ groupId: g._id }).exec(),
        this.agreementModel.find({ groupId: g._id }).exec(),
        this.interestDueModel.find({ groupId: g._id }).exec(),
        this.penaltyModel.find({ groupId: g._id }).exec(),
        this.expenseModel
          .find({ groupId: g._id, approvalStatus: FundChitExpenseApprovalStatus.POSTED })
          .exec(),
        this.approvalModel.find({ groupId: g._id }).exec(),
        this.settlementModel.find({ groupId: g._id }).exec(),
        this.borrowingModel.find({ borrowingGroupId: g._id }).exec(),
        this.ledgerService.getGroupFundBalance(g._id.toString()),
        currentTerm
          ? this.ledgerService.getTermFundBalance(g._id.toString(), currentTerm._id.toString())
          : null,
        this.paymentAllocModel.find({ isAdvanceAllocation: true }).exec(),
      ]);

      const completedCycles = cycles.filter((c) => c.collectionDate <= todayIst).length;
      const distinctMembers = new Set(
        enrollments
          .filter((e) => e.status !== FundChitEnrollmentStatus.CANCELLED)
          .map((e) => e.memberId.toString()),
      ).size;

      const enrollSet = new Set(enrollments.map((e) => e._id.toString()));
      const advanceSavingsPaise = paymentAllocs
        .filter((a) => enrollSet.has(a.enrollmentId.toString()))
        .reduce((s, a) => s + a.allocatedAmountPaise, 0);

      const pnl = await this.getProfitLossReport({ groupId: g._id.toString() });

      rows.push({
        groupId: g._id.toString(),
        groupCode: g.groupCode,
        groupName: g.groupName,
        status: g.status,
        currentTerm: currentTerm
          ? {
              termId: currentTerm._id.toString(),
              termCode: currentTerm.termCode,
              termNumber: currentTerm.termNumber,
              collectionSchedule: currentTerm.collectionSchedule,
              status: currentTerm.status,
            }
          : null,
        previousTerms: terms
          .filter((t) => !currentTerm || !t._id.equals(currentTerm._id))
          .map((t) => ({
            termId: t._id.toString(),
            termCode: t.termCode,
            termNumber: t.termNumber,
            status: t.status,
          })),
        cycles: {
          totalCycles: cycles.length,
          completedCycles,
          remainingCycles: Math.max(0, cycles.length - completedCycles),
        },
        distinctMembers,
        totalEnrollments: enrollments.length,
        totalScheduledSavingsPaise: enrollments.reduce(
          (s, e) => s + e.totalScheduledSavingsPaise,
          0,
        ),
        actualCollectedSavingsPaise: obligations.reduce((s, o) => s + o.paidAmountPaise, 0),
        outstandingSavingsPaise: obligations.reduce((s, o) => s + o.outstandingAmountPaise, 0),
        advanceSavingsPaise,
        totalApprovedFundAmountPaise: agreements
          .filter((a) => a.agreementStatus !== FundAgreementStatus.CANCELLED)
          .reduce((s, a) => s + a.approvedPrincipalPaise, 0),
        totalDistributedFundPrincipalPaise: agreements.reduce(
          (s, a) => s + a.totalDistributedPrincipalPaise,
          0,
        ),
        outstandingMemberFundPrincipalPaise: agreements.reduce(
          (s, a) => s + a.outstandingPrincipalPaise,
          0,
        ),
        totalPrincipalRepaidPaise: agreements.reduce((s, a) => s + a.totalPrincipalRepaidPaise, 0),
        accruedFundInterestPaise: interestDues.reduce((s, d) => s + d.roundedInterestPaise, 0),
        collectedFundInterestPaise: interestDues.reduce((s, d) => s + d.paidInterestPaise, 0),
        outstandingFundInterestPaise: interestDues.reduce(
          (s, d) => s + d.outstandingInterestPaise,
          0,
        ),
        assessedPenaltiesPaise: penalties.reduce((s, p) => s + p.assessedPenaltyAmountPaise, 0),
        collectedPenaltiesPaise: penalties.reduce((s, p) => s + p.paidPenaltyAmountPaise, 0),
        waivedPenaltiesPaise: penalties.reduce((s, p) => s + p.waivedPenaltyAmountPaise, 0),
        outstandingPenaltiesPaise: penalties
          .filter((p) => p.status !== PenaltyStatus.WAIVED)
          .reduce((s, p) => s + p.outstandingPenaltyAmountPaise, 0),
        externalBorrowingOutstandingPaise: borrowings.reduce(
          (s, b) => s + b.outstandingPrincipalPaise,
          0,
        ),
        groupExpensesPaise: expenses.reduce((s, ex) => s + ex.expenseAmountPaise, 0),
        actualCashBalancePaise: groupBalance.actualCashBalancePaise,
        availableCashPaise:
          termBalance?.effectiveAvailableFundsPaise ?? groupBalance.availableFundsPaise,
        approvedSavingsBenefitsPaise: approvals.reduce((s, a) => s + a.approvedBenefitPaise, 0),
        maturitySettlementPayablePaise: settlements.reduce(
          (s, st) => s + st.netMaturityPayablePaise + st.additionalSettlementInterestPaise,
          0,
        ),
        settledMaturityAmountPaise: settlements.reduce(
          (s, st) => s + st.totalSettlementPaidPaise,
          0,
        ),
        pendingMaturityAmountPaise: settlements.reduce((s, st) => s + st.pendingSettlementPaise, 0),
        recoveryAmountPaise: settlements.reduce((s, st) => s + st.remainingRecoveryPaise, 0),
        profitLoss: pnl,
      });
    }

    return { groupCount: rows.length, groups: rows };
  }

  async getTermsReport(query: FundChitReportQueryDto): Promise<Record<string, unknown>> {
    const filter = this.buildScopeFilter(query);
    const terms = await this.termModel
      .find(
        query.termId ? { _id: filter.termId } : query.groupId ? { groupId: filter.groupId } : {},
      )
      .sort({ groupId: 1, termNumber: 1 })
      .exec();

    const rows = [];
    for (const t of terms) {
      const [enrollments, obligations, agreements, settlements, balance] = await Promise.all([
        this.enrollmentModel.find({ termId: t._id }).exec(),
        this.obligationModel.find({ termId: t._id }).exec(),
        this.agreementModel.find({ termId: t._id }).exec(),
        this.settlementModel.find({ termId: t._id }).exec(),
        this.ledgerService.getTermFundBalance(t.groupId.toString(), t._id.toString()),
      ]);
      rows.push({
        termId: t._id.toString(),
        termCode: t.termCode,
        groupId: t.groupId.toString(),
        termNumber: t.termNumber,
        collectionSchedule: t.collectionSchedule,
        durationCycles: t.durationCycles,
        status: t.status,
        enrollmentCount: enrollments.length,
        collectedSavingsPaise: obligations.reduce((s, o) => s + o.paidAmountPaise, 0),
        outstandingSavingsPaise: obligations.reduce((s, o) => s + o.outstandingAmountPaise, 0),
        outstandingFundPrincipalPaise: agreements.reduce(
          (s, a) => s + a.outstandingPrincipalPaise,
          0,
        ),
        pendingSettlementPaise: settlements.reduce((s, st) => s + st.pendingSettlementPaise, 0),
        termCashBalancePaise: balance.actualTermCashBalancePaise,
        effectiveAvailableCashPaise: balance.effectiveAvailableFundsPaise,
      });
    }

    return { termCount: rows.length, terms: rows };
  }

  async getCollectionsReport(query: FundChitReportQueryDto): Promise<Record<string, unknown>> {
    const filter = this.buildDateScopeFilter(query, 'paymentDate');
    const payments = await this.paymentModel
      .find(filter)
      .sort({ paymentDate: -1, createdAt: -1 })
      .exec();

    return {
      paymentCount: payments.length,
      totalCollectedPaise: payments.reduce((s, p) => s + p.receivedAmountPaise, 0),
      payments: payments.map((p) => ({
        paymentCode: p.paymentCode,
        groupId: p.groupId.toString(),
        termId: p.termId.toString(),
        enrollmentId: p.enrollmentId.toString(),
        memberId: p.memberId.toString(),
        receivedAmountPaise: p.receivedAmountPaise,
        paymentDate: p.paymentDate,
        paymentMethod: p.paymentMethod,
        allocationMethod: p.allocationMethod,
      })),
    };
  }

  async getOutstandingSavingsReport(
    query: FundChitReportQueryDto,
  ): Promise<Record<string, unknown>> {
    const filter = this.buildScopeFilter(query);
    const obligations = await this.obligationModel
      .find({ ...filter, outstandingAmountPaise: { $gt: 0 } })
      .sort({ cycleNumber: 1 })
      .exec();

    const todayIst = this.clock.getTodayIstIsoDate();
    return {
      outstandingObligationCount: obligations.length,
      totalOutstandingSavingsPaise: obligations.reduce((s, o) => s + o.outstandingAmountPaise, 0),
      overdueCount: obligations.filter((o) => todayIst > o.effectivePaymentDeadline).length,
      obligations: obligations.map((o) => ({
        obligationCode: o.obligationCode,
        enrollmentId: o.enrollmentId.toString(),
        memberId: o.memberId.toString(),
        cycleNumber: o.cycleNumber,
        collectionDate: o.collectionDate,
        effectivePaymentDeadline: o.effectivePaymentDeadline,
        scheduledAmountPaise: o.scheduledAmountPaise,
        paidAmountPaise: o.paidAmountPaise,
        outstandingAmountPaise: o.outstandingAmountPaise,
        isOverdue: todayIst > o.effectivePaymentDeadline,
      })),
    };
  }

  async getPenaltiesReport(query: FundChitReportQueryDto): Promise<Record<string, unknown>> {
    const filter = this.buildScopeFilter(query);
    const penalties = await this.penaltyModel.find(filter).sort({ assessmentDate: -1 }).exec();

    return {
      penaltyCount: penalties.length,
      totalAssessedPaise: penalties.reduce((s, p) => s + p.assessedPenaltyAmountPaise, 0),
      totalPaidPaise: penalties.reduce((s, p) => s + p.paidPenaltyAmountPaise, 0),
      totalWaivedPaise: penalties.reduce((s, p) => s + p.waivedPenaltyAmountPaise, 0),
      totalSettlementOffsetPaise: penalties.reduce((s, p) => s + p.settlementOffsetAmountPaise, 0),
      totalOutstandingPaise: penalties
        .filter((p) => p.status !== PenaltyStatus.WAIVED)
        .reduce((s, p) => s + p.outstandingPenaltyAmountPaise, 0),
      penalties: penalties.map((p) => ({
        penaltyCode: p.penaltyCode,
        sourceType: p.sourceType,
        enrollmentId: p.enrollmentId.toString(),
        assessmentCycleNumber: p.assessmentCycleNumber,
        assessmentDate: p.assessmentDate,
        assessedPenaltyAmountPaise: p.assessedPenaltyAmountPaise,
        paidPenaltyAmountPaise: p.paidPenaltyAmountPaise,
        waivedPenaltyAmountPaise: p.waivedPenaltyAmountPaise,
        outstandingPenaltyAmountPaise: p.outstandingPenaltyAmountPaise,
        status: p.status,
      })),
    };
  }

  async getFundDistributionsReport(
    query: FundChitReportQueryDto,
  ): Promise<Record<string, unknown>> {
    const scope = this.buildScopeFilter(query);
    const [agreements, disbursements] = await Promise.all([
      this.agreementModel.find(scope).sort({ createdAt: -1 }).exec(),
      this.disbursementModel
        .find(this.buildDateScopeFilter(query, 'distributionDate'))
        .sort({ distributionDate: -1 })
        .exec(),
    ]);

    return {
      agreementCount: agreements.length,
      distributionCount: disbursements.length,
      totalApprovedPrincipalPaise: agreements.reduce((s, a) => s + a.approvedPrincipalPaise, 0),
      totalDistributedPaise: disbursements.reduce((s, d) => s + d.distributedAmountPaise, 0),
      totalOutstandingPrincipalPaise: agreements.reduce(
        (s, a) => s + a.outstandingPrincipalPaise,
        0,
      ),
      distributions: disbursements.map((d) => ({
        distributionCode: d.distributionCode,
        fundAgreementId: d.fundAgreementId.toString(),
        enrollmentId: d.enrollmentId.toString(),
        distributedAmountPaise: d.distributedAmountPaise,
        distributionDate: d.distributionDate,
        distributionCycleNumber: d.distributionCycleNumber,
        interestEffectiveFromCycleNumber: d.interestEffectiveFromCycleNumber,
      })),
    };
  }

  async getFundInterestReport(query: FundChitReportQueryDto): Promise<Record<string, unknown>> {
    const scope = this.buildScopeFilter(query);
    const dues = await this.interestDueModel.find(scope).sort({ interestCycleNumber: 1 }).exec();

    return {
      dueCount: dues.length,
      totalAccruedInterestPaise: dues.reduce((s, d) => s + d.roundedInterestPaise, 0),
      totalCollectedInterestPaise: dues.reduce((s, d) => s + d.paidInterestPaise, 0),
      totalSettlementAdjustedInterestPaise: dues.reduce(
        (s, d) => s + d.settlementAdjustmentPaise,
        0,
      ),
      totalOutstandingInterestPaise: dues.reduce((s, d) => s + d.outstandingInterestPaise, 0),
      dues: dues.map((d) => ({
        interestDueCode: d.interestDueCode,
        fundAgreementId: d.fundAgreementId.toString(),
        interestCycleNumber: d.interestCycleNumber,
        openingPrincipalPaise: d.openingPrincipalPaise,
        roundedInterestPaise: d.roundedInterestPaise,
        paidInterestPaise: d.paidInterestPaise,
        outstandingInterestPaise: d.outstandingInterestPaise,
        status: d.status,
      })),
    };
  }

  async getPrincipalRepaymentsReport(
    query: FundChitReportQueryDto,
  ): Promise<Record<string, unknown>> {
    const filter = this.buildDateScopeFilter(query, 'repaymentDate');
    const repayments = await this.repaymentModel.find(filter).sort({ repaymentDate: -1 }).exec();

    return {
      repaymentCount: repayments.length,
      totalPrincipalRepaidPaise: repayments.reduce((s, r) => s + r.repaymentAmountPaise, 0),
      repayments: repayments.map((r) => ({
        repaymentCode: r.repaymentCode,
        fundAgreementId: r.fundAgreementId.toString(),
        repaymentAmountPaise: r.repaymentAmountPaise,
        repaymentDate: r.repaymentDate,
        repaymentCycleNumber: r.repaymentCycleNumber,
        interestEffectFromCycleNumber: r.interestEffectFromCycleNumber,
        principalAfterPaise: r.principalAfterPaise,
      })),
    };
  }

  async getMemberBenefitsReport(query: FundChitReportQueryDto): Promise<Record<string, unknown>> {
    const scope = this.buildScopeFilter(query);
    const [calcs, approvals] = await Promise.all([
      this.calcModel.find(scope).sort({ createdAt: -1 }).exec(),
      this.approvalModel.find(scope).sort({ approvedAt: -1 }).exec(),
    ]);

    return {
      calculationCount: calcs.length,
      approvalCount: approvals.length,
      totalMaximumCalculatedInterestPaise: approvals.reduce(
        (s, a) => s + a.maximumCalculatedInterestPaise,
        0,
      ),
      totalApprovedBenefitPaise: approvals.reduce((s, a) => s + a.approvedBenefitPaise, 0),
      profitShortfallApprovalCount: approvals.filter((a) => a.exceedsDistributableProfit).length,
      approvals: approvals.map((a) => ({
        approvalCode: a.approvalCode,
        enrollmentId: a.enrollmentId.toString(),
        approvalMethod: a.approvalMethod,
        maximumCalculatedInterestPaise: a.maximumCalculatedInterestPaise,
        approvedBenefitPaise: a.approvedBenefitPaise,
        exceedsDistributableProfit: a.exceedsDistributableProfit,
        profitShortfallPaise: a.profitShortfallPaise,
        status: a.status,
      })),
    };
  }

  async getMaturityReport(query: FundChitReportQueryDto): Promise<Record<string, unknown>> {
    const scope = this.buildScopeFilter(query);
    const settlements = await this.settlementModel
      .find({ ...scope, settlementType: SettlementType.MATURITY })
      .sort({ createdAt: -1 })
      .exec();

    return {
      settlementCount: settlements.length,
      totalNetMaturityPayablePaise: settlements.reduce(
        (s, st) => s + st.netMaturityPayablePaise,
        0,
      ),
      totalAdditionalSettlementInterestPaise: settlements.reduce(
        (s, st) => s + st.additionalSettlementInterestPaise,
        0,
      ),
      totalPaidPaise: settlements.reduce((s, st) => s + st.totalSettlementPaidPaise, 0),
      totalPendingPaise: settlements.reduce((s, st) => s + st.pendingSettlementPaise, 0),
      totalRecoveryPaise: settlements.reduce((s, st) => s + st.remainingRecoveryPaise, 0),
      settlements: settlements.map((st) => ({
        settlementCode: st.settlementCode,
        enrollmentId: st.enrollmentId.toString(),
        settlementStatus: st.settlementStatus,
        paidSavingsPaise: st.paidSavingsPaise,
        approvedBenefitPaise: st.approvedBenefitPaise,
        savingsDeductionPaise: st.savingsDeductionPaise,
        fundPrincipalDeductionPaise: st.fundPrincipalDeductionPaise,
        fundInterestDeductionPaise: st.fundInterestDeductionPaise,
        penaltyDeductionPaise: st.penaltyDeductionPaise,
        netMaturityPayablePaise: st.netMaturityPayablePaise,
        totalSettlementPaidPaise: st.totalSettlementPaidPaise,
        pendingSettlementPaise: st.pendingSettlementPaise,
        remainingRecoveryPaise: st.remainingRecoveryPaise,
      })),
    };
  }

  async getEarlyExitsReport(query: FundChitReportQueryDto): Promise<Record<string, unknown>> {
    const scope = this.buildScopeFilter(query);
    const [requests, settlements] = await Promise.all([
      this.earlyExitModel.find(scope).sort({ createdAt: -1 }).exec(),
      this.settlementModel.find({ ...scope, settlementType: SettlementType.EARLY_EXIT }).exec(),
    ]);

    return {
      requestCount: requests.length,
      settlementCount: settlements.length,
      totalEarlyExitPenaltyPaise: settlements.reduce((s, st) => s + st.earlyExitPenaltyPaise, 0),
      totalNetRefundPayablePaise: settlements.reduce((s, st) => s + st.netMaturityPayablePaise, 0),
      requests: requests.map((r) => ({
        requestCode: r.requestCode,
        enrollmentId: r.enrollmentId.toString(),
        requestDate: r.requestDate,
        paidSavingsAtRequestPaise: r.paidSavingsAtRequestPaise,
        approvedEarlyExitInterestPaise: r.approvedEarlyExitInterestPaise,
        earlyExitPenaltyPaise: r.earlyExitPenaltyPaise,
        status: r.status,
      })),
    };
  }

  async getRenewalsReport(query: FundChitReportQueryDto): Promise<Record<string, unknown>> {
    const filter: FilterQuery<FundChitTermDocument> = { previousTermId: { $ne: null } };
    if (query.groupId) {
      filter.groupId = assertValidObjectId(query.groupId, 'groupId');
    }

    const renewedTerms = await this.termModel.find(filter).sort({ termNumber: -1 }).exec();
    const rows = [];

    for (const term of renewedTerms) {
      const prevTerm = term.previousTermId
        ? await this.termModel.findById(term.previousTermId).exec()
        : null;
      const prevPendingSettlements = prevTerm
        ? await this.settlementModel
            .find({
              termId: prevTerm._id,
              settlementStatus: { $ne: FundChitSettlementStatus.SETTLED },
            })
            .exec()
        : [];
      rows.push({
        newTermId: term._id.toString(),
        newTermCode: term.termCode,
        newTermNumber: term.termNumber,
        groupId: term.groupId.toString(),
        previousTermId: prevTerm?._id.toString() ?? null,
        previousTermCode: prevTerm?.termCode ?? null,
        previousTermStatus: prevTerm?.status ?? null,
        previousTermUnsettledCount: prevPendingSettlements.length,
        previousTermPendingSettlementPaise: prevPendingSettlements.reduce(
          (s, st) => s + st.pendingSettlementPaise,
          0,
        ),
      });
    }

    return { renewalCount: rows.length, renewals: rows };
  }

  async getCashFlowReport(query: FundChitReportQueryDto): Promise<Record<string, unknown>> {
    const scope = this.buildScopeFilter(query);
    const [
      savingsPayments,
      interestPayments,
      principalRepayments,
      distributions,
      settlementPayments,
      expenses,
    ] = await Promise.all([
      this.paymentModel.find(scope).exec(),
      this.interestPaymentModel.find(scope).exec(),
      this.repaymentModel.find(scope).exec(),
      this.disbursementModel.find(scope).exec(),
      this.settlementPaymentModel.find(scope).exec(),
      this.expenseModel
        .find({ ...scope, approvalStatus: FundChitExpenseApprovalStatus.POSTED })
        .exec(),
    ]);

    const savingsInflowPaise = savingsPayments.reduce((s, p) => s + p.receivedAmountPaise, 0);
    const interestInflowPaise = interestPayments.reduce((s, p) => s + p.paidAmountPaise, 0);
    const principalRepaymentInflowPaise = principalRepayments.reduce(
      (s, r) => s + r.repaymentAmountPaise,
      0,
    );
    const fundDistributionOutflowPaise = distributions.reduce(
      (s, d) => s + d.distributedAmountPaise,
      0,
    );
    const settlementOutflowPaise = settlementPayments.reduce((s, sp) => s + sp.paidAmountPaise, 0);
    const expenseOutflowPaise = expenses.reduce((s, ex) => s + ex.expenseAmountPaise, 0);

    return {
      inflows: {
        savingsInflowPaise,
        interestInflowPaise,
        principalRepaymentInflowPaise,
        totalFundChitInflowPaise:
          savingsInflowPaise + interestInflowPaise + principalRepaymentInflowPaise,
      },
      outflows: {
        fundDistributionOutflowPaise,
        settlementOutflowPaise,
        expenseOutflowPaise,
        totalFundChitOutflowPaise:
          fundDistributionOutflowPaise + settlementOutflowPaise + expenseOutflowPaise,
      },
    };
  }

  async getProfitLossReport(query: FundChitReportQueryDto): Promise<Record<string, unknown>> {
    const scope = this.buildScopeFilter(query);
    const ledgerMatch: FilterQuery<FinancialLedgerDocument> = {};
    if (query.groupId) {
      ledgerMatch['entries.groupId'] = assertValidObjectId(query.groupId, 'groupId');
    }
    if (query.termId) {
      ledgerMatch['entries.termId'] = assertValidObjectId(query.termId, 'termId');
    }

    const [interestDues, penalties, expenses, approvals, settlements, ledgerTxs] =
      await Promise.all([
        this.interestDueModel.find(scope).exec(),
        this.penaltyModel.find(scope).exec(),
        this.expenseModel
          .find({ ...scope, approvalStatus: FundChitExpenseApprovalStatus.POSTED })
          .exec(),
        this.approvalModel.find(scope).exec(),
        this.settlementModel.find(scope).exec(),
        this.ledgerModel.find(ledgerMatch).exec(),
      ]);

    const accruedFundInterestIncomePaise = interestDues.reduce(
      (s, d) => s + d.roundedInterestPaise,
      0,
    );
    const collectedFundInterestIncomePaise = interestDues.reduce(
      (s, d) => s + d.paidInterestPaise,
      0,
    );
    const netPenaltyIncomePaise = penalties
      .filter((p) => p.status !== PenaltyStatus.WAIVED)
      .reduce((s, p) => s + (p.assessedPenaltyAmountPaise - p.waivedPenaltyAmountPaise), 0);
    const earlyExitPenaltyIncomePaise = settlements.reduce(
      (s, st) => s + st.earlyExitPenaltyPaise,
      0,
    );

    let borrowingInterestExpensePaise = 0;
    for (const tx of ledgerTxs) {
      for (const e of tx.entries) {
        if (
          e.accountCode === AccountCode.FINANCING_EXPENSE ||
          e.accountCode === AccountCode.INTER_GROUP_FINANCING_EXPENSE
        ) {
          borrowingInterestExpensePaise += e.debitPaise - e.creditPaise;
        }
      }
    }

    const groupOperatingExpensesPaise = expenses.reduce((s, ex) => s + ex.expenseAmountPaise, 0);

    const recognizedIncomePaise =
      accruedFundInterestIncomePaise + netPenaltyIncomePaise + earlyExitPenaltyIncomePaise;
    const recognizedExpensesPaise = borrowingInterestExpensePaise + groupOperatingExpensesPaise;
    const profitBeforeMemberBenefitsPaise = recognizedIncomePaise - recognizedExpensesPaise;

    const approvedMemberBenefitsPaise = approvals.reduce((s, a) => s + a.approvedBenefitPaise, 0);
    const additionalSettlementInterestPaise = settlements.reduce(
      (s, st) => s + st.additionalSettlementInterestPaise,
      0,
    );
    const totalRecognizedMemberBenefitsPaise =
      approvedMemberBenefitsPaise + additionalSettlementInterestPaise;

    const netProfitPaise = profitBeforeMemberBenefitsPaise - totalRecognizedMemberBenefitsPaise;

    return {
      accruedIncome: {
        fundInterestIncomePaise: accruedFundInterestIncomePaise,
        penaltyIncomePaise: netPenaltyIncomePaise,
        earlyExitPenaltyIncomePaise,
        totalRecognizedIncomePaise: recognizedIncomePaise,
      },
      collectedIncome: {
        collectedFundInterestPaise: collectedFundInterestIncomePaise,
        collectedPenaltiesPaise: penalties.reduce((s, p) => s + p.paidPenaltyAmountPaise, 0),
      },
      outstandingReceivables: {
        outstandingFundInterestPaise: interestDues.reduce(
          (s, d) => s + d.outstandingInterestPaise,
          0,
        ),
        outstandingPenaltiesPaise: penalties
          .filter((p) => p.status !== PenaltyStatus.WAIVED)
          .reduce((s, p) => s + p.outstandingPenaltyAmountPaise, 0),
      },
      expenses: {
        borrowingInterestExpensePaise,
        groupOperatingExpensesPaise,
        totalRecognizedExpensesPaise: recognizedExpensesPaise,
      },
      profitBeforeMemberBenefitsPaise,
      approvedMemberBenefitsPaise,
      additionalSettlementInterestPaise,
      totalRecognizedMemberBenefitsPaise,
      netProfitPaise,
    };
  }

  async getFinancialLiabilitiesReport(
    query: FundChitReportQueryDto,
  ): Promise<Record<string, unknown>> {
    const scope = this.buildScopeFilter(query);
    const [obligations, approvals, settlements, borrowings] = await Promise.all([
      this.obligationModel.find(scope).exec(),
      this.approvalModel.find(scope).exec(),
      this.settlementModel.find(scope).exec(),
      this.borrowingModel.find(query.groupId ? { borrowingGroupId: scope.groupId } : {}).exec(),
    ]);

    return {
      memberSavingsLiabilityPaise: obligations.reduce((s, o) => s + o.paidAmountPaise, 0),
      approvedBenefitLiabilityPaise: approvals.reduce((s, a) => s + a.approvedBenefitPaise, 0),
      pendingSettlementPayablePaise: settlements.reduce(
        (s, st) => s + st.pendingSettlementPaise,
        0,
      ),
      externalAndInterGroupBorrowingOutstandingPaise: borrowings.reduce(
        (s, b) => s + b.outstandingPrincipalPaise,
        0,
      ),
    };
  }

  async runReconciliation(): Promise<Record<string, unknown>> {
    const discrepancies: Array<{ category: string; reference: string; issue: string }> = [];

    const [
      payments,
      paymentAllocs,
      obligations,
      agreements,
      disbursements,
      repayments,
      interestDues,
      interestPayments,
      interestAllocs,
      penalties,
      settlements,
      settlementPayments,
      ledgerTxs,
      receipts,
    ] = await Promise.all([
      this.paymentModel.find({}).exec(),
      this.paymentAllocModel.find({}).exec(),
      this.obligationModel.find({}).exec(),
      this.agreementModel.find({}).exec(),
      this.disbursementModel.find({}).exec(),
      this.repaymentModel.find({}).exec(),
      this.interestDueModel.find({}).exec(),
      this.interestPaymentModel.find({}).exec(),
      this.interestAllocModel.find({}).exec(),
      this.penaltyModel.find({}).exec(),
      this.settlementModel.find({}).exec(),
      this.settlementPaymentModel.find({}).exec(),
      this.ledgerModel.find({}).exec(),
      this.receiptModel.find({}).exec(),
    ]);

    const receiptIds = new Set(receipts.map((r) => r._id.toString()));

    // 1. Savings payment allocations vs received amount & receipt existence
    const allocsByPayment = new Map<string, number>();
    for (const a of paymentAllocs) {
      const pid = a.paymentId.toString();
      allocsByPayment.set(pid, (allocsByPayment.get(pid) ?? 0) + a.allocatedAmountPaise);
    }
    for (const p of payments) {
      const allocSum = allocsByPayment.get(p._id.toString()) ?? 0;
      if (allocSum !== p.receivedAmountPaise) {
        discrepancies.push({
          category: 'SAVINGS_PAYMENT_ALLOCATION',
          reference: p.paymentCode,
          issue: `Allocation sum (${allocSum}) != receivedAmountPaise (${p.receivedAmountPaise})`,
        });
      }
      if (!receiptIds.has(p.receiptId.toString())) {
        discrepancies.push({
          category: 'MISSING_RECEIPT',
          reference: p.paymentCode,
          issue: `Referenced receiptId ${p.receiptId.toString()} does not exist`,
        });
      }
    }

    // 2. Obligation balance invariants
    for (const o of obligations) {
      const sum = o.paidAmountPaise + o.settlementAdjustmentPaise + o.outstandingAmountPaise;
      if (sum !== o.scheduledAmountPaise) {
        discrepancies.push({
          category: 'OBLIGATION_BALANCE',
          reference: o.obligationCode,
          issue: `paid+adj+outstanding (${sum}) != scheduled (${o.scheduledAmountPaise})`,
        });
      }
    }

    // 3. Fund agreement distribution, repayment & outstanding principal invariants
    const distByAgreement = new Map<string, number>();
    for (const d of disbursements) {
      const aid = d.fundAgreementId.toString();
      distByAgreement.set(aid, (distByAgreement.get(aid) ?? 0) + d.distributedAmountPaise);
    }
    const repayByAgreement = new Map<string, number>();
    for (const r of repayments) {
      const aid = r.fundAgreementId.toString();
      repayByAgreement.set(aid, (repayByAgreement.get(aid) ?? 0) + r.repaymentAmountPaise);
    }
    for (const ag of agreements) {
      const aid = ag._id.toString();
      const distSum = distByAgreement.get(aid) ?? 0;
      if (distSum !== ag.totalDistributedPrincipalPaise) {
        discrepancies.push({
          category: 'FUND_DISTRIBUTION_TOTAL',
          reference: ag.agreementCode,
          issue: `Disbursements sum (${distSum}) != totalDistributedPrincipalPaise (${ag.totalDistributedPrincipalPaise})`,
        });
      }
      if (
        ag.totalDistributedPrincipalPaise - ag.totalPrincipalRepaidPaise !==
        ag.outstandingPrincipalPaise
      ) {
        discrepancies.push({
          category: 'FUND_OUTSTANDING_PRINCIPAL',
          reference: ag.agreementCode,
          issue: `distributed (${ag.totalDistributedPrincipalPaise}) - repaid (${ag.totalPrincipalRepaidPaise}) != outstanding (${ag.outstandingPrincipalPaise})`,
        });
      }
    }

    // 4. Interest payments & dues invariants
    const intAllocByPay = new Map<string, number>();
    for (const a of interestAllocs) {
      const pid = a.interestPaymentId.toString();
      intAllocByPay.set(pid, (intAllocByPay.get(pid) ?? 0) + a.allocatedAmountPaise);
    }
    for (const ip of interestPayments) {
      const sum = intAllocByPay.get(ip._id.toString()) ?? 0;
      if (sum !== ip.paidAmountPaise) {
        discrepancies.push({
          category: 'FUND_INTEREST_ALLOCATION',
          reference: ip.paymentCode,
          issue: `Interest allocations (${sum}) != paidAmountPaise (${ip.paidAmountPaise})`,
        });
      }
    }
    for (const d of interestDues) {
      const sum = d.paidInterestPaise + d.settlementAdjustmentPaise + d.outstandingInterestPaise;
      if (sum !== d.roundedInterestPaise) {
        discrepancies.push({
          category: 'FUND_INTEREST_BALANCE',
          reference: d.interestDueCode,
          issue: `paid+adj+outstanding (${sum}) != roundedInterestPaise (${d.roundedInterestPaise})`,
        });
      }
    }

    // 5. Penalty balance invariants
    for (const pen of penalties) {
      const sum =
        pen.paidPenaltyAmountPaise +
        pen.waivedPenaltyAmountPaise +
        pen.settlementOffsetAmountPaise +
        pen.outstandingPenaltyAmountPaise;
      if (sum !== pen.assessedPenaltyAmountPaise) {
        discrepancies.push({
          category: 'PENALTY_BALANCE',
          reference: pen.penaltyCode,
          issue: `paid+waived+offset+outstanding (${sum}) != assessed (${pen.assessedPenaltyAmountPaise})`,
        });
      }
    }

    // 6. Settlement payable/paid/pending invariants
    const paidBySettlement = new Map<string, number>();
    for (const sp of settlementPayments) {
      const sid = sp.settlementId.toString();
      paidBySettlement.set(sid, (paidBySettlement.get(sid) ?? 0) + sp.paidAmountPaise);
    }
    for (const st of settlements) {
      const spSum = paidBySettlement.get(st._id.toString()) ?? 0;
      if (spSum !== st.totalSettlementPaidPaise) {
        discrepancies.push({
          category: 'SETTLEMENT_PAYMENT_TOTAL',
          reference: st.settlementCode,
          issue: `Settlement payments sum (${spSum}) != totalSettlementPaidPaise (${st.totalSettlementPaidPaise})`,
        });
      }
      const expectedPending =
        st.netMaturityPayablePaise +
        st.additionalSettlementInterestPaise -
        st.totalSettlementPaidPaise;
      if (expectedPending !== st.pendingSettlementPaise) {
        discrepancies.push({
          category: 'SETTLEMENT_PENDING_BALANCE',
          reference: st.settlementCode,
          issue: `Expected pending (${expectedPending}) != pendingSettlementPaise (${st.pendingSettlementPaise})`,
        });
      }
    }

    // 7. Double-entry ledger debit === credit check
    for (const tx of ledgerTxs) {
      const debits = tx.entries.reduce((s, e) => s + e.debitPaise, 0);
      const credits = tx.entries.reduce((s, e) => s + e.creditPaise, 0);
      if (debits !== credits || debits <= 0) {
        discrepancies.push({
          category: 'LEDGER_UNBALANCED',
          reference: tx.transactionCode,
          issue: `Debits (${debits}) != Credits (${credits})`,
        });
      }
    }

    return {
      isHealthy: discrepancies.length === 0,
      checkedAtIst: this.clock.getTodayIstIsoDate(),
      discrepancyCount: discrepancies.length,
      discrepancies,
    };
  }

  async getMySummary(userId: string): Promise<Record<string, unknown>> {
    const member = await this.commonService.resolveMemberForActorOrThrow(userId);
    const [enrollments, obligations, payments, penalties, agreements, interestDues, settlements] =
      await Promise.all([
        this.enrollmentModel.find({ memberId: member._id }).exec(),
        this.obligationModel.find({ memberId: member._id }).exec(),
        this.paymentModel.find({ memberId: member._id }).exec(),
        this.penaltyModel.find({ memberId: member._id }).exec(),
        this.agreementModel.find({ memberId: member._id }).exec(),
        this.interestDueModel.find({ memberId: member._id }).exec(),
        this.settlementModel.find({ memberId: member._id }).exec(),
      ]);

    return {
      memberId: member._id.toString(),
      memberCode: member.memberCode,
      memberName: member.name,
      enrollmentCount: enrollments.length,
      savings: {
        totalScheduledPaise: obligations.reduce((s, o) => s + o.scheduledAmountPaise, 0),
        totalPaidPaise: payments.reduce((s, p) => s + p.receivedAmountPaise, 0),
        totalOutstandingPaise: obligations.reduce((s, o) => s + o.outstandingAmountPaise, 0),
      },
      funds: {
        agreementCount: agreements.length,
        totalDistributedPaise: agreements.reduce((s, a) => s + a.totalDistributedPrincipalPaise, 0),
        outstandingPrincipalPaise: agreements.reduce((s, a) => s + a.outstandingPrincipalPaise, 0),
        outstandingInterestPaise: interestDues.reduce((s, d) => s + d.outstandingInterestPaise, 0),
      },
      penalties: {
        outstandingPenaltiesPaise: penalties
          .filter((p) => p.status !== PenaltyStatus.WAIVED)
          .reduce((s, p) => s + p.outstandingPenaltyAmountPaise, 0),
      },
      settlements: {
        pendingSettlementPaise: settlements.reduce((s, st) => s + st.pendingSettlementPaise, 0),
        settledAmountPaise: settlements.reduce((s, st) => s + st.totalSettlementPaidPaise, 0),
      },
    };
  }

  async getMyStatement(
    userId: string,
    query: MemberStatementQueryDto,
  ): Promise<Record<string, unknown>> {
    const member = await this.commonService.resolveMemberForActorOrThrow(userId);
    const scope: Record<string, unknown> = { memberId: member._id };
    if (query.groupId) {
      scope.groupId = assertValidObjectId(query.groupId, 'groupId');
    }
    if (query.termId) {
      scope.termId = assertValidObjectId(query.termId, 'termId');
    }
    if (query.enrollmentId) {
      scope.enrollmentId = assertValidObjectId(query.enrollmentId, 'enrollmentId');
    }

    const [
      enrollments,
      obligations,
      payments,
      penalties,
      penaltyAdjs,
      requests,
      agreements,
      disbursements,
      interestDues,
      repayments,
      calcs,
      approvals,
      settlements,
      settlementPayments,
      receipts,
    ] = await Promise.all([
      this.enrollmentModel
        .find({
          memberId: member._id,
          ...(query.groupId ? { groupId: scope.groupId } : {}),
          ...(query.termId ? { termId: scope.termId } : {}),
          ...(query.enrollmentId ? { _id: scope.enrollmentId } : {}),
        })
        .exec(),
      this.obligationModel
        .find({
          ...scope,
          ...(query.cycleNumber ? { cycleNumber: query.cycleNumber } : {}),
        })
        .sort({ cycleNumber: 1 })
        .exec(),
      this.paymentModel
        .find(this.applyDateRange(scope, 'paymentDate', query.fromDate, query.toDate))
        .sort({ paymentDate: 1 })
        .exec(),
      this.penaltyModel.find(scope).sort({ assessmentDate: 1 }).exec(),
      this.penaltyAdjModel
        .find({
          ...(query.termId ? { termId: scope.termId } : {}),
          ...(query.enrollmentId ? { enrollmentId: scope.enrollmentId } : {}),
        })
        .exec(),
      this.requestModel.find(scope).sort({ requestedAt: 1 }).exec(),
      this.agreementModel.find(scope).sort({ createdAt: 1 }).exec(),
      this.disbursementModel
        .find(this.applyDateRange(scope, 'distributionDate', query.fromDate, query.toDate))
        .sort({ distributionDate: 1 })
        .exec(),
      this.interestDueModel.find(scope).sort({ interestCycleNumber: 1 }).exec(),
      this.repaymentModel
        .find(this.applyDateRange(scope, 'repaymentDate', query.fromDate, query.toDate))
        .sort({ repaymentDate: 1 })
        .exec(),
      this.calcModel.find(scope).sort({ createdAt: -1 }).exec(),
      this.approvalModel.find(scope).sort({ approvedAt: -1 }).exec(),
      this.settlementModel.find(scope).sort({ createdAt: -1 }).exec(),
      this.settlementPaymentModel
        .find(this.applyDateRange(scope, 'paymentDate', query.fromDate, query.toDate))
        .sort({ paymentDate: 1 })
        .exec(),
      this.receiptModel.find({ memberId: member._id }).sort({ issuedAt: -1 }).exec(),
    ]);

    const enrollIdSet = new Set(enrollments.map((e) => e._id.toString()));
    const filteredPenaltyAdjs = penaltyAdjs.filter((a) =>
      enrollIdSet.has(a.enrollmentId.toString()),
    );

    const termIds = Array.from(new Set(enrollments.map((e) => e.termId)));
    const calendar = await this.cycleModel
      .find({ termId: { $in: termIds } })
      .sort({ cycleNumber: 1 })
      .exec();

    return {
      member: {
        id: member._id.toString(),
        memberCode: member.memberCode,
        name: member.name,
      },
      filtersApplied: query,
      enrollments: enrollments.map((e) => ({
        id: e._id.toString(),
        enrollmentCode: e.enrollmentCode,
        groupId: e.groupId.toString(),
        termId: e.termId.toString(),
        savingsAmountPaise: e.savingsAmountPaise,
        status: e.status,
      })),
      collectionCalendar: calendar.map((c) => ({
        termId: c.termId.toString(),
        cycleNumber: c.cycleNumber,
        collectionDate: c.collectionDate,
        normalDueDate: c.normalDueDate,
        noPaymentExtendedDueDate: c.noPaymentExtendedDueDate,
      })),
      savingsSchedule: obligations.map((o) => ({
        obligationCode: o.obligationCode,
        cycleNumber: o.cycleNumber,
        collectionDate: o.collectionDate,
        scheduledExpectedPaise: o.scheduledAmountPaise,
        paidPaise: o.paidAmountPaise,
        settlementAdjustedPaise: o.settlementAdjustmentPaise,
        outstandingPaise: o.outstandingAmountPaise,
        paymentStatus: o.paymentStatus,
      })),
      savingsPayments: payments,
      penalties,
      penaltyWaiversAndReductions: filteredPenaltyAdjs,
      fundRequests: requests,
      fundAgreements: agreements,
      fundDistributions: disbursements,
      fundInterestDues: interestDues,
      principalRepayments: repayments,
      savingsInterestCalculations: calcs,
      approvedMaturityBenefits: approvals,
      settlements,
      settlementPayments,
      receipts: receipts.map((r) => ({
        id: r._id.toString(),
        receiptNumber: r.receiptNumber,
        receiptType: r.receiptType,
        amountPaise: r.receivedAmountPaise,
        paymentDate: r.paymentDate,
        status: r.status,
      })),
    };
  }

  private buildScopeFilter(query: FundChitReportQueryDto): Record<string, Types.ObjectId> {
    const filter: Record<string, Types.ObjectId> = {};
    if (query.groupId) {
      filter.groupId = assertValidObjectId(query.groupId, 'groupId');
    }
    if (query.termId) {
      filter.termId = assertValidObjectId(query.termId, 'termId');
    }
    if (query.enrollmentId) {
      filter.enrollmentId = assertValidObjectId(query.enrollmentId, 'enrollmentId');
    }
    if (query.memberId) {
      filter.memberId = assertValidObjectId(query.memberId, 'memberId');
    }
    return filter;
  }

  private buildDateScopeFilter(
    query: FundChitReportQueryDto,
    dateField: string,
  ): Record<string, unknown> {
    const base = this.buildScopeFilter(query);
    return this.applyDateRange(base, dateField, query.fromDate, query.toDate);
  }

  private applyDateRange(
    base: Record<string, unknown>,
    dateField: string,
    fromDate?: string,
    toDate?: string,
  ): Record<string, unknown> {
    if (!fromDate && !toDate) {
      return base;
    }
    const range: Record<string, string> = {};
    if (fromDate) {
      range.$gte = fromDate;
    }
    if (toDate) {
      range.$lte = toDate;
    }
    return { ...base, [dateField]: range };
  }
}
