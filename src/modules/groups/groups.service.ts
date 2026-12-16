import {
  BadRequestException,
  ConflictException,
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
} from '@/common/schemas/counter.schema';
import { AuthenticatedUser } from '@/common/types/authenticated-user.types';
import { calculateEndMonth, parseYearMonth } from '@/common/utils/date.util';
import {
  assertValidObjectId,
  escapeRegex,
  isMongoDuplicateKeyError,
} from '@/common/utils/mongo-error.util';
import { buildPaginationMeta, normalizePagination } from '@/common/utils/pagination.util';
import { runInTransaction } from '@/common/utils/transaction.util';
import { DomainEventAction, publishDomainEvent } from '@/common/events/domain-events';
import { AuditService } from '@/modules/audit/audit.service';
import { AuditAction, AuditEntityType } from '@/modules/audit/enums/audit-action.enum';
import { OCCUPIED_ENROLLMENT_STATUSES } from '@/modules/enrollments/enums/enrollment-status.enum';
import { Enrollment, EnrollmentDocument } from '@/modules/enrollments/schemas/enrollment.schema';
import { CreateGroupDto } from '@/modules/groups/dto/create-group.dto';
import { GroupQueryDto } from '@/modules/groups/dto/group-query.dto';
import { PreviewElaScheduleDto } from '@/modules/groups/dto/preview-ela-schedule.dto';
import { PreviewScheduleDto } from '@/modules/groups/dto/preview-schedule.dto';
import { UpdateGroupDto } from '@/modules/groups/dto/update-group.dto';
import { GroupStatus } from '@/modules/groups/enums/group-status.enum';
import {
  ElaCollectionFrequency,
  ElaScheduleMode,
  GroupType,
} from '@/modules/groups/enums/group-type.enum';
import { Group, GroupDocument } from '@/modules/groups/schemas/group.schema';
import {
  buildGroupSummaryBase,
  GroupDetailsView,
  GroupParticipationSummary,
  SafeGroupSummary,
  SchedulePreviewView,
} from '@/modules/groups/types/group.types';
import {
  calculateGroupSummary,
  FixedChitConfig,
  generatePayoutSchedule,
  PayoutScheduleItem,
  validateDurationMonths,
  validateFixedChitConfig,
} from '@/modules/groups/utils/chit-calculator.util';
import {
  buildElaSchedulePreview,
  ElaSchedulePreviewView,
  NormalizedElaCycle,
  validateAndNormalizeElaSchedule,
} from '@/modules/groups/utils/ela-chit.util';
import { Member, MemberDocument } from '@/modules/members/schemas/member.schema';
import { UserRole } from '@/modules/users/enums/user-role.enum';

export interface GroupEnrollmentRow {
  enrollmentId: string;
  enrollmentCode: string;
  enrollmentNumber: number;
  joiningMonthNumber: number;
  status: string;
  confirmedPayoutMonth: number | null;
  enrolledAt: Date;
  member: {
    id: string;
    memberCode: string;
    name: string;
    phoneNumber: string;
    status: string;
  };
}

