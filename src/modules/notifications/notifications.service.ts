import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { AnyBulkWriteOperation, Model, Types } from 'mongoose';
import { PaginatedResult } from '@/common/interceptors/response.interceptor';
import { BusinessClockService } from '@/common/services/business-clock.service';
import { formatPaiseToInr } from '@/common/utils/currency.util';
import { assertValidObjectId, isMongoDuplicateKeyError } from '@/common/utils/mongo-error.util';
import { buildPaginationMeta, normalizePagination } from '@/common/utils/pagination.util';
import {
  FundInterestDue,
  FundInterestDueDocument,
} from '@/modules/fund-chit/fund-interest/schemas/fund-interest-due.schema';
import {
  FundChitObligation,
  FundChitObligationDocument,
} from '@/modules/fund-chit/obligations/schemas/fund-chit-obligation.schema';
import { Member, MemberDocument } from '@/modules/members/schemas/member.schema';
import { NotificationQueryDto } from '@/modules/notifications/dto/notification-query.dto';
import {
  NotificationCategory,
  NotificationType,
} from '@/modules/notifications/enums/notification-type.enum';
import {
  NotificationParams,
  renderNotificationTemplate,
} from '@/modules/notifications/notification-templates';
import {
  Notification,
  NotificationDocument,
} from '@/modules/notifications/schemas/notification.schema';
import { ObligationPaymentStatus } from '@/modules/obligations/enums/obligation-payment-status.enum';
import {
  MonthlyObligation,
  MonthlyObligationDocument,
} from '@/modules/obligations/schemas/monthly-obligation.schema';
import {
  UserPreference,
  UserPreferenceDocument,
} from '@/modules/settings/schemas/user-preference.schema';
import { UserRole } from '@/modules/users/enums/user-role.enum';
import { UserStatus } from '@/modules/users/enums/user-status.enum';
import { User, UserDocument } from '@/modules/users/schemas/user.schema';

export interface NotificationInput {
  type: NotificationType;
  dedupeKey: string;
  params?: NotificationParams;
  memberId?: string | Types.ObjectId | null;
  groupId?: string | Types.ObjectId | null;
  referenceType?: string | null;
  referenceId?: string | null;
  actionUrl?: string | null;
}

export interface SafeNotification {
  id: string;
  type: NotificationType;
  category: NotificationCategory;
  title: string;
  message: string;
  translationKey: string;
  translationParams: NotificationParams;
  referenceType: string | null;
  referenceId: string | null;
  actionUrl: string | null;
  isRead: boolean;
  readAt: Date | null;
  createdAt: Date;
}

const MAX_REMINDER_MEMBERS = 5000;

