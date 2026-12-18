import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, FilterQuery, Model, Types } from 'mongoose';
import { publishDomainEvent } from '@/common/events/domain-events';
import { PaginatedResult } from '@/common/interceptors/response.interceptor';
import { assertValidObjectId } from '@/common/utils/mongo-error.util';
import { buildPaginationMeta, normalizePagination } from '@/common/utils/pagination.util';
import { AuditQueryDto } from '@/modules/audit/dto/audit-query.dto';
import { AuditAction, AuditEntityType } from '@/modules/audit/enums/audit-action.enum';
import { AuditLog, AuditLogDocument } from '@/modules/audit/schemas/audit-log.schema';

export interface RecordAuditInput {
  action: AuditAction;
  entityType: AuditEntityType;
  entityId: string;
  actorUserId: string;
  actorRole?: string | null;
  groupId?: string | null;
  termId?: string | null;
  enrollmentId?: string | null;
  reason?: string | null;
  requestId?: string | null;
  affectedMemberIds?: string[];
  beforeState?: Record<string, unknown> | null;
  afterState?: Record<string, unknown> | null;
}

export interface SafeAuditLog {
  id: string;
  action: AuditAction;
  entityType: AuditEntityType;
  entityId: string;
  actorUserId: string;
  actorRole: string | null;
  groupId: string | null;
  termId: string | null;
  enrollmentId: string | null;
  reason: string | null;
  requestId: string | null;
  beforeState: Record<string, unknown> | null;
  afterState: Record<string, unknown> | null;
  createdAt: Date;
}

@Injectable()
export class AuditService {
  constructor(
    @InjectModel(AuditLog.name) private readonly auditLogModel: Model<AuditLogDocument>,
  ) {}

  async record(input: RecordAuditInput, session?: ClientSession): Promise<SafeAuditLog> {
    const docData = {
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      actorUserId: new Types.ObjectId(input.actorUserId),
      actorRole: input.actorRole ?? null,
      groupId: input.groupId ? new Types.ObjectId(input.groupId) : null,
      termId: input.termId ? new Types.ObjectId(input.termId) : null,
      enrollmentId: input.enrollmentId ? new Types.ObjectId(input.enrollmentId) : null,
      reason: input.reason ?? null,
      requestId: input.requestId ?? null,
      beforeState: input.beforeState ?? null,
      afterState: input.afterState ?? null,
    };

    let created: AuditLogDocument;
    if (session) {
      const docs = await this.auditLogModel.create([docData], { session });
      if (!docs[0]) {
        throw new Error('Failed to create audit log.');
      }
      created = docs[0];
    } else {
      created = await this.auditLogModel.create(docData);
    }

    // Non-financial follow-up (in-app notifications) runs only after the transaction commits.
    publishDomainEvent(session, {
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      actorUserId: input.actorUserId,
      actorRole: input.actorRole ?? null,
      groupId: input.groupId ?? null,
      termId: input.termId ?? null,
      enrollmentId: input.enrollmentId ?? null,
      affectedMemberIds: input.affectedMemberIds,
      afterState: input.afterState ?? null,
    });

    return this.toSafeAuditLog(created);
  }

  async findAll(query: AuditQueryDto): Promise<PaginatedResult<SafeAuditLog>> {
    const { page, limit, skip } = normalizePagination(query.page, query.limit);
    const filter: FilterQuery<AuditLogDocument> = {};

    if (query.action) {
      filter.action = query.action;
    }
    if (query.entityType) {
      filter.entityType = query.entityType;
    }
    if (query.entityId) {
      filter.entityId = query.entityId.trim();
    }
    if (query.groupId) {
      filter.groupId = assertValidObjectId(query.groupId, 'group ID');
    }
    if (query.actorUserId) {
      filter.actorUserId = assertValidObjectId(query.actorUserId, 'actor user ID');
    }
    if (query.fromDate || query.toDate) {
      const range: Record<string, Date> = {};
      if (query.fromDate) {
        range.$gte = new Date(`${query.fromDate.slice(0, 10)}T00:00:00.000Z`);
      }
      if (query.toDate) {
        range.$lte = new Date(`${query.toDate.slice(0, 10)}T23:59:59.999Z`);
      }
      filter.createdAt = range;
    }

    const [docs, total] = await Promise.all([
      this.auditLogModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).exec(),
      this.auditLogModel.countDocuments(filter).exec(),
    ]);

    return {
      items: docs.map((d) => this.toSafeAuditLog(d)),
      meta: buildPaginationMeta(page, limit, total),
      message: 'Audit logs retrieved successfully',
    };
  }

  private toSafeAuditLog(doc: AuditLogDocument): SafeAuditLog {
    return {
      id: doc._id.toString(),
      action: doc.action,
      entityType: doc.entityType,
      entityId: doc.entityId,
      actorUserId: doc.actorUserId.toString(),
      actorRole: doc.actorRole ?? null,
      groupId: doc.groupId ? doc.groupId.toString() : null,
      termId: doc.termId ? doc.termId.toString() : null,
      enrollmentId: doc.enrollmentId ? doc.enrollmentId.toString() : null,
      reason: doc.reason ?? null,
      requestId: doc.requestId ?? null,
      beforeState: doc.beforeState ?? null,
      afterState: doc.afterState ?? null,
      createdAt: doc.createdAt,
    };
  }
}
