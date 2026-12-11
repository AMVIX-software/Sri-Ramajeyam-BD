import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { ClientSession, Connection, FilterQuery, Model, Types } from 'mongoose';
import { PaginatedResult } from '@/common/interceptors/response.interceptor';
import {
  CounterDocument,
  Counter,
  generateNextFormattedCode,
} from '@/common/schemas/counter.schema';
import { BusinessClockService } from '@/common/services/business-clock.service';
import { AuthenticatedUser } from '@/common/types/authenticated-user.types';
import { assertValidObjectId } from '@/common/utils/mongo-error.util';
import { buildPaginationMeta, normalizePagination } from '@/common/utils/pagination.util';
import { runInTransaction } from '@/common/utils/transaction.util';
import {
  AnnouncementQueryDto,
  CreateAnnouncementDto,
  UpdateAnnouncementDto,
} from '@/modules/announcements/dto/announcement.dto';
import {
  AnnouncementAudienceType,
  AnnouncementStatus,
} from '@/modules/announcements/enums/announcement.enum';
import {
  Announcement,
  AnnouncementDocument,
} from '@/modules/announcements/schemas/announcement.schema';
import { AuditService } from '@/modules/audit/audit.service';
import { AuditAction, AuditEntityType } from '@/modules/audit/enums/audit-action.enum';
import { EnrollmentStatus } from '@/modules/enrollments/enums/enrollment-status.enum';
import { Enrollment, EnrollmentDocument } from '@/modules/enrollments/schemas/enrollment.schema';
import { FundChitEnrollmentStatus } from '@/modules/fund-chit/common/enums/fund-chit.enum';
import {
  FundChitEnrollment,
  FundChitEnrollmentDocument,
} from '@/modules/fund-chit/enrollments/schemas/fund-chit-enrollment.schema';
import {
  FundChitGroup,
  FundChitGroupDocument,
} from '@/modules/fund-chit/groups/schemas/fund-chit-group.schema';
import { Group, GroupDocument } from '@/modules/groups/schemas/group.schema';
import { Member, MemberDocument } from '@/modules/members/schemas/member.schema';
import { UserRole } from '@/modules/users/enums/user-role.enum';

export interface AnnouncementTargetGroup {
  id: string;
  name: string;
  kind: 'REGULAR_CHIT' | 'FUND_CHIT';
}

