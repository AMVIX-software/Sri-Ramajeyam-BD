import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { Connection, FilterQuery, Model, Types } from 'mongoose';
import { PaginatedResult } from '@/common/interceptors/response.interceptor';
import {
  Counter,
  CounterDocument,
  generateNextFormattedCode,
  generateNextGroupEnrollmentNumber,
} from '@/common/schemas/counter.schema';
import { BusinessClockService } from '@/common/services/business-clock.service';
import { AuthenticatedUser } from '@/common/types/authenticated-user.types';
import { getCalendarMonthDifference } from '@/common/utils/date.util';
import { assertValidObjectId, isMongoDuplicateKeyError } from '@/common/utils/mongo-error.util';
import { buildPaginationMeta, normalizePagination } from '@/common/utils/pagination.util';
import { runInTransaction } from '@/common/utils/transaction.util';
import { DomainEventAction, publishDomainEvent } from '@/common/events/domain-events';
import { CreateEnrollmentDto } from '@/modules/enrollments/dto/create-enrollment.dto';
import { EnrollmentQueryDto } from '@/modules/enrollments/dto/enrollment-query.dto';
import { PreviewLateJoiningDto } from '@/modules/enrollments/dto/preview-late-joining.dto';
import { UpdateEnrollmentDto } from '@/modules/enrollments/dto/update-enrollment.dto';
import { EnrollmentStatus } from '@/modules/enrollments/enums/enrollment-status.enum';
import { Enrollment, EnrollmentDocument } from '@/modules/enrollments/schemas/enrollment.schema';
import {
  EnrollmentDetailsView,
  toSafeEnrollment,
} from '@/modules/enrollments/types/enrollment.types';
import { GroupStatus } from '@/modules/groups/enums/group-status.enum';
import { GroupType } from '@/modules/groups/enums/group-type.enum';
import { Group, GroupDocument } from '@/modules/groups/schemas/group.schema';
import {
  calculateLateEnrollmentDues,
  calculateMonthlyContribution,
  LateEnrollmentCalculationResult,
} from '@/modules/groups/utils/chit-calculator.util';
import { MemberStatus } from '@/modules/members/enums/member-status.enum';
import { Member, MemberDocument } from '@/modules/members/schemas/member.schema';
import { ObligationsService } from '@/modules/obligations/obligations.service';
import { UserRole } from '@/modules/users/enums/user-role.enum';

