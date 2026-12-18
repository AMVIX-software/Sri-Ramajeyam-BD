import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { ClientSession, Connection, FilterQuery, Model, Types } from 'mongoose';
import { PaginatedResult } from '@/common/interceptors/response.interceptor';
import {
  Counter,
  CounterDocument,
  generateNextFormattedCode,
  reserveFormattedCodeRange,
} from '@/common/schemas/counter.schema';
import { BusinessClockService } from '@/common/services/business-clock.service';
import { AuthenticatedUser } from '@/common/types/authenticated-user.types';
import {
  addCalendarMonthsToYearMonth,
  generateScheduleDueDate,
  getCalendarMonthDifference,
} from '@/common/utils/date.util';
import { assertValidObjectId } from '@/common/utils/mongo-error.util';
import { buildPaginationMeta, normalizePagination } from '@/common/utils/pagination.util';
import { runInTransaction } from '@/common/utils/transaction.util';
import { AuditService } from '@/modules/audit/audit.service';
import { AuditAction, AuditEntityType } from '@/modules/audit/enums/audit-action.enum';
import { EnrollmentStatus } from '@/modules/enrollments/enums/enrollment-status.enum';
import { Enrollment, EnrollmentDocument } from '@/modules/enrollments/schemas/enrollment.schema';
import { GroupStatus } from '@/modules/groups/enums/group-status.enum';
import { GroupType } from '@/modules/groups/enums/group-type.enum';
import { Group, GroupDocument } from '@/modules/groups/schemas/group.schema';
import { FixedChitConfig } from '@/modules/groups/utils/chit-calculator.util';
import { Member, MemberDocument } from '@/modules/members/schemas/member.schema';
import { GenerateObligationsDto } from '@/modules/obligations/dto/generate-obligations.dto';
import { ObligationQueryDto } from '@/modules/obligations/dto/obligation-query.dto';
import { ObligationPaymentStatus } from '@/modules/obligations/enums/obligation-payment-status.enum';
import {
  MonthlyObligation,
  MonthlyObligationDocument,
} from '@/modules/obligations/schemas/monthly-obligation.schema';
import {
  ObligationGenerationSummary,
  SafeObligation,
  toSafeObligation,
} from '@/modules/obligations/types/obligation.types';
import { computeObligationAmounts } from '@/modules/obligations/utils/obligation.util';
import { UserRole } from '@/modules/users/enums/user-role.enum';

