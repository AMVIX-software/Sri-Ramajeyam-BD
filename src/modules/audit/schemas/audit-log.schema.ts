import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';
import { AuditAction, AuditEntityType } from '@/modules/audit/enums/audit-action.enum';

export type AuditLogDocument = HydratedDocument<AuditLog>;

/**
 * Immutable financial audit trail.
 * Records business events and state diffs without storing secrets, passwords, OTPs, or JWTs.
 */
@Schema({ timestamps: { createdAt: true, updatedAt: false }, collection: 'audit_logs' })
export class AuditLog {
  @Prop({ type: String, enum: AuditAction, required: true })
  action!: AuditAction;

  @Prop({ type: String, enum: AuditEntityType, required: true })
  entityType!: AuditEntityType;

  @Prop({ type: String, required: true, trim: true })
  entityId!: string;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  actorUserId!: Types.ObjectId;

  @Prop({ type: String, trim: true, default: null })
  actorRole!: string | null;

  @Prop({ type: Types.ObjectId, ref: 'Group', default: null })
  groupId!: Types.ObjectId | null;

  @Prop({ type: Types.ObjectId, default: null })
  termId!: Types.ObjectId | null;

  @Prop({ type: Types.ObjectId, default: null })
  enrollmentId!: Types.ObjectId | null;

  @Prop({ type: String, trim: true, maxlength: 500, default: null })
  reason!: string | null;

  @Prop({ type: String, trim: true, maxlength: 120, default: null })
  requestId!: string | null;

  @Prop({ type: MongooseSchema.Types.Mixed, default: null })
  beforeState!: Record<string, unknown> | null;

  @Prop({ type: MongooseSchema.Types.Mixed, default: null })
  afterState!: Record<string, unknown> | null;

  createdAt!: Date;
}

export const AuditLogSchema = SchemaFactory.createForClass(AuditLog);

AuditLogSchema.index({ groupId: 1, createdAt: -1 });
AuditLogSchema.index({ termId: 1, createdAt: -1 });
AuditLogSchema.index({ enrollmentId: 1, createdAt: -1 });
AuditLogSchema.index({ entityType: 1, entityId: 1, createdAt: -1 });
AuditLogSchema.index({ action: 1, createdAt: -1 });
AuditLogSchema.index({ actorUserId: 1, createdAt: -1 });