function toObjectIdOrNull(
  value: string | Types.ObjectId | null | undefined,
): Types.ObjectId | null {
  if (!value) return null;
  if (value instanceof Types.ObjectId) return value;
  return Types.ObjectId.isValid(value) ? new Types.ObjectId(value) : null;
}

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    @InjectModel(Notification.name)
    private readonly notificationModel: Model<NotificationDocument>,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    @InjectModel(Member.name) private readonly memberModel: Model<MemberDocument>,
    @InjectModel(UserPreference.name)
    private readonly preferenceModel: Model<UserPreferenceDocument>,
    @InjectModel(MonthlyObligation.name)
    private readonly obligationModel: Model<MonthlyObligationDocument>,
    @InjectModel(FundChitObligation.name)
    private readonly fcObligationModel: Model<FundChitObligationDocument>,
    @InjectModel(FundInterestDue.name)
    private readonly fundInterestDueModel: Model<FundInterestDueDocument>,
    private readonly clock: BusinessClockService,
  ) {}

  // ---------------------------------------------------------------------------
  // Creation (idempotent by dedupeKey; never throws to callers)
  // ---------------------------------------------------------------------------

  async notifyUsers(userIds: Types.ObjectId[], input: NotificationInput): Promise<number> {
    const recipients = await this.filterByPreference(userIds, input.type);
    if (recipients.length === 0) return 0;

    const rendered = renderNotificationTemplate(input.type, input.params ?? {});
    const ops: AnyBulkWriteOperation<NotificationDocument>[] = recipients.map((userId) => ({
      updateOne: {
        filter: { dedupeKey: `${input.dedupeKey}:${userId.toString()}` },
        update: {
          $setOnInsert: {
            recipientUserId: userId,
            memberId: toObjectIdOrNull(input.memberId),
            groupId: toObjectIdOrNull(input.groupId),
            type: input.type,
            category: rendered.category,
            title: rendered.title,
            message: rendered.message,
            translationKey: rendered.translationKey,
            translationParams: input.params ?? {},
            referenceType: input.referenceType ?? null,
            referenceId: input.referenceId ?? null,
            actionUrl: input.actionUrl ?? null,
            isRead: false,
            readAt: null,
            dedupeKey: `${input.dedupeKey}:${userId.toString()}`,
          },
        },
        upsert: true,
      },
    }));

    try {
      const result = await this.notificationModel.bulkWrite(ops, { ordered: false });
      return result.upsertedCount;
    } catch (error) {
      if (!isMongoDuplicateKeyError(error)) {
        this.logger.warn(
          `Notification creation failed (${input.type}): ${error instanceof Error ? error.message : 'unknown'}`,
        );
      }
      return 0;
    }
  }

  async notifyMember(
    memberId: string | Types.ObjectId,
    input: NotificationInput,
    excludeUserId?: string | null,
  ): Promise<void> {
    const oid = toObjectIdOrNull(memberId);
    if (!oid) return;
    const member = await this.memberModel.findById(oid, { userId: 1 }).lean().exec();
    if (!member?.userId) return; // member without login: nothing to deliver in-app
    if (excludeUserId && member.userId.toString() === excludeUserId) return;
    await this.notifyUsers([member.userId], { ...input, memberId: oid });
  }

  async notifyAdmins(input: NotificationInput, excludeUserId?: string | null): Promise<void> {
    const admins = await this.userModel
      .find({ role: UserRole.ADMIN, status: UserStatus.ACTIVE }, { _id: 1 })
      .lean()
      .exec();
    const ids = admins.map((a) => a._id).filter((id) => id.toString() !== excludeUserId);
    await this.notifyUsers(ids, input);
  }

  /** Member user ids for members with an ACTIVE login, restricted to the given member ids. */
  async resolveMemberUserIds(memberIds: Types.ObjectId[]): Promise<Types.ObjectId[]> {
    if (memberIds.length === 0) return [];
    const members = await this.memberModel
      .find({ _id: { $in: memberIds }, userId: { $ne: null } }, { userId: 1 })
      .lean()
      .exec();
    return members.map((m) => m.userId).filter((id): id is Types.ObjectId => !!id);
  }

  private async filterByPreference(
    userIds: Types.ObjectId[],
    type: NotificationType,
  ): Promise<Types.ObjectId[]> {
    const unique = Array.from(new Map(userIds.map((id) => [id.toString(), id])).values());
    const field =
      type === NotificationType.ANNOUNCEMENT_PUBLISHED
        ? 'notifyAnnouncements'
        : type === NotificationType.PAYMENT_DUE_REMINDER
          ? 'notifyPaymentReminders'
          : null;
    if (!field || unique.length === 0) return unique;
    const optedOut = await this.preferenceModel
      .find({ userId: { $in: unique }, [field]: false }, { userId: 1 })
      .lean()
      .exec();
    const blocked = new Set(optedOut.map((p) => p.userId.toString()));
    return unique.filter((id) => !blocked.has(id.toString()));
  }

  // ---------------------------------------------------------------------------
  // Recipient-scoped reads / updates (a user can only see and change their own)
  // ---------------------------------------------------------------------------

  async listMine(
    userId: string,
    query: NotificationQueryDto,
  ): Promise<PaginatedResult<SafeNotification>> {
    const { page, limit, skip } = normalizePagination(query.page, query.limit, 50);
    const filter: Record<string, unknown> = { recipientUserId: new Types.ObjectId(userId) };
    if (query.unreadOnly) filter.isRead = false;

    const [docs, total] = await Promise.all([
      this.notificationModel
        .find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip(skip)
        .limit(limit)
        .lean()
        .exec(),
      this.notificationModel.countDocuments(filter).exec(),
    ]);

    return {
      items: docs.map((d) => this.toSafe(d)),
      meta: buildPaginationMeta(page, limit, total),
      message: 'Notifications retrieved successfully',
    };
  }

  async unreadCount(userId: string): Promise<{ unreadCount: number }> {
    const unreadCount = await this.notificationModel
      .countDocuments({ recipientUserId: new Types.ObjectId(userId), isRead: false })
      .exec();
    return { unreadCount };
  }

  async markRead(userId: string, id: string): Promise<SafeNotification> {
    const oid = assertValidObjectId(id, 'notification ID');
    const doc = await this.notificationModel
      .findOneAndUpdate(
        { _id: oid, recipientUserId: new Types.ObjectId(userId) },
        [
          {
            $set: {
              isRead: true,
              readAt: { $ifNull: ['$readAt', this.clock.getNow()] },
            },
          },
        ],
        { new: true },
      )
      .lean()
      .exec();
    if (!doc) {
      // Same response for "missing" and "someone else's" to avoid disclosing existence.
      throw new NotFoundException('Notification not found.');
    }
    return this.toSafe(doc);
  }

  async markAllRead(userId: string): Promise<{ updatedCount: number }> {
    const result = await this.notificationModel
      .updateMany(
        { recipientUserId: new Types.ObjectId(userId), isRead: false },
        { $set: { isRead: true, readAt: this.clock.getNow() } },
      )
      .exec();
    return { updatedCount: result.modifiedCount };
  }

  // ---------------------------------------------------------------------------
  // Admin-triggered payment reminders (no scheduler; idempotent per member per IST day)
  // ---------------------------------------------------------------------------

  async generatePaymentReminders(daysAhead = 3): Promise<{
    reminderDate: string;
    membersWithDues: number;
    notificationsCreated: number;
  }> {
    const today = this.clock.getTodayIstIsoDate();
    const horizon = addDaysIso(today, daysAhead);

    const [regular, fundChit, fundInterest] = await Promise.all([
      this.obligationModel
        .aggregate<DueGroup>([
          {
            $match: {
              paymentStatus: { $ne: ObligationPaymentStatus.PAID },
              dueDate: { $lte: horizon },
            },
          },
          {
            $project: {
              memberId: 1,
              due: { $max: [0, { $subtract: ['$totalDuePaise', '$paidAmountPaise'] }] },
              overdue: { $cond: [{ $lt: ['$dueDate', today] }, 1, 0] },
            },
          },
          { $match: { due: { $gt: 0 } } },
          dueGroupStage,
        ])
        .exec(),
      this.fcObligationModel
        .aggregate<DueGroup>([
          {
            $match: {
              outstandingAmountPaise: { $gt: 0 },
              collectionDate: { $lte: horizon },
            },
          },
          {
            $project: {
              memberId: 1,
              due: '$outstandingAmountPaise',
              overdue: { $cond: [{ $lt: ['$effectivePaymentDeadline', today] }, 1, 0] },
            },
          },
          dueGroupStage,
        ])
        .exec(),
      this.fundInterestDueModel
        .aggregate<DueGroup>([
          {
            $match: {
              outstandingInterestPaise: { $gt: 0 },
              normalDueDate: { $lte: horizon },
            },
          },
          {
            $project: {
              memberId: 1,
              due: '$outstandingInterestPaise',
              overdue: { $cond: [{ $lt: ['$effectivePaymentDeadline', today] }, 1, 0] },
            },
          },
          dueGroupStage,
        ])
        .exec(),
    ]);

    const byMember = new Map<
      string,
      { memberId: Types.ObjectId; total: number; count: number; overdue: number }
    >();
    for (const row of [...regular, ...fundChit, ...fundInterest]) {
      const key = row._id.toString();
      const agg = byMember.get(key) ?? { memberId: row._id, total: 0, count: 0, overdue: 0 };
      agg.total += row.total;
      agg.count += row.count;
      agg.overdue += row.overdue;
      byMember.set(key, agg);
    }

    const entries = Array.from(byMember.values()).slice(0, MAX_REMINDER_MEMBERS);
    const members = await this.memberModel
      .find({ _id: { $in: entries.map((e) => e.memberId) }, userId: { $ne: null } }, { userId: 1 })
      .lean()
      .exec();
    const userByMember = new Map(members.map((m) => [m._id.toString(), m.userId]));

    let created = 0;
    for (const entry of entries) {
      const userId = userByMember.get(entry.memberId.toString());
      if (!userId) continue;
      created += await this.notifyUsers([userId], {
        type: NotificationType.PAYMENT_DUE_REMINDER,
        dedupeKey: `REMINDER:${entry.memberId.toString()}:${today}`,
        memberId: entry.memberId,
        params: {
          count: entry.count,
          overdueCount: entry.overdue,
          amount: formatPaiseToInr(entry.total),
          amountPaise: entry.total,
          date: today,
        },
        referenceType: 'PAYMENT_REMINDER',
        referenceId: today,
        actionUrl: '/member/payments',
      });
    }

    return { reminderDate: today, membersWithDues: entries.length, notificationsCreated: created };
  }

  private toSafe(doc: Notification & { _id: Types.ObjectId }): SafeNotification {
    return {
      id: doc._id.toString(),
      type: doc.type,
      category: doc.category,
      title: doc.title,
      message: doc.message,
      translationKey: doc.translationKey,
      translationParams: doc.translationParams ?? {},
      referenceType: doc.referenceType ?? null,
      referenceId: doc.referenceId ?? null,
      actionUrl: doc.actionUrl ?? null,
      isRead: doc.isRead,
      readAt: doc.readAt ?? null,
      createdAt: doc.createdAt,
    };
  }
}

interface DueGroup {
  _id: Types.ObjectId;
  total: number;
  count: number;
  overdue: number;
}

const dueGroupStage = {
  $group: {
    _id: '$memberId',
    total: { $sum: '$due' },
    count: { $sum: 1 },
    overdue: { $sum: '$overdue' },
  },
};

function addDaysIso(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
