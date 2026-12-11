import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { ClientSession, Connection, FilterQuery, Model, Types } from 'mongoose';
import { PaginatedResult } from '@/common/interceptors/response.interceptor';
import {
  Counter,
  CounterDocument,
  generateNextFormattedCode,
} from '@/common/schemas/counter.schema';
import { BusinessClockService } from '@/common/services/business-clock.service';
import { AuthenticatedUser } from '@/common/types/authenticated-user.types';
import { assertValidObjectId } from '@/common/utils/mongo-error.util';
import { buildPaginationMeta, normalizePagination } from '@/common/utils/pagination.util';
import { runInTransaction } from '@/common/utils/transaction.util';
import { AuditService } from '@/modules/audit/audit.service';
import { AuditAction, AuditEntityType } from '@/modules/audit/enums/audit-action.enum';
import {
  FundChitCycle,
  FundChitCycleDocument,
} from '@/modules/fund-chit/calendar/schemas/fund-chit-cycle.schema';
import {
  FundChitEnrollmentStatus,
  FundChitTermStatus,
  LateReviewStatus,
  SavingsObligationPaymentStatus,
} from '@/modules/fund-chit/common/enums/fund-chit.enum';
import { FundChitCommonService } from '@/modules/fund-chit/common/services/fund-chit-common.service';
import {
  calculateEffectivePaymentDeadline,
  calculatePenaltyStartDate,
} from '@/modules/fund-chit/common/utils/payment-window.util';
import {
  FundChitEnrollment,
  FundChitEnrollmentDocument,
} from '@/modules/fund-chit/enrollments/schemas/fund-chit-enrollment.schema';
import {
  FundChitObligationQueryDto,
  GenerateFundChitObligationsDto,
  LatePaymentReviewDecision,
  ReviewLatePaymentDto,
} from '@/modules/fund-chit/obligations/dto/fund-chit-obligation.dto';
import {
  FundChitObligation,
  FundChitObligationDocument,
} from '@/modules/fund-chit/obligations/schemas/fund-chit-obligation.schema';
import {
  FundChitTerm,
  FundChitTermDocument,
} from '@/modules/fund-chit/terms/schemas/fund-chit-term.schema';
import { UserRole } from '@/modules/users/enums/user-role.enum';

export interface SafeFundChitObligation {
  id: string;
  obligationCode: string;
  groupId: string;
  termId: string;
  enrollmentId: string;
  memberId: string;
  cycleId: string;
  cycleNumber: number;
  scheduledAmountPaise: number;
  paidAmountPaise: number;
  settlementAdjustmentPaise: number;
  outstandingAmountPaise: number;
  savingsInterestRateBps: number;
  collectionDate: string;
  normalDueDate: string;
  firstPartialPaymentDate: string | null;
  noPaymentExtendedDueDate: string;
  partialPaymentExtendedDueDate: string | null;
  effectivePaymentDeadline: string;
  penaltyStartDate: string;
  paymentStatus: SavingsObligationPaymentStatus;
  isOverdue: boolean;
  latePaymentReviewStatus: LateReviewStatus;
  latePaymentReviewDecision: string | null;
  isLateJoiningObligation: boolean;
  createdAt: Date;
  updatedAt: Date;
}

