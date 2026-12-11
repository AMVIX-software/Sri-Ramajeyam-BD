import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { ClientSession, Connection, FilterQuery, Model, Types } from 'mongoose';
import { PaginatedResult } from '@/common/interceptors/response.interceptor';
import {
  Counter,
  CounterDocument,
  generateNextFormattedCode,
  generateNextTermEnrollmentNumber,
} from '@/common/schemas/counter.schema';
import { BusinessClockService } from '@/common/services/business-clock.service';
import { AuthenticatedUser } from '@/common/types/authenticated-user.types';
import { assertSafePositivePaise } from '@/common/utils/money.util';
import {
  assertValidObjectId,
  escapeRegex,
  isMongoDuplicateKeyError,
} from '@/common/utils/mongo-error.util';
import { buildPaginationMeta, normalizePagination } from '@/common/utils/pagination.util';
import { runInTransaction } from '@/common/utils/transaction.util';
import { AuditService } from '@/modules/audit/audit.service';
import { AuditAction, AuditEntityType } from '@/modules/audit/enums/audit-action.enum';
import {
  FundChitCycle,
  FundChitCycleDocument,
} from '@/modules/fund-chit/calendar/schemas/fund-chit-cycle.schema';
import {
  FundChitPayment,
  FundChitPaymentDocument,
} from '@/modules/fund-chit/collections/schemas/fund-chit-payment.schema';
import {
  FundChitEnrollmentStatus,
  FundChitGroupStatus,
  FundChitTermStatus,
  LateReviewStatus,
  PenaltyStatus,
  SavingsObligationPaymentStatus,
} from '@/modules/fund-chit/common/enums/fund-chit.enum';
import { FundChitCommonService } from '@/modules/fund-chit/common/services/fund-chit-common.service';
import { calculateEffectivePaymentDeadline } from '@/modules/fund-chit/common/utils/payment-window.util';
import {
  CreateFundChitEnrollmentDto,
  FundChitEnrollmentQueryDto,
} from '@/modules/fund-chit/enrollments/dto/fund-chit-enrollment.dto';
import {
  FundChitEnrollment,
  FundChitEnrollmentDocument,
} from '@/modules/fund-chit/enrollments/schemas/fund-chit-enrollment.schema';
import {
  FundAgreement,
  FundAgreementDocument,
} from '@/modules/fund-chit/fund-agreements/schemas/fund-agreement.schema';
import {
  FundInterestDue,
  FundInterestDueDocument,
} from '@/modules/fund-chit/fund-interest/schemas/fund-interest-due.schema';
import {
  FundChitGroup,
  FundChitGroupDocument,
} from '@/modules/fund-chit/groups/schemas/fund-chit-group.schema';
import {
  FundChitObligation,
  FundChitObligationDocument,
} from '@/modules/fund-chit/obligations/schemas/fund-chit-obligation.schema';
import {
  FundChitPenalty,
  FundChitPenaltyDocument,
} from '@/modules/fund-chit/penalties/schemas/fund-chit-penalty.schema';
import {
  FundPrincipalRepayment,
  FundPrincipalRepaymentDocument,
} from '@/modules/fund-chit/principal-repayments/schemas/fund-principal-repayment.schema';
import {
  FundChitSettlement,
  FundChitSettlementDocument,
} from '@/modules/fund-chit/settlements/schemas/fund-chit-settlement.schema';
import {
  FundChitTerm,
  FundChitTermDocument,
} from '@/modules/fund-chit/terms/schemas/fund-chit-term.schema';
import { MemberStatus } from '@/modules/members/enums/member-status.enum';
import { Member, MemberDocument } from '@/modules/members/schemas/member.schema';
import { UserRole } from '@/modules/users/enums/user-role.enum';

