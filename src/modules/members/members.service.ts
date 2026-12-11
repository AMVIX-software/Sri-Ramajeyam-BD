import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { ClientSession, Connection, FilterQuery, Model, SortOrder, Types } from 'mongoose';
import { PaginatedResult } from '@/common/interceptors/response.interceptor';
import {
  Counter,
  CounterDocument,
  generateNextFormattedCode,
} from '@/common/schemas/counter.schema';
import {
  assertValidObjectId,
  escapeRegex,
  isMongoDuplicateKeyError,
} from '@/common/utils/mongo-error.util';
import { buildPaginationMeta, normalizePagination } from '@/common/utils/pagination.util';
import { normalizeIndianPhoneNumber } from '@/common/utils/phone-number.util';
import { runInTransaction } from '@/common/utils/transaction.util';
import { OCCUPIED_ENROLLMENT_STATUSES } from '@/modules/enrollments/enums/enrollment-status.enum';
import { Enrollment, EnrollmentDocument } from '@/modules/enrollments/schemas/enrollment.schema';
import { Group, GroupDocument } from '@/modules/groups/schemas/group.schema';
import { CreateMemberDto } from '@/modules/members/dto/create-member.dto';
import { EnableMemberLoginDto } from '@/modules/members/dto/enable-member-login.dto';
import { MemberQueryDto } from '@/modules/members/dto/member-query.dto';
import { UpdateMemberDto } from '@/modules/members/dto/update-member.dto';
import { MemberStatus } from '@/modules/members/enums/member-status.enum';
import { Member, MemberDocument } from '@/modules/members/schemas/member.schema';
import {
  MemberDetailsView,
  MemberGroupEnrollmentItem,
  MemberGroupSummaryItem,
  SafeMember,
  toSafeMember,
} from '@/modules/members/types/member.types';
import { UserRole } from '@/modules/users/enums/user-role.enum';
import { UserStatus } from '@/modules/users/enums/user-status.enum';
import { UsersService } from '@/modules/users/users.service';

export interface MemberEnrollmentListItem {
  enrollmentId: string;
  enrollmentCode: string;
  enrollmentNumber: number;
  joiningMonthNumber: number;
  groupId: string;
  groupCode: string;
  groupName: string;
  groupStatus: string;
  groupType: string;
  status: string;
  confirmedPayoutMonth: number | null;
  enrolledAt: Date;
}