@Injectable()
export class FundChitObligationsService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(FundChitTerm.name) private readonly termModel: Model<FundChitTermDocument>,
    @InjectModel(FundChitCycle.name) private readonly cycleModel: Model<FundChitCycleDocument>,
    @InjectModel(FundChitEnrollment.name)
    private readonly enrollmentModel: Model<FundChitEnrollmentDocument>,
    @InjectModel(FundChitObligation.name)
    private readonly obligationModel: Model<FundChitObligationDocument>,
    @InjectModel(Counter.name) private readonly counterModel: Model<CounterDocument>,
    private readonly commonService: FundChitCommonService,
    private readonly auditService: AuditService,
    private readonly clock: BusinessClockService,
  ) {}

  async generate(
    dto: GenerateFundChitObligationsDto,
    actorUserId: string,
  ): Promise<{
    termId: string;
    createdCount: number;
    skippedExistingCount: number;
    obligations: SafeFundChitObligation[];
  }> {
    this.commonService.assertFundChitOperationsEnabled();
    const termObjectId = assertValidObjectId(dto.termId, 'term ID');

    return runInTransaction(this.connection, async (session) => {
      const term = await this.termModel.findById(termObjectId, null, { session }).exec();
      if (!term) {
        throw new NotFoundException('Fund Chit term not found.');
      }
      if (term.status !== FundChitTermStatus.ACTIVE) {
        throw new BadRequestException(
          `Savings obligations can only be generated for ACTIVE terms (current status: ${term.status}).`,
        );
      }

      await this.commonService.acquireGroupAndTermLocksInSession(
        term.groupId.toString(),
        term._id.toString(),
        session,
      );

      if (dto.upToCycleNumber !== undefined && dto.upToCycleNumber > term.durationCycles) {
        throw new BadRequestException(
          `Cannot generate ordinary savings installments beyond configured term duration (${term.durationCycles} cycles).`,
        );
      }

      const todayIst = this.clock.getTodayIstIsoDate();
      const cycleFilter: FilterQuery<FundChitCycleDocument> = {
        termId: term._id,
        isContinuationCycle: false,
        cycleNumber: { $lte: dto.upToCycleNumber ?? term.durationCycles },
      };
      if (!dto.includeFutureCycles) {
        cycleFilter.collectionDate = { $lte: todayIst };
      }

      const cycles = await this.cycleModel
        .find(cycleFilter, null, { session })
        .sort({ cycleNumber: 1 })
        .exec();

      const enrollmentFilter: FilterQuery<FundChitEnrollmentDocument> = {
        termId: term._id,
        status: FundChitEnrollmentStatus.ACTIVE,
      };
      if (dto.enrollmentId) {
        enrollmentFilter._id = assertValidObjectId(dto.enrollmentId, 'enrollment ID');
      }

      const enrollments = await this.enrollmentModel
        .find(enrollmentFilter, null, { session })
        .exec();

      if (dto.enrollmentId && enrollments.length === 0) {
        throw new NotFoundException('Active enrollment not found in this term.');
      }

      let createdCount = 0;
      let skippedExistingCount = 0;
      const createdDocs: FundChitObligationDocument[] = [];

      for (const enrollment of enrollments) {
        for (const cycle of cycles) {
          const existing = await this.obligationModel
            .findOne({ enrollmentId: enrollment._id, cycleNumber: cycle.cycleNumber }, null, {
              session,
            })
            .exec();
          if (existing) {
            skippedExistingCount += 1;
            continue;
          }

          const created = await this.createObligationInSession(
            term,
            enrollment,
            cycle,
            false,
            session,
          );
          createdDocs.push(created);
          createdCount += 1;
        }
      }

      if (createdCount > 0) {
        await this.auditService.record(
          {
            action: AuditAction.FUND_CHIT_OBLIGATIONS_GENERATED,
            entityType: AuditEntityType.FUND_CHIT_TERM,
            entityId: term._id.toString(),
            actorUserId,
            actorRole: UserRole.ADMIN,
            groupId: term.groupId.toString(),
            termId: term._id.toString(),
            afterState: {
              createdCount,
              skippedExistingCount,
              upToCycleNumber: dto.upToCycleNumber ?? null,
              includeFutureCycles: Boolean(dto.includeFutureCycles),
            },
          },
          session,
        );
      }

      return {
        termId: term._id.toString(),
        createdCount,
        skippedExistingCount,
        obligations: createdDocs.map((o) => this.toSafeObligation(o, todayIst)),
      };
    });
  }

  /**
   * Materializes a specific cycle obligation on demand for advance savings payments
   * without exceeding term.durationCycles and without creating cash entries.
   */
  async ensureObligationForCycleInSession(
    term: FundChitTermDocument,
    enrollment: FundChitEnrollmentDocument,
    cycleNumber: number,
    session: ClientSession,
  ): Promise<FundChitObligationDocument> {
    if (cycleNumber < 1 || cycleNumber > term.durationCycles) {
      throw new BadRequestException(
        `Cycle number ${cycleNumber} is outside term duration (1..${term.durationCycles}).`,
      );
    }

    const existing = await this.obligationModel
      .findOne({ enrollmentId: enrollment._id, cycleNumber }, null, { session })
      .exec();
    if (existing) {
      return existing;
    }

    const cycle = await this.cycleModel
      .findOne({ termId: term._id, cycleNumber, isContinuationCycle: false }, null, { session })
      .exec();
    if (!cycle) {
      throw new NotFoundException(`Collection cycle ${cycleNumber} not found for term.`);
    }

    return this.createObligationInSession(term, enrollment, cycle, false, session);
  }

  async findAll(
    query: FundChitObligationQueryDto,
    actor: AuthenticatedUser,
  ): Promise<PaginatedResult<SafeFundChitObligation>> {
    const { page, limit, skip } = normalizePagination(query.page, query.limit);
    const filter: FilterQuery<FundChitObligationDocument> = {};

    if (query.groupId) {
      filter.groupId = assertValidObjectId(query.groupId, 'group ID');
    }
    if (query.termId) {
      filter.termId = assertValidObjectId(query.termId, 'term ID');
    }
    if (query.enrollmentId) {
      filter.enrollmentId = assertValidObjectId(query.enrollmentId, 'enrollment ID');
    }
    if (query.memberId) {
      filter.memberId = assertValidObjectId(query.memberId, 'member ID');
    }
    if (query.paymentStatus) {
      filter.paymentStatus = query.paymentStatus;
    }

    if (actor.role === UserRole.MEMBER) {
      const member = await this.commonService.resolveMemberForActorOrThrow(actor.userId);
      filter.memberId = member._id;
    }

    const todayIst = this.clock.getTodayIstIsoDate();
    const [docs, total] = await Promise.all([
      this.obligationModel
        .find(filter)
        .sort({ cycleNumber: 1, createdAt: 1 })
        .skip(skip)
        .limit(limit)
        .exec(),
      this.obligationModel.countDocuments(filter).exec(),
    ]);

    return {
      items: docs.map((o) => this.toSafeObligation(o, todayIst)),
      meta: buildPaginationMeta(page, limit, total),
      message: 'Fund Chit savings obligations retrieved successfully',
    };
  }

  async findById(obligationId: string, actor: AuthenticatedUser): Promise<SafeFundChitObligation> {
    const objectId = assertValidObjectId(obligationId, 'obligation ID');
    const doc = await this.obligationModel.findById(objectId).exec();
    if (!doc) {
      throw new NotFoundException('Fund Chit obligation not found.');
    }
    await this.commonService.assertMemberOwnership(actor, doc.memberId, 'obligations');
    return this.toSafeObligation(doc, this.clock.getTodayIstIsoDate());
  }

  async reviewLatePayment(
    obligationId: string,
    dto: ReviewLatePaymentDto,
    actorUserId: string,
  ): Promise<SafeFundChitObligation> {
    const objectId = assertValidObjectId(obligationId, 'obligation ID');

    return runInTransaction(this.connection, async (session) => {
      const obl = await this.obligationModel.findById(objectId, null, { session }).exec();
      if (!obl) {
        throw new NotFoundException('Fund Chit obligation not found.');
      }

      await this.commonService.acquireGroupAndTermLocksInSession(
        obl.groupId.toString(),
        obl.termId.toString(),
        session,
      );

      if (obl.latePaymentReviewStatus !== LateReviewStatus.REVIEW_REQUIRED) {
        throw new BadRequestException(
          `Obligation ${obl.obligationCode} does not require late-payment review (status: ${obl.latePaymentReviewStatus}).`,
        );
      }

      const beforeState = {
        effectivePaymentDeadline: obl.effectivePaymentDeadline,
        penaltyStartDate: obl.penaltyStartDate,
        latePaymentReviewStatus: obl.latePaymentReviewStatus,
      };

      if (dto.decision === LatePaymentReviewDecision.APPROVE_REVISED_DEADLINE) {
        if (!dto.revisedEffectiveDeadline) {
          throw new BadRequestException(
            'revisedEffectiveDeadline is required when decision is APPROVE_REVISED_DEADLINE.',
          );
        }
        if (dto.revisedEffectiveDeadline < obl.effectivePaymentDeadline) {
          throw new BadRequestException(
            'revisedEffectiveDeadline cannot be earlier than the existing effectivePaymentDeadline.',
          );
        }
        obl.effectivePaymentDeadline = dto.revisedEffectiveDeadline;
        obl.penaltyStartDate = calculatePenaltyStartDate(dto.revisedEffectiveDeadline);
      }

      obl.latePaymentReviewStatus = LateReviewStatus.APPROVED;
      obl.latePaymentReviewDecision = dto.decision;
      obl.latePaymentReviewReason = dto.reason.trim();
      obl.latePaymentReviewedBy = new Types.ObjectId(actorUserId);
      obl.latePaymentReviewedAt = this.clock.getNow();
      const saved = await obl.save({ session });

      await this.auditService.record(
        {
          action: AuditAction.FUND_CHIT_LATE_PAYMENT_REVIEWED,
          entityType: AuditEntityType.FUND_CHIT_OBLIGATION,
          entityId: saved._id.toString(),
          actorUserId,
          actorRole: UserRole.ADMIN,
          groupId: saved.groupId.toString(),
          termId: saved.termId.toString(),
          enrollmentId: saved.enrollmentId.toString(),
          reason: dto.reason.trim(),
          beforeState,
          afterState: {
            effectivePaymentDeadline: saved.effectivePaymentDeadline,
            penaltyStartDate: saved.penaltyStartDate,
            latePaymentReviewStatus: saved.latePaymentReviewStatus,
            decision: dto.decision,
          },
        },
        session,
      );

      return this.toSafeObligation(saved, this.clock.getTodayIstIsoDate());
    });
  }

  private async createObligationInSession(
    term: FundChitTermDocument,
    enrollment: FundChitEnrollmentDocument,
    cycle: FundChitCycleDocument,
    isLateJoining: boolean,
    session: ClientSession,
  ): Promise<FundChitObligationDocument> {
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

    const [created] = await this.obligationModel.create(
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
          isLateJoiningObligation: isLateJoining,
          calculationVersion: term.calculationVersion,
        },
      ],
      { session },
    );

    if (!created) {
      throw new Error('Failed to create Fund Chit savings obligation.');
    }
    return created;
  }

  toSafeObligation(doc: FundChitObligationDocument, todayIst: string): SafeFundChitObligation {
    const isOverdue =
      doc.outstandingAmountPaise > 0 &&
      doc.paymentStatus !== SavingsObligationPaymentStatus.SETTLED_BY_ADJUSTMENT &&
      todayIst > doc.effectivePaymentDeadline;

    return {
      id: doc._id.toString(),
      obligationCode: doc.obligationCode,
      groupId: doc.groupId.toString(),
      termId: doc.termId.toString(),
      enrollmentId: doc.enrollmentId.toString(),
      memberId: doc.memberId.toString(),
      cycleId: doc.cycleId.toString(),
      cycleNumber: doc.cycleNumber,
      scheduledAmountPaise: doc.scheduledAmountPaise,
      paidAmountPaise: doc.paidAmountPaise,
      settlementAdjustmentPaise: doc.settlementAdjustmentPaise,
      outstandingAmountPaise: doc.outstandingAmountPaise,
      savingsInterestRateBps: doc.savingsInterestRateBps,
      collectionDate: doc.collectionDate,
      normalDueDate: doc.normalDueDate,
      firstPartialPaymentDate: doc.firstPartialPaymentDate ?? null,
      noPaymentExtendedDueDate: doc.noPaymentExtendedDueDate,
      partialPaymentExtendedDueDate: doc.partialPaymentExtendedDueDate ?? null,
      effectivePaymentDeadline: doc.effectivePaymentDeadline,
      penaltyStartDate: doc.penaltyStartDate,
      paymentStatus: doc.paymentStatus,
      isOverdue,
      latePaymentReviewStatus: doc.latePaymentReviewStatus,
      latePaymentReviewDecision: doc.latePaymentReviewDecision ?? null,
      isLateJoiningObligation: doc.isLateJoiningObligation,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
    };
  }
}
