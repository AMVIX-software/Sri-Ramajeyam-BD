import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { ClientSession, Connection, Model, Types } from 'mongoose';
import { AuthenticatedUser } from '@/common/types/authenticated-user.types';
import { assertValidObjectId } from '@/common/utils/mongo-error.util';
import { runInTransaction } from '@/common/utils/transaction.util';
import { AuditService } from '@/modules/audit/audit.service';
import { AuditAction, AuditEntityType } from '@/modules/audit/enums/audit-action.enum';
import {
  FundChitCycle,
  FundChitCycleDocument,
} from '@/modules/fund-chit/calendar/schemas/fund-chit-cycle.schema';
import {
  CorrectCycleDateDto,
  GenerateFundChitCalendarDto,
  PreviewFundChitCalendarDto,
} from '@/modules/fund-chit/calendar/dto/fund-chit-calendar.dto';
import {
  CalendarSource,
  CollectionSchedule,
  FUND_CHIT_DEFAULTS,
  FundChitCycleStatus,
  FundChitEnrollmentStatus,
  FundChitTermStatus,
} from '@/modules/fund-chit/common/enums/fund-chit.enum';
import { FundChitCommonService } from '@/modules/fund-chit/common/services/fund-chit-common.service';
import {
  buildManualCollectionCycles,
  GeneratedCyclePreview,
  generateLunarCollectionCycles,
  generateMonthlyCollectionCycles,
} from '@/modules/fund-chit/common/utils/fund-chit-calendar.util';
import {
  calculateEffectivePaymentDeadline,
  calculateNoPaymentExtendedDeadline,
  calculateNormalDueDate,
} from '@/modules/fund-chit/common/utils/payment-window.util';
import {
  FundChitEnrollment,
  FundChitEnrollmentDocument,
} from '@/modules/fund-chit/enrollments/schemas/fund-chit-enrollment.schema';
import {
  FundInterestDue,
  FundInterestDueDocument,
} from '@/modules/fund-chit/fund-interest/schemas/fund-interest-due.schema';
import {
  FundChitObligation,
  FundChitObligationDocument,
} from '@/modules/fund-chit/obligations/schemas/fund-chit-obligation.schema';
import {
  FundChitPenalty,
  FundChitPenaltyDocument,
} from '@/modules/fund-chit/penalties/schemas/fund-chit-penalty.schema';
import {
  FundChitTerm,
  FundChitTermDocument,
} from '@/modules/fund-chit/terms/schemas/fund-chit-term.schema';
import { UserRole } from '@/modules/users/enums/user-role.enum';

export interface SafeFundChitCycle {
  id: string;
  groupId: string;
  termId: string;
  cycleNumber: number;
  collectionDate: string;
  normalDueDate: string;
  noPaymentExtendedDueDate: string;
  calendarSource: CalendarSource;
  calendarVersion: string;
  isManuallyAdjusted: boolean;
  originalCollectionDate: string;
  isContinuationCycle: boolean;
  status: FundChitCycleStatus;
  correctionCount: number;
  notes: string | null;
  createdAt: Date;
  updatedAt: Date;
}