@Injectable()
export class EnrollmentsService {
  private readonly clock: BusinessClockService;

  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(Enrollment.name) private readonly enrollmentModel: Model<EnrollmentDocument>,
    @InjectModel(Member.name) private readonly memberModel: Model<MemberDocument>,
    @InjectModel(Group.name) private readonly groupModel: Model<GroupDocument>,
    @InjectModel(Counter.name) private readonly counterModel: Model<CounterDocument>,
    private readonly obligationsService: ObligationsService,
    @Optional() clock?: BusinessClockService,
  ) {
    this.clock = clock ?? new BusinessClockService();
  }

  async previewLateJoining(dto: PreviewLateJoiningDto): Promise<LateEnrollmentCalculationResult> {
    const groupObjectId = assertValidObjectId(dto.groupId, 'group ID');
    const group = await this.groupModel.findById(groupObjectId).exec();
    if (!group) {
      throw new NotFoundException('Group not found.');
    }
    if (group.type !== GroupType.FIXED_CHIT || group.baseContributionPaise === null) {
      throw new BadRequestException(
        'Late-enrollment installment preview applies only to FIXED_CHIT groups.',
      );
    }

    return calculateLateEnrollmentDues(
      {
        baseContributionPaise: group.baseContributionPaise,
        durationMonths: group.durationMonths,
        startMonth: group.startMonth,
        dueDay: group.dueDay,
      },
      dto.joiningMonthNumber,
      dto.chitCount ?? 1,
    );
  }

  async create(dto: CreateEnrollmentDto, actorUserId: string): Promise<EnrollmentDetailsView> {
    const memberObjectId = assertValidObjectId(dto.memberId, 'member ID');
    const groupObjectId = assertValidObjectId(dto.groupId, 'group ID');

    const createdDoc = await runInTransaction(this.connection, async (session) => {
      const [member, group] = await Promise.all([
        this.memberModel.findById(memberObjectId, null, { session }).exec(),
        this.groupModel.findById(groupObjectId, null, { session }).exec(),
      ]);

      if (!member) {
        throw new NotFoundException('Member not found.');
      }
      if (member.status !== MemberStatus.ACTIVE) {
        throw new BadRequestException('Cannot enroll an inactive member.');
      }
      if (!group) {
        throw new NotFoundException('Group not found.');
      }
      if (group.type === GroupType.ELA_CHIT) {
        throw new BadRequestException(
          'Enrollments for ELA_CHIT groups are disabled pending approved auction and financial policies.',
        );
      }
      if (group.status !== GroupStatus.DRAFT && group.status !== GroupStatus.ACTIVE) {
        throw new BadRequestException(
          `Enrollments are permitted only in DRAFT or ACTIVE groups (current status: ${group.status}).`,
        );
      }

      const joiningMonthNumber = this.resolveAndValidateJoiningMonth(group, dto.joiningMonthNumber);

      // Unlimited enrollments allowed; sequential number generated atomically per group
      const [enrollmentCode, enrollmentNumber] = await Promise.all([
        generateNextFormattedCode(this.counterModel, 'ENROLLMENT', 'ENR', session),
        generateNextGroupEnrollmentNumber(this.counterModel, groupObjectId.toString(), session),
      ]);

      try {
        const [created] = await this.enrollmentModel.create(
          [
            {
              enrollmentCode,
              enrollmentNumber,
              memberId: memberObjectId,
              groupId: groupObjectId,
              enrolledAt: dto.enrolledAt ? new Date(dto.enrolledAt) : new Date(),
              joiningMonthNumber,
              status: EnrollmentStatus.ACTIVE,
              confirmedPayoutMonth: null,
              createdBy: new Types.ObjectId(actorUserId),
              updatedBy: new Types.ObjectId(actorUserId),
            },
          ],
          { session },
        );

        if (!created) {
          throw new Error('Failed to create enrollment record.');
        }

        // Atomically generate applicable previous & joining month obligations when enrolling into an ACTIVE fixed-chit group
        if (group.status === GroupStatus.ACTIVE && group.type === GroupType.FIXED_CHIT) {
          await this.obligationsService.generateForEnrollmentInSession(
            group,
            created,
            joiningMonthNumber,
            actorUserId,
            session,
          );
        }

        publishDomainEvent(session, {
          action: DomainEventAction.REGULAR_ENROLLMENT_CREATED,
          entityType: 'ENROLLMENT',
          entityId: created._id.toString(),
          actorUserId,
          groupId: group._id.toString(),
          enrollmentId: created._id.toString(),
          memberId: member._id.toString(),
          afterState: { enrollmentCode, groupName: group.name },
        });

        return { created, member, group };
      } catch (error: unknown) {
        if (isMongoDuplicateKeyError(error)) {
          throw new ConflictException('Enrollment number conflict occurred. Please retry.');
        }
        throw error;
      }
    });

    return this.buildEnrollmentView(createdDoc.created, createdDoc.member, createdDoc.group);
  }

  async findAll(query: EnrollmentQueryDto): Promise<PaginatedResult<EnrollmentDetailsView>> {
    const { page, limit, skip } = normalizePagination(query.page, query.limit);
    const filter: FilterQuery<EnrollmentDocument> = {};

    if (query.groupId) {
      filter.groupId = assertValidObjectId(query.groupId, 'group ID');
    }
    if (query.memberId) {
      filter.memberId = assertValidObjectId(query.memberId, 'member ID');
    }
    if (query.status) {
      filter.status = query.status;
    }

    const [docs, total] = await Promise.all([
      this.enrollmentModel
        .find(filter)
        .sort({ createdAt: -1, enrollmentNumber: 1 })
        .skip(skip)
        .limit(limit)
        .exec(),
      this.enrollmentModel.countDocuments(filter).exec(),
    ]);

    const views = await this.hydrateEnrollmentViews(docs);

    return {
      items: views,
      meta: buildPaginationMeta(page, limit, total),
      message: 'Enrollments retrieved successfully',
    };
  }

  async findMyEnrollments(userId: string): Promise<EnrollmentDetailsView[]> {
    const userObjectId = assertValidObjectId(userId, 'user ID');
    const member = await this.memberModel.findOne({ userId: userObjectId }).exec();
    if (!member) {
      throw new NotFoundException('No member profile is linked to your account.');
    }

    const docs = await this.enrollmentModel
      .find({ memberId: member._id })
      .sort({ groupId: 1, enrollmentNumber: 1 })
      .exec();

    return this.hydrateEnrollmentViews(docs);
  }

  async findById(id: string, actor: AuthenticatedUser): Promise<EnrollmentDetailsView> {
    const objectId = assertValidObjectId(id, 'enrollment ID');
    const enrollment = await this.enrollmentModel.findById(objectId).exec();
    if (!enrollment) {
      throw new NotFoundException('Enrollment not found.');
    }

    if (actor.role === UserRole.MEMBER) {
      const ownMember = await this.memberModel
        .findOne({ userId: new Types.ObjectId(actor.userId) })
        .exec();
      if (!ownMember || !enrollment.memberId.equals(ownMember._id)) {
        throw new ForbiddenException('You can only view your own enrollment records.');
      }
    }

    const [view] = await this.hydrateEnrollmentViews([enrollment]);
    if (!view) {
      throw new NotFoundException('Enrollment not found.');
    }
    return view;
  }

  async update(
    id: string,
    dto: UpdateEnrollmentDto,
    actorUserId: string,
  ): Promise<EnrollmentDetailsView> {
    const objectId = assertValidObjectId(id, 'enrollment ID');

    const result = await runInTransaction(this.connection, async (session) => {
      const enrollment = await this.enrollmentModel.findById(objectId, null, { session }).exec();
      if (!enrollment) {
        throw new NotFoundException('Enrollment not found.');
      }
      if (enrollment.status !== EnrollmentStatus.ACTIVE) {
        throw new BadRequestException(
          `Only ACTIVE enrollments can be updated (current status: ${enrollment.status}).`,
        );
      }

      const [member, group] = await Promise.all([
        this.memberModel.findById(enrollment.memberId, null, { session }).exec(),
        this.groupModel.findById(enrollment.groupId, null, { session }).exec(),
      ]);

      if (!group) {
        throw new NotFoundException('Associated group not found.');
      }
      if (group.status !== GroupStatus.DRAFT) {
        throw new BadRequestException(
          'Enrollment metadata cannot be modified after the group has been activated.',
        );
      }

      if (dto.joiningMonthNumber !== undefined) {
        if (
          !Number.isInteger(dto.joiningMonthNumber) ||
          dto.joiningMonthNumber < 1 ||
          dto.joiningMonthNumber > group.durationMonths
        ) {
          throw new BadRequestException(
            `joiningMonthNumber (${dto.joiningMonthNumber}) must be between 1 and ${group.durationMonths}.`,
          );
        }
        enrollment.joiningMonthNumber = dto.joiningMonthNumber;
      }

      if (dto.enrolledAt !== undefined) {
        enrollment.enrolledAt = new Date(dto.enrolledAt);
      }

      enrollment.updatedBy = new Types.ObjectId(actorUserId);
      const saved = await enrollment.save({ session });
      return { saved, member, group };
    });

    return this.buildEnrollmentView(result.saved, result.member, result.group);
  }

  async cancel(id: string, actorUserId: string): Promise<EnrollmentDetailsView> {
    const objectId = assertValidObjectId(id, 'enrollment ID');

    const result = await runInTransaction(this.connection, async (session) => {
      const enrollment = await this.enrollmentModel.findById(objectId, null, { session }).exec();
      if (!enrollment) {
        throw new NotFoundException('Enrollment not found.');
      }
      if (enrollment.status === EnrollmentStatus.CANCELLED) {
        throw new BadRequestException('Enrollment is already cancelled.');
      }

      const [member, group] = await Promise.all([
        this.memberModel.findById(enrollment.memberId, null, { session }).exec(),
        this.groupModel.findById(enrollment.groupId, null, { session }).exec(),
      ]);

      if (!group) {
        throw new NotFoundException('Associated group not found.');
      }
      if (group.status !== GroupStatus.DRAFT) {
        throw new BadRequestException(
          'Active group enrollment cancellation requires Phase 4/5 settlement rules and is blocked in Phase 3.',
        );
      }

      enrollment.status = EnrollmentStatus.CANCELLED;
      enrollment.updatedBy = new Types.ObjectId(actorUserId);
      const saved = await enrollment.save({ session });
      return { saved, member, group };
    });

    return this.buildEnrollmentView(result.saved, result.member, result.group);
  }

  private resolveAndValidateJoiningMonth(
    group: GroupDocument,
    requestedJoiningMonth?: number,
  ): number {
    if (requestedJoiningMonth !== undefined) {
      if (
        !Number.isInteger(requestedJoiningMonth) ||
        requestedJoiningMonth < 1 ||
        requestedJoiningMonth > group.durationMonths
      ) {
        throw new BadRequestException(
          `joiningMonthNumber (${requestedJoiningMonth}) must be between 1 and group duration ${group.durationMonths}. Enrollment after the group term ends is not permitted.`,
        );
      }
      return requestedJoiningMonth;
    }

    if (group.status === GroupStatus.DRAFT) {
      return 1;
    }

    const currentIstMonth = this.clock.getCurrentIstYearMonth();
    const derivedMonth = getCalendarMonthDifference(group.startMonth, currentIstMonth);
    if (derivedMonth < 1) {
      return 1;
    }
    if (derivedMonth > group.durationMonths) {
      throw new BadRequestException(
        `Group term (${group.durationMonths} months from ${group.startMonth}) has already ended. Enrollment is closed without an approved extension policy.`,
      );
    }
    return derivedMonth;
  }

  private async hydrateEnrollmentViews(
    enrollments: EnrollmentDocument[],
  ): Promise<EnrollmentDetailsView[]> {
    if (enrollments.length === 0) {
      return [];
    }

    const memberIds = Array.from(new Set(enrollments.map((e) => e.memberId.toString()))).map(
      (id) => new Types.ObjectId(id),
    );
    const groupIds = Array.from(new Set(enrollments.map((e) => e.groupId.toString()))).map(
      (id) => new Types.ObjectId(id),
    );

    const [members, groups] = await Promise.all([
      this.memberModel.find({ _id: { $in: memberIds } }).exec(),
      this.groupModel.find({ _id: { $in: groupIds } }).exec(),
    ]);

    const memberMap = new Map(members.map((m) => [m._id.toString(), m]));
    const groupMap = new Map(groups.map((g) => [g._id.toString(), g]));

    return enrollments.map((enrollment) =>
      this.buildEnrollmentView(
        enrollment,
        memberMap.get(enrollment.memberId.toString()) ?? null,
        groupMap.get(enrollment.groupId.toString()) ?? null,
      ),
    );
  }

  private buildEnrollmentView(
    enrollment: EnrollmentDocument,
    member: MemberDocument | null,
    group: GroupDocument | null,
  ): EnrollmentDetailsView {
    let currentMonthContributionPaise: number | null = null;
    let lateEnrollmentPreview: LateEnrollmentCalculationResult | null = null;

    if (
      group &&
      group.type === GroupType.FIXED_CHIT &&
      group.initialPayoutPaise !== null &&
      group.baseContributionPaise !== null &&
      group.monthlyInterestPaise !== null
    ) {
      const termState = this.clock.resolveGroupTermState(group.startMonth, group.durationMonths);
      const currentGroupMonth = Math.min(
        group.durationMonths,
        Math.max(1, termState.calendarMonthIndex),
      );

      currentMonthContributionPaise = calculateMonthlyContribution(
        {
          initialPayoutPaise: group.initialPayoutPaise,
          baseContributionPaise: group.baseContributionPaise,
          monthlyInterestPaise: group.monthlyInterestPaise,
          durationMonths: group.durationMonths,
          startMonth: group.startMonth,
          dueDay: group.dueDay,
        },
        currentGroupMonth,
        enrollment.confirmedPayoutMonth ?? null,
      );

      lateEnrollmentPreview = calculateLateEnrollmentDues(
        {
          baseContributionPaise: group.baseContributionPaise,
          durationMonths: group.durationMonths,
          startMonth: group.startMonth,
          dueDay: group.dueDay,
        },
        enrollment.joiningMonthNumber,
        1,
      );
    }

    return {
      ...toSafeEnrollment(enrollment),
      member: member
        ? {
            id: member._id.toString(),
            memberCode: member.memberCode,
            name: member.name,
            phoneNumber: member.phoneNumber,
          }
        : null,
      group: group
        ? {
            id: group._id.toString(),
            groupCode: group.groupCode,
            name: group.name,
            type: group.type,
            status: group.status,
            durationMonths: group.durationMonths,
            startMonth: group.startMonth,
            dueDay: group.dueDay,
            baseContributionPaise: group.baseContributionPaise ?? null,
            monthlyInterestPaise: group.monthlyInterestPaise ?? null,
          }
        : null,
      currentMonthContributionPaise,
      lateEnrollmentPreview,
    };
  }
}