export interface AnnouncementView {
  id: string;
  announcementCode: string;
  title: string;
  titleTa: string | null;
  message: string;
  messageTa: string | null;
  audienceType: AnnouncementAudienceType;
  targetGroups: AnnouncementTargetGroup[];
  status: AnnouncementStatus;
  publishedAt: Date | null;
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

type LeanAnnouncement = Announcement & { _id: Types.ObjectId };

@Injectable()
export class AnnouncementsService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(Announcement.name) private readonly model: Model<AnnouncementDocument>,
    @InjectModel(Counter.name) private readonly counterModel: Model<CounterDocument>,
    @InjectModel(Group.name) private readonly groupModel: Model<GroupDocument>,
    @InjectModel(FundChitGroup.name) private readonly fcGroupModel: Model<FundChitGroupDocument>,
    @InjectModel(Member.name) private readonly memberModel: Model<MemberDocument>,
    @InjectModel(Enrollment.name) private readonly enrollmentModel: Model<EnrollmentDocument>,
    @InjectModel(FundChitEnrollment.name)
    private readonly fcEnrollmentModel: Model<FundChitEnrollmentDocument>,
    private readonly auditService: AuditService,
    private readonly clock: BusinessClockService,
  ) {}

  // ------------------------------------------------------------------ admin

  async create(dto: CreateAnnouncementDto, actorUserId: string): Promise<AnnouncementView> {
    const targetGroupIds = await this.resolveTargets(dto.audienceType, dto.targetGroupIds);
    const actor = new Types.ObjectId(actorUserId);

    const created = await runInTransaction(this.connection, async (session) => {
      const announcementCode = await generateNextFormattedCode(
        this.counterModel,
        'ANNOUNCEMENT',
        'ANN',
        session,
      );
      const [doc] = await this.model.create(
        [
          {
            announcementCode,
            title: dto.title,
            titleTa: dto.titleTa ?? null,
            message: dto.message,
            messageTa: dto.messageTa ?? null,
            audienceType: dto.audienceType,
            targetGroupIds,
            status: AnnouncementStatus.DRAFT,
            createdBy: actor,
            updatedBy: actor,
          },
        ],
        { session },
      );
      if (!doc) throw new Error('Failed to create announcement.');
      await this.audit(AuditAction.ANNOUNCEMENT_CREATED, doc, actorUserId, null, session);
      return doc;
    });

    return this.toSingleView(created.toObject());
  }

  async update(
    id: string,
    dto: UpdateAnnouncementDto,
    actorUserId: string,
  ): Promise<AnnouncementView> {
    const oid = assertValidObjectId(id, 'announcement ID');
    const saved = await runInTransaction(this.connection, async (session) => {
      const doc = await this.model.findById(oid, null, { session }).exec();
      if (!doc) throw new NotFoundException('Announcement not found.');
      if (doc.status !== AnnouncementStatus.DRAFT) {
        throw new BadRequestException('Only DRAFT announcements can be edited.');
      }
      const before = this.snapshot(doc);
      const audienceType = dto.audienceType ?? doc.audienceType;
      if (dto.audienceType !== undefined || dto.targetGroupIds !== undefined) {
        doc.targetGroupIds = await this.resolveTargets(
          audienceType,
          dto.targetGroupIds ?? doc.targetGroupIds.map((g) => g.toString()),
        );
        doc.audienceType = audienceType;
      }
      if (dto.title !== undefined) doc.title = dto.title;
      if (dto.titleTa !== undefined) doc.titleTa = dto.titleTa;
      if (dto.message !== undefined) doc.message = dto.message;
      if (dto.messageTa !== undefined) doc.messageTa = dto.messageTa;
      doc.updatedBy = new Types.ObjectId(actorUserId);
      const result = await doc.save({ session });
      await this.audit(AuditAction.ANNOUNCEMENT_UPDATED, result, actorUserId, before, session);
      return result;
    });
    return this.toSingleView(saved.toObject());
  }

  async publish(id: string, actorUserId: string): Promise<AnnouncementView> {
    const oid = assertValidObjectId(id, 'announcement ID');
    const saved = await runInTransaction(this.connection, async (session) => {
      const doc = await this.model.findById(oid, null, { session }).exec();
      if (!doc) throw new NotFoundException('Announcement not found.');
      if (doc.status !== AnnouncementStatus.DRAFT) {
        throw new BadRequestException('Only DRAFT announcements can be published.');
      }
      if (
        doc.audienceType === AnnouncementAudienceType.SELECTED_GROUPS &&
        doc.targetGroupIds.length === 0
      ) {
        throw new BadRequestException('Select at least one group before publishing.');
      }
      doc.status = AnnouncementStatus.PUBLISHED;
      doc.publishedAt = this.clock.getNow();
      doc.publishedBy = new Types.ObjectId(actorUserId);
      doc.updatedBy = new Types.ObjectId(actorUserId);
      const result = await doc.save({ session });
      // The audit record also publishes the post-commit event that creates in-app notifications.
      await this.audit(
        AuditAction.ANNOUNCEMENT_PUBLISHED,
        result,
        actorUserId,
        { status: AnnouncementStatus.DRAFT },
        session,
      );
      return result;
    });
    return this.toSingleView(saved.toObject());
  }

  async archive(id: string, actorUserId: string): Promise<AnnouncementView> {
    const oid = assertValidObjectId(id, 'announcement ID');
    const saved = await runInTransaction(this.connection, async (session) => {
      const doc = await this.model.findById(oid, null, { session }).exec();
      if (!doc) throw new NotFoundException('Announcement not found.');
      if (doc.status === AnnouncementStatus.ARCHIVED) {
        throw new BadRequestException('Announcement is already archived.');
      }
      const before = { status: doc.status };
      doc.status = AnnouncementStatus.ARCHIVED;
      doc.archivedAt = this.clock.getNow();
      doc.archivedBy = new Types.ObjectId(actorUserId);
      doc.updatedBy = new Types.ObjectId(actorUserId);
      const result = await doc.save({ session });
      await this.audit(AuditAction.ANNOUNCEMENT_ARCHIVED, result, actorUserId, before, session);
      return result;
    });
    return this.toSingleView(saved.toObject());
  }

  async findAll(query: AnnouncementQueryDto): Promise<PaginatedResult<AnnouncementView>> {
    const { page, limit, skip } = normalizePagination(query.page, query.limit, 50);
    const filter: FilterQuery<AnnouncementDocument> = {};
    if (query.status) filter.status = query.status;
    const [docs, total] = await Promise.all([
      this.model.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean().exec(),
      this.model.countDocuments(filter).exec(),
    ]);
    return {
      items: await this.toViews(docs),
      meta: buildPaginationMeta(page, limit, total),
      message: 'Announcements retrieved successfully',
    };
  }

  // ------------------------------------------------------------------ member + shared

  /** Published announcements addressed to all members or to a group the member belongs to. */
  async findForMember(
    actor: AuthenticatedUser,
    query: AnnouncementQueryDto,
  ): Promise<PaginatedResult<AnnouncementView>> {
    const { page, limit, skip } = normalizePagination(query.page, query.limit, 50);
    const filter = await this.memberAudienceFilter(actor);
    const [docs, total] = await Promise.all([
      this.model.find(filter).sort({ publishedAt: -1 }).skip(skip).limit(limit).lean().exec(),
      this.model.countDocuments(filter).exec(),
    ]);
    return {
      items: await this.toViews(docs),
      meta: buildPaginationMeta(page, limit, total),
      message: 'Announcements retrieved successfully',
    };
  }

  async findById(id: string, actor: AuthenticatedUser): Promise<AnnouncementView> {
    const oid = assertValidObjectId(id, 'announcement ID');
    const filter: FilterQuery<AnnouncementDocument> =
      actor.role === UserRole.ADMIN
        ? { _id: oid }
        : { $and: [{ _id: oid }, await this.memberAudienceFilter(actor)] };
    const doc = await this.model.findOne(filter).lean().exec();
    // Same 404 for "missing" and "not addressed to you".
    if (!doc) throw new NotFoundException('Announcement not found.');
    return this.toSingleView(doc);
  }

  /** Regular + Fund Chit groups available as announcement targets (admin form). */
  async listTargetGroups(): Promise<AnnouncementTargetGroup[]> {
    const [regular, fundChit] = await Promise.all([
      this.groupModel.find({}, { name: 1 }).sort({ name: 1 }).limit(500).lean().exec(),
      this.fcGroupModel.find({}, { groupName: 1 }).sort({ groupName: 1 }).limit(500).lean().exec(),
    ]);
    return [
      ...regular.map((g) => ({
        id: g._id.toString(),
        name: g.name,
        kind: 'REGULAR_CHIT' as const,
      })),
      ...fundChit.map((g) => ({
        id: g._id.toString(),
        name: g.groupName,
        kind: 'FUND_CHIT' as const,
      })),
    ];
  }

  // ------------------------------------------------------------------ helpers

  private async memberAudienceFilter(
    actor: AuthenticatedUser,
  ): Promise<FilterQuery<AnnouncementDocument>> {
    const member = await this.memberModel
      .findOne({ userId: new Types.ObjectId(actor.userId) }, { _id: 1 })
      .lean()
      .exec();
    const published = { status: AnnouncementStatus.PUBLISHED };
    if (!member) {
      return { ...published, audienceType: AnnouncementAudienceType.ALL_MEMBERS };
    }
    const [regular, fundChit] = await Promise.all([
      this.enrollmentModel.distinct('groupId', {
        memberId: member._id,
        status: { $ne: EnrollmentStatus.CANCELLED },
      }),
      this.fcEnrollmentModel.distinct('groupId', {
        memberId: member._id,
        status: { $ne: FundChitEnrollmentStatus.CANCELLED },
      }),
    ]);
    return {
      ...published,
      $or: [
        { audienceType: AnnouncementAudienceType.ALL_MEMBERS },
        {
          audienceType: AnnouncementAudienceType.SELECTED_GROUPS,
          targetGroupIds: { $in: [...regular, ...fundChit] },
        },
      ],
    };
  }

  private async resolveTargets(
    audienceType: AnnouncementAudienceType,
    ids: string[] | undefined,
  ): Promise<Types.ObjectId[]> {
    if (audienceType === AnnouncementAudienceType.ALL_MEMBERS) return [];
    const unique = Array.from(new Set(ids ?? []));
    if (unique.length === 0) {
      throw new BadRequestException('targetGroupIds is required for SELECTED_GROUPS.');
    }
    const oids = unique.map((id) => assertValidObjectId(id, 'group ID'));
    const [regular, fundChit] = await Promise.all([
      this.groupModel.countDocuments({ _id: { $in: oids } }).exec(),
      this.fcGroupModel.countDocuments({ _id: { $in: oids } }).exec(),
    ]);
    if (regular + fundChit !== oids.length) {
      throw new BadRequestException('One or more target groups do not exist.');
    }
    return oids;
  }

  private snapshot(doc: AnnouncementDocument): Record<string, unknown> {
    return {
      title: doc.title,
      audienceType: doc.audienceType,
      targetGroupIds: doc.targetGroupIds.map((g) => g.toString()),
      status: doc.status,
    };
  }

  private async audit(
    action: AuditAction,
    doc: AnnouncementDocument,
    actorUserId: string,
    beforeState: Record<string, unknown> | null,
    session: ClientSession,
  ): Promise<void> {
    await this.auditService.record(
      {
        action,
        entityType: AuditEntityType.ANNOUNCEMENT,
        entityId: doc._id.toString(),
        actorUserId,
        actorRole: UserRole.ADMIN,
        beforeState,
        afterState: { ...this.snapshot(doc), announcementCode: doc.announcementCode },
      },
      session,
    );
  }

  private async toSingleView(doc: LeanAnnouncement): Promise<AnnouncementView> {
    const names = await this.groupNames(
      (doc.targetGroupIds ?? []).map((g) => new Types.ObjectId(g)),
    );
    return this.toView(doc, names);
  }

  private async toViews(docs: LeanAnnouncement[]): Promise<AnnouncementView[]> {
    const allIds = Array.from(
      new Set(docs.flatMap((d) => (d.targetGroupIds ?? []).map((g) => g.toString()))),
    ).map((id) => new Types.ObjectId(id));
    const names = await this.groupNames(allIds);
    return docs.map((d) => this.toView(d, names));
  }

  private async groupNames(ids: Types.ObjectId[]): Promise<Map<string, AnnouncementTargetGroup>> {
    const map = new Map<string, AnnouncementTargetGroup>();
    if (ids.length === 0) return map;
    const [regular, fundChit] = await Promise.all([
      this.groupModel
        .find({ _id: { $in: ids } }, { name: 1 })
        .lean()
        .exec(),
      this.fcGroupModel
        .find({ _id: { $in: ids } }, { groupName: 1 })
        .lean()
        .exec(),
    ]);
    for (const g of regular) {
      map.set(g._id.toString(), { id: g._id.toString(), name: g.name, kind: 'REGULAR_CHIT' });
    }
    for (const g of fundChit) {
      map.set(g._id.toString(), { id: g._id.toString(), name: g.groupName, kind: 'FUND_CHIT' });
    }
    return map;
  }

  private toView(
    doc: LeanAnnouncement,
    names?: Map<string, AnnouncementTargetGroup>,
  ): AnnouncementView {
    return {
      id: doc._id.toString(),
      announcementCode: doc.announcementCode,
      title: doc.title,
      titleTa: doc.titleTa ?? null,
      message: doc.message,
      messageTa: doc.messageTa ?? null,
      audienceType: doc.audienceType,
      targetGroups: (doc.targetGroupIds ?? []).map((g) => {
        const id = g.toString();
        return names?.get(id) ?? { id, name: id, kind: 'REGULAR_CHIT' as const };
      }),
      status: doc.status,
      publishedAt: doc.publishedAt ?? null,
      archivedAt: doc.archivedAt ?? null,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
    };
  }
}