export interface SafeFundChitEnrollment {
  id: string;
  enrollmentCode: string;
  memberId: string;
  groupId: string;
  termId: string;
  enrollmentNumber: number;
  savingsAmountPaise: number;
  enrolledAt: Date;
  joiningCycleNumber: number;
  effectiveFromCycleNumber: number;
  savingsInterestRateBps: number;
  totalScheduledSavingsPaise: number;
  status: FundChitEnrollmentStatus;
  lateJoiningReviewStatus: LateReviewStatus;
  maturitySettlementId: string | null;
  earlyExitSettlementId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

@Injectable()
export class FundChitEnrollmentsService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(FundChitEnrollment.name)
    private readonly enrollmentModel: Model<FundChitEnrollmentDocument>,
    @InjectModel(FundChitGroup.name)
    private readonly fcGroupModel: Model<FundChitGroupDocument>,
    @InjectModel(FundChitTerm.name)
    private readonly termModel: Model<FundChitTermDocument>,
    @InjectModel(FundChitCycle.name)
    private readonly cycleModel: Model<FundChitCycleDocument>,
    @InjectModel(FundChitObligation.name)
    private readonly obligationModel: Model<FundChitObligationDocument>,
    @InjectModel(FundChitPayment.name)
    private readonly paymentModel: Model<FundChitPaymentDocument>,
    @InjectModel(FundChitPenalty.name)
    private readonly penaltyModel: Model<FundChitPenaltyDocument>,
    @InjectModel(FundAgreement.name)
    private readonly agreementModel: Model<FundAgreementDocument>,
    @InjectModel(FundInterestDue.name)
    private readonly interestDueModel: Model<FundInterestDueDocument>,
    @InjectModel(FundPrincipalRepayment.name)
    private readonly repaymentModel: Model<FundPrincipalRepaymentDocument>,
    @InjectModel(FundChitSettlement.name)
    private readonly settlementModel: Model<FundChitSettlementDocument>,
    @InjectModel(Member.name) private readonly memberModel: Model<MemberDocument>,
    @InjectModel(Counter.name) private readonly counterModel: Model<CounterDocument>,
    private readonly commonService: FundChitCommonService,
    private readonly auditService: AuditService,
    private readonly clock: BusinessClockService,
  ) {}

  async create(
    dto: CreateFundChitEnrollmentDto,
    actorUserId: string,
  ): Promise<SafeFundChitEnrollment> {
    this.commonService.assertFundChitOperationsEnabled();
    assertSafePositivePaise(dto.savingsAmountPaise, 'savingsAmountPaise');

    const memberObjectId = assertValidObjectId(dto.memberId, 'member ID');
    const termObjectId = assertValidObjectId(dto.termId, 'term ID');
    const joiningCycleNumber = dto.joiningCycleNumber ?? 1;

    return runInTransaction(this.connection, async (session) => {
      const [member, term] = await Promise.all([
        this.memberModel.findById(memberObjectId, null, { session }).exec(),
        this.termModel.findById(termObjectId, null, { session }).exec(),
      ]);

      if (!member) {
        throw new NotFoundException('Member not found.');
      }
      if (member.status !== MemberStatus.ACTIVE) {
        throw new BadRequestException('Cannot enroll an inactive member.');
      }
      if (!term) {
        throw new NotFoundException('Fund Chit term not found.');
      }

      const group = await this.fcGroupModel.findById(term.groupId, null, { session }).exec();
      if (!group || group.status !== FundChitGroupStatus.ACTIVE) {
        throw new BadRequestException('Fund Chit group must be ACTIVE to create enrollments.');
      }

      if (term.status !== FundChitTermStatus.DRAFT && term.status !== FundChitTermStatus.ACTIVE) {
        throw new BadRequestException(
          `Enrollments are permitted only in DRAFT or ACTIVE terms (current status: ${term.status}).`,
        );
      }

      if (joiningCycleNumber < 1 || joiningCycleNumber > term.durationCycles) {
        throw new BadRequestException(
          `joiningCycleNumber (${joiningCycleNumber}) must be between 1 and ${term.durationCycles}.`,
        );
      }
      if (term.status === FundChitTermStatus.DRAFT && joiningCycleNumber !== 1) {
        throw new BadRequestException(
          'Enrollments in a DRAFT term must have joiningCycleNumber = 1.',
        );
      }

      await this.commonService.acquireGroupAndTermLocksInSession(
        group._id.toString(),
        term._id.toString(),
        session,
      );

      // Enforce individual member renewal rule when renewing from previous term
      if (dto.renewFromEnrollmentId) {
        const prevEnrollObjId = assertValidObjectId(
          dto.renewFromEnrollmentId,
          'renewFromEnrollmentId',
        );
        const prevEnrollment = await this.enrollmentModel
          .findById(prevEnrollObjId, null, { session })
          .exec();
        if (!prevEnrollment || !prevEnrollment.memberId.equals(member._id)) {
          throw new BadRequestException('Invalid renewFromEnrollmentId for this member.');
        }
        if (
          prevEnrollment.status !== FundChitEnrollmentStatus.SETTLED &&
          prevEnrollment.status !== FundChitEnrollmentStatus.EARLY_EXITED
        ) {
          throw new ConflictException(
            `Individual member renewal requires previous enrollment (${prevEnrollment.enrollmentCode}) settlement completion (current status: ${prevEnrollment.status}).`,
          );
        }
      } else if (term.previousTermId) {
        // Check if member has any unsettled enrollment in the immediately previous term
        const unsettledPrev = await this.enrollmentModel
          .findOne(
            {
              termId: term.previousTermId,
              memberId: member._id,
              status: {
                $in: [
                  FundChitEnrollmentStatus.ACTIVE,
                  FundChitEnrollmentStatus.MATURED,
                  FundChitEnrollmentStatus.SETTLEMENT_PENDING,
                  FundChitEnrollmentStatus.EARLY_EXIT_PENDING,
                ],
              },
            },
            null,
            { session },
          )
          .exec();
        if (unsettledPrev) {
          throw new ConflictException(
            `Member ${member.memberCode} has an unsettled enrollment (${unsettledPrev.enrollmentCode}) in the previous term. Complete previous enrollment settlement before renewing member into the new term.`,
          );
        }
      }

      const [enrollmentCode, enrollmentNumber] = await Promise.all([
        generateNextFormattedCode(this.counterModel, 'FUND_CHIT_ENROLLMENT', 'FCE', session),
        generateNextTermEnrollmentNumber(this.counterModel, term._id.toString(), session),
      ]);

      const totalScheduledSavingsPaise = dto.savingsAmountPaise * term.durationCycles;
      const isLateJoining = joiningCycleNumber > 1;
      const lateJoiningReviewStatus = isLateJoining
        ? LateReviewStatus.REVIEW_REQUIRED
        : LateReviewStatus.NOT_REQUIRED;

      try {
        const [created] = await this.enrollmentModel.create(
          [
            {
              enrollmentCode,
              memberId: member._id,
              groupId: group._id,
              termId: term._id,
              enrollmentNumber,
              savingsAmountPaise: dto.savingsAmountPaise,
              enrolledAt: this.clock.getNow(),
              joiningCycleNumber,
              effectiveFromCycleNumber: joiningCycleNumber,
              savingsInterestRateBps: term.savingsInterestRateBps,
              totalScheduledSavingsPaise,
              status: FundChitEnrollmentStatus.ACTIVE,
              lateJoiningReviewStatus,
              createdBy: new Types.ObjectId(actorUserId),
              updatedBy: new Types.ObjectId(actorUserId),
            },
          ],
          { session },
        );

        if (!created) {
          throw new Error('Failed to create Fund Chit enrollment.');
        }

        // Generate obligations for cycles 1..joiningCycleNumber if term is ACTIVE
        if (term.status === FundChitTermStatus.ACTIVE) {
          const cycles = await this.cycleModel
            .find(
              {
                termId: term._id,
                isContinuationCycle: false,
                cycleNumber: { $lte: joiningCycleNumber },
              },
              null,
              { session },
            )
            .sort({ cycleNumber: 1 })
            .exec();

          for (const cycle of cycles) {
            await this.createObligationForCycleInSession(
              term,
              created,
              cycle,
              cycle.cycleNumber < joiningCycleNumber,
              session,
            );
          }
        }

        await this.auditService.record(
          {
            action: AuditAction.FUND_CHIT_ENROLLMENT_CREATED,
            entityType: AuditEntityType.FUND_CHIT_ENROLLMENT,
            entityId: created._id.toString(),
            actorUserId,
            actorRole: UserRole.ADMIN,
            groupId: group._id.toString(),
            termId: term._id.toString(),
            enrollmentId: created._id.toString(),
            afterState: {
              enrollmentCode,
              enrollmentNumber,
              memberId: member._id.toString(),
              savingsAmountPaise: created.savingsAmountPaise,
              joiningCycleNumber,
              lateJoiningReviewStatus,
            },
          },
          session,
        );

        return this.toSafeEnrollment(created);
      } catch (error: unknown) {
        if (isMongoDuplicateKeyError(error)) {
          throw new ConflictException('Concurrent enrollment collision. Please retry.');
        }
        throw error;
      }
    });
  }

  async findAll(
    query: FundChitEnrollmentQueryDto,
  ): Promise<PaginatedResult<SafeFundChitEnrollment>> {
    const { page, limit, skip } = normalizePagination(query.page, query.limit);
    const filter: FilterQuery<FundChitEnrollmentDocument> = {};

    if (query.groupId) {
      filter.groupId = assertValidObjectId(query.groupId, 'group ID');
    }
    if (query.termId) {
      filter.termId = assertValidObjectId(query.termId, 'term ID');
    }
    if (query.memberId) {
      filter.memberId = assertValidObjectId(query.memberId, 'member ID');
    }
    if (query.status) {
      filter.status = query.status;
    }
    if (query.search && query.search.trim().length > 0) {
      filter.enrollmentCode = new RegExp(escapeRegex(query.search.trim()), 'i');
    }

    const [docs, total] = await Promise.all([
      this.enrollmentModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).exec(),
      this.enrollmentModel.countDocuments(filter).exec(),
    ]);

    return {
      items: docs.map((d) => this.toSafeEnrollment(d)),
      meta: buildPaginationMeta(page, limit, total),
      message: 'Fund Chit enrollments retrieved successfully',
    };
  }

  async findMine(
    userId: string,
    query: FundChitEnrollmentQueryDto,
  ): Promise<PaginatedResult<SafeFundChitEnrollment>> {
    const member = await this.commonService.resolveMemberForActorOrThrow(userId);
    return this.findAll({ ...query, memberId: member._id.toString() });
  }

  async findById(enrollmentId: string, actor: AuthenticatedUser): Promise<SafeFundChitEnrollment> {
    const objectId = assertValidObjectId(enrollmentId, 'enrollment ID');
    const doc = await this.enrollmentModel.findById(objectId).exec();
    if (!doc) {
      throw new NotFoundException('Fund Chit enrollment not found.');
    }
    await this.commonService.assertMemberOwnership(actor, doc.memberId, 'enrollments');
    return this.toSafeEnrollment(doc);
  }

  async getObligations(
    enrollmentId: string,
    actor: AuthenticatedUser,
  ): Promise<Array<Record<string, unknown>>> {
    const objectId = assertValidObjectId(enrollmentId, 'enrollment ID');
    const enrollment = await this.enrollmentModel.findById(objectId).exec();
    if (!enrollment) {
      throw new NotFoundException('Fund Chit enrollment not found.');
    }
    await this.commonService.assertMemberOwnership(actor, enrollment.memberId, 'obligations');

    const todayIst = this.clock.getTodayIstIsoDate();
    const docs = await this.obligationModel
      .find({ enrollmentId: objectId })
      .sort({ cycleNumber: 1 })
      .exec();

    return docs.map((o) => ({
      id: o._id.toString(),
      obligationCode: o.obligationCode,
      cycleNumber: o.cycleNumber,
      collectionDate: o.collectionDate,
      normalDueDate: o.normalDueDate,
      noPaymentExtendedDueDate: o.noPaymentExtendedDueDate,
      firstPartialPaymentDate: o.firstPartialPaymentDate,
      partialPaymentExtendedDueDate: o.partialPaymentExtendedDueDate,
      effectivePaymentDeadline: o.effectivePaymentDeadline,
      penaltyStartDate: o.penaltyStartDate,
      scheduledAmountPaise: o.scheduledAmountPaise,
      paidAmountPaise: o.paidAmountPaise,
      settlementAdjustmentPaise: o.settlementAdjustmentPaise,
      outstandingAmountPaise: o.outstandingAmountPaise,
      paymentStatus: o.paymentStatus,
      isOverdue:
        o.outstandingAmountPaise > 0 &&
        o.paymentStatus !== SavingsObligationPaymentStatus.SETTLED_BY_ADJUSTMENT &&
        todayIst > o.effectivePaymentDeadline,
      isLateJoiningObligation: o.isLateJoiningObligation,
      latePaymentReviewStatus: o.latePaymentReviewStatus,
    }));
  }

  async getSummary(
    enrollmentId: string,
    actor: AuthenticatedUser,
  ): Promise<Record<string, unknown>> {
    const objectId = assertValidObjectId(enrollmentId, 'enrollment ID');
    const enrollment = await this.enrollmentModel.findById(objectId).exec();
    if (!enrollment) {
      throw new NotFoundException('Fund Chit enrollment not found.');
    }
    await this.commonService.assertMemberOwnership(actor, enrollment.memberId, 'summary');

    const [obligations, penalties, agreements, interestDues, settlement] = await Promise.all([
      this.obligationModel.find({ enrollmentId: objectId }).exec(),
      this.penaltyModel.find({ enrollmentId: objectId }).exec(),
      this.agreementModel.find({ enrollmentId: objectId }).exec(),
      this.interestDueModel.find({ enrollmentId: objectId }).exec(),
      this.settlementModel.findOne({ enrollmentId: objectId }).exec(),
    ]);

    const paidSavingsPaise = obligations.reduce((s, o) => s + o.paidAmountPaise, 0);
    const outstandingSavingsPaise = obligations.reduce((s, o) => s + o.outstandingAmountPaise, 0);
    const outstandingPenaltiesPaise = penalties
      .filter((p) => p.status !== PenaltyStatus.WAIVED)
      .reduce((s, p) => s + p.outstandingPenaltyAmountPaise, 0);
    const outstandingFundPrincipalPaise = agreements.reduce(
      (s, a) => s + a.outstandingPrincipalPaise,
      0,
    );
    const outstandingFundInterestPaise = interestDues.reduce(
      (s, d) => s + d.outstandingInterestPaise,
      0,
    );

    return {
      enrollment: this.toSafeEnrollment(enrollment),
      savings: {
        totalScheduledSavingsPaise: enrollment.totalScheduledSavingsPaise,
        paidSavingsPaise,
        outstandingSavingsPaise,
        generatedObligationsCount: obligations.length,
      },
      funds: {
        agreementCount: agreements.length,
        totalApprovedPrincipalPaise: agreements.reduce((s, a) => s + a.approvedPrincipalPaise, 0),
        totalDistributedPrincipalPaise: agreements.reduce(
          (s, a) => s + a.totalDistributedPrincipalPaise,
          0,
        ),
        outstandingFundPrincipalPaise,
        outstandingFundInterestPaise,
      },
      penalties: {
        assessedPenaltiesPaise: penalties.reduce((s, p) => s + p.assessedPenaltyAmountPaise, 0),
        paidPenaltiesPaise: penalties.reduce((s, p) => s + p.paidPenaltyAmountPaise, 0),
        waivedPenaltiesPaise: penalties.reduce((s, p) => s + p.waivedPenaltyAmountPaise, 0),
        outstandingPenaltiesPaise,
      },
      settlement: settlement
        ? {
            id: settlement._id.toString(),
            settlementCode: settlement.settlementCode,
            settlementType: settlement.settlementType,
            settlementStatus: settlement.settlementStatus,
            netMaturityPayablePaise: settlement.netMaturityPayablePaise,
            totalSettlementPaidPaise: settlement.totalSettlementPaidPaise,
            pendingSettlementPaise: settlement.pendingSettlementPaise,
            remainingRecoveryPaise: settlement.remainingRecoveryPaise,
          }
        : null,
    };
  }

  async getStatement(
    enrollmentId: string,
    actor: AuthenticatedUser,
  ): Promise<Record<string, unknown>> {
    const summary = await this.getSummary(enrollmentId, actor);
    const objectId = assertValidObjectId(enrollmentId, 'enrollment ID');

    const [obligations, payments, penalties, agreements, interestDues, repayments, settlement] =
      await Promise.all([
        this.obligationModel.find({ enrollmentId: objectId }).sort({ cycleNumber: 1 }).exec(),
        this.paymentModel.find({ enrollmentId: objectId }).sort({ paymentDate: 1 }).exec(),
        this.penaltyModel.find({ enrollmentId: objectId }).sort({ assessmentDate: 1 }).exec(),
        this.agreementModel.find({ enrollmentId: objectId }).sort({ createdAt: 1 }).exec(),
        this.interestDueModel
          .find({ enrollmentId: objectId })
          .sort({ interestCycleNumber: 1 })
          .exec(),
        this.repaymentModel.find({ enrollmentId: objectId }).sort({ repaymentDate: 1 }).exec(),
        this.settlementModel.findOne({ enrollmentId: objectId }).exec(),
      ]);

    return {
      ...summary,
      obligations: obligations.map((o) => ({
        id: o._id.toString(),
        obligationCode: o.obligationCode,
        cycleNumber: o.cycleNumber,
        collectionDate: o.collectionDate,
        effectivePaymentDeadline: o.effectivePaymentDeadline,
        scheduledAmountPaise: o.scheduledAmountPaise,
        paidAmountPaise: o.paidAmountPaise,
        outstandingAmountPaise: o.outstandingAmountPaise,
        settlementAdjustmentPaise: o.settlementAdjustmentPaise,
        paymentStatus: o.paymentStatus,
      })),
      payments: payments.map((p) => ({
        id: p._id.toString(),
        paymentCode: p.paymentCode,
        receivedAmountPaise: p.receivedAmountPaise,
        paymentDate: p.paymentDate,
        paymentMethod: p.paymentMethod,
        allocationMethod: p.allocationMethod,
        receiptId: p.receiptId.toString(),
      })),
      penalties: penalties.map((p) => ({
        id: p._id.toString(),
        penaltyCode: p.penaltyCode,
        sourceType: p.sourceType,
        assessmentCycleNumber: p.assessmentCycleNumber,
        assessmentDate: p.assessmentDate,
        assessedPenaltyAmountPaise: p.assessedPenaltyAmountPaise,
        paidPenaltyAmountPaise: p.paidPenaltyAmountPaise,
        waivedPenaltyAmountPaise: p.waivedPenaltyAmountPaise,
        outstandingPenaltyAmountPaise: p.outstandingPenaltyAmountPaise,
        status: p.status,
      })),
      fundAgreements: agreements.map((a) => ({
        id: a._id.toString(),
        agreementCode: a.agreementCode,
        approvedPrincipalPaise: a.approvedPrincipalPaise,
        totalDistributedPrincipalPaise: a.totalDistributedPrincipalPaise,
        totalPrincipalRepaidPaise: a.totalPrincipalRepaidPaise,
        outstandingPrincipalPaise: a.outstandingPrincipalPaise,
        agreementStatus: a.agreementStatus,
      })),
      fundInterestDues: interestDues.map((d) => ({
        id: d._id.toString(),
        interestDueCode: d.interestDueCode,
        interestCycleNumber: d.interestCycleNumber,
        openingPrincipalPaise: d.openingPrincipalPaise,
        roundedInterestPaise: d.roundedInterestPaise,
        paidInterestPaise: d.paidInterestPaise,
        outstandingInterestPaise: d.outstandingInterestPaise,
        status: d.status,
      })),
      principalRepayments: repayments.map((r) => ({
        id: r._id.toString(),
        repaymentCode: r.repaymentCode,
        repaymentAmountPaise: r.repaymentAmountPaise,
        repaymentDate: r.repaymentDate,
        repaymentCycleNumber: r.repaymentCycleNumber,
        principalAfterPaise: r.principalAfterPaise,
      })),
      settlementDetails: settlement
        ? {
            id: settlement._id.toString(),
            settlementCode: settlement.settlementCode,
            settlementStatus: settlement.settlementStatus,
            approvedBenefitPaise: settlement.approvedBenefitPaise,
            savingsDeductionPaise: settlement.savingsDeductionPaise,
            fundPrincipalDeductionPaise: settlement.fundPrincipalDeductionPaise,
            fundInterestDeductionPaise: settlement.fundInterestDeductionPaise,
            penaltyDeductionPaise: settlement.penaltyDeductionPaise,
            earlyExitPenaltyPaise: settlement.earlyExitPenaltyPaise,
            additionalSettlementInterestPaise: settlement.additionalSettlementInterestPaise,
            netMaturityPayablePaise: settlement.netMaturityPayablePaise,
            totalSettlementPaidPaise: settlement.totalSettlementPaidPaise,
            pendingSettlementPaise: settlement.pendingSettlementPaise,
            remainingRecoveryPaise: settlement.remainingRecoveryPaise,
          }
        : null,
    };
  }

  private async createObligationForCycleInSession(
    term: FundChitTermDocument,
    enrollment: FundChitEnrollmentDocument,
    cycle: FundChitCycleDocument,
    isHistoricalLateJoining: boolean,
    session: ClientSession,
  ): Promise<void> {
    const existing = await this.obligationModel
      .findOne({ enrollmentId: enrollment._id, cycleNumber: cycle.cycleNumber }, null, { session })
      .exec();
    if (existing) {
      return;
    }

    const obligationCode = await generateNextFormattedCode(
      this.counterModel,
      'FUND_CHIT_OBLIGATION',
      'FCO',
      session,
    );
    const deadline = calculateEffectivePaymentDeadline({
      collectionDate: cycle.collectionDate,
      normalWindowDays: term.normalPaymentWindowDays,
      extendedWindowDays: term.extendedPaymentWindowDays,
    });

    await this.obligationModel.create(
      [
        {
          obligationCode,
          groupId: term.groupId,
          termId: term._id,
          enrollmentId: enrollment._id,
          memberId: enrollment.memberId,
          cycleId: cycle._id,
          cycleNumber: cycle.cycleNumber,
          scheduledAmountPaise: enrollment.savingsAmountPaise,
          paidAmountPaise: 0,
          outstandingAmountPaise: enrollment.savingsAmountPaise,
          savingsInterestRateBps: enrollment.savingsInterestRateBps,
          collectionDate: cycle.collectionDate,
          normalDueDate: deadline.normalDueDate,
          firstPartialPaymentDate: null,
          noPaymentExtendedDueDate: deadline.noPaymentExtendedDueDate,
          partialPaymentExtendedDueDate: null,
          effectivePaymentDeadline: deadline.effectivePaymentDeadline,
          penaltyStartDate: deadline.penaltyStartDate,
          paymentStatus: SavingsObligationPaymentStatus.UNPAID,
          isLateJoiningObligation: isHistoricalLateJoining,
          latePaymentReviewStatus: isHistoricalLateJoining
            ? LateReviewStatus.REVIEW_REQUIRED
            : LateReviewStatus.NOT_REQUIRED,
          calculationVersion: term.calculationVersion,
        },
      ],
      { session },
    );
  }

  toSafeEnrollment(doc: FundChitEnrollmentDocument): SafeFundChitEnrollment {
    return {
      id: doc._id.toString(),
      enrollmentCode: doc.enrollmentCode,
      memberId: doc.memberId.toString(),
      groupId: doc.groupId.toString(),
      termId: doc.termId.toString(),
      enrollmentNumber: doc.enrollmentNumber,
      savingsAmountPaise: doc.savingsAmountPaise,
      enrolledAt: doc.enrolledAt,
      joiningCycleNumber: doc.joiningCycleNumber,
      effectiveFromCycleNumber: doc.effectiveFromCycleNumber,
      savingsInterestRateBps: doc.savingsInterestRateBps,
      totalScheduledSavingsPaise: doc.totalScheduledSavingsPaise,
      status: doc.status,
      lateJoiningReviewStatus: doc.lateJoiningReviewStatus,
      maturitySettlementId: doc.maturitySettlementId ? doc.maturitySettlementId.toString() : null,
      earlyExitSettlementId: doc.earlyExitSettlementId
        ? doc.earlyExitSettlementId.toString()
        : null,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
    };
  }
}