@Injectable()
export class MembersService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(Member.name) private readonly memberModel: Model<MemberDocument>,
    @InjectModel(Enrollment.name) private readonly enrollmentModel: Model<EnrollmentDocument>,
    @InjectModel(Group.name) private readonly groupModel: Model<GroupDocument>,
    @InjectModel(Counter.name) private readonly counterModel: Model<CounterDocument>,
    private readonly usersService: UsersService,
  ) {}

  async create(dto: CreateMemberDto, actorUserId: string): Promise<SafeMember> {
    const normalizedPhone = normalizeIndianPhoneNumber(dto.phoneNumber);
    const normalizedNomineePhone = dto.nomineePhoneNumber
      ? normalizeIndianPhoneNumber(dto.nomineePhoneNumber)
      : null;

    return runInTransaction(this.connection, async (session) => {
      const existingMember = await this.memberModel
        .findOne({ phoneNumber: normalizedPhone }, null, { session })
        .exec();
      if (existingMember) {
        throw new ConflictException('A member with this mobile number already exists.');
      }

      let linkedUserId: Types.ObjectId | null = null;
      let loginEnabled = false;

      if (dto.enableLogin) {
        linkedUserId = await this.provisionOrLinkMemberUser(
          {
            name: dto.name,
            phoneNumber: normalizedPhone,
            email: dto.email,
            password: dto.password,
          },
          actorUserId,
          session,
        );
        loginEnabled = true;
      }

      const memberCode = await generateNextFormattedCode(
        this.counterModel,
        'MEMBER',
        'MEM',
        session,
      );

      try {
        const [created] = await this.memberModel.create(
          [
            {
              memberCode,
              userId: linkedUserId,
              name: dto.name.trim(),
              phoneNumber: normalizedPhone,
              email: dto.email ? dto.email.trim().toLowerCase() : null,
              address: dto.address ? dto.address.trim() : null,
              nomineeName: dto.nomineeName ? dto.nomineeName.trim() : null,
              nomineeRelationship: dto.nomineeRelationship ? dto.nomineeRelationship.trim() : null,
              nomineePhoneNumber: normalizedNomineePhone,
              joinedAt: dto.joinedAt ? new Date(dto.joinedAt) : new Date(),
              status: MemberStatus.ACTIVE,
              notes: dto.notes ? dto.notes.trim() : null,
              createdBy: new Types.ObjectId(actorUserId),
              updatedBy: new Types.ObjectId(actorUserId),
            },
          ],
          { session },
        );

        if (!created) {
          throw new Error('Failed to create member profile.');
        }

        return toSafeMember(created, loginEnabled);
      } catch (error: unknown) {
        if (isMongoDuplicateKeyError(error)) {
          throw new ConflictException(
            'A member with this mobile number or user link already exists.',
          );
        }
        throw error;
      }
    });
  }

  async findAll(query: MemberQueryDto): Promise<PaginatedResult<SafeMember>> {
    const { page, limit, skip } = normalizePagination(query.page, query.limit);
    const filter: FilterQuery<MemberDocument> = {};

    if (query.status) {
      filter.status = query.status;
    }

    if (query.groupId) {
      const groupObjectId = assertValidObjectId(query.groupId, 'group ID');
      const memberIds = await this.enrollmentModel
        .distinct('memberId', {
          groupId: groupObjectId,
          status: { $in: OCCUPIED_ENROLLMENT_STATUSES },
        })
        .exec();
      filter._id = { $in: memberIds };
    }

    if (query.search && query.search.trim().length > 0) {
      const pattern = new RegExp(escapeRegex(query.search.trim()), 'i');
      filter.$or = [{ name: pattern }, { phoneNumber: pattern }, { memberCode: pattern }];
    }

    const sortFieldMap: Record<NonNullable<MemberQueryDto['sortBy']>, string> = {
      name: 'name',
      joinedAt: 'joinedAt',
      memberCode: 'memberCode',
      createdAt: 'createdAt',
    };
    const sortField = sortFieldMap[query.sortBy ?? 'createdAt'];
    const sortDir: SortOrder = query.sortOrder === 'asc' ? 1 : -1;

    const [docs, total] = await Promise.all([
      this.memberModel
        .find(filter)
        .sort({ [sortField]: sortDir })
        .skip(skip)
        .limit(limit)
        .exec(),
      this.memberModel.countDocuments(filter).exec(),
    ]);

    const linkedUserIds = docs
      .map((doc) => doc.userId?.toString())
      .filter((id): id is string => Boolean(id));
    const userStatusMap = await this.usersService.findStatusesByIds(linkedUserIds);

    return {
      items: docs.map((doc) => {
        const userStatus = doc.userId ? userStatusMap.get(doc.userId.toString()) : undefined;
        return toSafeMember(doc, userStatus === UserStatus.ACTIVE);
      }),
      meta: buildPaginationMeta(page, limit, total),
      message: 'Members retrieved successfully',
    };
  }

  async findMe(userId: string): Promise<MemberDetailsView> {
    const userObjectId = assertValidObjectId(userId, 'user ID');
    const member = await this.memberModel.findOne({ userId: userObjectId }).exec();
    if (!member) {
      throw new NotFoundException('No member profile is linked to your account.');
    }
    if (member.status !== MemberStatus.ACTIVE) {
      throw new ForbiddenException('Your member profile is currently inactive.');
    }
    return this.buildMemberDetails(member);
  }

  async findById(id: string): Promise<MemberDetailsView> {
    const objectId = assertValidObjectId(id, 'member ID');
    const member = await this.memberModel.findById(objectId).exec();
    if (!member) {
      throw new NotFoundException('Member not found.');
    }
    return this.buildMemberDetails(member);
  }

  async update(id: string, dto: UpdateMemberDto, actorUserId: string): Promise<SafeMember> {
    const objectId = assertValidObjectId(id, 'member ID');

    return runInTransaction(this.connection, async (session) => {
      const member = await this.memberModel.findById(objectId, null, { session }).exec();
      if (!member) {
        throw new NotFoundException('Member not found.');
      }

      if (dto.name !== undefined) {
        member.name = dto.name.trim();
      }
      if (dto.phoneNumber !== undefined) {
        member.phoneNumber = normalizeIndianPhoneNumber(dto.phoneNumber);
      }
      if (dto.email !== undefined) {
        member.email = dto.email ? dto.email.trim().toLowerCase() : null;
      }
      if (dto.address !== undefined) {
        member.address = dto.address ? dto.address.trim() : null;
      }
      if (dto.nomineeName !== undefined) {
        member.nomineeName = dto.nomineeName ? dto.nomineeName.trim() : null;
      }
      if (dto.nomineeRelationship !== undefined) {
        member.nomineeRelationship = dto.nomineeRelationship
          ? dto.nomineeRelationship.trim()
          : null;
      }
      if (dto.nomineePhoneNumber !== undefined) {
        member.nomineePhoneNumber = dto.nomineePhoneNumber
          ? normalizeIndianPhoneNumber(dto.nomineePhoneNumber)
          : null;
      }
      if (dto.joinedAt !== undefined) {
        member.joinedAt = new Date(dto.joinedAt);
      }
      if (dto.notes !== undefined) {
        member.notes = dto.notes ? dto.notes.trim() : null;
      }

      member.updatedBy = new Types.ObjectId(actorUserId);

      try {
        const saved = await member.save({ session });

        // Keep linked login User contact fields synchronized atomically
        if (saved.userId) {
          await this.usersService.syncLinkedMemberUser(
            saved.userId.toString(),
            {
              name: dto.name !== undefined ? saved.name : undefined,
              phoneNumber: dto.phoneNumber !== undefined ? saved.phoneNumber : undefined,
              email: dto.email !== undefined ? saved.email : undefined,
            },
            actorUserId,
            session,
          );
        }

        const linkedUser = saved.userId
          ? await this.usersService.findUserByIdRaw(saved.userId.toString(), session)
          : null;
        return toSafeMember(saved, linkedUser?.status === UserStatus.ACTIVE);
      } catch (error: unknown) {
        if (isMongoDuplicateKeyError(error)) {
          throw new ConflictException('A member with this mobile number already exists.');
        }
        throw error;
      }
    });
  }

  async updateStatus(id: string, status: MemberStatus, actorUserId: string): Promise<SafeMember> {
    const objectId = assertValidObjectId(id, 'member ID');

    return runInTransaction(this.connection, async (session) => {
      const member = await this.memberModel.findById(objectId, null, { session }).exec();
      if (!member) {
        throw new NotFoundException('Member not found.');
      }

      if (status === MemberStatus.INACTIVE) {
        const activeEnrollments = await this.enrollmentModel
          .countDocuments({
            memberId: objectId,
            status: { $in: OCCUPIED_ENROLLMENT_STATUSES },
          })
          .session(session)
          .exec();

        if (activeEnrollments > 0) {
          throw new BadRequestException(
            'Cannot deactivate a member who has active or completed group enrollments.',
          );
        }
      }

      member.status = status;
      member.updatedBy = new Types.ObjectId(actorUserId);
      const saved = await member.save({ session });

      if (status === MemberStatus.INACTIVE && saved.userId) {
        await this.usersService.updateStatus(
          saved.userId.toString(),
          UserStatus.INACTIVE,
          actorUserId,
          session,
        );
      }

      const linkedUser = saved.userId
        ? await this.usersService.findUserByIdRaw(saved.userId.toString(), session)
        : null;
      return toSafeMember(saved, linkedUser?.status === UserStatus.ACTIVE);
    });
  }

  async enableLogin(
    id: string,
    dto: EnableMemberLoginDto,
    actorUserId: string,
  ): Promise<SafeMember> {
    const objectId = assertValidObjectId(id, 'member ID');

    return runInTransaction(this.connection, async (session) => {
      const member = await this.memberModel.findById(objectId, null, { session }).exec();
      if (!member) {
        throw new NotFoundException('Member not found.');
      }
      if (member.status !== MemberStatus.ACTIVE) {
        throw new BadRequestException('Cannot enable login for an inactive member.');
      }

      if (member.userId) {
        const existingLinkedUser = await this.usersService.findUserByIdRaw(
          member.userId.toString(),
          session,
        );
        if (existingLinkedUser) {
          if (existingLinkedUser.status === UserStatus.ACTIVE) {
            throw new ConflictException('Login is already active for this member.');
          }
          await this.usersService.updateStatus(
            existingLinkedUser._id.toString(),
            UserStatus.ACTIVE,
            actorUserId,
            session,
          );
          member.updatedBy = new Types.ObjectId(actorUserId);
          const saved = await member.save({ session });
          return toSafeMember(saved, true);
        }
      }

      const linkedUserId = await this.provisionOrLinkMemberUser(
        {
          name: member.name,
          phoneNumber: member.phoneNumber,
          email: member.email ?? undefined,
          password: dto.password,
        },
        actorUserId,
        session,
        member._id,
      );

      member.userId = linkedUserId;
      member.updatedBy = new Types.ObjectId(actorUserId);
      const saved = await member.save({ session });
      return toSafeMember(saved, true);
    });
  }

  async disableLogin(id: string, actorUserId: string): Promise<SafeMember> {
    const objectId = assertValidObjectId(id, 'member ID');

    return runInTransaction(this.connection, async (session) => {
      const member = await this.memberModel.findById(objectId, null, { session }).exec();
      if (!member) {
        throw new NotFoundException('Member not found.');
      }
      if (!member.userId) {
        throw new BadRequestException('This member does not have a linked login account.');
      }

      const linkedUser = await this.usersService.findUserByIdRaw(member.userId.toString(), session);
      if (!linkedUser) {
        throw new NotFoundException('Linked login user account was not found.');
      }
      if (linkedUser.status === UserStatus.INACTIVE) {
        throw new BadRequestException('Login is already disabled for this member.');
      }

      await this.usersService.updateStatus(
        linkedUser._id.toString(),
        UserStatus.INACTIVE,
        actorUserId,
        session,
      );

      member.updatedBy = new Types.ObjectId(actorUserId);
      const saved = await member.save({ session });
      return toSafeMember(saved, false);
    });
  }

  async findEnrollmentsByMemberId(id: string): Promise<MemberEnrollmentListItem[]> {
    const objectId = assertValidObjectId(id, 'member ID');
    const memberExists = await this.memberModel.exists({ _id: objectId }).exec();
    if (!memberExists) {
      throw new NotFoundException('Member not found.');
    }

    const enrollments = await this.enrollmentModel
      .find({ memberId: objectId })
      .sort({ createdAt: -1, enrollmentNumber: 1 })
      .exec();

    if (enrollments.length === 0) {
      return [];
    }

    const groupIds = Array.from(new Set(enrollments.map((e) => e.groupId.toString()))).map(
      (gid) => new Types.ObjectId(gid),
    );
    const groups = await this.groupModel.find({ _id: { $in: groupIds } }).exec();
    const groupMap = new Map(groups.map((g) => [g._id.toString(), g]));

    return enrollments.map((enrollment) => {
      const group = groupMap.get(enrollment.groupId.toString());
      return {
        enrollmentId: enrollment._id.toString(),
        enrollmentCode: enrollment.enrollmentCode,
        enrollmentNumber: enrollment.enrollmentNumber,
        joiningMonthNumber: enrollment.joiningMonthNumber,
        groupId: enrollment.groupId.toString(),
        groupCode: group?.groupCode ?? '',
        groupName: group?.name ?? '',
        groupStatus: group?.status ?? '',
        groupType: group?.type ?? '',
        status: enrollment.status,
        confirmedPayoutMonth: enrollment.confirmedPayoutMonth ?? null,
        enrolledAt: enrollment.enrolledAt,
      };
    });
  }

  private async provisionOrLinkMemberUser(
    input: { name: string; phoneNumber: string; email?: string; password?: string },
    actorUserId: string,
    session: ClientSession,
    excludeMemberId?: Types.ObjectId,
  ): Promise<Types.ObjectId> {
    const existingUser = await this.usersService.findByPhoneRaw(input.phoneNumber, session);
    if (existingUser) {
      if (existingUser.role !== UserRole.MEMBER) {
        throw new ConflictException(
          'An administrator account already uses this mobile number and cannot be linked to a member profile.',
        );
      }

      const conflictingMember = await this.memberModel
        .findOne(
          {
            userId: existingUser._id,
            ...(excludeMemberId ? { _id: { $ne: excludeMemberId } } : {}),
          },
          null,
          { session },
        )
        .exec();

      if (conflictingMember) {
        throw new ConflictException(
          'This login account is already linked to another member profile.',
        );
      }

      if (existingUser.status !== UserStatus.ACTIVE) {
        await this.usersService.updateStatus(
          existingUser._id.toString(),
          UserStatus.ACTIVE,
          actorUserId,
          session,
        );
      }
      return existingUser._id;
    }

    const createdUser = await this.usersService.createMember(
      {
        name: input.name,
        phoneNumber: input.phoneNumber,
        email: input.email,
        password: input.password,
        status: UserStatus.ACTIVE,
      },
      actorUserId,
      session,
    );
    return new Types.ObjectId(createdUser.id);
  }

  private async buildMemberDetails(member: MemberDocument): Promise<MemberDetailsView> {
    const [linkedUser, occupiedEnrollments] = await Promise.all([
      member.userId ? this.usersService.findUserByIdRaw(member.userId.toString()) : null,
      this.enrollmentModel
        .find({
          memberId: member._id,
          status: { $in: OCCUPIED_ENROLLMENT_STATUSES },
        })
        .sort({ groupId: 1, enrollmentNumber: 1 })
        .exec(),
    ]);

    const groupIds = Array.from(new Set(occupiedEnrollments.map((e) => e.groupId.toString()))).map(
      (gid) => new Types.ObjectId(gid),
    );
    const groups =
      groupIds.length > 0 ? await this.groupModel.find({ _id: { $in: groupIds } }).exec() : [];
    const groupDocMap = new Map(groups.map((g) => [g._id.toString(), g]));

    const groupedMap = new Map<string, MemberGroupSummaryItem>();
    for (const enrollment of occupiedEnrollments) {
      const gid = enrollment.groupId.toString();
      const groupDoc = groupDocMap.get(gid);
      if (!groupDoc) {
        continue;
      }

      const item: MemberGroupEnrollmentItem = {
        enrollmentId: enrollment._id.toString(),
        enrollmentCode: enrollment.enrollmentCode,
        enrollmentNumber: enrollment.enrollmentNumber,
        joiningMonthNumber: enrollment.joiningMonthNumber,
        status: enrollment.status,
        confirmedPayoutMonth: enrollment.confirmedPayoutMonth ?? null,
        enrolledAt: enrollment.enrolledAt,
      };

      const existing = groupedMap.get(gid);
      if (existing) {
        existing.chitCount += 1;
        existing.enrollments.push(item);
      } else {
        groupedMap.set(gid, {
          groupId: gid,
          groupCode: groupDoc.groupCode,
          groupName: groupDoc.name,
          groupType: groupDoc.type,
          groupStatus: groupDoc.status,
          durationMonths: groupDoc.durationMonths,
          baseContributionPaise: groupDoc.baseContributionPaise ?? null,
          monthlyInterestPaise: groupDoc.monthlyInterestPaise ?? null,
          chitCount: 1,
          enrollments: [item],
        });
      }
    }

    const base = toSafeMember(member, linkedUser?.status === UserStatus.ACTIVE);
    const groupedList = Array.from(groupedMap.values());

    return {
      ...base,
      distinctGroupCount: groupedList.length,
      totalEnrollments: occupiedEnrollments.length,
      groups: groupedList,
    };
  }
}
