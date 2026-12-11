import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { SUPPORTED_LANGUAGES, SupportedLanguage } from './user-preference.schema';

export type OrganizationSettingsDocument = HydratedDocument<OrganizationSettings>;

export const ORGANIZATION_SETTINGS_KEY = 'DEFAULT';

/**
 * Single organisation profile document (display / receipt branding only).
 * Contains no financial configuration: contribution, increment, savings, interest, penalty and
 * schedule settings remain inside their group / term workflows. Timezone (Asia/Kolkata) and
 * currency (INR, integer paise) are fixed system constants and are not stored here.
 */
@Schema({ timestamps: true, collection: 'organization_settings' })
export class OrganizationSettings {
  @Prop({ type: String, required: true, default: ORGANIZATION_SETTINGS_KEY })
  settingsKey!: string;

  @Prop({ type: String, trim: true, maxlength: 150, default: null })
  organizationNameEn!: string | null;

  @Prop({ type: String, trim: true, maxlength: 150, default: null })
  organizationNameTa!: string | null;

  @Prop({ type: String, trim: true, maxlength: 20, default: null })
  contactNumber!: string | null;

  @Prop({ type: String, trim: true, lowercase: true, maxlength: 254, default: null })
  email!: string | null;

  @Prop({ type: String, trim: true, maxlength: 500, default: null })
  address!: string | null;

  @Prop({ type: String, enum: SUPPORTED_LANGUAGES, default: 'en' })
  defaultLanguage!: SupportedLanguage;

  @Prop({ type: String, trim: true, maxlength: 200, default: null })
  receiptHeader!: string | null;

  @Prop({ type: String, trim: true, maxlength: 300, default: null })
  receiptFooter!: string | null;

  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  updatedBy!: Types.ObjectId | null;

  createdAt!: Date;
  updatedAt!: Date;
}

export const OrganizationSettingsSchema = SchemaFactory.createForClass(OrganizationSettings);
OrganizationSettingsSchema.index({ settingsKey: 1 }, { unique: true });
