import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';
import {
  NotificationCategory,
  NotificationType,
} from '@/modules/notifications/enums/notification-type.enum';

export type NotificationDocument = HydratedDocument<Notification>;

/**
 * In-app notification (MongoDB only, no external delivery). Created only after the related
 * business transaction has committed. `dedupeKey` (unique) prevents duplicates on retries,
 * idempotent replays and re-generated reminders.
 */
@Schema({ timestamps: true, collection: 'notifications' })
export class Notification {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  recipientUserId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Member', default: null })
  memberId!: Types.ObjectId | null;

  @Prop({ type: Types.ObjectId, default: null })
  groupId!: Types.ObjectId | null;

  @Prop({ type: String, enum: NotificationType, required: true })
  type!: NotificationType;

  @Prop({ type: String, enum: NotificationCategory, required: true })
  category!: NotificationCategory;

  /** English fallback text (translated on the client via translationKey + translationParams). */
  @Prop({ type: String, required: true, trim: true, maxlength: 200 })
  title!: string;

  @Prop({ type: String, required: true, trim: true, maxlength: 1000 })
  message!: string;

  @Prop({ type: String, required: true, maxlength: 120 })
  translationKey!: string;

  @Prop({ type: MongooseSchema.Types.Mixed, default: {} })
  translationParams!: Record<string, string | number>;

  @Prop({ type: String, maxlength: 60, default: null })
  referenceType!: string | null;

  @Prop({ type: String, maxlength: 60, default: null })
  referenceId!: string | null;

  /** Relative in-app route only (never an external URL). */
  @Prop({ type: String, maxlength: 200, default: null })
  actionUrl!: string | null;

  @Prop({ type: Boolean, required: true, default: false })
  isRead!: boolean;

  @Prop({ type: Date, default: null })
  readAt!: Date | null;

  @Prop({ type: String, required: true, maxlength: 200 })
  dedupeKey!: string;

  createdAt!: Date;
  updatedAt!: Date;
}

export const NotificationSchema = SchemaFactory.createForClass(Notification);
NotificationSchema.index({ dedupeKey: 1 }, { unique: true });
NotificationSchema.index({ recipientUserId: 1, createdAt: -1 });
NotificationSchema.index({ recipientUserId: 1, isRead: 1, createdAt: -1 });
