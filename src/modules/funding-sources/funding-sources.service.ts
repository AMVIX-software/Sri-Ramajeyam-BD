import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { Connection, FilterQuery, Model, Types } from 'mongoose';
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
import {
  isValidIndianPhoneNumber,
  normalizeIndianPhoneNumber,
} from '@/common/utils/phone-number.util';
import { runInTransaction } from '@/common/utils/transaction.util';
import { AuditService } from '@/modules/audit/audit.service';
import { AuditAction, AuditEntityType } from '@/modules/audit/enums/audit-action.enum';
import {
  BorrowingInterestDue,
  BorrowingInterestDueDocument,
} from '@/modules/borrowing-interest/schemas/borrowing-interest-due.schema';
import {
  BorrowingAgreementStatus,
  InterestPaymentStatus,
} from '@/modules/borrowings/enums/borrowing.enum';
import { Borrowing, BorrowingDocument } from '@/modules/borrowings/schemas/borrowing.schema';
import {
  CreateFundingSourceDto,
  FundingSourceQueryDto,
  UpdateFundingSourceDto,
  UpdateFundingSourceStatusDto,
} from '@/modules/funding-sources/dto/funding-source.dto';
import {
  FundingSourceStatus,
  FundingSourceType,
} from '@/modules/funding-sources/enums/funding-source.enum';
import {
  FundingSource,
  FundingSourceDocument,
} from '@/modules/funding-sources/schemas/funding-source.schema';
import { UserRole } from '@/modules/users/enums/user-role.enum';

export interface SafeFundingSource {
  id: string;
  fundingSourceCode: string;
  name: string;
  sourceType: FundingSourceType;
  phoneNumber: string | null;
  email: string | null;
  address: string | null;
  notes: string | null;
  status: FundingSourceStatus;
  activeBorrowingCount: number;
  outstandingPrincipalPaise: number;
  outstandingInterestPaise: number;
  createdAt: Date;
  updatedAt: Date;
}