@Injectable()
export class ObligationsService {
  private readonly clock: BusinessClockService;

  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(MonthlyObligation.name)
    private readonly obligationModel: Model<MonthlyObligationDocument>,
    @InjectModel(Group.name) private readonly groupModel: Model<GroupDocument>,
    @InjectModel(Enrollment.name) private readonly enrollmentModel: Model<EnrollmentDocument>,
    @InjectModel(Member.name) private readonly memberModel: Model<MemberDocument>,
    @InjectModel(Counter.name) private readonly counterModel: Model<CounterDocument>,
    private readonly auditService: AuditService,
    @Optional() clock?: BusinessClockService,
  ) {
    this.clock = clock ?? new BusinessClockService();
  }

  async generateObligations(
    dto: GenerateObligationsDto,
    actorUserId: string,
  ): Promise<ObligationGenerationSummary> {
    return runInTransaction(this.connection, async (session) => {
      let targetGroups: GroupDocument[];

      if (dto.groupId) {
        const groupObjectId = assertValidObjectId(dto.groupId, 'group ID');
        const group = await this.groupModel.findById(groupObjectId, null, { session }).exec();
        if (!group) {
          throw new NotFoundException('Group not found.');
        }
        if (group.status !== GroupStatus.ACTIVE) {
          throw new BadRequestException(
            `Obligations can only be generated for ACTIVE groups (current status: ${group.status}).`,
          );
        }
        if (group.type !== GroupType.FIXED_CHIT) {
          throw new BadRequestException(
            'Monthly chit obligations apply only to FIXED_CHIT groups.',
          );
        }
        targetGroups = [group];
      } else {
        targetGroups = await this.groupModel
          .find({ status: GroupStatus.ACTIVE, type: GroupType.FIXED_CHIT }, null, { session })
          .exec();
      }

      let processedEnrollmentsCount = 0;
      let createdCount = 0;
      let skippedExistingCount = 0;
      const createdObligationIds: string[] = [];
      const currentIstMonth = this.clock.getCurrentIstYearMonth();

      for (const group of targetGroups) {
        let upToMonth: number;
        if (dto.upToMonthNumber !== undefined) {
          if (dto.upToMonthNumber > group.durationMonths) {
            throw new BadRequestException(
              `upToMonthNumber (${dto.upToMonthNumber}) cannot exceed group duration (${group.durationMonths}).`,
            );
          }
          upToMonth = dto.upToMonthNumber;
        } else {
          const derived = getCalendarMonthDifference(group.startMonth, currentIstMonth);
          upToMonth = Math.min(group.durationMonths, Math.max(0, derived));
        }

        const enrollments = await this.enrollmentModel
          .find(
            {
              groupId: group._id,
              status: { $in: [EnrollmentStatus.ACTIVE, EnrollmentStatus.COMPLETED] },
            },
            null,
            { session },
          )
          .sort({ enrollmentNumber: 1 })
          .exec();

        for (const enrollment of enrollments) {
          processedEnrollmentsCount += 1;
          const effectiveUpperMonth = Math.min(
            group.durationMonths,
            Math.max(
              upToMonth,
              dto.upToMonthNumber === undefined ? enrollment.joiningMonthNumber : upToMonth,
            ),
          );

          if (effectiveUpperMonth < 1) {
            continue;
          }

          const res = await this.generateForEnrollmentInSession(
            group,
            enrollment,
            effectiveUpperMonth,
            actorUserId,
            session,
            false,
          );
          createdCount += res.createdCount;
          skippedExistingCount += res.skippedExistingCount;
          createdObligationIds.push(...res.createdObligationIds);
        }
      }

      if (createdCount > 0) {
        await this.auditService.record(
          {
            action: AuditAction.OBLIGATIONS_GENERATED,
            entityType: AuditEntityType.OBLIGATION,
            entityId: dto.groupId ?? 'BATCH_ACTIVE_GROUPS',
            actorUserId,
            groupId: dto.groupId ?? null,
            afterState: {
              processedGroupsCount: targetGroups.length,
              processedEnrollmentsCount,
              createdCount,
              skippedExistingCount,
            },
          },
          session,
        );
      }

      return {
        processedGroupsCount: targetGroups.length,
        processedEnrollmentsCount,
        createdCount,
        skippedExistingCount,
        createdObligationIds,
      };
    });
  }

  /**
   * Idempotently generates monthly obligations for months 1..upToMonthNumber inside an existing transaction.
   * Invoked atomically when an ACTIVE group receives a late enrollment.
   */
  async generateForEnrollmentInSession(
    group: GroupDocument,
    enrollment: EnrollmentDocument,
    upToMonthNumber: number,
    actorUserId: string,
    session: ClientSession,
    writeAudit = true,
  ): Promise<{
    createdCount: number;
    skippedExistingCount: number;
    createdObligationIds: string[];
  }> {
    if (group.type !== GroupType.FIXED_CHIT || group.status !== GroupStatus.ACTIVE) {
      return { createdCount: 0, skippedExistingCount: 0, createdObligationIds: [] };
    }
    if (
      group.initialPayoutPaise === null ||
      group.baseContributionPaise === null ||
      group.monthlyInterestPaise === null
    ) {
      throw new BadRequestException('Group is missing required fixed chit configuration.');
    }

    const boundedUpper = Math.min(group.durationMonths, Math.max(0, upToMonthNumber));
    if (boundedUpper < 1) {
      return { createdCount: 0, skippedExistingCount: 0, createdObligationIds: [] };
    }

    const config: FixedChitConfig = {
      initialPayoutPaise: group.initialPayoutPaise,
      baseContributionPaise: group.baseContributionPaise,
      monthlyInterestPaise: group.monthlyInterestPaise,
      durationMonths: group.durationMonths,
      startMonth: group.startMonth,
      dueDay: group.dueDay,
    };

    const existing = await this.obligationModel
      .find({ enrollmentId: enrollment._id }, { monthNumber: 1 }, { session })
      .exec();
    const existingMonths = new Set(existing.map((o) => o.monthNumber));

    let createdCount = 0;
    let skippedExistingCount = 0;
    const createdObligationIds: string[] = [];

    for (let monthNumber = 1; monthNumber <= boundedUpper; monthNumber += 1) {
      if (existingMonths.has(monthNumber)) {
        skippedExistingCount += 1;
        continue;
      }

      const obligationCode = await generateNextFormattedCode(
        this.counterModel,
        'OBLIGATION',
        'OBL',
        session,
      );
      const obligationMonth = addCalendarMonthsToYearMonth(group.startMonth, monthNumber - 1);
      const dueDate = generateScheduleDueDate(group.startMonth, monthNumber, group.dueDay);
      const amounts = computeObligationAmounts(
        config,
        monthNumber,
        enrollment.confirmedPayoutMonth ?? null,
      );

      const [created] = await this.obligationModel.create(
        [
          {
            obligationCode,
            enrollmentId: enrollment._id,
            memberId: enrollment.memberId,
            groupId: group._id,
            monthNumber,
            obligationMonth,
            dueDate,
            baseContributionPaise: amounts.baseContributionPaise,
            additionalContributionPaise: amounts.additionalContributionPaise,
            totalDuePaise: amounts.totalDuePaise,
            paidAmountPaise: 0,
            paymentStatus: ObligationPaymentStatus.UNPAID,
            calculationVersion: 1,
          },
        ],
        { session },
      );

      if (created) {
        createdCount += 1;
        createdObligationIds.push(created._id.toString());
      }
    }

    if (writeAudit && createdCount > 0) {
      await this.auditService.record(
        {
          action: AuditAction.OBLIGATIONS_GENERATED,
          entityType: AuditEntityType.ENROLLMENT,
          entityId: enrollment._id.toString(),
          actorUserId,
          groupId: group._id.toString(),
          afterState: {
            enrollmentCode: enrollment.enrollmentCode,
            upToMonthNumber: boundedUpper,
            createdCount,
          },
        },
        session,
      );
    }

    return { createdCount, skippedExistingCount, createdObligationIds };
  }

  /**
   * Batch-generates monthly obligations for newly created enrollments in an ACTIVE FIXED_CHIT group
   * inside an existing MongoDB transaction using a single atomic counter reservation and insertMany.
   */
  async generateForEnrollmentsBatchInSession(
    group: GroupDocument,
    enrollments: Array<
      Pick<
        EnrollmentDocument,
        '_id' | 'memberId' | 'joiningMonthNumber' | 'confirmedPayoutMonth' | 'enrollmentCode'
      >
    >,
    actorUserId: string,
    session: ClientSession,
    writeAudit = true,
  ): Promise<{ createdCount: number; createdObligationIds: string[] }> {
    if (
      group.type !== GroupType.FIXED_CHIT ||
      group.status !== GroupStatus.ACTIVE ||
      enrollments.length === 0
    ) {
      return { createdCount: 0, createdObligationIds: [] };
    }
    if (
      group.initialPayoutPaise === null ||
      group.baseContributionPaise === null ||
      group.monthlyInterestPaise === null
    ) {
      throw new BadRequestException('Group is missing required fixed chit configuration.');
    }

    const config: FixedChitConfig = {
      initialPayoutPaise: group.initialPayoutPaise,
      baseContributionPaise: group.baseContributionPaise,
      monthlyInterestPaise: group.monthlyInterestPaise,
      durationMonths: group.durationMonths,
      startMonth: group.startMonth,
      dueDay: group.dueDay,
    };

    let totalObligations = 0;
    for (const enrollment of enrollments) {
      const upper = Math.min(group.durationMonths, Math.max(0, enrollment.joiningMonthNumber));
      totalObligations += upper;
    }

    if (totalObligations === 0) {
      return { createdCount: 0, createdObligationIds: [] };
    }

    const codes = await reserveFormattedCodeRange(
      this.counterModel,
      'OBLIGATION',
      'OBL',
      totalObligations,
      session,
    );

    const monthMetaCache = new Map<number, { obligationMonth: string; dueDate: string }>();
    const docsToInsert: Array<Record<string, unknown>> = [];
    let codeIndex = 0;

    for (const enrollment of enrollments) {
      const boundedUpper = Math.min(
        group.durationMonths,
        Math.max(0, enrollment.joiningMonthNumber),
      );
      for (let monthNumber = 1; monthNumber <= boundedUpper; monthNumber += 1) {
        let monthMeta = monthMetaCache.get(monthNumber);
        if (!monthMeta) {
          monthMeta = {
            obligationMonth: addCalendarMonthsToYearMonth(group.startMonth, monthNumber - 1),
            dueDate: generateScheduleDueDate(group.startMonth, monthNumber, group.dueDay),
          };
          monthMetaCache.set(monthNumber, monthMeta);
        }
        const amounts = computeObligationAmounts(
          config,
          monthNumber,
          enrollment.confirmedPayoutMonth ?? null,
        );
        docsToInsert.push({
          obligationCode: codes[codeIndex++],
          enrollmentId: enrollment._id,
          memberId: enrollment.memberId,
          groupId: group._id,
          monthNumber,
          obligationMonth: monthMeta.obligationMonth,
          dueDate: monthMeta.dueDate,
          baseContributionPaise: amounts.baseContributionPaise,
          additionalContributionPaise: amounts.additionalContributionPaise,
          totalDuePaise: amounts.totalDuePaise,
          paidAmountPaise: 0,
          paymentStatus: ObligationPaymentStatus.UNPAID,
          calculationVersion: 1,
        });
      }
    }

    const createdDocs = await this.obligationModel.insertMany(docsToInsert, {
      session,
      ordered: true,
    });
    const createdObligationIds = createdDocs.map((d) => d._id.toString());

    if (writeAudit && createdDocs.length > 0) {
      await this.auditService.record(
        {
          action: AuditAction.OBLIGATIONS_GENERATED,
          entityType: AuditEntityType.OBLIGATION,
          entityId: group._id.toString(),
          actorUserId,
          groupId: group._id.toString(),
          afterState: {
            batchEnrollmentsCount: enrollments.length,
            createdCount: createdDocs.length,
          },
        },
        session,
      );
    }

    return { createdCount: createdDocs.length, createdObligationIds };
  }

  async findAll(query: ObligationQueryDto): Promise<PaginatedResult<SafeObligation>> {
    const { page, limit, skip } = normalizePagination(query.page, query.limit);
    const todayIst = this.clock.getTodayIstIsoDate();
    const filter = this.buildObligationFilter(query, todayIst);

    const [docs, total] = await Promise.all([
      this.obligationModel
        .find(filter)
        .sort({ groupId: 1, monthNumber: 1, createdAt: 1 })
        .skip(skip)
        .limit(limit)
        .exec(),
      this.obligationModel.countDocuments(filter).exec(),
    ]);

    return {
      items: docs.map((d) => toSafeObligation(d, todayIst)),
      meta: buildPaginationMeta(page, limit, total),
      message: 'Obligations retrieved successfully',
    };
  }

  async findByEnrollment(
    enrollmentId: string,
    query: ObligationQueryDto,
  ): Promise<PaginatedResult<SafeObligation>> {
    assertValidObjectId(enrollmentId, 'enrollment ID');
    return this.findAll({ ...query, enrollmentId });
  }

  async findByMember(
    memberId: string,
    query: ObligationQueryDto,
  ): Promise<PaginatedResult<SafeObligation>> {
    assertValidObjectId(memberId, 'member ID');
    return this.findAll({ ...query, memberId });
  }

  async findMine(
    userId: string,
    query: ObligationQueryDto,
  ): Promise<PaginatedResult<SafeObligation>> {
    const member = await this.memberModel.findOne({ userId: new Types.ObjectId(userId) }).exec();
    if (!member) {
      throw new NotFoundException('No member profile is linked to your account.');
    }
    return this.findAll({ ...query, memberId: member._id.toString() });
  }

  async findById(id: string, actor: AuthenticatedUser): Promise<SafeObligation> {
    const objectId = assertValidObjectId(id, 'obligation ID');
    const doc = await this.obligationModel.findById(objectId).exec();
    if (!doc) {
      throw new NotFoundException('Monthly obligation not found.');
    }

    if (actor.role === UserRole.MEMBER) {
      const member = await this.memberModel
        .findOne({ userId: new Types.ObjectId(actor.userId) })
        .exec();
      if (!member || !doc.memberId.equals(member._id)) {
        throw new ForbiddenException('You can only view your own installment obligations.');
      }
    }

    return toSafeObligation(doc, this.clock.getTodayIstIsoDate());
  }

  /**
   * Computes enrollment-level installment arrears summary for Payout Request & Maturity validation.
   */
  async getEnrollmentOutstandingSummary(
    enrollmentId: string,
    currentGroupMonth: number,
    session?: ClientSession,
  ): Promise<{
    totalDuePaise: number;
    totalPaidPaise: number;
    totalOutstandingPaise: number;
    previousMonthOutstandingPaise: number;
    currentMonthOutstandingPaise: number;
    overdueCount: number;
    partialCount: number;
  }> {
    const enrollmentObjectId = assertValidObjectId(enrollmentId, 'enrollment ID');
    const todayIst = this.clock.getTodayIstIsoDate();
    const obligations = await this.obligationModel
      .find({ enrollmentId: enrollmentObjectId }, null, session ? { session } : undefined)
      .exec();

    let totalDuePaise = 0;
    let totalPaidPaise = 0;
    let totalOutstandingPaise = 0;
    let previousMonthOutstandingPaise = 0;
    let currentMonthOutstandingPaise = 0;
    let overdueCount = 0;
    let partialCount = 0;

    for (const obl of obligations) {
      const outstanding = Math.max(0, obl.totalDuePaise - obl.paidAmountPaise);
      totalDuePaise += obl.totalDuePaise;
      totalPaidPaise += obl.paidAmountPaise;
      totalOutstandingPaise += outstanding;

      if (obl.monthNumber < currentGroupMonth) {
        previousMonthOutstandingPaise += outstanding;
      } else if (obl.monthNumber === currentGroupMonth) {
        currentMonthOutstandingPaise += outstanding;
      }

      if (outstanding > 0 && todayIst > obl.dueDate) {
        overdueCount += 1;
      }
      if (obl.paymentStatus === ObligationPaymentStatus.PARTIALLY_PAID) {
        partialCount += 1;
      }
    }

    return {
      totalDuePaise,
      totalPaidPaise,
      totalOutstandingPaise,
      previousMonthOutstandingPaise,
      currentMonthOutstandingPaise,
      overdueCount,
      partialCount,
    };
  }

  /**
   * Safely adjusts any already-generated unpaid future obligations (> confirmedPayoutMonth)
   * inside the disbursement transaction. Past & payout-month obligations are never altered.
   * Rejects if any future obligation already has advance payments allocated (unconfirmed policy).
   */
  async adjustFutureObligationsAfterPayoutInSession(
    group: GroupDocument,
    enrollment: EnrollmentDocument,
    confirmedPayoutMonth: number,
    actorUserId: string,
    session: ClientSession,
  ): Promise<{ adjustedCount: number }> {
    if (group.type !== GroupType.FIXED_CHIT) {
      return { adjustedCount: 0 };
    }
    const additionalPaise = group.monthlyInterestPaise ?? 0;
    const basePaise = group.baseContributionPaise ?? 0;
    if (additionalPaise === 0) {
      return { adjustedCount: 0 };
    }

    const futureObligations = await this.obligationModel
      .find(
        {
          enrollmentId: enrollment._id,
          monthNumber: { $gt: confirmedPayoutMonth },
        },
        null,
        { session },
      )
      .exec();

    let adjustedCount = 0;
    for (const obl of futureObligations) {
      if (obl.paidAmountPaise > 0) {
        throw new BadRequestException(
          `Cannot adjust already-paid future obligation ${obl.obligationCode} (month ${obl.monthNumber}). Advance post-payout payment adjustments require an approved policy.`,
        );
      }
      const nextTotalDue = basePaise + additionalPaise;
      if (
        obl.totalDuePaise !== nextTotalDue ||
        obl.additionalContributionPaise !== additionalPaise
      ) {
        const beforeTotal = obl.totalDuePaise;
        obl.additionalContributionPaise = additionalPaise;
        obl.totalDuePaise = nextTotalDue;
        await obl.save({ session });
        adjustedCount += 1;

        await this.auditService.record(
          {
            action: AuditAction.FUTURE_OBLIGATIONS_ADJUSTED,
            entityType: AuditEntityType.OBLIGATION,
            entityId: obl._id.toString(),
            actorUserId,
            actorRole: UserRole.ADMIN,
            groupId: group._id.toString(),
            beforeState: { totalDuePaise: beforeTotal },
            afterState: {
              totalDuePaise: nextTotalDue,
              additionalContributionPaise: additionalPaise,
              confirmedPayoutMonth,
            },
          },
          session,
        );
      }
    }

    return { adjustedCount };
  }

  private buildObligationFilter(
    query: ObligationQueryDto,
    todayIst: string,
  ): FilterQuery<MonthlyObligationDocument> {
    const filter: FilterQuery<MonthlyObligationDocument> = {};

    if (query.groupId) {
      filter.groupId = assertValidObjectId(query.groupId, 'group ID');
    }
    if (query.memberId) {
      filter.memberId = assertValidObjectId(query.memberId, 'member ID');
    }
    if (query.enrollmentId) {
      filter.enrollmentId = assertValidObjectId(query.enrollmentId, 'enrollment ID');
    }
    if (query.monthNumber !== undefined) {
      filter.monthNumber = query.monthNumber;
    }
    if (query.obligationMonth) {
      filter.obligationMonth = query.obligationMonth;
    }
    if (query.paymentStatus) {
      filter.paymentStatus = query.paymentStatus;
    }
    if (query.isOverdue === true) {
      filter.dueDate = { $lt: todayIst };
      filter.paymentStatus = { $ne: ObligationPaymentStatus.PAID };
    } else if (query.isOverdue === false) {
      filter.$or = [
        { dueDate: { $gte: todayIst } },
        { paymentStatus: ObligationPaymentStatus.PAID },
      ];
    }

    return filter;
  }
}
