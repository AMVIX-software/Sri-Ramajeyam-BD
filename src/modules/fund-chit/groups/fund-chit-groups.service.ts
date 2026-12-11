import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { Connection, FilterQuery, Model, Types } from 'mongoose';
import { PaginatedResult } from '@/common/interceptors/response.interceptor';
import {
  Counter,
  CounterDocument,
  generateNextFormattedCode,
} from '@/common/schemas/counter.schema';
import { BusinessClockService } from '@/common/services/business-clock.service';
import { AuthenticatedUser } from '@/common/types/authenticated-user.types';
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
  FundChitEnrollmentStatus,
  FundChitGroupStatus,
} from '@/modules/fund-chit/common/enums/fund-chit.enum';
import { FundChitCommonService } from '@/modules/fund-chit/common/services/fund-chit-common.service';
import {
  FundChitEnrollment,
  FundChitEnrollmentDocument,
} from '@/modules/fund-chit/enrollments/schemas/fund-chit-enrollment.schema';
import {
  CreateFundChitGroupDto,
  FundChitGroupQueryDto,
  UpdateFundChitGroupDto,
} from '@/modules/fund-chit/groups/dto/fund-chit-group.dto';
import {
  FundChitGroup,
  FundChitGroupDocument,
} from '@/modules/fund-chit/groups/schemas/fund-chit-group.schema';
import { GroupStatus } from '@/modules/groups/enums/group-status.enum';
import { GroupType } from '@/modules/groups/enums/group-type.enum';
import { Group, GroupDocument } from '@/modules/groups/schemas/group.schema';
import { UserRole } from '@/modules/users/enums/user-role.enum';

export interface SafeFundChitGroup {
  id: string;
  groupCode: string;
  groupName: string;
  description: string | null;
  groupType: GroupType.FUND_CHIT;
  status: FundChitGroupStatus;
  currentTermId: string | null;
  createdBy: string;
  updatedBy: string | null;
  createdAt: Date;
  updatedAt: Date;
}

