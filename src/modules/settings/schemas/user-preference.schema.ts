import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type UserPreferenceDocument = HydratedDocument<UserPreference>;

export const SUPPORTED_LANGUAGES = ['en', 'ta'] as const;
export type SupportedLanguage = (typeof SUPPORTED_LANGUAGES)[number];

/**
 * Per-user, non-financial preferences. Financial transaction notifications are always delivered
 * in-app (they cannot be muted); only announcements and payment reminders are optional.
 */
@Schema({ timestamps: true, collection: 'user_preferences' })
export class UserPreference {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  userId!: Types.ObjectId;

  @Prop({ type: String, enum: SUPPORTED_LANGUAGES, default: null })
  language!: SupportedLanguage | null;

  @Prop({ type: Boolean, default: true })
  notifyAnnouncements!: boolean;

  @Prop({ type: Boolean, default: true })
  notifyPaymentReminders!: boolean;

  createdAt!: Date;
  updatedAt!: Date;
}

export const UserPreferenceSchema = SchemaFactory.createForClass(UserPreference);
UserPreferenceSchema.index({ userId: 1 }, { unique: true });
