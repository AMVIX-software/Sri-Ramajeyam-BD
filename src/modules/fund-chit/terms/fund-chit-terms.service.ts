import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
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
  generateNextGroupTermNumber,
} from '@/common/schemas/counter.schema';
import { BusinessClockService } from '@/common/services/business-clock.service';
import { AuthenticatedUser } from '@/common/types/authenticated-user.types';
import { assertValidObjectId } from '@/common/utils/mongo-error.util';
import { buildPaginationMeta, normalizePagination } from '@/common/utils/pagination.util';
import { runInTransaction } from '@/common/utils/transaction.util';
import { AuditService } from '@/modules/audit/audit.service';
import { AuditAction, AuditEntityType } from '@/modules/audit/enums/audit-action.enum';
import { FundChitCalendarService } from '@/modules/fund-chit/calendar/fund-chit-calendar.service';
import {
  FundChitCycle,
  FundChitCycleDocument,
} from '@/modules/fund-chit/calendar/schemas/fund-chit-cycle.schema';
import {
  AllocationMethod,
  CollectionSchedule,
  EarlyExitPenaltyType,
  FUND_CHIT_DEFAULTS,
  FundAgreementStatus,
  FundChitEnrollmentStatus,
  FundChitSettlementStatus,
  FundChitTermStatus,
  PenaltyStatus,
  SavingsObligationPaymentStatus,
} from '@/modules/fund-chit/common/enums/fund-chit.enum';
import { FundChitCommonService } from '@/modules/fund-chit/common/services/fund-chit-common.service';
import { validateCollectionCalendar } from '@/modules/fund-chit/common/utils/fund-chit-calendar.util';
import { calculateEffectivePaymentDeadline } from '@/modules/fund-chit/common/utils/payment-window.util';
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
  FundChitPenaltyConfiguration,
  FundChitPenaltyConfigurationDocument,
} from '@/modules/fund-chit/penalties/schemas/fund-chit-penalty-configuration.schema';
import {
  FundChitPenalty,
  FundChitPenaltyDocument,
} from '@/modules/fund-chit/penalties/schemas/fund-chit-penalty.schema';
import {
  FundChitSettlement,
  FundChitSettlementDocument,
} from '@/modules/fund-chit/settlements/schemas/fund-chit-settlement.schema';
import {
  CreateFundChitTermDto,
  FundChitTermQueryDto,
  RenewFundChitTermDto,
  TermActionReasonDto,
  UpdateFundChitTermDto,
} from '@/modules/fund-chit/terms/dto/fund-chit-term.dto';
import {
  FundChitTerm,
  FundChitTermDocument,
} from '@/modules/fund-chit/terms/schemas/fund-chit-term.schema';
import { Group, GroupDocument } from '@/modules/groups/schemas/group.schema';
import { LedgerService } from '@/modules/ledger/ledger.service';
import { TermFundBalanceView } from '@/modules/ledger/types/ledger.types';
import { UserRole } from '@/modules/users/enums/user-role.enum';

