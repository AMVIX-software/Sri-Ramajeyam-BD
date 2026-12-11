import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { AuthenticatedUser } from '@/common/types/authenticated-user.types';
import { assertValidObjectId } from '@/common/utils/mongo-error.util';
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
import { BorrowingSourceType } from '@/modules/borrowings/enums/borrowing.enum';
import {
  BorrowingReceipt,
  BorrowingReceiptDocument,
} from '@/modules/borrowings/schemas/borrowing-receipt.schema';
import { Borrowing, BorrowingDocument } from '@/modules/borrowings/schemas/borrowing.schema';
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
  FundChitExpenseApprovalStatus,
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
import {
  MaturitySettlement,
  MaturitySettlementDocument,
} from '@/modules/maturity-settlements/schemas/maturity-settlement.schema';
import { MemberDocument } from '@/modules/members/schemas/member.schema';
import {
  MonthlyObligation,
  MonthlyObligationDocument,
} from '@/modules/obligations/schemas/monthly-obligation.schema';
import { PaymentStatus } from '@/modules/payments/enums/payment.enum';
import {
  PaymentAllocation,
  PaymentAllocationDocument,
} from '@/modules/payments/schemas/payment-allocation.schema';
import { Payment, PaymentDocument } from '@/modules/payments/schemas/payment.schema';
import { Payout, PayoutDocument } from '@/modules/payouts/schemas/payout.schema';
import { ReportingFoundationService } from '@/modules/reports/services/reporting-foundation.service';
import { ReportEnvelope } from '@/modules/reports/types/report-metadata.types';
import { addIsoDays } from '@/modules/reports/utils/reporting.util';
import { StatementQueryDto } from '@/modules/statements/dto/statement-query.dto';

