import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { ClientSession, Connection, Model, Types } from 'mongoose';
import {
  Counter,
  CounterDocument,
  generateNextFormattedCode,
} from '@/common/schemas/counter.schema';
import { BusinessClockService } from '@/common/services/business-clock.service';
import { AuthenticatedUser } from '@/common/types/authenticated-user.types';
import { assertSafeNonNegativePaise } from '@/common/utils/money.util';
import { assertValidObjectId } from '@/common/utils/mongo-error.util';
import { runInTransaction } from '@/common/utils/transaction.util';
import { AuditService } from '@/modules/audit/audit.service';
import { AuditAction, AuditEntityType } from '@/modules/audit/enums/audit-action.enum';
import {
  GroupBenefitApprovalDto,
  IndividualBenefitApprovalDto,
  ReviseBenefitApprovalDto,
} from '@/modules/fund-chit/benefit-approvals/dto/benefit-approval.dto';
import {
  FundChitBenefitApproval,
  FundChitBenefitApprovalDocument,
} from '@/modules/fund-chit/benefit-approvals/schemas/fund-chit-benefit-approval.schema';
import {
  BenefitApprovalMethod,
  BenefitApprovalStatus,
  FundChitExpenseApprovalStatus,
  FundChitSettlementStatus,
  PenaltyStatus,
} from '@/modules/fund-chit/common/enums/fund-chit.enum';
import { FundChitCommonService } from '@/modules/fund-chit/common/services/fund-chit-common.service';
import { calculateApprovedBenefit } from '@/modules/fund-chit/common/utils/savings-interest-calculator.util';
import {
  FundChitExpense,
  FundChitExpenseDocument,
} from '@/modules/fund-chit/expenses/schemas/fund-chit-expense.schema';
import {
  FundAgreement,
  FundAgreementDocument,
} from '@/modules/fund-chit/fund-agreements/schemas/fund-agreement.schema';
import {
  FundInterestDue,
  FundInterestDueDocument,
} from '@/modules/fund-chit/fund-interest/schemas/fund-interest-due.schema';
import {
  FundChitPenalty,
  FundChitPenaltyDocument,
} from '@/modules/fund-chit/penalties/schemas/fund-chit-penalty.schema';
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
import {
  AccountCode,
  LedgerReferenceType,
  LedgerTransactionType,
} from '@/modules/ledger/enums/ledger.enum';
import { LedgerService } from '@/modules/ledger/ledger.service';
import {
  FinancialLedger,
  FinancialLedgerDocument,
} from '@/modules/ledger/schemas/financial-ledger.schema';
import { UserRole } from '@/modules/users/enums/user-role.enum';