@Injectable()
export class FundingSourcesService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(FundingSource.name)
    private readonly sourceModel: Model<FundingSourceDocument>,
    @InjectModel(Borrowing.name)
    private readonly borrowingModel: Model<BorrowingDocument>,
    @InjectModel(BorrowingInterestDue.name)
    private readonly interestDueModel: Model<BorrowingInterestDueDocument>,
    @InjectModel(Counter.name)
    private readonly counterModel: Model<CounterDocument>,
    private readonly auditService: AuditService,
  ) {}

  async create(dto: CreateFundingSourceDto, actorUserId: string): Promise<SafeFundingSource> {
    const normalizedPhone = this.normalizeSourcePhone(dto.phoneNumber, dto.sourceType);

    try {
      const saved = await runInTransaction(this.connection, async (session) => {
        const fundingSourceCode = await generateNextFormattedCode(
          this.counterModel,
          'FUNDING_SOURCE',
          'FDS',
          session,
        );

        const [created] = await this.sourceModel.create(
          [
            {
              fundingSourceCode,
              name: dto.name.trim(),
              sourceType: dto.sourceType,
              phoneNumber: normalizedPhone,
              email: dto.email ? dto.email.trim().toLowerCase() : null,
              address: dto.address ? dto.address.trim() : null,
              notes: dto.notes ? dto.notes.trim() : null,
              status: FundingSourceStatus.ACTIVE,
              createdBy: new Types.ObjectId(actorUserId),
              updatedBy: new Types.ObjectId(actorUserId),
            },
          ],
          { session },
        );

        if (!created) {
          throw new Error('Failed to create funding source.');
        }

        await this.auditService.record(
          {
            action: AuditAction.FUNDING_SOURCE_CREATED,
            entityType: AuditEntityType.FUNDING_SOURCE,
            entityId: created._id.toString(),
            actorUserId,
            actorRole: UserRole.ADMIN,
            afterState: {
              fundingSourceCode,
              name: created.name,
              sourceType: created.sourceType,
              status: created.status,
            },
          },
          session,
        );

        return created;
      });

      return this.toSafeWithMetrics(saved);
    } catch (error: unknown) {
      if (isMongoDuplicateKeyError(error)) {
        throw new ConflictException('Funding source code conflict.');
      }
      throw error;
    }
  }

  async findAll(query: FundingSourceQueryDto): Promise<PaginatedResult<SafeFundingSource>> {
    const { page, limit, skip } = normalizePagination(query.page, query.limit);
    const filter: FilterQuery<FundingSourceDocument> = {};

    if (query.sourceType) {
      filter.sourceType = query.sourceType;
    }
    if (query.status) {
      filter.status = query.status;
    }
    if (query.search && query.search.trim().length > 0) {
      const regex = new RegExp(escapeRegex(query.search.trim()), 'i');
      filter.$or = [{ fundingSourceCode: regex }, { name: regex }, { phoneNumber: regex }];
    }

    const [docs, total] = await Promise.all([
      this.sourceModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).exec(),
      this.sourceModel.countDocuments(filter).exec(),
    ]);

    const items = await Promise.all(docs.map((doc) => this.toSafeWithMetrics(doc)));
    return {
      items,
      meta: buildPaginationMeta(page, limit, total),
      message: 'Funding sources retrieved successfully',
    };
  }

  async findById(id: string): Promise<SafeFundingSource> {
    const objectId = assertValidObjectId(id, 'funding source ID');
    const doc = await this.sourceModel.findById(objectId).exec();
    if (!doc) {
      throw new NotFoundException('Funding source not found.');
    }
    return this.toSafeWithMetrics(doc);
  }

  async update(
    id: string,
    dto: UpdateFundingSourceDto,
    actorUserId: string,
  ): Promise<SafeFundingSource> {
    const objectId = assertValidObjectId(id, 'funding source ID');

    const saved = await runInTransaction(this.connection, async (session) => {
      const doc = await this.sourceModel.findById(objectId, null, { session }).exec();
      if (!doc) {
        throw new NotFoundException('Funding source not found.');
      }

      const beforeState = {
        name: doc.name,
        sourceType: doc.sourceType,
        phoneNumber: doc.phoneNumber,
        email: doc.email,
      };

      const targetType = dto.sourceType ?? doc.sourceType;
      if (dto.name !== undefined) doc.name = dto.name.trim();
      if (dto.sourceType !== undefined) doc.sourceType = dto.sourceType;
      if (dto.phoneNumber !== undefined) {
        doc.phoneNumber = this.normalizeSourcePhone(dto.phoneNumber, targetType);
      }
      if (dto.email !== undefined) doc.email = dto.email ? dto.email.trim().toLowerCase() : null;
      if (dto.address !== undefined) doc.address = dto.address ? dto.address.trim() : null;
      if (dto.notes !== undefined) doc.notes = dto.notes ? dto.notes.trim() : null;
      doc.updatedBy = new Types.ObjectId(actorUserId);

      const persisted = await doc.save({ session });

      await this.auditService.record(
        {
          action: AuditAction.FUNDING_SOURCE_UPDATED,
          entityType: AuditEntityType.FUNDING_SOURCE,
          entityId: persisted._id.toString(),
          actorUserId,
          actorRole: UserRole.ADMIN,
          beforeState,
          afterState: {
            name: persisted.name,
            sourceType: persisted.sourceType,
            phoneNumber: persisted.phoneNumber,
            email: persisted.email,
          },
        },
        session,
      );

      return persisted;
    });

    return this.toSafeWithMetrics(saved);
  }

  async updateStatus(
    id: string,
    dto: UpdateFundingSourceStatusDto,
    actorUserId: string,
  ): Promise<SafeFundingSource> {
    const objectId = assertValidObjectId(id, 'funding source ID');

    const saved = await runInTransaction(this.connection, async (session) => {
      const doc = await this.sourceModel.findById(objectId, null, { session }).exec();
      if (!doc) {
        throw new NotFoundException('Funding source not found.');
      }

      const prevStatus = doc.status;
      doc.status = dto.status;
      doc.updatedBy = new Types.ObjectId(actorUserId);
      const persisted = await doc.save({ session });

      await this.auditService.record(
        {
          action: AuditAction.FUNDING_SOURCE_STATUS_UPDATED,
          entityType: AuditEntityType.FUNDING_SOURCE,
          entityId: persisted._id.toString(),
          actorUserId,
          actorRole: UserRole.ADMIN,
          reason: dto.reason?.trim() ?? null,
          beforeState: { status: prevStatus },
          afterState: { status: dto.status },
        },
        session,
      );

      return persisted;
    });

    return this.toSafeWithMetrics(saved);
  }

  private normalizeSourcePhone(
    rawPhone: string | undefined,
    sourceType: FundingSourceType,
  ): string | null {
    if (!rawPhone || rawPhone.trim().length === 0) {
      return null;
    }
    const trimmed = rawPhone.trim();
    if (sourceType === FundingSourceType.INDIVIDUAL || isValidIndianPhoneNumber(trimmed)) {
      return normalizeIndianPhoneNumber(trimmed);
    }
    return trimmed;
  }

  private async toSafeWithMetrics(doc: FundingSourceDocument): Promise<SafeFundingSource> {
    const borrowings = await this.borrowingModel.find({ fundingSourceId: doc._id }).exec();
    const borrowingIds = borrowings.map((b) => b._id);

    const activeBorrowingCount = borrowings.filter(
      (b) =>
        b.agreementStatus !== BorrowingAgreementStatus.CLOSED &&
        b.agreementStatus !== BorrowingAgreementStatus.CANCELLED,
    ).length;

    const outstandingPrincipalPaise = borrowings.reduce(
      (sum, b) => sum + b.outstandingPrincipalPaise,
      0,
    );

    let outstandingInterestPaise = 0;
    if (borrowingIds.length > 0) {
      const unpaidDues = await this.interestDueModel
        .find({
          borrowingId: { $in: borrowingIds },
          status: { $in: [InterestPaymentStatus.UNPAID, InterestPaymentStatus.PARTIALLY_PAID] },
        })
        .exec();
      outstandingInterestPaise = unpaidDues.reduce((sum, d) => sum + d.interestOutstandingPaise, 0);
    }

    return {
      id: doc._id.toString(),
      fundingSourceCode: doc.fundingSourceCode,
      name: doc.name,
      sourceType: doc.sourceType,
      phoneNumber: doc.phoneNumber ?? null,
      email: doc.email ?? null,
      address: doc.address ?? null,
      notes: doc.notes ?? null,
      status: doc.status,
      activeBorrowingCount,
      outstandingPrincipalPaise,
      outstandingInterestPaise,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
    };
  }
}
