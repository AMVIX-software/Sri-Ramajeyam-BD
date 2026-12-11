import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import {
  AnnouncementAudienceType,
  AnnouncementStatus,
} from '@/modules/announcements/enums/announcement.enum';

export type AnnouncementDocument = HydratedDocument<Announcement>;

/**
 * Plain-text announcement (never rendered as HTML). Published announcements are immutable
 * and can only be archived; nothing is ever hard-deleted, so history stays traceable.
 */
@Schema({ timestamps: true, collection: 'announcements' })
export class Announcement {
  @Prop({ type: String, required: true, trim: true })
  announcementCode!: string;

  @Prop({ type: String, required: true, trim: true, maxlength: 150 })
  title!: string;

  @Prop({ type: String, trim: true, maxlength: 150, default: null })
  titleTa!: string | null;

  @Prop({ type: String, required: true, trim: true, maxlength: 4000 })
  message!: string;

  @Prop({ type: String, trim: true, maxlength: 4000, default: null })
  messageTa!: string | null;

  @Prop({ type: String, enum: AnnouncementAudienceType, required: true })
  audienceType!: AnnouncementAudienceType;

  /** Regular Chit group ids and/or Fund Chit group ids (SELECTED_GROUPS only). */
  @Prop({ type: [Types.ObjectId], default: [] })
  targetGroupIds!: Types.ObjectId[];

  @Prop({
    type: String,
    enum: AnnouncementStatus,
    required: true,
    default: AnnouncementStatus.DRAFT,
  })
  status!: AnnouncementStatus;

  @Prop({ type: Date, default: null })
  publishedAt!: Date | null;

  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  publishedBy!: Types.ObjectId | null;

  @Prop({ type: Date, default: null })
  archivedAt!: Date | null;

  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  archivedBy!: Types.ObjectId | null;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  createdBy!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  updatedBy!: Types.ObjectId;

  createdAt!: Date;
  updatedAt!: Date;
}

export const AnnouncementSchema = SchemaFactory.createForClass(Announcement);
AnnouncementSchema.index({ announcementCode: 1 }, { unique: true });
AnnouncementSchema.index({ status: 1, publishedAt: -1 });
AnnouncementSchema.index({ status: 1, targetGroupIds: 1, publishedAt: -1 });