@Injectable()
export class FundChitCalendarService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(FundChitTerm.name) private readonly termModel: Model<FundChitTermDocument>,
    @InjectModel(FundChitCycle.name) private readonly cycleModel: Model<FundChitCycleDocument>,
    @InjectModel(FundChitEnrollment.name)
    private readonly enrollmentModel: Model<FundChitEnrollmentDocument>,
    @InjectModel(FundChitObligation.name)
    private readonly obligationModel: Model<FundChitObligationDocument>,
    @InjectModel(FundChitPenalty.name)
    private readonly penaltyModel: Model<FundChitPenaltyDocument>,
    @InjectModel(FundInterestDue.name)
    private readonly interestDueModel: Model<FundInterestDueDocument>,
    private readonly commonService: FundChitCommonService,
    private readonly auditService: AuditService,
  ) {}

  preview(dto: PreviewFundChitCalendarDto): {
    collectionSchedule: CollectionSchedule;
    durationCycles: number;
    expectedEndDate: string;
    calendarSource: CalendarSource;
    requiresAdminReview: boolean;
    cycles: GeneratedCyclePreview[];
  } {
    const cycles = this.computePreviewCycles({
      collectionSchedule: dto.collectionSchedule,
      startDate: dto.startDate,
      durationCycles: dto.durationCycles,
      monthlyCollectionDay: dto.monthlyCollectionDay ?? null,
      normalPaymentWindowDays:
        dto.normalPaymentWindowDays ?? FUND_CHIT_DEFAULTS.normalPaymentWindowDays,
      extendedPaymentWindowDays:
        dto.extendedPaymentWindowDays ?? FUND_CHIT_DEFAULTS.extendedPaymentWindowDays,
      manualDates: dto.manualDates,
    });

    const last = cycles[cycles.length - 1]!;
    return {
      collectionSchedule: dto.collectionSchedule,
      durationCycles: cycles.length,
      expectedEndDate: last.collectionDate,
      calendarSource: cycles[0]!.calendarSource,
      requiresAdminReview: cycles.some((c) => c.requiresAdminReview),
      cycles,
    };
  }

  async generateForTerm(
    termId: string,
    dto: GenerateFundChitCalendarDto,
    actorUserId: string,
  ): Promise<SafeFundChitCycle[]> {
    const termObjectId = assertValidObjectId(termId, 'term ID');

    return runInTransaction(this.connection, async (session) => {
      const term = await this.termModel.findById(termObjectId, null, { session }).exec();
      if (!term) {
        throw new NotFoundException('Fund Chit term not found.');
      }
      if (term.status !== FundChitTermStatus.DRAFT) {
        throw new BadRequestException(
          `Calendar can only be generated/regenerated for DRAFT terms (current status: ${term.status}).`,
        );
      }

      await this.commonService.acquireGroupAndTermLocksInSession(
        term.groupId.toString(),
        term._id.toString(),
        session,
      );

      const generated = this.computePreviewCycles({
        collectionSchedule: term.collectionSchedule,
        startDate: term.startDate,
        durationCycles: term.durationCycles,
        monthlyCollectionDay: term.monthlyCollectionDay,
        normalPaymentWindowDays: term.normalPaymentWindowDays,
        extendedPaymentWindowDays: term.extendedPaymentWindowDays,
        manualDates: dto.manualDates,
      });

      await this.cycleModel
        .deleteMany({ termId: term._id, isContinuationCycle: false }, { session })
        .exec();

      const docsToInsert = generated.map((c) => ({
        groupId: term.groupId,
        termId: term._id,
        cycleNumber: c.cycleNumber,
        collectionDate: c.collectionDate,
        normalDueDate: c.normalDueDate,
        noPaymentExtendedDueDate: c.noPaymentExtendedDueDate,
        calendarSource: c.calendarSource,
        calendarVersion: c.calendarVersion,
        isManuallyAdjusted: c.calendarSource === CalendarSource.ADMIN_MANUAL,
        originalCollectionDate: c.collectionDate,
        isContinuationCycle: false,
        status: FundChitCycleStatus.SCHEDULED,
        correctionHistory: [],
        notes: c.notes,
      }));

      const created = await this.cycleModel.create(docsToInsert, {
        session,
        ordered: true,
      });

      term.expectedEndDate = generated[generated.length - 1]!.collectionDate;
      term.calendarGenerated = true;
      term.updatedBy = new Types.ObjectId(actorUserId);
      await term.save({ session });

      await this.auditService.record(
        {
          action: AuditAction.FUND_CHIT_CALENDAR_GENERATED,
          entityType: AuditEntityType.FUND_CHIT_TERM,
          entityId: term._id.toString(),
          actorUserId,
          actorRole: UserRole.ADMIN,
          groupId: term.groupId.toString(),
          termId: term._id.toString(),
          afterState: {
            cycleCount: created.length,
            startDate: generated[0]!.collectionDate,
            expectedEndDate: term.expectedEndDate,
            calendarSource: generated[0]!.calendarSource,
          },
        },
        session,
      );

      return created.sort((a, b) => a.cycleNumber - b.cycleNumber).map((c) => this.toSafeCycle(c));
    });
  }

  async getByTerm(termId: string, actor: AuthenticatedUser): Promise<SafeFundChitCycle[]> {
    const termObjectId = assertValidObjectId(termId, 'term ID');
    const term = await this.termModel.findById(termObjectId).exec();
    if (!term) {
      throw new NotFoundException('Fund Chit term not found.');
    }

    if (actor.role === UserRole.MEMBER) {
      const member = await this.commonService.resolveMemberForActorOrThrow(actor.userId);
      const enrolled = await this.enrollmentModel
        .exists({
          termId: termObjectId,
          memberId: member._id,
          status: { $ne: FundChitEnrollmentStatus.CANCELLED },
        })
        .exec();
      if (!enrolled) {
        throw new ForbiddenException(
          'You can only view calendars for terms in which you are enrolled.',
        );
      }
    }

    const cycles = await this.cycleModel
      .find({ termId: termObjectId })
      .sort({ cycleNumber: 1 })
      .exec();
    return cycles.map((c) => this.toSafeCycle(c));
  }

  async previewCorrection(
    cycleId: string,
    dto: CorrectCycleDateDto,
  ): Promise<{
    cycleId: string;
    cycleNumber: number;
    previousDate: string;
    proposedDate: string;
    newNormalDueDate: string;
    newExtendedDueDate: string;
    hasPostedFinancialRecords: boolean;
    affectedObligationCount: number;
    affectedPenaltyCount: number;
    affectedInterestDueCount: number;
    requiresExplicitConfirmation: boolean;
    canSafelyReconcile: boolean;
    warning: string | null;
  }> {
    const cycleObjectId = assertValidObjectId(cycleId, 'cycle ID');
    const cycle = await this.cycleModel.findById(cycleObjectId).exec();
    if (!cycle) {
      throw new NotFoundException('Collection cycle not found.');
    }
    const term = await this.termModel.findById(cycle.termId).exec();
    if (!term) {
      throw new NotFoundException('Parent Fund Chit term not found.');
    }

    await this.assertChronologicalNeighbors(cycle, dto.newCollectionDate);

    const [obligations, interestDues] = await Promise.all([
      this.obligationModel.find({ cycleId: cycle._id }).exec(),
      this.interestDueModel
        .find({ termId: cycle.termId, interestCycleNumber: cycle.cycleNumber })
        .exec(),
    ]);

    const obligationIds = obligations.map((o) => o._id);
    const interestIds = interestDues.map((d) => d._id);
    const affectedPenaltyCount = await this.penaltyModel
      .countDocuments({
        $or: [
          { sourceObligationId: { $in: [...obligationIds, ...interestIds] } },
          { termId: cycle.termId, assessmentCycleNumber: cycle.cycleNumber },
        ],
      })
      .exec();

    const paidObligations = obligations.filter((o) => o.paidAmountPaise > 0).length;
    const paidInterest = interestDues.filter((d) => d.paidInterestPaise > 0).length;
    const hasPostedFinancialRecords =
      paidObligations > 0 || paidInterest > 0 || affectedPenaltyCount > 0;

    const newNormalDueDate = calculateNormalDueDate(
      dto.newCollectionDate,
      term.normalPaymentWindowDays,
    );
    const newExtendedDueDate = calculateNoPaymentExtendedDeadline(
      newNormalDueDate,
      term.extendedPaymentWindowDays,
    );

    const canSafelyReconcile = affectedPenaltyCount === 0;
    const warning = !canSafelyReconcile
      ? 'Penalties have already been assessed for or against this cycle; date correction cannot safely rewrite posted penalty assessments.'
      : hasPostedFinancialRecords
        ? 'Payments already exist for obligations in this cycle; explicit confirmation is required and historical receipts/journals will remain preserved.'
        : null;

    return {
      cycleId: cycle._id.toString(),
      cycleNumber: cycle.cycleNumber,
      previousDate: cycle.collectionDate,
      proposedDate: dto.newCollectionDate,
      newNormalDueDate,
      newExtendedDueDate,
      hasPostedFinancialRecords,
      affectedObligationCount: obligations.length,
      affectedPenaltyCount,
      affectedInterestDueCount: interestDues.length,
      requiresExplicitConfirmation: hasPostedFinancialRecords,
      canSafelyReconcile,
      warning,
    };
  }

  async correctCycleDate(
    cycleId: string,
    dto: CorrectCycleDateDto,
    actorUserId: string,
  ): Promise<SafeFundChitCycle> {
    const cycleObjectId = assertValidObjectId(cycleId, 'cycle ID');

    return runInTransaction(this.connection, async (session) => {
      const cycle = await this.cycleModel.findById(cycleObjectId, null, { session }).exec();
      if (!cycle) {
        throw new NotFoundException('Collection cycle not found.');
      }

      const term = await this.commonService.acquireGroupAndTermLocksInSession(
        cycle.groupId.toString(),
        cycle.termId.toString(),
        session,
      );

      await this.assertChronologicalNeighbors(cycle, dto.newCollectionDate, session);

      const obligations = await this.obligationModel
        .find({ cycleId: cycle._id }, null, { session })
        .exec();
      const interestDues = await this.interestDueModel
        .find({ termId: cycle.termId, interestCycleNumber: cycle.cycleNumber }, null, { session })
        .exec();

      const obligationIds = obligations.map((o) => o._id);
      const interestIds = interestDues.map((d) => d._id);
      const penaltyCount = await this.penaltyModel
        .countDocuments({
          $or: [
            { sourceObligationId: { $in: [...obligationIds, ...interestIds] } },
            { termId: cycle.termId, assessmentCycleNumber: cycle.cycleNumber },
          ],
        })
        .session(session)
        .exec();

      if (penaltyCount > 0) {
        throw new ConflictException(
          'Cannot reconcile cycle date correction automatically: posted penalty assessments exist for this cycle. Waive/resolve penalties through audited adjustment workflow first.',
        );
      }

      const hasPostedPayments =
        obligations.some((o) => o.paidAmountPaise > 0) ||
        interestDues.some((d) => d.paidInterestPaise > 0);

      if (hasPostedPayments && dto.confirmPostedImpact !== true) {
        throw new BadRequestException(
          'Cycle has existing posted financial records. Pass confirmPostedImpact=true after reviewing correction-preview.',
        );
      }

      const previousDate = cycle.collectionDate;
      const previousNormal = cycle.normalDueDate;
      const previousExtended = cycle.noPaymentExtendedDueDate;

      const newNormal = calculateNormalDueDate(dto.newCollectionDate, term.normalPaymentWindowDays);
      const newExtended = calculateNoPaymentExtendedDeadline(
        newNormal,
        term.extendedPaymentWindowDays,
      );

      cycle.correctionHistory.push({
        previousDate,
        newDate: dto.newCollectionDate,
        previousNormalDueDate: previousNormal,
        previousExtendedDueDate: previousExtended,
        reason: dto.reason.trim(),
        hadPostedFinancialRecords: hasPostedPayments,
        correctedBy: new Types.ObjectId(actorUserId),
        correctedAt: new Date(),
      });

      cycle.collectionDate = dto.newCollectionDate;
      cycle.normalDueDate = newNormal;
      cycle.noPaymentExtendedDueDate = newExtended;
      cycle.calendarSource = CalendarSource.ADMIN_CORRECTED;
      cycle.isManuallyAdjusted = true;
      cycle.status = FundChitCycleStatus.CORRECTED;
      const savedCycle = await cycle.save({ session });

      // Update deadlines on obligations where posted receipts are NOT rewritten
      for (const obl of obligations) {
        const deadline = calculateEffectivePaymentDeadline({
          collectionDate: dto.newCollectionDate,
          normalWindowDays: term.normalPaymentWindowDays,
          extendedWindowDays: term.extendedPaymentWindowDays,
          existingFirstPartialPaymentDate: obl.firstPartialPaymentDate,
          existingEffectiveDeadline: null,
        });
        obl.collectionDate = dto.newCollectionDate;
        obl.normalDueDate = deadline.normalDueDate;
        obl.noPaymentExtendedDueDate = deadline.noPaymentExtendedDueDate;
        obl.partialPaymentExtendedDueDate = deadline.partialPaymentExtendedDueDate;
        obl.effectivePaymentDeadline = deadline.effectivePaymentDeadline;
        obl.penaltyStartDate = deadline.penaltyStartDate;
        await obl.save({ session });
      }

      for (const due of interestDues) {
        const deadline = calculateEffectivePaymentDeadline({
          collectionDate: dto.newCollectionDate,
          normalWindowDays: term.normalPaymentWindowDays,
          extendedWindowDays: term.extendedPaymentWindowDays,
          existingFirstPartialPaymentDate: due.firstPartialPaymentDate,
          existingEffectiveDeadline: null,
        });
        due.cycleDate = dto.newCollectionDate;
        due.normalDueDate = deadline.normalDueDate;
        due.noPaymentExtendedDueDate = deadline.noPaymentExtendedDueDate;
        due.partialPaymentExtendedDueDate = deadline.partialPaymentExtendedDueDate;
        due.effectivePaymentDeadline = deadline.effectivePaymentDeadline;
        due.penaltyStartDate = deadline.penaltyStartDate;
        await due.save({ session });
      }

      // If final scheduled cycle changed, update term.expectedEndDate
      if (cycle.cycleNumber === term.durationCycles) {
        term.expectedEndDate = dto.newCollectionDate;
        await term.save({ session });
      }

      await this.auditService.record(
        {
          action: AuditAction.FUND_CHIT_CALENDAR_CORRECTED,
          entityType: AuditEntityType.FUND_CHIT_CYCLE,
          entityId: savedCycle._id.toString(),
          actorUserId,
          actorRole: UserRole.ADMIN,
          groupId: savedCycle.groupId.toString(),
          termId: savedCycle.termId.toString(),
          reason: dto.reason.trim(),
          beforeState: {
            collectionDate: previousDate,
            normalDueDate: previousNormal,
            noPaymentExtendedDueDate: previousExtended,
          },
          afterState: {
            collectionDate: savedCycle.collectionDate,
            normalDueDate: savedCycle.normalDueDate,
            noPaymentExtendedDueDate: savedCycle.noPaymentExtendedDueDate,
            hadPostedFinancialRecords: hasPostedPayments,
          },
        },
        session,
      );

      return this.toSafeCycle(savedCycle);
    });
  }

  async getHistory(cycleId: string): Promise<{
    cycleId: string;
    cycleNumber: number;
    originalCollectionDate: string;
    currentCollectionDate: string;
    corrections: Array<{
      previousDate: string;
      newDate: string;
      previousNormalDueDate: string;
      previousExtendedDueDate: string;
      reason: string;
      hadPostedFinancialRecords: boolean;
      correctedBy: string;
      correctedAt: Date;
    }>;
  }> {
    const cycleObjectId = assertValidObjectId(cycleId, 'cycle ID');
    const cycle = await this.cycleModel.findById(cycleObjectId).exec();
    if (!cycle) {
      throw new NotFoundException('Collection cycle not found.');
    }
    return {
      cycleId: cycle._id.toString(),
      cycleNumber: cycle.cycleNumber,
      originalCollectionDate: cycle.originalCollectionDate,
      currentCollectionDate: cycle.collectionDate,
      corrections: cycle.correctionHistory.map((h) => ({
        previousDate: h.previousDate,
        newDate: h.newDate,
        previousNormalDueDate: h.previousNormalDueDate,
        previousExtendedDueDate: h.previousExtendedDueDate,
        reason: h.reason,
        hadPostedFinancialRecords: h.hadPostedFinancialRecords,
        correctedBy: h.correctedBy.toString(),
        correctedAt: h.correctedAt,
      })),
    };
  }

  /**
   * Ensures a continuation cycle exists for post-maturity ongoing fund interest/penalties
   * without altering ordinary savings term duration or generating savings installments.
   */
  async ensureContinuationCycleInSession(
    term: FundChitTermDocument,
    targetCycleNumber: number,
    session: ClientSession,
  ): Promise<FundChitCycleDocument> {
    const existing = await this.cycleModel
      .findOne({ termId: term._id, cycleNumber: targetCycleNumber }, null, { session })
      .exec();
    if (existing) {
      return existing;
    }

    if (targetCycleNumber <= term.durationCycles) {
      throw new BadRequestException(
        `Scheduled cycle ${targetCycleNumber} has not been generated for term ${term.termCode}.`,
      );
    }

    const lastCycle = await this.cycleModel
      .findOne({ termId: term._id }, null, { session })
      .sort({ cycleNumber: -1 })
      .exec();
    if (!lastCycle) {
      throw new BadRequestException(`No base calendar cycles exist for term ${term.termCode}.`);
    }

    const cyclesToCreate = targetCycleNumber - lastCycle.cycleNumber;
    let cursorStartDate = lastCycle.collectionDate;
    let lastCreated: FundChitCycleDocument | null = null;

    for (let offset = 1; offset <= cyclesToCreate; offset += 1) {
      const nextNum = lastCycle.cycleNumber + offset;
      let nextPreview: GeneratedCyclePreview;

      if (term.collectionSchedule === CollectionSchedule.MONTHLY) {
        // Generate starting strictly after cursorStartDate
        const seedDay = Number(cursorStartDate.slice(8, 10));
        const collectionDay = term.monthlyCollectionDay ?? seedDay;
        const nextTwo = generateMonthlyCollectionCycles({
          startDate: cursorStartDate,
          durationCycles: 2,
          monthlyCollectionDay: collectionDay,
          normalWindowDays: term.normalPaymentWindowDays,
          extendedWindowDays: term.extendedPaymentWindowDays,
        });
        const picked = nextTwo.find((c) => c.collectionDate > cursorStartDate);
        if (!picked) {
          throw new BadRequestException('Unable to derive continuation monthly cycle date.');
        }
        nextPreview = picked;
      } else {
        const nextTwo = generateLunarCollectionCycles({
          schedule: term.collectionSchedule,
          startDate: cursorStartDate,
          durationCycles: 2,
          normalWindowDays: term.normalPaymentWindowDays,
          extendedWindowDays: term.extendedPaymentWindowDays,
        });
        const picked = nextTwo.find((c) => c.collectionDate > cursorStartDate);
        if (!picked) {
          throw new BadRequestException('Unable to derive continuation lunar cycle date.');
        }
        nextPreview = picked;
      }

      const [created] = await this.cycleModel.create(
        [
          {
            groupId: term.groupId,
            termId: term._id,
            cycleNumber: nextNum,
            collectionDate: nextPreview.collectionDate,
            normalDueDate: nextPreview.normalDueDate,
            noPaymentExtendedDueDate: nextPreview.noPaymentExtendedDueDate,
            calendarSource: nextPreview.calendarSource,
            calendarVersion: nextPreview.calendarVersion,
            isManuallyAdjusted: false,
            originalCollectionDate: nextPreview.collectionDate,
            isContinuationCycle: true,
            status: FundChitCycleStatus.SCHEDULED,
            correctionHistory: [],
            notes: `Post-maturity continuation cycle ${nextNum} for ongoing fund interest/penalties`,
          },
        ],
        { session },
      );

      if (!created) {
        throw new Error('Failed to create post-maturity continuation cycle.');
      }
      cursorStartDate = created.collectionDate;
      lastCreated = created;
    }

    return lastCreated!;
  }

  private computePreviewCycles(params: {
    collectionSchedule: CollectionSchedule;
    startDate: string;
    durationCycles: number;
    monthlyCollectionDay: number | null;
    normalPaymentWindowDays: number;
    extendedPaymentWindowDays: number;
    manualDates?: string[];
  }): GeneratedCyclePreview[] {
    if (params.manualDates && params.manualDates.length > 0) {
      if (params.manualDates.length !== params.durationCycles) {
        throw new BadRequestException(
          `manualDates count (${params.manualDates.length}) must match durationCycles (${params.durationCycles}).`,
        );
      }
      return buildManualCollectionCycles({
        collectionDates: params.manualDates,
        normalWindowDays: params.normalPaymentWindowDays,
        extendedWindowDays: params.extendedPaymentWindowDays,
      });
    }

    if (params.collectionSchedule === CollectionSchedule.MONTHLY) {
      const day = params.monthlyCollectionDay ?? Number(params.startDate.slice(8, 10));
      return generateMonthlyCollectionCycles({
        startDate: params.startDate,
        durationCycles: params.durationCycles,
        monthlyCollectionDay: day,
        normalWindowDays: params.normalPaymentWindowDays,
        extendedWindowDays: params.extendedPaymentWindowDays,
      });
    }

    return generateLunarCollectionCycles({
      schedule: params.collectionSchedule,
      startDate: params.startDate,
      durationCycles: params.durationCycles,
      normalWindowDays: params.normalPaymentWindowDays,
      extendedWindowDays: params.extendedPaymentWindowDays,
    });
  }

  private async assertChronologicalNeighbors(
    cycle: FundChitCycleDocument,
    newDate: string,
    session?: ClientSession,
  ): Promise<void> {
    const [prevCycle, nextCycle] = await Promise.all([
      cycle.cycleNumber > 1
        ? this.cycleModel
            .findOne(
              { termId: cycle.termId, cycleNumber: cycle.cycleNumber - 1 },
              null,
              session ? { session } : undefined,
            )
            .exec()
        : null,
      this.cycleModel
        .findOne(
          { termId: cycle.termId, cycleNumber: cycle.cycleNumber + 1 },
          null,
          session ? { session } : undefined,
        )
        .exec(),
    ]);

    if (prevCycle && newDate <= prevCycle.collectionDate) {
      throw new BadRequestException(
        `Replacement date (${newDate}) must be strictly after cycle ${prevCycle.cycleNumber} date (${prevCycle.collectionDate}).`,
      );
    }
    if (nextCycle && newDate >= nextCycle.collectionDate) {
      throw new BadRequestException(
        `Replacement date (${newDate}) must be strictly before cycle ${nextCycle.cycleNumber} date (${nextCycle.collectionDate}).`,
      );
    }
  }

  toSafeCycle(doc: FundChitCycleDocument): SafeFundChitCycle {
    return {
      id: doc._id.toString(),
      groupId: doc.groupId.toString(),
      termId: doc.termId.toString(),
      cycleNumber: doc.cycleNumber,
      collectionDate: doc.collectionDate,
      normalDueDate: doc.normalDueDate,
      noPaymentExtendedDueDate: doc.noPaymentExtendedDueDate,
      calendarSource: doc.calendarSource,
      calendarVersion: doc.calendarVersion,
      isManuallyAdjusted: doc.isManuallyAdjusted,
      originalCollectionDate: doc.originalCollectionDate,
      isContinuationCycle: doc.isContinuationCycle,
      status: doc.status,
      correctionCount: doc.correctionHistory?.length ?? 0,
      notes: doc.notes ?? null,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
    };
  }
}