export interface SafeFundChitTerm {
  id: string;
  termCode: string;
  groupId: string;
  termNumber: number;
  previousTermId: string | null;
  collectionSchedule: CollectionSchedule;
  durationCycles: number;
  startDate: string;
  expectedEndDate: string | null;
  actualEndDate: string | null;
  monthlyCollectionDay: number | null;
  savingsInterestRateBps: number;
  penaltyAmountPaise: number;
  penaltyConfigVersion: number;
  normalPaymentWindowDays: number;
  extendedPaymentWindowDays: number;
  defaultAllocationMethod: AllocationMethod;
  earlyExitPenaltyType: EarlyExitPenaltyType;
  earlyExitPenaltyValue: number;
  currency: string;
  timezone: string;
  calculationVersion: string;
  status: FundChitTermStatus;
  calendarGenerated: boolean;
  activatedAt: Date | null;
  maturedAt: Date | null;
  financiallyClosedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

@Injectable()
export class FundChitTermsService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(FundChitGroup.name)
    private readonly fcGroupModel: Model<FundChitGroupDocument>,
    @InjectModel(Group.name) private readonly groupModel: Model<GroupDocument>,
    @InjectModel(FundChitTerm.name) private readonly termModel: Model<FundChitTermDocument>,
    @InjectModel(FundChitCycle.name) private readonly cycleModel: Model<FundChitCycleDocument>,
    @InjectModel(FundChitEnrollment.name)
    private readonly enrollmentModel: Model<FundChitEnrollmentDocument>,
    @InjectModel(FundChitObligation.name)
    private readonly obligationModel: Model<FundChitObligationDocument>,
    @InjectModel(FundChitPenalty.name)
    private readonly penaltyModel: Model<FundChitPenaltyDocument>,
    @InjectModel(FundChitPenaltyConfiguration.name)
    private readonly penaltyConfigModel: Model<FundChitPenaltyConfigurationDocument>,
    @InjectModel(FundAgreement.name)
    private readonly agreementModel: Model<FundAgreementDocument>,
    @InjectModel(FundInterestDue.name)
    private readonly interestDueModel: Model<FundInterestDueDocument>,
    @InjectModel(FundChitSettlement.name)
    private readonly settlementModel: Model<FundChitSettlementDocument>,
    @InjectModel(Counter.name) private readonly counterModel: Model<CounterDocument>,
    private readonly commonService: FundChitCommonService,
    private readonly calendarService: FundChitCalendarService,
    private readonly ledgerService: LedgerService,
    private readonly auditService: AuditService,
    private readonly clock: BusinessClockService,
  ) {}

  async createForGroup(
    groupId: string,
    dto: CreateFundChitTermDto,
    actorUserId: string,
  ): Promise<SafeFundChitTerm> {
    this.commonService.assertFundChitOperationsEnabled();
    const groupObjectId = assertValidObjectId(groupId, 'group ID');
    this.validateEarlyExitConfig(
      dto.earlyExitPenaltyType ?? EarlyExitPenaltyType.FIXED_AMOUNT,
      dto.earlyExitPenaltyValue ?? 0,
    );

    const createdTerm = await runInTransaction(this.connection, async (session) => {
      const group = await this.fcGroupModel.findById(groupObjectId, null, { session }).exec();
      if (!group) {
        throw new NotFoundException('Fund Chit group not found.');
      }

      await this.ledgerService.acquireGroupLockInSession(group._id.toString(), session);

      // Ensure no other DRAFT/ACTIVE term is currently running unless previous term has matured
      const activeOrDraft = await this.termModel
        .findOne(
          {
            groupId: group._id,
            status: { $in: [FundChitTermStatus.DRAFT, FundChitTermStatus.ACTIVE] },
          },
          null,
          { session },
        )
        .exec();
      if (activeOrDraft) {
        throw new ConflictException(
          `Group ${group.groupCode} already has a ${activeOrDraft.status} term (${activeOrDraft.termCode}). Mature or cancel it before creating a new term.`,
        );
      }

      const lastTerm = await this.termModel
        .findOne({ groupId: group._id }, null, { session })
        .sort({ termNumber: -1 })
        .exec();

      const term = await this.createTermDocumentInSession(
        group,
        lastTerm ? lastTerm._id : null,
        dto,
        actorUserId,
        session,
      );

      return term;
    });

    if (dto.manualCalendarDates && dto.manualCalendarDates.length > 0) {
      await this.calendarService.generateForTerm(
        createdTerm._id.toString(),
        { manualDates: dto.manualCalendarDates },
        actorUserId,
      );
      const reloaded = await this.termModel.findById(createdTerm._id).exec();
      if (reloaded) {
        return this.toSafeTerm(reloaded);
      }
    }

    return this.toSafeTerm(createdTerm);
  }

  async findByGroup(
    groupId: string,
    query: FundChitTermQueryDto,
    actor: AuthenticatedUser,
  ): Promise<PaginatedResult<SafeFundChitTerm>> {
    const groupObjectId = assertValidObjectId(groupId, 'group ID');
    const group = await this.fcGroupModel.findById(groupObjectId).exec();
    if (!group) {
      throw new NotFoundException('Fund Chit group not found.');
    }

    const { page, limit, skip } = normalizePagination(query.page, query.limit);
    const filter: FilterQuery<FundChitTermDocument> = { groupId: groupObjectId };
    if (query.status) {
      filter.status = query.status;
    }

    if (actor.role === UserRole.MEMBER) {
      const member = await this.commonService.resolveMemberForActorOrThrow(actor.userId);
      const termIds = await this.enrollmentModel
        .distinct('termId', {
          groupId: groupObjectId,
          memberId: member._id,
          status: { $ne: FundChitEnrollmentStatus.CANCELLED },
        })
        .exec();
      filter._id = { $in: termIds };
    }

    const [docs, total] = await Promise.all([
      this.termModel.find(filter).sort({ termNumber: -1 }).skip(skip).limit(limit).exec(),
      this.termModel.countDocuments(filter).exec(),
    ]);

    return {
      items: docs.map((d) => this.toSafeTerm(d)),
      meta: buildPaginationMeta(page, limit, total),
      message: 'Fund Chit terms retrieved successfully',
    };
  }

  async findById(termId: string, actor: AuthenticatedUser): Promise<SafeFundChitTerm> {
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
          'You can only access Fund Chit terms in which you are enrolled.',
        );
      }
    }

    return this.toSafeTerm(term);
  }

  async update(
    termId: string,
    dto: UpdateFundChitTermDto,
    actorUserId: string,
  ): Promise<SafeFundChitTerm> {
    const termObjectId = assertValidObjectId(termId, 'term ID');

    return runInTransaction(this.connection, async (session) => {
      const term = await this.termModel.findById(termObjectId, null, { session }).exec();
      if (!term) {
        throw new NotFoundException('Fund Chit term not found.');
      }
      if (term.status !== FundChitTermStatus.DRAFT) {
        throw new BadRequestException(
          `Term configuration is locked after activation (current status: ${term.status}). Use penalty-configuration endpoint for future penalty changes.`,
        );
      }

      await this.commonService.acquireGroupAndTermLocksInSession(
        term.groupId.toString(),
        term._id.toString(),
        session,
      );

      const beforeState = {
        collectionSchedule: term.collectionSchedule,
        durationCycles: term.durationCycles,
        startDate: term.startDate,
        savingsInterestRateBps: term.savingsInterestRateBps,
        penaltyAmountPaise: term.penaltyAmountPaise,
      };

      if (dto.collectionSchedule !== undefined) {
        term.collectionSchedule = dto.collectionSchedule;
        term.calendarGenerated = false;
      }
      if (dto.durationCycles !== undefined) {
        term.durationCycles = dto.durationCycles;
        term.calendarGenerated = false;
      }
      if (dto.startDate !== undefined) {
        term.startDate = dto.startDate;
        term.calendarGenerated = false;
      }
      if (dto.monthlyCollectionDay !== undefined) {
        term.monthlyCollectionDay = dto.monthlyCollectionDay;
        term.calendarGenerated = false;
      }
      if (dto.savingsInterestRateBps !== undefined) {
        term.savingsInterestRateBps = dto.savingsInterestRateBps;
      }
      if (dto.penaltyAmountPaise !== undefined) {
        term.penaltyAmountPaise = dto.penaltyAmountPaise;
      }
      if (dto.defaultAllocationMethod !== undefined) {
        term.defaultAllocationMethod = dto.defaultAllocationMethod;
      }
      if (dto.earlyExitPenaltyType !== undefined) {
        term.earlyExitPenaltyType = dto.earlyExitPenaltyType;
      }
      if (dto.earlyExitPenaltyValue !== undefined) {
        term.earlyExitPenaltyValue = dto.earlyExitPenaltyValue;
      }

      this.validateEarlyExitConfig(term.earlyExitPenaltyType, term.earlyExitPenaltyValue);
      term.updatedBy = new Types.ObjectId(actorUserId);
      const saved = await term.save({ session });

      await this.auditService.record(
        {
          action: AuditAction.FUND_CHIT_TERM_UPDATED,
          entityType: AuditEntityType.FUND_CHIT_TERM,
          entityId: saved._id.toString(),
          actorUserId,
          actorRole: UserRole.ADMIN,
          groupId: saved.groupId.toString(),
          termId: saved._id.toString(),
          beforeState,
          afterState: {
            collectionSchedule: saved.collectionSchedule,
            durationCycles: saved.durationCycles,
            startDate: saved.startDate,
            savingsInterestRateBps: saved.savingsInterestRateBps,
            penaltyAmountPaise: saved.penaltyAmountPaise,
          },
        },
        session,
      );

      return this.toSafeTerm(saved);
    });
  }

  async activate(termId: string, actorUserId: string, notes?: string): Promise<SafeFundChitTerm> {
    this.commonService.assertFundChitOperationsEnabled();
    const termObjectId = assertValidObjectId(termId, 'term ID');

    // Auto-generate calendar if not generated yet before activation transaction
    const preCheck = await this.termModel.findById(termObjectId).exec();
    if (!preCheck) {
      throw new NotFoundException('Fund Chit term not found.');
    }
    if (preCheck.status !== FundChitTermStatus.DRAFT) {
      throw new BadRequestException(
        `Only DRAFT terms can be activated (current status: ${preCheck.status}).`,
      );
    }
    if (!preCheck.calendarGenerated) {
      await this.calendarService.generateForTerm(termObjectId.toString(), {}, actorUserId);
    }

    return runInTransaction(this.connection, async (session) => {
      const term = await this.termModel.findById(termObjectId, null, { session }).exec();
      if (!term) {
        throw new NotFoundException('Fund Chit term not found.');
      }
      if (term.status !== FundChitTermStatus.DRAFT) {
        throw new BadRequestException(
          `Only DRAFT terms can be activated (current status: ${term.status}).`,
        );
      }

      await this.commonService.acquireGroupAndTermLocksInSession(
        term.groupId.toString(),
        term._id.toString(),
        session,
      );

      const cycles = await this.cycleModel
        .find({ termId: term._id, isContinuationCycle: false }, null, { session })
        .sort({ cycleNumber: 1 })
        .exec();
      if (cycles.length !== term.durationCycles) {
        throw new BadRequestException(
          `Cannot activate term: expected ${term.durationCycles} calendar cycles, found ${cycles.length}. Generate calendar first.`,
        );
      }
      validateCollectionCalendar(cycles);

      const now = this.clock.getNow();
      term.status = FundChitTermStatus.ACTIVE;
      term.activatedAt = now;
      term.expectedEndDate = cycles[cycles.length - 1]!.collectionDate;
      term.updatedBy = new Types.ObjectId(actorUserId);
      const savedTerm = await term.save({ session });

      // Update currentTermId on both FundChitGroup and canonical Group
      await Promise.all([
        this.fcGroupModel
          .updateOne(
            { _id: term.groupId },
            { $set: { currentTermId: term._id, updatedBy: new Types.ObjectId(actorUserId) } },
            { session },
          )
          .exec(),
        this.groupModel
          .updateOne(
            { _id: term.groupId },
            { $set: { currentTermId: term._id, updatedBy: new Types.ObjectId(actorUserId) } },
            { session },
          )
          .exec(),
      ]);

      // Record version 1 penalty configuration
      const existingConfig = await this.penaltyConfigModel
        .findOne({ termId: term._id, version: 1 }, null, { session })
        .exec();
      if (!existingConfig) {
        await this.penaltyConfigModel.create(
          [
            {
              groupId: term.groupId,
              termId: term._id,
              version: 1,
              penaltyAmountPaise: term.penaltyAmountPaise,
              effectiveFromCycleNumber: 1,
              effectiveFromDate: cycles[0]!.collectionDate,
              reason: 'Initial penalty configuration on term activation',
              approvedBy: new Types.ObjectId(actorUserId),
              approvedAt: now,
            },
          ],
          { session },
        );
      }

      // Materialize cycle 1 obligations for any pre-enrolled members
      const preEnrollments = await this.enrollmentModel
        .find({ termId: term._id, status: FundChitEnrollmentStatus.ACTIVE }, null, { session })
        .exec();
      if (preEnrollments.length > 0 && cycles[0]) {
        const cycle1 = cycles[0];
        for (const enrollment of preEnrollments) {
          await this.createSingleObligationIfMissingInSession(
            savedTerm,
            enrollment,
            cycle1,
            false,
            session,
          );
        }
      }

      await this.auditService.record(
        {
          action: AuditAction.FUND_CHIT_TERM_ACTIVATED,
          entityType: AuditEntityType.FUND_CHIT_TERM,
          entityId: savedTerm._id.toString(),
          actorUserId,
          actorRole: UserRole.ADMIN,
          groupId: savedTerm.groupId.toString(),
          termId: savedTerm._id.toString(),
          reason: notes ?? null,
          beforeState: { status: FundChitTermStatus.DRAFT },
          afterState: {
            status: FundChitTermStatus.ACTIVE,
            expectedEndDate: savedTerm.expectedEndDate,
            savingsInterestRateBps: savedTerm.savingsInterestRateBps,
            penaltyAmountPaise: savedTerm.penaltyAmountPaise,
          },
        },
        session,
      );

      return this.toSafeTerm(savedTerm);
    });
  }

  async mature(
    termId: string,
    dto: TermActionReasonDto,
    actorUserId: string,
  ): Promise<SafeFundChitTerm> {
    const termObjectId = assertValidObjectId(termId, 'term ID');

    return runInTransaction(this.connection, async (session) => {
      const term = await this.termModel.findById(termObjectId, null, { session }).exec();
      if (!term) {
        throw new NotFoundException('Fund Chit term not found.');
      }
      if (term.status !== FundChitTermStatus.ACTIVE) {
        throw new BadRequestException(
          `Only ACTIVE terms can be matured (current status: ${term.status}).`,
        );
      }

      await this.commonService.acquireGroupAndTermLocksInSession(
        term.groupId.toString(),
        term._id.toString(),
        session,
      );

      const now = this.clock.getNow();
      term.status = FundChitTermStatus.MATURED;
      term.maturedAt = now;
      term.actualEndDate = term.expectedEndDate ?? this.clock.getTodayIstIsoDate();
      term.updatedBy = new Types.ObjectId(actorUserId);
      const saved = await term.save({ session });

      await this.enrollmentModel
        .updateMany(
          { termId: term._id, status: FundChitEnrollmentStatus.ACTIVE },
          {
            $set: {
              status: FundChitEnrollmentStatus.MATURED,
              updatedBy: new Types.ObjectId(actorUserId),
            },
          },
          { session },
        )
        .exec();

      await this.auditService.record(
        {
          action: AuditAction.FUND_CHIT_TERM_MATURED,
          entityType: AuditEntityType.FUND_CHIT_TERM,
          entityId: saved._id.toString(),
          actorUserId,
          actorRole: UserRole.ADMIN,
          groupId: saved.groupId.toString(),
          termId: saved._id.toString(),
          reason: dto.reason ?? 'Term reached maturity',
          beforeState: { status: FundChitTermStatus.ACTIVE },
          afterState: {
            status: FundChitTermStatus.MATURED,
            actualEndDate: saved.actualEndDate,
          },
        },
        session,
      );

      return this.toSafeTerm(saved);
    });
  }

  async close(
    termId: string,
    dto: TermActionReasonDto,
    actorUserId: string,
  ): Promise<SafeFundChitTerm> {
    const termObjectId = assertValidObjectId(termId, 'term ID');

    return runInTransaction(this.connection, async (session) => {
      const term = await this.termModel.findById(termObjectId, null, { session }).exec();
      if (!term) {
        throw new NotFoundException('Fund Chit term not found.');
      }
      if (
        term.status !== FundChitTermStatus.MATURED &&
        term.status !== FundChitTermStatus.SETTLEMENT_IN_PROGRESS
      ) {
        throw new BadRequestException(
          `Only MATURED or SETTLEMENT_IN_PROGRESS terms can be financially closed (current status: ${term.status}).`,
        );
      }

      await this.commonService.acquireGroupAndTermLocksInSession(
        term.groupId.toString(),
        term._id.toString(),
        session,
      );

      const [unsettledEnrollments, openSettlements, openAgreements] = await Promise.all([
        this.enrollmentModel
          .countDocuments({
            termId: term._id,
            status: {
              $in: [
                FundChitEnrollmentStatus.ACTIVE,
                FundChitEnrollmentStatus.MATURED,
                FundChitEnrollmentStatus.SETTLEMENT_PENDING,
                FundChitEnrollmentStatus.EARLY_EXIT_PENDING,
              ],
            },
          })
          .session(session)
          .exec(),
        this.settlementModel
          .countDocuments({
            termId: term._id,
            settlementStatus: { $ne: FundChitSettlementStatus.SETTLED },
          })
          .session(session)
          .exec(),
        this.agreementModel
          .countDocuments({
            termId: term._id,
            agreementStatus: {
              $nin: [FundAgreementStatus.CLOSED, FundAgreementStatus.CANCELLED],
            },
          })
          .session(session)
          .exec(),
      ]);

      if (unsettledEnrollments > 0 || openSettlements > 0 || openAgreements > 0) {
        throw new ConflictException(
          `Cannot financially close term ${term.termCode}: unsettledEnrollments=${unsettledEnrollments}, openSettlements=${openSettlements}, openAgreements=${openAgreements}.`,
        );
      }

      const prevStatus = term.status;
      term.status = FundChitTermStatus.FINANCIALLY_CLOSED;
      term.financiallyClosedAt = this.clock.getNow();
      term.updatedBy = new Types.ObjectId(actorUserId);
      const saved = await term.save({ session });

      await this.auditService.record(
        {
          action: AuditAction.FUND_CHIT_TERM_CLOSED,
          entityType: AuditEntityType.FUND_CHIT_TERM,
          entityId: saved._id.toString(),
          actorUserId,
          actorRole: UserRole.ADMIN,
          groupId: saved.groupId.toString(),
          termId: saved._id.toString(),
          reason: dto.reason ?? 'All term settlements and fund agreements closed',
          beforeState: { status: prevStatus },
          afterState: { status: FundChitTermStatus.FINANCIALLY_CLOSED },
        },
        session,
      );

      return this.toSafeTerm(saved);
    });
  }

  /**
   * Starts a new consecutive term for the permanent Fund Chit group after the previous term
   * reaches maturity — even if some previous-term members still have pending settlements or
   * outstanding fund agreements. Previous-term liabilities remain strictly attached to previousTermId.
   */
  async renew(
    previousTermId: string,
    dto: RenewFundChitTermDto,
    actorUserId: string,
  ): Promise<SafeFundChitTerm> {
    this.commonService.assertFundChitOperationsEnabled();
    const prevObjectId = assertValidObjectId(previousTermId, 'previous term ID');
    this.validateEarlyExitConfig(
      dto.earlyExitPenaltyType ?? EarlyExitPenaltyType.FIXED_AMOUNT,
      dto.earlyExitPenaltyValue ?? 0,
    );

    const createdTerm = await runInTransaction(this.connection, async (session) => {
      const prevTerm = await this.termModel.findById(prevObjectId, null, { session }).exec();
      if (!prevTerm) {
        throw new NotFoundException('Previous Fund Chit term not found.');
      }

      if (
        prevTerm.status !== FundChitTermStatus.MATURED &&
        prevTerm.status !== FundChitTermStatus.SETTLEMENT_IN_PROGRESS &&
        prevTerm.status !== FundChitTermStatus.FINANCIALLY_CLOSED
      ) {
        throw new BadRequestException(
          `Cannot renew from term in ${prevTerm.status} status. Previous term must be MATURED, SETTLEMENT_IN_PROGRESS, or FINANCIALLY_CLOSED.`,
        );
      }

      const group = await this.fcGroupModel.findById(prevTerm.groupId, null, { session }).exec();
      if (!group) {
        throw new NotFoundException('Parent Fund Chit group not found.');
      }

      await this.ledgerService.acquireGroupLockInSession(group._id.toString(), session);

      const existingDraftOrActive = await this.termModel
        .findOne(
          {
            groupId: group._id,
            status: { $in: [FundChitTermStatus.DRAFT, FundChitTermStatus.ACTIVE] },
          },
          null,
          { session },
        )
        .exec();
      if (existingDraftOrActive) {
        throw new ConflictException(
          `Group ${group.groupCode} already has a ${existingDraftOrActive.status} term (${existingDraftOrActive.termCode}).`,
        );
      }

      if (prevTerm.expectedEndDate && dto.startDate <= prevTerm.expectedEndDate) {
        throw new BadRequestException(
          `New term startDate (${dto.startDate}) must be after previous term end date (${prevTerm.expectedEndDate}).`,
        );
      }

      const newTerm = await this.createTermDocumentInSession(
        group,
        prevTerm._id,
        dto,
        actorUserId,
        session,
      );

      await this.auditService.record(
        {
          action: AuditAction.FUND_CHIT_TERM_RENEWED,
          entityType: AuditEntityType.FUND_CHIT_TERM,
          entityId: newTerm._id.toString(),
          actorUserId,
          actorRole: UserRole.ADMIN,
          groupId: group._id.toString(),
          termId: newTerm._id.toString(),
          reason: dto.renewalNotes ?? `Renewed from ${prevTerm.termCode}`,
          beforeState: {
            previousTermId: prevTerm._id.toString(),
            previousTermCode: prevTerm.termCode,
            previousTermStatus: prevTerm.status,
          },
          afterState: {
            newTermId: newTerm._id.toString(),
            newTermCode: newTerm.termCode,
            newTermNumber: newTerm.termNumber,
          },
        },
        session,
      );

      return newTerm;
    });

    if (dto.manualCalendarDates && dto.manualCalendarDates.length > 0) {
      await this.calendarService.generateForTerm(
        createdTerm._id.toString(),
        { manualDates: dto.manualCalendarDates },
        actorUserId,
      );
      const reloaded = await this.termModel.findById(createdTerm._id).exec();
      if (reloaded) {
        return this.toSafeTerm(reloaded);
      }
    }

    return this.toSafeTerm(createdTerm);
  }

  async getSummary(termId: string): Promise<Record<string, unknown>> {
    const termObjectId = assertValidObjectId(termId, 'term ID');
    const term = await this.termModel.findById(termObjectId).exec();
    if (!term) {
      throw new NotFoundException('Fund Chit term not found.');
    }

    const [enrollments, obligations, penalties, agreements, interestDues, settlements, balance] =
      await Promise.all([
        this.enrollmentModel.find({ termId: term._id }).exec(),
        this.obligationModel.find({ termId: term._id }).exec(),
        this.penaltyModel.find({ termId: term._id }).exec(),
        this.agreementModel.find({ termId: term._id }).exec(),
        this.interestDueModel.find({ termId: term._id }).exec(),
        this.settlementModel.find({ termId: term._id }).exec(),
        this.ledgerService.getTermFundBalance(term.groupId.toString(), term._id.toString()),
      ]);

    const nonCancelled = enrollments.filter((e) => e.status !== FundChitEnrollmentStatus.CANCELLED);
    const distinctMembers = new Set(nonCancelled.map((e) => e.memberId.toString())).size;

    return {
      term: this.toSafeTerm(term),
      participation: {
        distinctMembers,
        totalEnrollments: nonCancelled.length,
        activeEnrollments: nonCancelled.filter((e) => e.status === FundChitEnrollmentStatus.ACTIVE)
          .length,
        maturedEnrollments: nonCancelled.filter(
          (e) => e.status === FundChitEnrollmentStatus.MATURED,
        ).length,
        settledEnrollments: nonCancelled.filter(
          (e) =>
            e.status === FundChitEnrollmentStatus.SETTLED ||
            e.status === FundChitEnrollmentStatus.EARLY_EXITED,
        ).length,
        outstandingSettlements: settlements.filter(
          (s) => s.settlementStatus !== FundChitSettlementStatus.SETTLED,
        ).length,
      },
      savings: {
        totalScheduledSavingsPaise: nonCancelled.reduce(
          (s, e) => s + e.totalScheduledSavingsPaise,
          0,
        ),
        totalObligationScheduledPaise: obligations.reduce((s, o) => s + o.scheduledAmountPaise, 0),
        totalCollectedSavingsPaise: obligations.reduce((s, o) => s + o.paidAmountPaise, 0),
        totalSettlementAdjustedSavingsPaise: obligations.reduce(
          (s, o) => s + o.settlementAdjustmentPaise,
          0,
        ),
        totalOutstandingSavingsPaise: obligations.reduce((s, o) => s + o.outstandingAmountPaise, 0),
      },
      funds: {
        totalApprovedPrincipalPaise: agreements
          .filter((a) => a.agreementStatus !== FundAgreementStatus.CANCELLED)
          .reduce((s, a) => s + a.approvedPrincipalPaise, 0),
        totalDistributedPrincipalPaise: agreements.reduce(
          (s, a) => s + a.totalDistributedPrincipalPaise,
          0,
        ),
        totalPrincipalRepaidPaise: agreements.reduce((s, a) => s + a.totalPrincipalRepaidPaise, 0),
        totalOutstandingPrincipalPaise: agreements.reduce(
          (s, a) => s + a.outstandingPrincipalPaise,
          0,
        ),
        accruedFundInterestPaise: interestDues.reduce((s, d) => s + d.roundedInterestPaise, 0),
        collectedFundInterestPaise: interestDues.reduce((s, d) => s + d.paidInterestPaise, 0),
        outstandingFundInterestPaise: interestDues.reduce(
          (s, d) => s + d.outstandingInterestPaise,
          0,
        ),
      },
      penalties: {
        assessedPenaltiesPaise: penalties.reduce((s, p) => s + p.assessedPenaltyAmountPaise, 0),
        collectedPenaltiesPaise: penalties.reduce((s, p) => s + p.paidPenaltyAmountPaise, 0),
        waivedPenaltiesPaise: penalties.reduce((s, p) => s + p.waivedPenaltyAmountPaise, 0),
        outstandingPenaltiesPaise: penalties
          .filter((p) => p.status !== PenaltyStatus.WAIVED)
          .reduce((s, p) => s + p.outstandingPenaltyAmountPaise, 0),
      },
      cashBalance: balance,
    };
  }

  async getFundBalance(termId: string): Promise<TermFundBalanceView> {
    const termObjectId = assertValidObjectId(termId, 'term ID');
    const term = await this.termModel.findById(termObjectId).exec();
    if (!term) {
      throw new NotFoundException('Fund Chit term not found.');
    }
    return this.ledgerService.getTermFundBalance(term.groupId.toString(), term._id.toString());
  }

  private async createTermDocumentInSession(
    group: FundChitGroupDocument,
    previousTermId: Types.ObjectId | null,
    dto: CreateFundChitTermDto,
    actorUserId: string,
    session: ClientSession,
  ): Promise<FundChitTermDocument> {
    const [termCode, termNumber] = await Promise.all([
      generateNextFormattedCode(this.counterModel, 'FUND_CHIT_TERM', 'FCT', session),
      generateNextGroupTermNumber(this.counterModel, group._id.toString(), session),
    ]);

    const monthlyCollectionDay =
      dto.collectionSchedule === CollectionSchedule.MONTHLY
        ? (dto.monthlyCollectionDay ?? Number(dto.startDate.slice(8, 10)))
        : null;

    const [created] = await this.termModel.create(
      [
        {
          termCode,
          groupId: group._id,
          termNumber,
          previousTermId,
          collectionSchedule: dto.collectionSchedule,
          durationCycles: dto.durationCycles ?? FUND_CHIT_DEFAULTS.durationCycles,
          startDate: dto.startDate,
          expectedEndDate: null,
          actualEndDate: null,
          monthlyCollectionDay,
          savingsInterestRateBps:
            dto.savingsInterestRateBps ?? FUND_CHIT_DEFAULTS.savingsInterestRateBps,
          penaltyAmountPaise: dto.penaltyAmountPaise ?? 20000,
          penaltyConfigVersion: 1,
          normalPaymentWindowDays:
            dto.normalPaymentWindowDays ?? FUND_CHIT_DEFAULTS.normalPaymentWindowDays,
          extendedPaymentWindowDays:
            dto.extendedPaymentWindowDays ?? FUND_CHIT_DEFAULTS.extendedPaymentWindowDays,
          defaultAllocationMethod: dto.defaultAllocationMethod ?? AllocationMethod.OLDEST_FIRST,
          earlyExitPenaltyType: dto.earlyExitPenaltyType ?? EarlyExitPenaltyType.FIXED_AMOUNT,
          earlyExitPenaltyValue: dto.earlyExitPenaltyValue ?? 0,
          currency: FUND_CHIT_DEFAULTS.currency,
          timezone: FUND_CHIT_DEFAULTS.timezone,
          calculationVersion: FUND_CHIT_DEFAULTS.calculationVersion,
          status: FundChitTermStatus.DRAFT,
          calendarGenerated: false,
          activatedAt: null,
          maturedAt: null,
          financiallyClosedAt: null,
          createdBy: new Types.ObjectId(actorUserId),
          updatedBy: new Types.ObjectId(actorUserId),
        },
      ],
      { session },
    );

    if (!created) {
      throw new Error('Failed to create Fund Chit term.');
    }

    await this.auditService.record(
      {
        action: AuditAction.FUND_CHIT_TERM_CREATED,
        entityType: AuditEntityType.FUND_CHIT_TERM,
        entityId: created._id.toString(),
        actorUserId,
        actorRole: UserRole.ADMIN,
        groupId: group._id.toString(),
        termId: created._id.toString(),
        afterState: {
          termCode,
          termNumber,
          collectionSchedule: created.collectionSchedule,
          durationCycles: created.durationCycles,
          startDate: created.startDate,
          savingsInterestRateBps: created.savingsInterestRateBps,
        },
      },
      session,
    );

    return created;
  }

  private async createSingleObligationIfMissingInSession(
    term: FundChitTermDocument,
    enrollment: FundChitEnrollmentDocument,
    cycle: FundChitCycleDocument,
    isLateJoining: boolean,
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
          isLateJoiningObligation: isLateJoining,
          calculationVersion: term.calculationVersion,
        },
      ],
      { session },
    );
  }

  private validateEarlyExitConfig(type: EarlyExitPenaltyType, value: number): void {
    if (!Number.isSafeInteger(value) || value < 0) {
      throw new BadRequestException('earlyExitPenaltyValue must be a non-negative integer.');
    }
    if (type === EarlyExitPenaltyType.PERCENTAGE_OF_PAID_SAVINGS && value > 10000) {
      throw new BadRequestException(
        'Percentage earlyExitPenaltyValue cannot exceed 10000 basis points (100%).',
      );
    }
  }

  toSafeTerm(doc: FundChitTermDocument): SafeFundChitTerm {
    return {
      id: doc._id.toString(),
      termCode: doc.termCode,
      groupId: doc.groupId.toString(),
      termNumber: doc.termNumber,
      previousTermId: doc.previousTermId ? doc.previousTermId.toString() : null,
      collectionSchedule: doc.collectionSchedule,
      durationCycles: doc.durationCycles,
      startDate: doc.startDate,
      expectedEndDate: doc.expectedEndDate ?? null,
      actualEndDate: doc.actualEndDate ?? null,
      monthlyCollectionDay: doc.monthlyCollectionDay ?? null,
      savingsInterestRateBps: doc.savingsInterestRateBps,
      penaltyAmountPaise: doc.penaltyAmountPaise,
      penaltyConfigVersion: doc.penaltyConfigVersion,
      normalPaymentWindowDays: doc.normalPaymentWindowDays,
      extendedPaymentWindowDays: doc.extendedPaymentWindowDays,
      defaultAllocationMethod: doc.defaultAllocationMethod,
      earlyExitPenaltyType: doc.earlyExitPenaltyType,
      earlyExitPenaltyValue: doc.earlyExitPenaltyValue,
      currency: doc.currency,
      timezone: doc.timezone,
      calculationVersion: doc.calculationVersion,
      status: doc.status,
      calendarGenerated: doc.calendarGenerated,
      activatedAt: doc.activatedAt ?? null,
      maturedAt: doc.maturedAt ?? null,
      financiallyClosedAt: doc.financiallyClosedAt ?? null,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
    };
  }
}