@Injectable()
export class FundChitGroupsService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(FundChitGroup.name)
    private readonly fcGroupModel: Model<FundChitGroupDocument>,
    @InjectModel(Group.name) private readonly groupModel: Model<GroupDocument>,
    @InjectModel(FundChitEnrollment.name)
    private readonly enrollmentModel: Model<FundChitEnrollmentDocument>,
    @InjectModel(Counter.name) private readonly counterModel: Model<CounterDocument>,
    private readonly commonService: FundChitCommonService,
    private readonly auditService: AuditService,
    private readonly clock: BusinessClockService,
  ) {}

  async create(dto: CreateFundChitGroupDto, actorUserId: string): Promise<SafeFundChitGroup> {
    this.commonService.assertFundChitOperationsEnabled();

    return runInTransaction(this.connection, async (session) => {
      const groupObjectId = new Types.ObjectId();
      const groupCode = dto.groupCode
        ? dto.groupCode.trim().toUpperCase()
        : await generateNextFormattedCode(this.counterModel, 'FUND_CHIT_GROUP', 'FCG', session);

      const startMonth = this.clock.getCurrentIstYearMonth();
      const actorObjId = new Types.ObjectId(actorUserId);

      try {
        // Canonical group identity in `groups` collection so Ledger, Receipts, and Phase 6 Borrowings share the same groupId
        await this.groupModel.create(
          [
            {
              _id: groupObjectId,
              groupCode,
              name: dto.groupName.trim(),
              description: dto.description ? dto.description.trim() : null,
              type: GroupType.FUND_CHIT,
              initialPayoutPaise: null,
              baseContributionPaise: null,
              monthlyInterestPaise: null,
              durationMonths: 25,
              startMonth,
              dueDay: 1,
              currency: 'INR',
              status: GroupStatus.ACTIVE,
              calculationVersion: 1,
              financialLockVersion: 0,
              currentTermId: null,
              activatedAt: this.clock.getNow(),
              createdBy: actorObjId,
              updatedBy: actorObjId,
            },
          ],
          { session },
        );

        const [created] = await this.fcGroupModel.create(
          [
            {
              _id: groupObjectId,
              groupCode,
              groupName: dto.groupName.trim(),
              description: dto.description ? dto.description.trim() : null,
              groupType: GroupType.FUND_CHIT,
              status: FundChitGroupStatus.ACTIVE,
              currentTermId: null,
              createdBy: actorObjId,
              updatedBy: actorObjId,
            },
          ],
          { session },
        );

        if (!created) {
          throw new Error('Failed to create Fund Chit group.');
        }

        await this.auditService.record(
          {
            action: AuditAction.FUND_CHIT_GROUP_CREATED,
            entityType: AuditEntityType.FUND_CHIT_GROUP,
            entityId: created._id.toString(),
            actorUserId,
            actorRole: UserRole.ADMIN,
            groupId: created._id.toString(),
            afterState: {
              groupCode,
              groupName: created.groupName,
              groupType: created.groupType,
              status: created.status,
            },
          },
          session,
        );

        return this.toSafeGroup(created);
      } catch (error: unknown) {
        if (isMongoDuplicateKeyError(error)) {
          throw new ConflictException(`Fund Chit group code "${groupCode}" already exists.`);
        }
        throw error;
      }
    });
  }

  async findAll(
    query: FundChitGroupQueryDto,
    actor: AuthenticatedUser,
  ): Promise<PaginatedResult<SafeFundChitGroup>> {
    const { page, limit, skip } = normalizePagination(query.page, query.limit);
    const filter: FilterQuery<FundChitGroupDocument> = {};

    if (query.status) {
      filter.status = query.status;
    }
    if (query.search && query.search.trim().length > 0) {
      const pattern = new RegExp(escapeRegex(query.search.trim()), 'i');
      filter.$or = [{ groupName: pattern }, { groupCode: pattern }];
    }

    if (actor.role === UserRole.MEMBER) {
      const member = await this.commonService.resolveMemberForActorOrThrow(actor.userId);
      const groupIds = await this.enrollmentModel
        .distinct('groupId', {
          memberId: member._id,
          status: { $ne: FundChitEnrollmentStatus.CANCELLED },
        })
        .exec();
      filter._id = { $in: groupIds };
    }

    const [docs, total] = await Promise.all([
      this.fcGroupModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).exec(),
      this.fcGroupModel.countDocuments(filter).exec(),
    ]);

    return {
      items: docs.map((d) => this.toSafeGroup(d)),
      meta: buildPaginationMeta(page, limit, total),
      message: 'Fund Chit groups retrieved successfully',
    };
  }

  async findById(groupId: string, actor: AuthenticatedUser): Promise<SafeFundChitGroup> {
    const objectId = assertValidObjectId(groupId, 'group ID');
    const doc = await this.fcGroupModel.findById(objectId).exec();
    if (!doc) {
      throw new NotFoundException('Fund Chit group not found.');
    }

    if (actor.role === UserRole.MEMBER) {
      const member = await this.commonService.resolveMemberForActorOrThrow(actor.userId);
      const enrolled = await this.enrollmentModel
        .exists({
          groupId: objectId,
          memberId: member._id,
          status: { $ne: FundChitEnrollmentStatus.CANCELLED },
        })
        .exec();
      if (!enrolled) {
        throw new ForbiddenException(
          'You can only access Fund Chit groups in which you are enrolled.',
        );
      }
    }

    return this.toSafeGroup(doc);
  }

  async update(
    groupId: string,
    dto: UpdateFundChitGroupDto,
    actorUserId: string,
  ): Promise<SafeFundChitGroup> {
    const objectId = assertValidObjectId(groupId, 'group ID');

    return runInTransaction(this.connection, async (session) => {
      const doc = await this.fcGroupModel.findById(objectId, null, { session }).exec();
      if (!doc) {
        throw new NotFoundException('Fund Chit group not found.');
      }

      const beforeState = {
        groupName: doc.groupName,
        description: doc.description,
        status: doc.status,
      };

      if (dto.groupName !== undefined) {
        doc.groupName = dto.groupName.trim();
      }
      if (dto.description !== undefined) {
        doc.description = dto.description ? dto.description.trim() : null;
      }
      if (dto.status !== undefined) {
        doc.status = dto.status;
      }
      doc.updatedBy = new Types.ObjectId(actorUserId);
      const saved = await doc.save({ session });

      await this.groupModel
        .updateOne(
          { _id: objectId },
          {
            $set: {
              name: saved.groupName,
              description: saved.description,
              updatedBy: new Types.ObjectId(actorUserId),
            },
          },
          { session },
        )
        .exec();

      await this.auditService.record(
        {
          action: AuditAction.FUND_CHIT_GROUP_UPDATED,
          entityType: AuditEntityType.FUND_CHIT_GROUP,
          entityId: saved._id.toString(),
          actorUserId,
          actorRole: UserRole.ADMIN,
          groupId: saved._id.toString(),
          beforeState,
          afterState: {
            groupName: saved.groupName,
            description: saved.description,
            status: saved.status,
          },
        },
        session,
      );

      return this.toSafeGroup(saved);
    });
  }

  toSafeGroup(doc: FundChitGroupDocument): SafeFundChitGroup {
    return {
      id: doc._id.toString(),
      groupCode: doc.groupCode,
      groupName: doc.groupName,
      description: doc.description ?? null,
      groupType: doc.groupType,
      status: doc.status,
      currentTermId: doc.currentTermId ? doc.currentTermId.toString() : null,
      createdBy: doc.createdBy.toString(),
      updatedBy: doc.updatedBy ? doc.updatedBy.toString() : null,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
    };
  }
}