@Injectable()
export class BenefitApprovalsService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(FundChitBenefitApproval.name)
    private readonly approvalModel: Model<FundChitBenefitApprovalDocument>,
    @InjectModel(FundChitMaturityCalculation.name)
    private readonly calcModel: Model<FundChitMaturityCalculationDocument>,
    @InjectModel(FundChitTerm.name)
    private readonly termModel: Model<FundChitTermDocument>,
    @InjectModel(FundAgreement.name)
    private readonly agreementModel: Model<FundAgreementDocument>,
    @InjectModel(FundInterestDue.name)
    private readonly interestDueModel: Model<FundInterestDueDocument>,
    @InjectModel(FundChitPenalty.name)
    private readonly penaltyModel: Model<FundChitPenaltyDocument>,
    @InjectModel(FundChitExpense.name)
    private readonly expenseModel: Model<FundChitExpenseDocument>,
    @InjectModel(FundChitSettlement.name)
    private readonly settlementModel: Model<FundChitSettlementDocument>,
    @InjectModel(FinancialLedger.name)
    private readonly ledgerModel: Model<FinancialLedgerDocument>,
    @InjectModel(Counter.name) private readonly counterModel: Model<CounterDocument>,
    private readonly commonService: FundChitCommonService,
    private readonly ledgerService: LedgerService,
    private readonly auditService: AuditService,
    private readonly clock: BusinessClockService,
  ) {}

  async getTermFinancialPerformanceReview(
    termId: string,
    session?: ClientSession,
  ): Promise<{
    actualTermCashPaise: number;
    effectiveAvailableCashPaise: number;
    fundInterestIncomePaise: number;
    collectedFundInterestPaise: number;
    accruedUncollectedFundInterestPaise: number;
    penaltyIncomePaise: number;
    outstandingMemberFundPrincipalPaise: number;
    externalBorrowingInterestExpensePaise: number;
    groupExpensesPaise: number;
    existingApprovedBenefitsPaise: number;
    pendingSettlementLiabilitiesPaise: number;
    profitBeforeBenefitsPaise: number;
    availableDistributableProfitPaise: number;
  }> {
    const termObjId = assertValidObjectId(termId, 'term ID');
    const term = await this.termModel
      .findById(termObjId, null, session ? { session } : undefined)
      .exec();
    if (!term) {
      throw new NotFoundException('Fund Chit term not found.');
    }

    const [
      balance,
      agreements,
      interestDues,
      penalties,
      expenses,
      approvals,
      settlements,
      ledgerTxs,
    ] = await Promise.all([
      this.ledgerService.getTermFundBalance(term.groupId.toString(), term._id.toString(), session),
      this.agreementModel
        .find({ termId: term._id }, null, session ? { session } : undefined)
        .exec(),
      this.interestDueModel
        .find({ termId: term._id }, null, session ? { session } : undefined)
        .exec(),
      this.penaltyModel.find({ termId: term._id }, null, session ? { session } : undefined).exec(),
      this.expenseModel
        .find(
          { termId: term._id, approvalStatus: FundChitExpenseApprovalStatus.POSTED },
          null,
          session ? { session } : undefined,
        )
        .exec(),
      this.approvalModel.find({ termId: term._id }, null, session ? { session } : undefined).exec(),
      this.settlementModel
        .find(
          {
            termId: term._id,
            settlementStatus: { $ne: FundChitSettlementStatus.SETTLED },
          },
          null,
          session ? { session } : undefined,
        )
        .exec(),
      this.ledgerModel
        .find({ 'entries.termId': term._id }, null, session ? { session } : undefined)
        .exec(),
    ]);

    const fundInterestIncomePaise = interestDues.reduce((s, d) => s + d.roundedInterestPaise, 0);
    const collectedFundInterestPaise = interestDues.reduce((s, d) => s + d.paidInterestPaise, 0);
    const accruedUncollectedFundInterestPaise = interestDues.reduce(
      (s, d) => s + d.outstandingInterestPaise,
      0,
    );
    const penaltyIncomePaise = penalties
      .filter((p) => p.status !== PenaltyStatus.WAIVED)
      .reduce((s, p) => s + (p.assessedPenaltyAmountPaise - p.waivedPenaltyAmountPaise), 0);

    const outstandingMemberFundPrincipalPaise = agreements.reduce(
      (s, a) => s + a.outstandingPrincipalPaise,
      0,
    );

    let externalBorrowingInterestExpensePaise = 0;
    for (const tx of ledgerTxs) {
      for (const e of tx.entries) {
        if (
          e.termId?.equals(term._id) &&
          (e.accountCode === AccountCode.FINANCING_EXPENSE ||
            e.accountCode === AccountCode.INTER_GROUP_FINANCING_EXPENSE)
        ) {
          externalBorrowingInterestExpensePaise += e.debitPaise - e.creditPaise;
        }
      }
    }

    const groupExpensesPaise = expenses.reduce((s, ex) => s + ex.expenseAmountPaise, 0);
    const existingApprovedBenefitsPaise = approvals.reduce((s, a) => s + a.approvedBenefitPaise, 0);
    const pendingSettlementLiabilitiesPaise = settlements.reduce(
      (s, st) => s + st.pendingSettlementPaise,
      0,
    );

    const profitBeforeBenefitsPaise =
      fundInterestIncomePaise +
      penaltyIncomePaise -
      externalBorrowingInterestExpensePaise -
      groupExpensesPaise;
    const availableDistributableProfitPaise =
      profitBeforeBenefitsPaise - existingApprovedBenefitsPaise;

    return {
      actualTermCashPaise: balance.actualTermCashBalancePaise,
      effectiveAvailableCashPaise: balance.effectiveAvailableFundsPaise,
      fundInterestIncomePaise,
      collectedFundInterestPaise,
      accruedUncollectedFundInterestPaise,
      penaltyIncomePaise,
      outstandingMemberFundPrincipalPaise,
      externalBorrowingInterestExpensePaise,
      groupExpensesPaise,
      existingApprovedBenefitsPaise,
      pendingSettlementLiabilitiesPaise,
      profitBeforeBenefitsPaise,
      availableDistributableProfitPaise,
    };
  }

  async approveIndividual(
    dto: IndividualBenefitApprovalDto,
    actorUserId: string,
  ): Promise<Record<string, unknown>> {
    this.commonService.assertFundChitOperationsEnabled();
    assertSafeNonNegativePaise(dto.approvedBenefitPaise, 'approvedBenefitPaise');
    const calcObjId = assertValidObjectId(dto.maturityCalculationId, 'maturityCalculationId');

    return runInTransaction(this.connection, async (session) => {
      const calc = await this.calcModel.findById(calcObjId, null, { session }).exec();
      if (!calc) {
        throw new NotFoundException('Savings interest calculation snapshot not found.');
      }

      const term = await this.commonService.acquireGroupAndTermLocksInSession(
        calc.groupId.toString(),
        calc.termId.toString(),
        session,
      );

      const existing = await this.approvalModel
        .findOne({ enrollmentId: calc.enrollmentId }, null, { session })
        .exec();
      if (existing) {
        throw new ConflictException(
          `A benefit approval (${existing.approvalCode}) already exists for this enrollment. Use revise endpoint before settlement starts.`,
        );
      }

      const approvedBenefitPaise = calculateApprovedBenefit({
        maximumCalculatedInterestPaise: calc.maximumCalculatedInterestPaise,
        method: BenefitApprovalMethod.INDIVIDUAL,
        approvedAmountPaise: dto.approvedBenefitPaise,
      });

      const performance = await this.getTermFinancialPerformanceReview(
        term._id.toString(),
        session,
      );

      const shortfallPaise = Math.max(
        0,
        approvedBenefitPaise - performance.availableDistributableProfitPaise,
      );
      const exceedsProfit = shortfallPaise > 0;

      if (exceedsProfit) {
        if (!dto.confirmProfitShortfall || !dto.fundingPlan || dto.fundingPlan.trim().length < 3) {
          throw new BadRequestException(
            `Approved benefit (₹${(approvedBenefitPaise / 100).toFixed(2)}) exceeds available distributable profit (₹${(performance.availableDistributableProfitPaise / 100).toFixed(2)}) by ₹${(shortfallPaise / 100).toFixed(2)}. Explicit confirmProfitShortfall=true and fundingPlan are required.`,
          );
        }
      }

      const saved = await this.createApprovalRecordInSession(
        {
          calc,
          method: BenefitApprovalMethod.INDIVIDUAL,
          distributionPercentageBps: null,
          approvedBenefitPaise,
          exceedsProfit,
          shortfallPaise,
          fundingPlan: dto.fundingPlan ? dto.fundingPlan.trim() : null,
          reason: dto.reason.trim(),
          actorUserId,
          idempotencyKeySuffix: `IND:${calc._id.toString()}`,
        },
        session,
      );

      return {
        approval: this.toSafeApproval(saved),
        performanceReview: performance,
      };
    });
  }

  async previewGroupApproval(dto: GroupBenefitApprovalDto): Promise<Record<string, unknown>> {
    const termObjId = assertValidObjectId(dto.termId, 'termId');
    const performance = await this.getTermFinancialPerformanceReview(termObjId.toString());

    const calcs = await this.calcModel.find({ termId: termObjId }).sort({ createdAt: -1 }).exec();
    const latestByEnrollment = new Map<string, FundChitMaturityCalculationDocument>();
    for (const c of calcs) {
      const eid = c.enrollmentId.toString();
      if (!latestByEnrollment.has(eid)) {
        latestByEnrollment.set(eid, c);
      }
    }

    const rows = Array.from(latestByEnrollment.values()).map((c) => {
      const approved = calculateApprovedBenefit({
        maximumCalculatedInterestPaise: c.maximumCalculatedInterestPaise,
        method: BenefitApprovalMethod.GROUP_PERCENTAGE,
        distributionPercentageBps: dto.distributionPercentageBps,
      });
      return {
        enrollmentId: c.enrollmentId.toString(),
        calculationId: c._id.toString(),
        maximumCalculatedInterestPaise: c.maximumCalculatedInterestPaise,
        proposedApprovedBenefitPaise: approved,
      };
    });

    const totalProposedPaise = rows.reduce((s, r) => s + r.proposedApprovedBenefitPaise, 0);
    const shortfallPaise = Math.max(
      0,
      totalProposedPaise - performance.availableDistributableProfitPaise,
    );

    return {
      termId: termObjId.toString(),
      distributionPercentageBps: dto.distributionPercentageBps,
      enrollmentCount: rows.length,
      totalProposedBenefitPaise: totalProposedPaise,
      exceedsDistributableProfit: shortfallPaise > 0,
      profitShortfallPaise: shortfallPaise,
      performanceReview: performance,
      enrollments: rows,
    };
  }

  async approveGroupPercentage(
    dto: GroupBenefitApprovalDto,
    actorUserId: string,
  ): Promise<Record<string, unknown>> {
    this.commonService.assertFundChitOperationsEnabled();
    const termObjId = assertValidObjectId(dto.termId, 'termId');

    return runInTransaction(this.connection, async (session) => {
      const term = await this.termModel.findById(termObjId, null, { session }).exec();
      if (!term) {
        throw new NotFoundException('Fund Chit term not found.');
      }

      await this.commonService.acquireGroupAndTermLocksInSession(
        term.groupId.toString(),
        term._id.toString(),
        session,
      );

      const calcs = await this.calcModel
        .find({ termId: term._id }, null, { session })
        .sort({ createdAt: -1 })
        .exec();
      const latestByEnrollment = new Map<string, FundChitMaturityCalculationDocument>();
      for (const c of calcs) {
        const eid = c.enrollmentId.toString();
        if (!latestByEnrollment.has(eid)) {
          latestByEnrollment.set(eid, c);
        }
      }

      const existingApprovals = await this.approvalModel
        .find({ termId: term._id }, null, { session })
        .exec();
      const existingEnrollmentSet = new Set(
        existingApprovals.map((a) => a.enrollmentId.toString()),
      );

      const candidates = Array.from(latestByEnrollment.values()).filter(
        (c) => !existingEnrollmentSet.has(c.enrollmentId.toString()),
      );

      if (candidates.length === 0) {
        throw new BadRequestException(
          'No unapproved savings interest calculations found in this term.',
        );
      }

      const performance = await this.getTermFinancialPerformanceReview(
        term._id.toString(),
        session,
      );

      const planned = candidates.map((calc) => ({
        calc,
        approvedBenefitPaise: calculateApprovedBenefit({
          maximumCalculatedInterestPaise: calc.maximumCalculatedInterestPaise,
          method: BenefitApprovalMethod.GROUP_PERCENTAGE,
          distributionPercentageBps: dto.distributionPercentageBps,
        }),
      }));

      const totalNewPaise = planned.reduce((s, p) => s + p.approvedBenefitPaise, 0);
      const shortfallPaise = Math.max(
        0,
        totalNewPaise - performance.availableDistributableProfitPaise,
      );
      const exceedsProfit = shortfallPaise > 0;

      if (exceedsProfit) {
        if (!dto.confirmProfitShortfall || !dto.fundingPlan || dto.fundingPlan.trim().length < 3) {
          throw new BadRequestException(
            `Total group benefits (₹${(totalNewPaise / 100).toFixed(2)}) exceed distributable profit (₹${(performance.availableDistributableProfitPaise / 100).toFixed(2)}). Explicit confirmProfitShortfall=true and fundingPlan are required.`,
          );
        }
      }

      const createdList = [];
      for (const item of planned) {
        const created = await this.createApprovalRecordInSession(
          {
            calc: item.calc,
            method: BenefitApprovalMethod.GROUP_PERCENTAGE,
            distributionPercentageBps: dto.distributionPercentageBps,
            approvedBenefitPaise: item.approvedBenefitPaise,
            exceedsProfit,
            shortfallPaise,
            fundingPlan: dto.fundingPlan ? dto.fundingPlan.trim() : null,
            reason: dto.reason.trim(),
            actorUserId,
            idempotencyKeySuffix: `GRP:${item.calc._id.toString()}`,
          },
          session,
        );
        createdList.push(this.toSafeApproval(created));
      }

      return {
        termId: term._id.toString(),
        distributionPercentageBps: dto.distributionPercentageBps,
        approvedCount: createdList.length,
        totalApprovedPaise: totalNewPaise,
        exceedsDistributableProfit: exceedsProfit,
        profitShortfallPaise: shortfallPaise,
        approvals: createdList,
      };
    });
  }

  async revise(
    approvalId: string,
    dto: ReviseBenefitApprovalDto,
    actorUserId: string,
  ): Promise<Record<string, unknown>> {
    this.commonService.assertFundChitOperationsEnabled();
    assertSafeNonNegativePaise(dto.approvedBenefitPaise, 'approvedBenefitPaise');
    const objId = assertValidObjectId(approvalId, 'benefit approval ID');

    return runInTransaction(this.connection, async (session) => {
      const approval = await this.approvalModel.findById(objId, null, { session }).exec();
      if (!approval) {
        throw new NotFoundException('Benefit approval not found.');
      }

      await this.commonService.acquireGroupAndTermLocksInSession(
        approval.groupId.toString(),
        approval.termId.toString(),
        session,
      );

      const settlement = await this.settlementModel
        .findOne({ enrollmentId: approval.enrollmentId }, null, { session })
        .exec();
      if (settlement && settlement.settlementStartedAt !== null) {
        throw new ConflictException(
          'Cannot revise approved benefit after settlement has started. Use audited correction workflow instead.',
        );
      }

      const newAmount = calculateApprovedBenefit({
        maximumCalculatedInterestPaise: approval.maximumCalculatedInterestPaise,
        method: BenefitApprovalMethod.INDIVIDUAL,
        approvedAmountPaise: dto.approvedBenefitPaise,
      });

      const delta = newAmount - approval.approvedBenefitPaise;
      const performance = await this.getTermFinancialPerformanceReview(
        approval.termId.toString(),
        session,
      );
      const shortfallPaise = Math.max(0, delta - performance.availableDistributableProfitPaise);

      if (shortfallPaise > 0) {
        if (!dto.confirmProfitShortfall || !dto.fundingPlan || dto.fundingPlan.trim().length < 3) {
          throw new BadRequestException(
            `Revised benefit increase exceeds distributable profit by ₹${(shortfallPaise / 100).toFixed(2)}. Explicit confirmProfitShortfall=true and fundingPlan are required.`,
          );
        }
      }

      if (delta !== 0) {
        const absDelta = Math.abs(delta);
        const revTime = Date.now();
        await this.ledgerService.postTransaction(
          {
            transactionType: LedgerTransactionType.FUND_CHIT_BENEFIT_RECOGNITION,
            effectiveDate: this.clock.getTodayIstIsoDate(),
            referenceType: LedgerReferenceType.FUND_CHIT_BENEFIT_APPROVAL,
            referenceId: approval._id.toString(),
            idempotencyKey: `FC_BEN_REV:${approval._id.toString()}:${revTime}`,
            termId: approval.termId.toString(),
            actorUserId,
            entries:
              delta > 0
                ? [
                    {
                      groupId: approval.groupId.toString(),
                      termId: approval.termId.toString(),
                      accountCode: AccountCode.MEMBER_BENEFIT_EXPENSE,
                      debitPaise: absDelta,
                      creditPaise: 0,
                    },
                    {
                      groupId: approval.groupId.toString(),
                      termId: approval.termId.toString(),
                      accountCode: AccountCode.APPROVED_SAVINGS_BENEFIT_LIABILITY,
                      debitPaise: 0,
                      creditPaise: absDelta,
                    },
                  ]
                : [
                    {
                      groupId: approval.groupId.toString(),
                      termId: approval.termId.toString(),
                      accountCode: AccountCode.APPROVED_SAVINGS_BENEFIT_LIABILITY,
                      debitPaise: absDelta,
                      creditPaise: 0,
                    },
                    {
                      groupId: approval.groupId.toString(),
                      termId: approval.termId.toString(),
                      accountCode: AccountCode.MEMBER_BENEFIT_EXPENSE,
                      debitPaise: 0,
                      creditPaise: absDelta,
                    },
                  ],
          },
          session,
        );
      }

      const prevAmount = approval.approvedBenefitPaise;
      approval.approvedBenefitPaise = newAmount;
      approval.status = BenefitApprovalStatus.REVISED;
      approval.revisedBy = new Types.ObjectId(actorUserId);
      approval.revisedAt = this.clock.getNow();
      approval.revisionReason = dto.reason.trim();
      const saved = await approval.save({ session });

      await this.auditService.record(
        {
          action: AuditAction.MEMBER_BENEFIT_REVISED,
          entityType: AuditEntityType.FUND_CHIT_BENEFIT_APPROVAL,
          entityId: saved._id.toString(),
          actorUserId,
          actorRole: UserRole.ADMIN,
          groupId: saved.groupId.toString(),
          termId: saved.termId.toString(),
          enrollmentId: saved.enrollmentId.toString(),
          reason: dto.reason.trim(),
          beforeState: { approvedBenefitPaise: prevAmount },
          afterState: { approvedBenefitPaise: newAmount },
        },
        session,
      );

      return this.toSafeApproval(saved);
    });
  }

  async findById(approvalId: string, actor: AuthenticatedUser): Promise<Record<string, unknown>> {
    const objId = assertValidObjectId(approvalId, 'benefit approval ID');
    const doc = await this.approvalModel.findById(objId).exec();
    if (!doc) {
      throw new NotFoundException('Benefit approval not found.');
    }
    await this.commonService.assertMemberOwnership(actor, doc.memberId, 'benefit approvals');
    return this.toSafeApproval(doc);
  }

  private async createApprovalRecordInSession(
    params: {
      calc: FundChitMaturityCalculationDocument;
      method: BenefitApprovalMethod;
      distributionPercentageBps: number | null;
      approvedBenefitPaise: number;
      exceedsProfit: boolean;
      shortfallPaise: number;
      fundingPlan: string | null;
      reason: string;
      actorUserId: string;
      idempotencyKeySuffix: string;
    },
    session: ClientSession,
  ): Promise<FundChitBenefitApprovalDocument> {
    const approvalObjId = new Types.ObjectId();
    const approvalCode = await generateNextFormattedCode(
      this.counterModel,
      'FUND_CHIT_BENEFIT_APPROVAL',
      'FBA',
      session,
    );

    let ledgerTxId = new Types.ObjectId();
    if (params.approvedBenefitPaise > 0) {
      const ledgerTx = await this.ledgerService.postTransaction(
        {
          transactionType: LedgerTransactionType.FUND_CHIT_BENEFIT_RECOGNITION,
          effectiveDate: this.clock.getTodayIstIsoDate(),
          referenceType: LedgerReferenceType.FUND_CHIT_BENEFIT_APPROVAL,
          referenceId: approvalObjId.toString(),
          idempotencyKey: `FC_BEN_APP:${params.idempotencyKeySuffix}`,
          termId: params.calc.termId.toString(),
          actorUserId: params.actorUserId,
          entries: [
            {
              groupId: params.calc.groupId.toString(),
              termId: params.calc.termId.toString(),
              accountCode: AccountCode.MEMBER_BENEFIT_EXPENSE,
              debitPaise: params.approvedBenefitPaise,
              creditPaise: 0,
            },
            {
              groupId: params.calc.groupId.toString(),
              termId: params.calc.termId.toString(),
              accountCode: AccountCode.APPROVED_SAVINGS_BENEFIT_LIABILITY,
              debitPaise: 0,
              creditPaise: params.approvedBenefitPaise,
            },
          ],
        },
        session,
      );
      ledgerTxId = new Types.ObjectId(ledgerTx.id);
    }

    const [created] = await this.approvalModel.create(
      [
        {
          _id: approvalObjId,
          approvalCode,
          groupId: params.calc.groupId,
          termId: params.calc.termId,
          enrollmentId: params.calc.enrollmentId,
          memberId: params.calc.memberId,
          maturityCalculationId: params.calc._id,
          approvalMethod: params.method,
          distributionPercentageBps: params.distributionPercentageBps,
          maximumCalculatedInterestPaise: params.calc.maximumCalculatedInterestPaise,
          approvedBenefitPaise: params.approvedBenefitPaise,
          exceedsDistributableProfit: params.exceedsProfit,
          profitShortfallPaise: params.shortfallPaise,
          fundingPlan: params.fundingPlan,
          reason: params.reason,
          status: BenefitApprovalStatus.APPROVED,
          ledgerTransactionId: ledgerTxId,
          approvedBy: new Types.ObjectId(params.actorUserId),
          approvedAt: this.clock.getNow(),
        },
      ],
      { session },
    );

    if (!created) {
      throw new Error('Failed to create benefit approval.');
    }

    await this.auditService.record(
      {
        action: params.exceedsProfit
          ? AuditAction.PROFIT_SHORTFALL_APPROVED
          : AuditAction.MEMBER_BENEFIT_APPROVED,
        entityType: AuditEntityType.FUND_CHIT_BENEFIT_APPROVAL,
        entityId: created._id.toString(),
        actorUserId: params.actorUserId,
        actorRole: UserRole.ADMIN,
        groupId: params.calc.groupId.toString(),
        termId: params.calc.termId.toString(),
        enrollmentId: params.calc.enrollmentId.toString(),
        reason: params.reason,
        afterState: {
          approvalCode,
          approvalMethod: params.method,
          approvedBenefitPaise: params.approvedBenefitPaise,
          maximumCalculatedInterestPaise: params.calc.maximumCalculatedInterestPaise,
          exceedsDistributableProfit: params.exceedsProfit,
          profitShortfallPaise: params.shortfallPaise,
          fundingPlan: params.fundingPlan,
        },
      },
      session,
    );

    return created;
  }

  toSafeApproval(doc: FundChitBenefitApprovalDocument): Record<string, unknown> {
    return {
      id: doc._id.toString(),
      approvalCode: doc.approvalCode,
      groupId: doc.groupId.toString(),
      termId: doc.termId.toString(),
      enrollmentId: doc.enrollmentId.toString(),
      memberId: doc.memberId.toString(),
      maturityCalculationId: doc.maturityCalculationId.toString(),
      approvalMethod: doc.approvalMethod,
      distributionPercentageBps: doc.distributionPercentageBps ?? null,
      maximumCalculatedInterestPaise: doc.maximumCalculatedInterestPaise,
      approvedBenefitPaise: doc.approvedBenefitPaise,
      exceedsDistributableProfit: doc.exceedsDistributableProfit,
      profitShortfallPaise: doc.profitShortfallPaise,
      fundingPlan: doc.fundingPlan ?? null,
      reason: doc.reason,
      status: doc.status,
      approvedBy: doc.approvedBy.toString(),
      approvedAt: doc.approvedAt,
      revisedAt: doc.revisedAt ?? null,
      revisionReason: doc.revisionReason ?? null,
    };
  }
}