@Injectable()
export class GroupsService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(Group.name) private readonly groupModel: Model<GroupDocument>,
    @InjectModel(Enrollment.name) private readonly enrollmentModel: Model<EnrollmentDocument>,
    @InjectModel(Member.name) private readonly memberModel: Model<MemberDocument>,
    @InjectModel(Counter.name) private readonly counterModel: Model<CounterDocument>,
    @Optional() private readonly auditService?: AuditService,
  ) {}

  previewElaSchedule(dto: PreviewElaScheduleDto): ElaSchedulePreviewView {
    return buildElaSchedulePreview({
      cycles: dto.elaCycles,
      durationCycles: dto.durationCycles,
      startMonth: dto.startMonth,
      collectionFrequency: dto.collectionFrequency,
    });
  }

  previewSchedule(dto: PreviewScheduleDto): SchedulePreviewView {
    validateDurationMonths(dto.durationMonths);
    const config: FixedChitConfig = {
      initialPayoutPaise: dto.initialPayoutPaise,
      baseContributionPaise: dto.baseContributionPaise,
      monthlyInterestPaise: dto.monthlyInterestPaise,
      durationMonths: dto.durationMonths,
      startMonth: dto.startMonth,
      dueDay: dto.dueDay,
    };

    const schedule = generatePayoutSchedule(config);
    const metrics = calculateGroupSummary(config, 0, 0);

    return {
      durationMonths: dto.durationMonths,
      startMonth: dto.startMonth,
      endMonth: metrics.endMonth,
      dueDay: dto.dueDay,
      initialPayoutPaise: dto.initialPayoutPaise,
      baseContributionPaise: dto.baseContributionPaise,
      monthlyInterestPaise: dto.monthlyInterestPaise,
      monthlyPayoutIncrementPaise: metrics.monthlyPayoutIncrementPaise,
      postPayoutAdditionalPaise: metrics.postPayoutAdditionalPaise,
      postPayoutContributionPaise: metrics.postPayoutContributionPaise,
      firstMonthPayoutPaise: metrics.firstMonthPayoutPaise,
      finalMonthPayoutPaise: metrics.finalMonthPayoutPaise,
      schedule,
    };
  }

  async create(dto: CreateGroupDto, actorUserId: string): Promise<GroupDetailsView> {
    if (dto.type === GroupType.FUND_CHIT || dto.type === GroupType.AMAVASAI_SAVINGS) {
      throw new BadRequestException(
        'Fund Chit groups must be created through the /fund-chit/groups workflow.',
      );
    }

    validateDurationMonths(dto.durationMonths);
    parseYearMonth(dto.startMonth);

    const fixedConfig = this.validateAndBuildGroupFinancialConfig(dto.type, {
      initialPayoutPaise: dto.initialPayoutPaise ?? null,
      baseContributionPaise: dto.baseContributionPaise ?? null,
      monthlyInterestPaise: dto.monthlyInterestPaise ?? null,
      durationMonths: dto.durationMonths,
      startMonth: dto.startMonth,
      dueDay: dto.dueDay,
    });

    const elaSchedule: NormalizedElaCycle[] | null =
      dto.type === GroupType.ELA_CHIT
        ? validateAndNormalizeElaSchedule(dto.elaCycles, dto.durationMonths, dto.startMonth)
        : null;

    return runInTransaction(this.connection, async (session) => {
      const groupCode = dto.groupCode
        ? dto.groupCode.trim().toUpperCase()
        : await generateNextFormattedCode(this.counterModel, 'GROUP', 'GRP', session);

      try {
        const [created] = await this.groupModel.create(
          [
            {
              groupCode,
              name: dto.name.trim(),
              description: dto.description ? dto.description.trim() : null,
              type: dto.type,
              initialPayoutPaise: fixedConfig ? fixedConfig.initialPayoutPaise : null,
              baseContributionPaise: fixedConfig ? fixedConfig.baseContributionPaise : null,
              monthlyInterestPaise: fixedConfig ? fixedConfig.monthlyInterestPaise : null,
              durationMonths: dto.durationMonths,
              startMonth: dto.startMonth.trim(),
              dueDay: dto.dueDay,
              currency: 'INR',
              status: GroupStatus.DRAFT,
              calculationVersion: 1,
              collectionFrequency:
                dto.type === GroupType.ELA_CHIT
                  ? (dto.collectionFrequency ?? ElaCollectionFrequency.MONTHLY)
                  : null,
              scheduleMode:
                dto.type === GroupType.ELA_CHIT
                  ? (dto.scheduleMode ?? ElaScheduleMode.MANUAL)
                  : null,
              templateKey: dto.type === GroupType.ELA_CHIT ? dto.templateKey?.trim() || null : null,
              elaSchedule,
              activatedAt: null,
              createdBy: new Types.ObjectId(actorUserId),
              updatedBy: new Types.ObjectId(actorUserId),
            },
          ],
          { session },
        );

        if (!created) {
          throw new Error('Failed to create savings group.');
        }

        if (dto.type === GroupType.ELA_CHIT && this.auditService) {
          await this.auditService.record(
            {
              action: AuditAction.ELA_CHIT_DRAFT_CREATED,
              entityType: AuditEntityType.GROUP,
              entityId: created._id.toString(),
              actorUserId,
              groupId: created._id.toString(),
              afterState: {
                groupCode: created.groupCode,
                name: created.name,
                type: created.type,
                status: created.status,
                durationMonths: created.durationMonths,
                scheduleMode: created.scheduleMode,
                templateKey: created.templateKey,
                cycleCount: elaSchedule?.length ?? 0,
              },
            },
            session,
          );
        }

        return this.toGroupDetailsView(created, session);
      } catch (error: unknown) {
        if (isMongoDuplicateKeyError(error)) {
          throw new ConflictException(`Group code "${groupCode}" already exists.`);
        }
        throw error;
      }
    });
  }

  async findAll(
    query: GroupQueryDto,
    actor: AuthenticatedUser,
  ): Promise<PaginatedResult<SafeGroupSummary>> {
    const { page, limit, skip } = normalizePagination(query.page, query.limit);
    const filter: FilterQuery<GroupDocument> = {};

    if (query.type) {
      filter.type = query.type;
    }
    if (query.status) {
      filter.status = query.status;
    }
    if (query.search && query.search.trim().length > 0) {
      const pattern = new RegExp(escapeRegex(query.search.trim()), 'i');
      filter.$or = [{ name: pattern }, { groupCode: pattern }];
    }

    if (actor.role === UserRole.MEMBER) {
      const memberGroupIds = await this.getMemberEnrolledGroupIds(actor.userId);
      filter._id = { $in: memberGroupIds };
      filter.$nor = [{ type: GroupType.ELA_CHIT, status: GroupStatus.DRAFT }];
    }

    const [docs, total] = await Promise.all([
      this.groupModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).exec(),
      this.groupModel.countDocuments(filter).exec(),
    ]);

    const participationMap = await this.computeParticipationBatch(docs.map((g) => g._id));

    const items = docs.map((group) => {
      const participation = participationMap.get(group._id.toString()) ?? {
        durationMonths: group.durationMonths,
        distinctMemberCount: 0,
        totalEnrollments: 0,
      };
      return this.toSafeGroupSummary(group, participation);
    });

    return {
      items,
      meta: buildPaginationMeta(page, limit, total),
      message: 'Groups retrieved successfully',
    };
  }

  async findById(id: string, actor: AuthenticatedUser): Promise<GroupDetailsView> {
    const objectId = assertValidObjectId(id, 'group ID');
    const group = await this.groupModel.findById(objectId).exec();
    if (!group) {
      throw new NotFoundException('Group not found.');
    }

    if (actor.role === UserRole.MEMBER) {
      if (group.type === GroupType.ELA_CHIT && group.status === GroupStatus.DRAFT) {
        throw new ForbiddenException('Unpublished draft groups are not accessible to members.');
      }
      await this.assertMemberEnrolledInGroup(actor.userId, objectId);
    }

    return this.toGroupDetailsView(group);
  }

  async getSchedule(id: string, actor: AuthenticatedUser): Promise<PayoutScheduleItem[]> {
    const objectId = assertValidObjectId(id, 'group ID');
    const group = await this.groupModel.findById(objectId).exec();
    if (!group) {
      throw new NotFoundException('Group not found.');
    }

    if (actor.role === UserRole.MEMBER) {
      if (group.type === GroupType.ELA_CHIT && group.status === GroupStatus.DRAFT) {
        throw new ForbiddenException('Unpublished draft groups are not accessible to members.');
      }
      await this.assertMemberEnrolledInGroup(actor.userId, objectId);
    }

    if (group.type !== GroupType.FIXED_CHIT) {
      throw new BadRequestException(
        'Monthly chit payout schedules are only generated for FIXED_CHIT groups.',
      );
    }

    const config = this.extractFixedConfigOrThrow(group);
    return generatePayoutSchedule(config);
  }

  async update(id: string, dto: UpdateGroupDto, actorUserId: string): Promise<GroupDetailsView> {
    const objectId = assertValidObjectId(id, 'group ID');

    return runInTransaction(this.connection, async (session) => {
      const group = await this.groupModel.findById(objectId, null, { session }).exec();
      if (!group) {
        throw new NotFoundException('Group not found.');
      }

      if (group.status === GroupStatus.COMPLETED || group.status === GroupStatus.CANCELLED) {
        throw new BadRequestException(`Cannot modify a group in ${group.status} status.`);
      }

      const touchesFinancialFields =
        dto.initialPayoutPaise !== undefined ||
        dto.baseContributionPaise !== undefined ||
        dto.monthlyInterestPaise !== undefined ||
        dto.durationMonths !== undefined ||
        dto.startMonth !== undefined ||
        dto.dueDay !== undefined ||
        dto.elaCycles !== undefined ||
        dto.collectionFrequency !== undefined ||
        dto.scheduleMode !== undefined ||
        dto.templateKey !== undefined;

      if (group.status !== GroupStatus.DRAFT && touchesFinancialFields) {
        throw new BadRequestException(
          'Financial configuration and duration cannot be modified after a group is activated.',
        );
      }

      if (dto.name !== undefined) {
        group.name = dto.name.trim();
      }
      if (dto.description !== undefined) {
        group.description = dto.description ? dto.description.trim() : null;
      }

      if (group.status === GroupStatus.DRAFT && touchesFinancialFields) {
        const nextDuration = dto.durationMonths ?? group.durationMonths;
        validateDurationMonths(nextDuration);

        // Total enrollment count is unlimited, but existing joiningMonthNumber values must stay <= durationMonths
        const existingEnrollments = await this.enrollmentModel
          .find(
            {
              groupId: objectId,
              status: { $in: OCCUPIED_ENROLLMENT_STATUSES },
            },
            { joiningMonthNumber: 1 },
            { session },
          )
          .exec();

        const maxJoiningMonth = existingEnrollments.reduce(
          (max, e) => (e.joiningMonthNumber > max ? e.joiningMonthNumber : max),
          0,
        );
        if (nextDuration < maxJoiningMonth) {
          throw new BadRequestException(
            `Cannot reduce durationMonths to ${nextDuration}: an existing enrollment joins in month ${maxJoiningMonth}.`,
          );
        }

        const nextStartMonth = dto.startMonth ? dto.startMonth.trim() : group.startMonth;
        const nextDueDay = dto.dueDay ?? group.dueDay;
        parseYearMonth(nextStartMonth);

        if (group.type === GroupType.ELA_CHIT) {
          const nextCycles = dto.elaCycles ?? group.elaSchedule;
          const normalizedEla = validateAndNormalizeElaSchedule(
            nextCycles,
            nextDuration,
            nextStartMonth,
          );
          group.durationMonths = nextDuration;
          group.startMonth = nextStartMonth;
          group.dueDay = nextDueDay;
          group.elaSchedule = normalizedEla;
          if (dto.collectionFrequency !== undefined) {
            group.collectionFrequency = dto.collectionFrequency;
          }
          if (dto.scheduleMode !== undefined) {
            group.scheduleMode = dto.scheduleMode;
          }
          if (dto.templateKey !== undefined) {
            group.templateKey = dto.templateKey?.trim() || null;
          }
        } else {
          const nextInitialPayout = dto.initialPayoutPaise ?? group.initialPayoutPaise ?? null;
          const nextBaseContribution =
            dto.baseContributionPaise ?? group.baseContributionPaise ?? null;
          const nextMonthlyInterest =
            dto.monthlyInterestPaise ?? group.monthlyInterestPaise ?? null;

          const validatedConfig = this.validateAndBuildGroupFinancialConfig(group.type, {
            initialPayoutPaise: nextInitialPayout,
            baseContributionPaise: nextBaseContribution,
            monthlyInterestPaise: nextMonthlyInterest,
            durationMonths: nextDuration,
            startMonth: nextStartMonth,
            dueDay: nextDueDay,
          });

          group.durationMonths = nextDuration;
          group.startMonth = nextStartMonth;
          group.dueDay = nextDueDay;
          if (validatedConfig) {
            group.initialPayoutPaise = validatedConfig.initialPayoutPaise;
            group.baseContributionPaise = validatedConfig.baseContributionPaise;
            group.monthlyInterestPaise = validatedConfig.monthlyInterestPaise;
          }
        }
      }

      group.updatedBy = new Types.ObjectId(actorUserId);
      const saved = await group.save({ session });

      if (saved.type === GroupType.ELA_CHIT && this.auditService) {
        await this.auditService.record(
          {
            action: AuditAction.ELA_CHIT_DRAFT_UPDATED,
            entityType: AuditEntityType.GROUP,
            entityId: saved._id.toString(),
            actorUserId,
            groupId: saved._id.toString(),
            afterState: {
              groupCode: saved.groupCode,
              name: saved.name,
              durationMonths: saved.durationMonths,
              startMonth: saved.startMonth,
              cycleCount: saved.elaSchedule?.length ?? 0,
            },
          },
          session,
        );
      }

      return this.toGroupDetailsView(saved, session);
    });
  }

  async activate(id: string, actorUserId: string): Promise<GroupDetailsView> {
    const objectId = assertValidObjectId(id, 'group ID');

    return runInTransaction(this.connection, async (session) => {
      const group = await this.groupModel.findById(objectId, null, { session }).exec();
      if (!group) {
        throw new NotFoundException('Group not found.');
      }

      if (group.type === GroupType.ELA_CHIT) {
        throw new ForbiddenException(
          'Ela Chit activation and live auction/financial operations are disabled pending approved auction, dividend, commission, and legal rules.',
        );
      }

      if (group.status !== GroupStatus.DRAFT) {
        throw new BadRequestException(
          `Group cannot be activated from ${group.status} status. Only DRAFT groups can be activated.`,
        );
      }

      validateDurationMonths(group.durationMonths);

      // Provisional safety restriction: empty group activation remains an unconfirmed policy
      const enrolledCount = await this.enrollmentModel
        .countDocuments({
          groupId: objectId,
          status: { $in: OCCUPIED_ENROLLMENT_STATUSES },
        })
        .session(session)
        .exec();

      if (enrolledCount === 0) {
        throw new BadRequestException(
          'Empty group activation is pending policy confirmation. Enroll at least 1 member chit before activating this group.',
        );
      }

      if (group.type === GroupType.FIXED_CHIT) {
        const config = this.extractFixedConfigOrThrow(group);
        generatePayoutSchedule(config);
      }

      group.status = GroupStatus.ACTIVE;
      group.activatedAt = new Date();
      group.updatedBy = new Types.ObjectId(actorUserId);
      const saved = await group.save({ session });

      publishDomainEvent(session, {
        action: DomainEventAction.REGULAR_GROUP_ACTIVATED,
        entityType: 'GROUP',
        entityId: saved._id.toString(),
        actorUserId,
        groupId: saved._id.toString(),
        afterState: { groupCode: saved.groupCode, groupName: saved.name },
      });

      return this.toGroupDetailsView(saved, session);
    });
  }

  async findEnrollmentsByGroupId(id: string): Promise<GroupEnrollmentRow[]> {
    const objectId = assertValidObjectId(id, 'group ID');
    const groupExists = await this.groupModel.exists({ _id: objectId }).exec();
    if (!groupExists) {
      throw new NotFoundException('Group not found.');
    }

    const enrollments = await this.enrollmentModel
      .find({ groupId: objectId })
      .sort({ enrollmentNumber: 1, createdAt: 1 })
      .exec();

    if (enrollments.length === 0) {
      return [];
    }

    const memberIds = Array.from(new Set(enrollments.map((e) => e.memberId.toString()))).map(
      (mid) => new Types.ObjectId(mid),
    );
    const members = await this.memberModel.find({ _id: { $in: memberIds } }).exec();
    const memberMap = new Map(members.map((m) => [m._id.toString(), m]));

    return enrollments.map((enrollment) => {
      const member = memberMap.get(enrollment.memberId.toString());
      return {
        enrollmentId: enrollment._id.toString(),
        enrollmentCode: enrollment.enrollmentCode,
        enrollmentNumber: enrollment.enrollmentNumber,
        joiningMonthNumber: enrollment.joiningMonthNumber,
        status: enrollment.status,
        confirmedPayoutMonth: enrollment.confirmedPayoutMonth ?? null,
        enrolledAt: enrollment.enrolledAt,
        member: {
          id: member?._id.toString() ?? enrollment.memberId.toString(),
          memberCode: member?.memberCode ?? '',
          name: member?.name ?? '',
          phoneNumber: member?.phoneNumber ?? '',
          status: member?.status ?? '',
        },
      };
    });
  }

  private validateAndBuildGroupFinancialConfig(
    type: GroupType,
    input: {
      initialPayoutPaise: number | null;
      baseContributionPaise: number | null;
      monthlyInterestPaise: number | null;
      durationMonths: number;
      startMonth: string;
      dueDay: number;
    },
  ): FixedChitConfig | null {
    if (type !== GroupType.FIXED_CHIT) {
      return null;
    }

    if (
      input.initialPayoutPaise === null ||
      input.baseContributionPaise === null ||
      input.monthlyInterestPaise === null
    ) {
      throw new BadRequestException(
        'FIXED_CHIT groups require initialPayoutPaise, baseContributionPaise, and monthlyInterestPaise.',
      );
    }

    const config: FixedChitConfig = {
      initialPayoutPaise: input.initialPayoutPaise,
      baseContributionPaise: input.baseContributionPaise,
      monthlyInterestPaise: input.monthlyInterestPaise,
      durationMonths: input.durationMonths,
      startMonth: input.startMonth,
      dueDay: input.dueDay,
    };
    validateFixedChitConfig(config);
    return config;
  }

  private extractFixedConfigOrThrow(group: GroupDocument): FixedChitConfig {
    if (
      group.initialPayoutPaise === null ||
      group.baseContributionPaise === null ||
      group.monthlyInterestPaise === null
    ) {
      throw new BadRequestException(
        'Group is missing required fixed chit financial configuration.',
      );
    }
    return {
      initialPayoutPaise: group.initialPayoutPaise,
      baseContributionPaise: group.baseContributionPaise,
      monthlyInterestPaise: group.monthlyInterestPaise,
      durationMonths: group.durationMonths,
      startMonth: group.startMonth,
      dueDay: group.dueDay,
    };
  }

  private async toGroupDetailsView(
    group: GroupDocument,
    session?: ClientSession,
  ): Promise<GroupDetailsView> {
    const activeEnrollments = await this.enrollmentModel
      .find(
        {
          groupId: group._id,
          status: { $in: OCCUPIED_ENROLLMENT_STATUSES },
        },
        { memberId: 1 },
        { session },
      )
      .exec();

    const totalEnrollments = activeEnrollments.length;
    const distinctMemberCount = new Set(activeEnrollments.map((e) => e.memberId.toString())).size;
    const participation: GroupParticipationSummary = {
      durationMonths: group.durationMonths,
      distinctMemberCount,
      totalEnrollments,
    };

    const summary = this.toSafeGroupSummary(group, participation);
    const payoutSchedule =
      group.type === GroupType.FIXED_CHIT
        ? generatePayoutSchedule(this.extractFixedConfigOrThrow(group))
        : null;
    const elaSchedule: NormalizedElaCycle[] | null =
      group.type === GroupType.ELA_CHIT
        ? (group.elaSchedule ?? []).map((c) => ({
            cycleNumber: c.cycleNumber,
            dueDate: c.dueDate ?? null,
            monthLabel: c.monthLabel ?? null,
            contributionPaise: c.contributionPaise,
            scheduledPayoutPaise: c.scheduledPayoutPaise,
          }))
        : null;

    return {
      ...summary,
      payoutSchedule,
      elaSchedule,
    };
  }

  private toSafeGroupSummary(
    group: GroupDocument,
    participation: GroupParticipationSummary,
  ): SafeGroupSummary {
    if (group.type === GroupType.FIXED_CHIT) {
      const config = this.extractFixedConfigOrThrow(group);
      const metrics = calculateGroupSummary(
        config,
        participation.totalEnrollments,
        participation.distinctMemberCount,
      );
      return buildGroupSummaryBase(group, participation, metrics.endMonth, {
        monthlyPayoutIncrementPaise: metrics.monthlyPayoutIncrementPaise,
        postPayoutAdditionalPaise: metrics.postPayoutAdditionalPaise,
        postPayoutContributionPaise: metrics.postPayoutContributionPaise,
        firstMonthPayoutPaise: metrics.firstMonthPayoutPaise,
        finalMonthPayoutPaise: metrics.finalMonthPayoutPaise,
      });
    }

    const endMonth = calculateEndMonth(group.startMonth, group.durationMonths);
    if (group.type === GroupType.ELA_CHIT) {
      const cycles = group.elaSchedule ?? [];
      const firstCycle = cycles[0];
      const lastCycle = cycles[cycles.length - 1];
      return buildGroupSummaryBase(group, participation, endMonth, undefined, {
        baseContributionPaise: firstCycle ? firstCycle.contributionPaise : null,
        firstMonthPayoutPaise: firstCycle ? firstCycle.scheduledPayoutPaise : null,
        finalMonthPayoutPaise: lastCycle ? lastCycle.scheduledPayoutPaise : null,
      });
    }
    return buildGroupSummaryBase(group, participation, endMonth);
  }

  private async computeParticipationBatch(
    groupIds: Types.ObjectId[],
  ): Promise<Map<string, GroupParticipationSummary>> {
    if (groupIds.length === 0) {
      return new Map();
    }

    const [groups, enrollments] = await Promise.all([
      this.groupModel.find({ _id: { $in: groupIds } }, { _id: 1, durationMonths: 1 }).exec(),
      this.enrollmentModel
        .find(
          {
            groupId: { $in: groupIds },
            status: { $in: OCCUPIED_ENROLLMENT_STATUSES },
          },
          { groupId: 1, memberId: 1 },
        )
        .exec(),
    ]);

    const perGroupStats = new Map<string, { totalEnrollments: number; members: Set<string> }>();
    for (const enrollment of enrollments) {
      const gid = enrollment.groupId.toString();
      const entry = perGroupStats.get(gid) ?? { totalEnrollments: 0, members: new Set<string>() };
      entry.totalEnrollments += 1;
      entry.members.add(enrollment.memberId.toString());
      perGroupStats.set(gid, entry);
    }

    const result = new Map<string, GroupParticipationSummary>();
    for (const group of groups) {
      const gid = group._id.toString();
      const stat = perGroupStats.get(gid);
      result.set(gid, {
        durationMonths: group.durationMonths,
        distinctMemberCount: stat?.members.size ?? 0,
        totalEnrollments: stat?.totalEnrollments ?? 0,
      });
    }
    return result;
  }

  private async getMemberEnrolledGroupIds(userId: string): Promise<Types.ObjectId[]> {
    const member = await this.memberModel.findOne({ userId: new Types.ObjectId(userId) }).exec();
    if (!member) {
      return [];
    }
    return this.enrollmentModel
      .distinct('groupId', {
        memberId: member._id,
        status: { $in: OCCUPIED_ENROLLMENT_STATUSES },
      })
      .exec();
  }

  private async assertMemberEnrolledInGroup(
    userId: string,
    groupId: Types.ObjectId,
  ): Promise<void> {
    const member = await this.memberModel.findOne({ userId: new Types.ObjectId(userId) }).exec();
    if (!member) {
      throw new ForbiddenException('You do not have access to this group.');
    }
    const enrolled = await this.enrollmentModel
      .exists({
        memberId: member._id,
        groupId,
        status: { $in: OCCUPIED_ENROLLMENT_STATUSES },
      })
      .exec();
    if (!enrolled) {
      throw new ForbiddenException('You can only access groups in which you are enrolled.');
    }
  }
}