@Injectable()
export class StatementsService {
  constructor(
    private readonly foundation: ReportingFoundationService,
    @InjectModel(Group.name) private readonly groupModel: Model<GroupDocument>,
    @InjectModel(Enrollment.name) private readonly regEnrollmentModel: Model<EnrollmentDocument>,
    @InjectModel(MonthlyObligation.name)
    private readonly regOblModel: Model<MonthlyObligationDocument>,
    @InjectModel(Payment.name) private readonly regPayModel: Model<PaymentDocument>,
    @InjectModel(PaymentAllocation.name)
    private readonly regAllocModel: Model<PaymentAllocationDocument>,
    @InjectModel(Payout.name) private readonly regPayoutModel: Model<PayoutDocument>,
    @InjectModel(MaturitySettlement.name)
    private readonly regMaturityModel: Model<MaturitySettlementDocument>,
    @InjectModel(FinancialLedger.name)
    private readonly ledgerModel: Model<FinancialLedgerDocument>,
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
    @InjectModel(FundChitGroup.name) private readonly fcGroupModel: Model<FundChitGroupDocument>,
    @InjectModel(FundChitTerm.name) private readonly fcTermModel: Model<FundChitTermDocument>,
    @InjectModel(FundChitCycle.name) private readonly fcCycleModel: Model<FundChitCycleDocument>,
    @InjectModel(FundChitEnrollment.name)
    private readonly fcEnrollmentModel: Model<FundChitEnrollmentDocument>,
    @InjectModel(FundChitObligation.name)
    private readonly fcOblModel: Model<FundChitObligationDocument>,
    @InjectModel(FundChitPayment.name)
    private readonly fcPayModel: Model<FundChitPaymentDocument>,
    @InjectModel(FundChitPaymentAllocation.name)
    private readonly fcAllocModel: Model<FundChitPaymentAllocationDocument>,
    @InjectModel(FundChitPenalty.name)
    private readonly fcPenaltyModel: Model<FundChitPenaltyDocument>,
    @InjectModel(FundChitPenaltyAdjustment.name)
    private readonly fcPenaltyAdjModel: Model<FundChitPenaltyAdjustmentDocument>,
    @InjectModel(FundChitPenaltyPayment.name)
    private readonly fcPenaltyPayModel: Model<FundChitPenaltyPaymentDocument>,
    @InjectModel(FundAgreement.name)
    private readonly fcAgreementModel: Model<FundAgreementDocument>,
    @InjectModel(FundDisbursement.name)
    private readonly fcDisbModel: Model<FundDisbursementDocument>,
    @InjectModel(FundInterestDue.name)
    private readonly fcInterestDueModel: Model<FundInterestDueDocument>,
    @InjectModel(FundInterestPayment.name)
    private readonly fcInterestPayModel: Model<FundInterestPaymentDocument>,
    @InjectModel(FundPrincipalRepayment.name)
    private readonly fcRepayModel: Model<FundPrincipalRepaymentDocument>,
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

  async getMyStatement(
    actor: AuthenticatedUser,
    query: StatementQueryDto,
  ): Promise<ReportEnvelope> {
    const member = await this.foundation.resolveMemberForActor(actor);
    return this.buildMemberStatement(member, query);
  }

  async getMemberStatement(memberId: string, query: StatementQueryDto): Promise<ReportEnvelope> {
    const member = await this.foundation.resolveTargetMemberOrThrow(memberId);
    return this.buildMemberStatement(member, query);
  }

  private async buildMemberStatement(
    member: MemberDocument,
    query: StatementQueryDto,
  ): Promise<ReportEnvelope> {
    const window = this.foundation.resolveWindow(query);
    const scope: Record<string, unknown> = { memberId: member._id };
    if (query.groupId) scope.groupId = assertValidObjectId(query.groupId, 'groupId');
    if (query.termId) scope.termId = assertValidObjectId(query.termId, 'termId');

    const dateInWindow = (dateStr: string): boolean =>
      (!window.fromDate || dateStr >= window.fromDate) && dateStr <= window.asOfDate;

    const [
      regEnrollments,
      fcEnrollments,
      regGroups,
      fcGroups,
      fcTerms,
      regObls,
      regPayments,
      regPayouts,
      regMaturities,
      fcObls,
      fcPayments,
      fcDisb,
      fcRepays,
      fcIntDues,
      fcIntPays,
      fcPenalties,
      fcPenPays,
      fcAgreements,
      fcSettlements,
      fcSettlePays,
      fcEarlyExits,
    ] = await Promise.all([
      this.regEnrollmentModel
        .find({
          memberId: member._id,
          ...(query.groupId ? { groupId: scope.groupId } : {}),
        })
        .exec(),
      this.fcEnrollmentModel.find(scope).exec(),
      this.groupModel.find({}).exec(),
      this.fcGroupModel.find({}).exec(),
      this.fcTermModel.find({}).exec(),
      this.regOblModel
        .find({
          memberId: member._id,
          ...(query.groupId ? { groupId: scope.groupId } : {}),
        })
        .sort({ monthNumber: 1 })
        .exec(),
      this.regPayModel
        .find({
          memberId: member._id,
          ...(query.groupId ? { groupId: scope.groupId } : {}),
        })
        .sort({ paymentDate: 1 })
        .exec(),
      this.regPayoutModel
        .find({
          memberId: member._id,
          ...(query.groupId ? { groupId: scope.groupId } : {}),
        })
        .sort({ disbursementDate: 1 })
        .exec(),
      this.regMaturityModel.find({ memberId: member._id }).exec(),
      this.fcOblModel.find(scope).sort({ cycleNumber: 1 }).exec(),
      this.fcPayModel.find(scope).sort({ paymentDate: 1 }).exec(),
      this.fcDisbModel.find(scope).sort({ distributionDate: 1 }).exec(),
      this.fcRepayModel.find(scope).sort({ repaymentDate: 1 }).exec(),
      this.fcInterestDueModel.find(scope).sort({ interestCycleNumber: 1 }).exec(),
      this.fcInterestPayModel.find(scope).sort({ paymentDate: 1 }).exec(),
      this.fcPenaltyModel.find(scope).sort({ assessmentDate: 1 }).exec(),
      this.fcPenaltyPayModel.find(scope).sort({ paymentDate: 1 }).exec(),
      this.fcAgreementModel.find(scope).exec(),
      this.fcSettlementModel.find(scope).exec(),
      this.fcSettlementPayModel.find(scope).sort({ paymentDate: 1 }).exec(),
      this.fcEarlyExitModel.find(scope).exec(),
    ]);

    const regGroupMap = new Map(regGroups.map((g) => [g._id.toString(), g]));
    const fcGroupMap = new Map(fcGroups.map((g) => [g._id.toString(), g]));
    const fcTermMap = new Map(fcTerms.map((t) => [t._id.toString(), t]));

    // Opening vs closing category balances when fromDate is provided
    const openingCutoff = window.fromDate ? addIsoDays(window.fromDate, -1) : null;
    const sumBefore = (
      items: Array<{ date: string; amount: number }>,
      cutoff: string | null,
    ): number =>
      cutoff ? items.filter((i) => i.date <= cutoff).reduce((s, i) => s + i.amount, 0) : 0;
    const sumUpTo = (items: Array<{ date: string; amount: number }>, cutoff: string): number =>
      items.filter((i) => i.date <= cutoff).reduce((s, i) => s + i.amount, 0);

    const regPayEntries = regPayments
      .filter((p) => p.status === PaymentStatus.CONFIRMED)
      .map((p) => ({ date: p.paymentDate, amount: p.receivedAmountPaise }));
    const fcPayEntries = fcPayments
      .filter((p) => p.status === PaymentStatus.CONFIRMED)
      .map((p) => ({ date: p.paymentDate, amount: p.receivedAmountPaise }));
    const fcDisbEntries = fcDisb.map((d) => ({
      date: d.distributionDate,
      amount: d.distributedAmountPaise,
    }));
    const fcRepayEntries = fcRepays.map((r) => ({
      date: r.repaymentDate,
      amount: r.repaymentAmountPaise,
    }));

    const enrollmentSummary = [
      ...regEnrollments.map((e) => {
        const obls = regObls.filter((o) => o.enrollmentId.equals(e._id));
        const g = regGroupMap.get(e.groupId.toString());
        return {
          enrollmentId: e._id.toString(),
          enrollmentCode: e.enrollmentCode,
          groupType: 'FIXED_CHIT',
          groupName: g?.name ?? null,
          status: e.status,
          paidPaise: obls.reduce((s, o) => s + o.paidAmountPaise, 0),
          outstandingPaise: obls.reduce(
            (s, o) => s + Math.max(0, o.totalDuePaise - o.paidAmountPaise),
            0,
          ),
        };
      }),
      ...fcEnrollments.map((e) => {
        const obls = fcObls.filter((o) => o.enrollmentId.equals(e._id));
        const ags = fcAgreements.filter((a) => a.enrollmentId.equals(e._id));
        const g = fcGroupMap.get(e.groupId.toString());
        const t = fcTermMap.get(e.termId.toString());
        return {
          enrollmentId: e._id.toString(),
          enrollmentCode: e.enrollmentCode,
          groupType: 'FUND_CHIT',
          groupName: g?.groupName ?? null,
          termCode: t?.termCode ?? null,
          status: e.status,
          paidSavingsPaise: obls.reduce((s, o) => s + o.paidAmountPaise, 0),
          outstandingSavingsPaise: obls.reduce((s, o) => s + o.outstandingAmountPaise, 0),
          outstandingFundPrincipalPaise: ags.reduce((s, a) => s + a.outstandingPrincipalPaise, 0),
        };
      }),
    ];

    const periodRegContributions = regPayments.filter((p) => dateInWindow(p.paymentDate));
    const periodRegPayouts = regPayouts.filter((p) => dateInWindow(p.disbursementDate));
    const periodFcSavings = fcPayments.filter((p) => dateInWindow(p.paymentDate));
    const periodFcDistributions = fcDisb.filter((d) => dateInWindow(d.distributionDate));
    const periodFcRepayments = fcRepays.filter((r) => dateInWindow(r.repaymentDate));
    const periodFcInterestPays = fcIntPays.filter((i) => dateInWindow(i.paymentDate));
    const periodFcPenPays = fcPenPays.filter((p) => dateInWindow(p.paymentDate));
    const periodFcSettlePays = fcSettlePays.filter((s) => dateInWindow(s.paymentDate));

    const statement = {
      memberDetails: {
        id: member._id.toString(),
        memberCode: member.memberCode,
        name: member.name,
        phoneNumber: member.phoneNumber,
        status: member.status,
        joinedAt: member.joinedAt,
      },
      reportingPeriod: {
        fromDate: window.fromDate,
        toDate: window.toDate,
        asOfDate: window.asOfDate,
      },
      categoryBalances: {
        regularChitContributionsPaid: {
          openingPaise: sumBefore(regPayEntries, openingCutoff),
          closingPaise: sumUpTo(regPayEntries, window.asOfDate),
        },
        fundChitSavingsPaid: {
          openingPaise: sumBefore(fcPayEntries, openingCutoff),
          closingPaise: sumUpTo(fcPayEntries, window.asOfDate),
        },
        fundPrincipalBalance: {
          openingPaise:
            sumBefore(fcDisbEntries, openingCutoff) - sumBefore(fcRepayEntries, openingCutoff),
          closingPaise:
            sumUpTo(fcDisbEntries, window.asOfDate) - sumUpTo(fcRepayEntries, window.asOfDate),
        },
        currentOutstandingObligations: {
          regularChitContributionsDuePaise: regObls.reduce(
            (s, o) => s + Math.max(0, o.totalDuePaise - o.paidAmountPaise),
            0,
          ),
          fundChitSavingsDuePaise: fcObls.reduce((s, o) => s + o.outstandingAmountPaise, 0),
          fundInterestDuePaise: fcIntDues.reduce((s, d) => s + d.outstandingInterestPaise, 0),
          penaltiesDuePaise: fcPenalties
            .filter((p) => p.status !== PenaltyStatus.WAIVED)
            .reduce((s, p) => s + p.outstandingPenaltyAmountPaise, 0),
        },
      },
      enrollmentSummary,
      regularChitContributions: periodRegContributions.map((p) => ({
        paymentCode: p.paymentCode,
        paymentDate: p.paymentDate,
        amountPaise: p.receivedAmountPaise,
        paymentMethod: p.paymentMethod,
        status: p.status,
      })),
      regularChitPayouts: periodRegPayouts.map((p) => ({
        payoutCode: p.payoutCode,
        disbursementDate: p.disbursementDate,
        amountPaise: p.payoutAmountPaise,
        payoutType: p.payoutType,
        paymentMethod: p.paymentMethod,
      })),
      fundChitSavings: periodFcSavings.map((p) => ({
        paymentCode: p.paymentCode,
        paymentDate: p.paymentDate,
        amountPaise: p.receivedAmountPaise,
        paymentMethod: p.paymentMethod,
        status: p.status,
      })),
      fundDistributions: periodFcDistributions.map((d) => ({
        distributionCode: d.distributionCode,
        distributionDate: d.distributionDate,
        amountPaise: d.distributedAmountPaise,
        paymentMethod: d.paymentMethod,
      })),
      principalRepayments: periodFcRepayments.map((r) => ({
        repaymentCode: r.repaymentCode,
        repaymentDate: r.repaymentDate,
        amountPaise: r.repaymentAmountPaise,
        principalAfterPaise: r.principalAfterPaise,
      })),
      fundInterest: {
        accruals: fcIntDues.map((d) => ({
          interestDueCode: d.interestDueCode,
          cycleNumber: d.interestCycleNumber,
          cycleDate: d.cycleDate,
          roundedInterestPaise: d.roundedInterestPaise,
          paidInterestPaise: d.paidInterestPaise,
          outstandingInterestPaise: d.outstandingInterestPaise,
        })),
        payments: periodFcInterestPays.map((p) => ({
          paymentCode: p.paymentCode,
          paymentDate: p.paymentDate,
          paidAmountPaise: p.paidAmountPaise,
        })),
      },
      penalties: {
        assessments: fcPenalties.map((p) => ({
          penaltyCode: p.penaltyCode,
          assessmentDate: p.assessmentDate,
          assessedPaise: p.assessedPenaltyAmountPaise,
          paidPaise: p.paidPenaltyAmountPaise,
          waivedPaise: p.waivedPenaltyAmountPaise,
          outstandingPaise: p.outstandingPenaltyAmountPaise,
          status: p.status,
        })),
        payments: periodFcPenPays.map((p) => ({
          paymentCode: p.paymentCode,
          paymentDate: p.paymentDate,
          receivedAmountPaise: p.receivedAmountPaise,
        })),
      },
      maturitySettlements: [
        ...regMaturities.map((m) => ({
          type: 'REGULAR_CHIT_MATURITY',
          settlementCode: m.settlementCode,
          grossEntitlementPaise: m.grossEntitlementPaise,
          disbursementStatus: m.disbursementStatus,
        })),
        ...fcSettlements
          .filter((s) => String(s.settlementType) === 'MATURITY')
          .map((s) => ({
            type: 'FUND_CHIT_MATURITY',
            settlementCode: s.settlementCode,
            netMaturityPayablePaise: s.netMaturityPayablePaise,
            paidPaise: s.totalSettlementPaidPaise,
            pendingPaise: s.pendingSettlementPaise,
            status: s.settlementStatus,
          })),
      ],
      earlyExitRefunds: fcEarlyExits.map((e) => ({
        requestCode: e.requestCode,
        requestDate: e.requestDate,
        paidSavingsAtRequestPaise: e.paidSavingsAtRequestPaise,
        approvedEarlyExitInterestPaise: e.approvedEarlyExitInterestPaise,
        earlyExitPenaltyPaise: e.earlyExitPenaltyPaise,
        status: e.status,
        payments: periodFcSettlePays.map((sp) => ({
          paymentCode: sp.paymentCode,
          paymentDate: sp.paymentDate,
          paidAmountPaise: sp.paidAmountPaise,
        })),
      })),
    };

    return this.foundation.envelope({
      reportType: 'MEMBER_CONSOLIDATED_STATEMENT',
      asOfDate: window.asOfDate,
      filters: {
        memberId: member._id.toString(),
        fromDate: window.fromDate,
        toDate: window.toDate,
      },
      summary: statement.categoryBalances,
      data: [statement],
    });
  }

  async getEnrollmentStatement(
    enrollmentId: string,
    actor: AuthenticatedUser,
    query: StatementQueryDto,
  ): Promise<ReportEnvelope> {
    const eid = assertValidObjectId(enrollmentId, 'enrollmentId');
    const window = this.foundation.resolveWindow(query);

    const regEnrollment = await this.regEnrollmentModel.findById(eid).exec();
    if (regEnrollment) {
      await this.foundation.assertMemberOwnership(
        actor,
        regEnrollment.memberId,
        'enrollment statement',
      );
      return this.buildRegularEnrollmentStatement(regEnrollment, window);
    }

    const fcEnrollment = await this.fcEnrollmentModel.findById(eid).exec();
    if (fcEnrollment) {
      await this.foundation.assertMemberOwnership(
        actor,
        fcEnrollment.memberId,
        'enrollment statement',
      );
      return this.buildFundChitEnrollmentStatement(fcEnrollment, window);
    }

    throw new NotFoundException('Enrollment not found.');
  }

  private async buildRegularEnrollmentStatement(
    enrollment: EnrollmentDocument,
    window: ReturnType<ReportingFoundationService['resolveWindow']>,
  ): Promise<ReportEnvelope> {
    const [group, obls, allocs, payouts, maturity] = await Promise.all([
      this.groupModel.findById(enrollment.groupId).exec(),
      this.regOblModel.find({ enrollmentId: enrollment._id }).sort({ monthNumber: 1 }).exec(),
      this.regAllocModel.find({ enrollmentId: enrollment._id }).sort({ createdAt: 1 }).exec(),
      this.regPayoutModel
        .find({ enrollmentId: enrollment._id })
        .sort({ disbursementDate: 1 })
        .exec(),
      this.regMaturityModel.findOne({ enrollmentId: enrollment._id }).exec(),
    ]);

    const paymentIds = Array.from(new Set(allocs.map((a) => a.paymentId.toString()))).map(
      (id) => new Types.ObjectId(id),
    );
    const payments = paymentIds.length
      ? await this.regPayModel
          .find({ _id: { $in: paymentIds } })
          .sort({ paymentDate: 1 })
          .exec()
      : [];

    const chronological = [
      ...payments.map((p) => ({
        date: p.paymentDate,
        eventType: 'COLLECTION_PAYMENT',
        referenceCode: p.paymentCode,
        amountPaise: p.receivedAmountPaise,
        isNonCash: false,
        isReversed: p.status === PaymentStatus.REVERSED,
        reversalReason: p.reversalReason,
      })),
      ...payouts.map((p) => ({
        date: p.disbursementDate,
        eventType: String(p.payoutType) === 'MATURITY' ? 'MATURITY_PAYOUT' : 'REGULAR_PAYOUT',
        referenceCode: p.payoutCode,
        amountPaise: p.payoutAmountPaise,
        isNonCash: false,
        isReversed: false,
        reversalReason: null,
      })),
    ].sort((a, b) => a.date.localeCompare(b.date));

    const statement = {
      enrollmentDetails: {
        id: enrollment._id.toString(),
        enrollmentCode: enrollment.enrollmentCode,
        enrollmentNumber: enrollment.enrollmentNumber,
        status: enrollment.status,
        payoutStatus: enrollment.payoutStatus,
      },
      groupDetails: group
        ? {
            id: group._id.toString(),
            groupCode: group.groupCode,
            name: group.name,
            type: group.type,
            durationMonths: group.durationMonths,
            startMonth: group.startMonth,
          }
        : null,
      scheduledObligations: obls.map((o) => ({
        obligationCode: o.obligationCode,
        monthNumber: o.monthNumber,
        obligationMonth: o.obligationMonth,
        dueDate: o.dueDate,
        baseContributionPaise: o.baseContributionPaise,
        additionalContributionPaise: o.additionalContributionPaise,
        totalDuePaise: o.totalDuePaise,
        paidAmountPaise: o.paidAmountPaise,
        outstandingPaise: Math.max(0, o.totalDuePaise - o.paidAmountPaise),
        paymentStatus: o.paymentStatus,
      })),
      paymentAllocations: allocs.map((a) => ({
        paymentId: a.paymentId.toString(),
        obligationId: a.obligationId.toString(),
        allocatedAmountPaise: a.allocatedAmountPaise,
        isReversed: a.isReversed,
      })),
      payoutDetails: payouts,
      maturityCalculation: maturity,
      chronologicalTransactions: chronological,
    };

    return this.foundation.envelope({
      reportType: 'ENROLLMENT_STATEMENT_REGULAR_CHIT',
      asOfDate: window.asOfDate,
      filters: { enrollmentId: enrollment._id.toString() },
      summary: {
        totalDuePaise: obls.reduce((s, o) => s + o.totalDuePaise, 0),
        totalPaidPaise: obls.reduce((s, o) => s + o.paidAmountPaise, 0),
        totalOutstandingPaise: obls.reduce(
          (s, o) => s + Math.max(0, o.totalDuePaise - o.paidAmountPaise),
          0,
        ),
        payoutDisbursedPaise: payouts.reduce((s, p) => s + p.payoutAmountPaise, 0),
      },
      data: [statement],
    });
  }

  private async buildFundChitEnrollmentStatement(
    enrollment: FundChitEnrollmentDocument,
    window: ReturnType<ReportingFoundationService['resolveWindow']>,
  ): Promise<ReportEnvelope> {
    const [
      group,
      term,
      cycles,
      obls,
      payments,
      allocs,
      agreements,
      disb,
      intDues,
      intPays,
      repays,
      penalties,
      penAdjs,
      penPays,
      calcs,
      settlement,
      settlePays,
    ] = await Promise.all([
      this.fcGroupModel.findById(enrollment.groupId).exec(),
      this.fcTermModel.findById(enrollment.termId).exec(),
      this.fcCycleModel
        .find({ termId: enrollment.termId, isContinuationCycle: false })
        .sort({ cycleNumber: 1 })
        .exec(),
      this.fcOblModel.find({ enrollmentId: enrollment._id }).sort({ cycleNumber: 1 }).exec(),
      this.fcPayModel.find({ enrollmentId: enrollment._id }).sort({ paymentDate: 1 }).exec(),
      this.fcAllocModel.find({ enrollmentId: enrollment._id }).exec(),
      this.fcAgreementModel.find({ enrollmentId: enrollment._id }).exec(),
      this.fcDisbModel.find({ enrollmentId: enrollment._id }).sort({ distributionDate: 1 }).exec(),
      this.fcInterestDueModel
        .find({ enrollmentId: enrollment._id })
        .sort({ interestCycleNumber: 1 })
        .exec(),
      this.fcInterestPayModel
        .find({ enrollmentId: enrollment._id })
        .sort({ paymentDate: 1 })
        .exec(),
      this.fcRepayModel.find({ enrollmentId: enrollment._id }).sort({ repaymentDate: 1 }).exec(),
      this.fcPenaltyModel.find({ enrollmentId: enrollment._id }).sort({ assessmentDate: 1 }).exec(),
      this.fcPenaltyAdjModel.find({ enrollmentId: enrollment._id }).exec(),
      this.fcPenaltyPayModel.find({ enrollmentId: enrollment._id }).sort({ paymentDate: 1 }).exec(),
      this.fcCalcModel.find({ enrollmentId: enrollment._id }).sort({ createdAt: -1 }).exec(),
      this.fcSettlementModel.findOne({ enrollmentId: enrollment._id }).exec(),
      this.fcSettlementPayModel
        .find({ enrollmentId: enrollment._id })
        .sort({ paymentDate: 1 })
        .exec(),
    ]);

    const chronological = [
      ...payments.map((p) => ({
        date: p.paymentDate,
        eventType: 'SAVINGS_PAYMENT',
        referenceCode: p.paymentCode,
        amountPaise: p.receivedAmountPaise,
        isNonCash: false,
        isReversed: p.status === PaymentStatus.REVERSED,
      })),
      ...disb.map((d) => ({
        date: d.distributionDate,
        eventType: 'FUND_DISTRIBUTION',
        referenceCode: d.distributionCode,
        amountPaise: d.distributedAmountPaise,
        isNonCash: false,
        isReversed: false,
      })),
      ...intPays.map((i) => ({
        date: i.paymentDate,
        eventType: 'FUND_INTEREST_PAYMENT',
        referenceCode: i.paymentCode,
        amountPaise: i.paidAmountPaise,
        isNonCash: false,
        isReversed: false,
      })),
      ...repays.map((r) => ({
        date: r.repaymentDate,
        eventType: 'PRINCIPAL_REPAYMENT',
        referenceCode: r.repaymentCode,
        amountPaise: r.repaymentAmountPaise,
        isNonCash: false,
        isReversed: false,
      })),
      ...penPays.map((p) => ({
        date: p.paymentDate,
        eventType: 'PENALTY_PAYMENT',
        referenceCode: p.paymentCode,
        amountPaise: p.receivedAmountPaise,
        isNonCash: false,
        isReversed: false,
      })),
      ...settlePays.map((sp) => ({
        date: sp.paymentDate,
        eventType: 'SETTLEMENT_PAYMENT',
        referenceCode: sp.paymentCode,
        amountPaise: sp.paidAmountPaise,
        isNonCash: false,
        isReversed: false,
      })),
      ...(settlement?.offsetsPosted
        ? settlement.offsetAllocations.map((oa) => ({
            date: settlement.settledAt
              ? settlement.settledAt.toISOString().slice(0, 10)
              : (term?.actualEndDate ?? window.asOfDate),
            eventType: `NON_CASH_MATURITY_OFFSET_${oa.liabilityType}`,
            referenceCode: oa.targetCode,
            amountPaise: oa.offsetAmountPaise,
            isNonCash: true,
            isReversed: false,
          }))
        : []),
    ].sort((a, b) => a.date.localeCompare(b.date));

    const statement = {
      enrollmentDetails: {
        id: enrollment._id.toString(),
        enrollmentCode: enrollment.enrollmentCode,
        enrollmentNumber: enrollment.enrollmentNumber,
        savingsAmountPaise: enrollment.savingsAmountPaise,
        status: enrollment.status,
      },
      groupAndTerm: {
        groupId: group?._id.toString() ?? enrollment.groupId.toString(),
        groupCode: group?.groupCode ?? null,
        groupName: group?.groupName ?? null,
        termId: term?._id.toString() ?? enrollment.termId.toString(),
        termCode: term?.termCode ?? null,
        collectionSchedule: term?.collectionSchedule ?? null,
        durationCycles: term?.durationCycles ?? null,
      },
      collectionSchedule: cycles,
      scheduledObligations: obls,
      paymentAllocations: allocs,
      actualCashTransactions: payments,
      fundDetails: { agreements, distributions: disb, repayments: repays },
      interest: { dues: intDues, payments: intPays },
      penalties,
      adjustments: penAdjs,
      maturityCalculations: calcs,
      settlement,
      settlementPayments: settlePays,
      chronologicalTransactions: chronological,
    };

    return this.foundation.envelope({
      reportType: 'ENROLLMENT_STATEMENT_FUND_CHIT',
      asOfDate: window.asOfDate,
      filters: { enrollmentId: enrollment._id.toString() },
      summary: {
        totalScheduledSavingsPaise: obls.reduce((s, o) => s + o.scheduledAmountPaise, 0),
        totalPaidSavingsPaise: obls.reduce((s, o) => s + o.paidAmountPaise, 0),
        outstandingSavingsPaise: obls.reduce((s, o) => s + o.outstandingAmountPaise, 0),
        outstandingFundPrincipalPaise: agreements.reduce(
          (s, a) => s + a.outstandingPrincipalPaise,
          0,
        ),
        outstandingFundInterestPaise: intDues.reduce((s, d) => s + d.outstandingInterestPaise, 0),
        outstandingPenaltyPaise: penalties
          .filter((p) => p.status !== PenaltyStatus.WAIVED)
          .reduce((s, p) => s + p.outstandingPenaltyAmountPaise, 0),
      },
      data: [statement],
    });
  }

  async getGroupStatement(groupId: string, query: StatementQueryDto): Promise<ReportEnvelope> {
    const gid = assertValidObjectId(groupId, 'groupId');
    const group = await this.groupModel.findById(gid).exec();
    if (!group) {
      throw new NotFoundException('Group not found.');
    }
    return this.buildGroupOrTermStatement({
      group,
      term: null,
      query,
      reportType: 'GROUP_STATEMENT',
    });
  }

  async getTermStatement(termId: string, query: StatementQueryDto): Promise<ReportEnvelope> {
    const tid = assertValidObjectId(termId, 'termId');
    const term = await this.fcTermModel.findById(tid).exec();
    if (!term) {
      throw new NotFoundException('Fund Chit term not found.');
    }
    const group = await this.groupModel.findById(term.groupId).exec();
    if (!group) {
      throw new NotFoundException('Parent group for term not found.');
    }
    return this.buildGroupOrTermStatement({
      group,
      term,
      query,
      reportType: 'TERM_STATEMENT',
    });
  }

  private async buildGroupOrTermStatement(params: {
    group: GroupDocument;
    term: FundChitTermDocument | null;
    query: StatementQueryDto;
    reportType: string;
  }): Promise<ReportEnvelope> {
    const { group, term, query, reportType } = params;
    const window = this.foundation.resolveWindow(query);
    const gid = group._id;
    const tid = term?._id;
    const groupIds = [gid];
    const termIdStr = tid ? tid.toString() : undefined;

    const openingLedger = window.fromDate
      ? await this.foundation.aggregateLedgerAsOf({
          asOfDate: addIsoDays(window.fromDate, -1),
          groupIds,
          termId: termIdStr,
        })
      : null;

    const closingLedger = await this.foundation.aggregateLedgerAsOf({
      asOfDate: window.asOfDate,
      groupIds,
      termId: termIdStr,
    });

    const periodLedger = await this.foundation.aggregateLedgerAsOf({
      fromDate: window.fromDate,
      asOfDate: window.asOfDate,
      groupIds,
      termId: termIdStr,
    });

    const txFilter: Record<string, unknown> = { 'entries.groupId': gid };
    if (tid) txFilter['entries.termId'] = tid;
    if (window.fromDate || window.asOfDate) {
      const range: Record<string, string> = {};
      if (window.fromDate) range.$gte = window.fromDate;
      if (window.asOfDate) range.$lte = window.asOfDate;
      txFilter.effectiveDate = range;
    }

    const [ledgerTxs, fcExpenses] = await Promise.all([
      this.ledgerModel.find(txFilter).sort({ effectiveDate: 1, postedAt: 1 }).exec(),
      tid
        ? this.fcExpenseModel
            .find({ termId: tid, approvalStatus: FundChitExpenseApprovalStatus.POSTED })
            .exec()
        : this.fcExpenseModel
            .find({ groupId: gid, approvalStatus: FundChitExpenseApprovalStatus.POSTED })
            .exec(),
    ]);

    const txCash = (t: LedgerTransactionType): { inflowsPaise: number; outflowsPaise: number } =>
      periodLedger.byTxTypeCash.get(t) ?? { inflowsPaise: 0, outflowsPaise: 0 };

    const statement = {
      group: {
        id: gid.toString(),
        groupCode: group.groupCode,
        name: group.name,
        type: group.type,
        status: group.status,
      },
      term: term
        ? {
            id: term._id.toString(),
            termCode: term.termCode,
            termNumber: term.termNumber,
            collectionSchedule: term.collectionSchedule,
            status: term.status,
          }
        : null,
      openingBalances: {
        cashBalancePaise: openingLedger
          ? openingLedger.cashInflowsPaise - openingLedger.cashOutflowsPaise
          : 0,
      },
      periodActivity: {
        collectionsPaise:
          txCash(LedgerTransactionType.MEMBER_PAYMENT_COLLECTION).inflowsPaise -
          txCash(LedgerTransactionType.MEMBER_PAYMENT_REVERSAL).outflowsPaise +
          txCash(LedgerTransactionType.FUND_CHIT_SAVINGS_COLLECTION).inflowsPaise -
          txCash(LedgerTransactionType.FUND_CHIT_SAVINGS_REVERSAL).outflowsPaise,
        payoutsPaise:
          txCash(LedgerTransactionType.MEMBER_PAYOUT_DISBURSEMENT).outflowsPaise +
          txCash(LedgerTransactionType.MATURITY_PAYOUT_DISBURSEMENT).outflowsPaise,
        fundDistributionsPaise: txCash(LedgerTransactionType.FUND_CHIT_FUND_DISTRIBUTION)
          .outflowsPaise,
        principalRepaymentsPaise: txCash(LedgerTransactionType.FUND_CHIT_PRINCIPAL_REPAYMENT)
          .inflowsPaise,
        interestCollectionsPaise: txCash(LedgerTransactionType.FUND_CHIT_INTEREST_COLLECTION)
          .inflowsPaise,
        penaltiesCollectedPaise: txCash(LedgerTransactionType.FUND_CHIT_PENALTY_COLLECTION)
          .inflowsPaise,
        externalBorrowingReceiptsPaise: txCash(LedgerTransactionType.EXTERNAL_BORROWING_RECEIPT)
          .inflowsPaise,
        externalBorrowingRepaymentsPaise:
          txCash(LedgerTransactionType.BORROWING_PRINCIPAL_REPAYMENT).outflowsPaise +
          txCash(LedgerTransactionType.BORROWING_INTEREST_PAYMENT).outflowsPaise,
        groupExpensesPaise: fcExpenses.reduce((s, e) => s + e.expenseAmountPaise, 0),
        memberBenefitsRecognizedPaise:
          periodLedger.byAccount.get(AccountCode.MEMBER_BENEFIT_EXPENSE)
            ?.netDebitMinusCreditPaise ?? 0,
        maturitySettlementsPaidPaise: txCash(LedgerTransactionType.FUND_CHIT_SETTLEMENT_PAYMENT)
          .outflowsPaise,
        internalTransfersInPaise: txCash(LedgerTransactionType.INTER_GROUP_BORROWING_TRANSFER)
          .inflowsPaise,
        internalTransfersOutPaise: txCash(LedgerTransactionType.INTER_GROUP_BORROWING_TRANSFER)
          .outflowsPaise,
      },
      closingBalances: {
        cashBalancePaise: closingLedger.cashInflowsPaise - closingLedger.cashOutflowsPaise,
        memberFundPrincipalReceivablePaise:
          closingLedger.byAccount.get(AccountCode.MEMBER_FUND_PRINCIPAL_RECEIVABLE)
            ?.netDebitMinusCreditPaise ?? 0,
        externalBorrowingLiabilityPaise:
          closingLedger.byAccount.get(AccountCode.EXTERNAL_BORROWING_LIABILITY)
            ?.netCreditMinusDebitPaise ?? 0,
      },
      transactions: ledgerTxs.map((tx) => ({
        transactionCode: tx.transactionCode,
        effectiveDate: tx.effectiveDate,
        transactionType: tx.transactionType,
        referenceType: tx.referenceType,
        referenceId: tx.referenceId,
        amountPaise: tx.entries.reduce((s, e) => s + e.debitPaise, 0),
      })),
    };

    return this.foundation.envelope({
      reportType,
      asOfDate: window.asOfDate,
      filters: {
        groupId: gid.toString(),
        termId: termIdStr ?? null,
        fromDate: window.fromDate,
        toDate: window.toDate,
      },
      summary: {
        openingCashPaise: statement.openingBalances.cashBalancePaise,
        closingCashPaise: statement.closingBalances.cashBalancePaise,
        transactionCount: statement.transactions.length,
      },
      data: [statement],
    });
  }

  async getFundingSourceStatement(
    fundingSourceId: string,
    query: StatementQueryDto,
  ): Promise<ReportEnvelope> {
    const fsid = assertValidObjectId(fundingSourceId, 'fundingSourceId');
    const source = await this.fundingSourceModel.findById(fsid).exec();
    if (!source) {
      throw new NotFoundException('Funding source not found.');
    }
    const window = this.foundation.resolveWindow(query);

    const borrowings = await this.borrowingModel
      .find({ fundingSourceId: fsid, sourceType: BorrowingSourceType.EXTERNAL })
      .exec();
    const bIds = borrowings.map((b) => b._id);

    const [receipts, repayments, dues, intPayments] = await Promise.all([
      this.borrowingReceiptModel.find({ borrowingId: { $in: bIds } }).exec(),
      this.borrowingRepayModel.find({ borrowingId: { $in: bIds } }).exec(),
      this.borrowingInterestDueModel.find({ borrowingId: { $in: bIds } }).exec(),
      this.borrowingInterestPayModel.find({ borrowingId: { $in: bIds } }).exec(),
    ]);

    const events = [
      ...receipts.map((r) => ({
        date: r.receivedDate,
        eventType: 'BORROWING_RECEIPT',
        referenceCode: r.borrowingReceiptCode,
        principalDeltaPaise: r.receivedAmountPaise,
        interestDeltaPaise: 0,
      })),
      ...repayments.map((r) => ({
        date: r.repaymentDate,
        eventType: 'PRINCIPAL_REPAYMENT',
        referenceCode: r.repaymentCode,
        principalDeltaPaise: -r.repaymentAmountPaise,
        interestDeltaPaise: 0,
      })),
      ...dues.map((d) => ({
        date: d.periodStart,
        eventType: 'INTEREST_ACCRUAL',
        referenceCode: d.interestDueCode,
        principalDeltaPaise: 0,
        interestDeltaPaise: d.interestDuePaise,
      })),
      ...intPayments.map((p) => ({
        date: p.paymentDate,
        eventType: 'INTEREST_PAYMENT',
        referenceCode: p.interestPaymentCode,
        principalDeltaPaise: 0,
        interestDeltaPaise: -p.paidAmountPaise,
      })),
    ].sort((a, b) => a.date.localeCompare(b.date));

    let openingPrincipalPaise = 0;
    let openingInterestPayablePaise = 0;
    let runningPrincipal = 0;
    let runningInterest = 0;
    const chronological: Array<Record<string, unknown>> = [];

    for (const ev of events) {
      if (ev.date > window.asOfDate) continue;
      if (window.fromDate && ev.date < window.fromDate) {
        openingPrincipalPaise += ev.principalDeltaPaise;
        openingInterestPayablePaise += ev.interestDeltaPaise;
        runningPrincipal = openingPrincipalPaise;
        runningInterest = openingInterestPayablePaise;
        continue;
      }
      runningPrincipal += ev.principalDeltaPaise;
      runningInterest += ev.interestDeltaPaise;
      chronological.push({
        date: ev.date,
        eventType: ev.eventType,
        referenceCode: ev.referenceCode,
        principalChangePaise: ev.principalDeltaPaise,
        interestChangePaise: ev.interestDeltaPaise,
        runningPrincipalLiabilityPaise: runningPrincipal,
        runningInterestPayablePaise: runningInterest,
      });
    }

    const closingPrincipalPaise = runningPrincipal;
    const closingInterestPayablePaise = runningInterest;

    return this.foundation.envelope({
      reportType: 'FUNDING_SOURCE_STATEMENT',
      asOfDate: window.asOfDate,
      filters: {
        fundingSourceId: source._id.toString(),
        fromDate: window.fromDate,
        toDate: window.toDate,
      },
      summary: {
        fundingSourceCode: source.fundingSourceCode,
        fundingSourceName: source.name,
        openingPrincipalLiabilityPaise: openingPrincipalPaise,
        openingInterestPayablePaise,
        closingPrincipalLiabilityPaise: closingPrincipalPaise,
        closingInterestPayablePaise,
      },
      data: chronological,
    });
  }
}
