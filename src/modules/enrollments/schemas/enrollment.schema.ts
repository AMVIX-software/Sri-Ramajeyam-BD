import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import {
  EnrollmentPayoutStatus,
  EnrollmentStatus,
} from '@/modules/enrollments/enums/enrollment-status.enum';

export type EnrollmentDocument = HydratedDocument<Enrollment>;

/**
 * Enrollment represents ONE independent chit commitment by a Member in a Group.
 * - Unlimited enrollments are supported per group (enrollmentNumber can exceed durationMonths).
 * - A single member can hold multiple chits in the same group and across multiple groups.
 */
@Schema({ timestamps: true, collection: 'enrollments' })
export class Enrollment {
  @Prop({ type: String, required: true, unique: true, trim: true, uppercase: true })
  enrollmentCode!: string;

  @Prop({ type: Number, required: true, min: 1 })
  enrollmentNumber!: number;

  @Prop({ type: Types.ObjectId, ref: 'Member', required: true })
  memberId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Group', required: true })
  groupId!: Types.ObjectId;

  @Prop({ type: Date, required: true, default: () => new Date() })
  enrolledAt!: Date;

  @Prop({ type: Number, required: true, min: 1, max: 120, default: 1 })
  joiningMonthNumber!: number;

  @Prop({ type: String, enum: EnrollmentStatus, required: true, default: EnrollmentStatus.ACTIVE })
  status!: EnrollmentStatus;

  @Prop({
    type: String,
    enum: EnrollmentPayoutStatus,
    required: true,
    default: EnrollmentPayoutStatus.NOT_RECEIVED,
  })
  payoutStatus!: EnrollmentPayoutStatus;

  @Prop({ type: Number, default: null })
  confirmedPayoutMonth!: number | null;

  @Prop({ type: String, default: null })
  confirmedPayoutDate!: string | null;

  @Prop({ type: Number, default: null })
  confirmedPayoutAmountPaise!: number | null;

  @Prop({ type: Types.ObjectId, ref: 'Payout', default: null })
  payoutId!: Types.ObjectId | null;

  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  createdBy!: Types.ObjectId | null;

  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  updatedBy!: Types.ObjectId | null;

  createdAt!: Date;
  updatedAt!: Date;
}

export const EnrollmentSchema = SchemaFactory.createForClass(Enrollment);

// Non-unique lookup index so one member CAN hold multiple chits in the same group
EnrollmentSchema.index({ memberId: 1, groupId: 1 });

// Unique sequential enrollment number per group (no maximum limit)
EnrollmentSchema.index({ groupId: 1, enrollmentNumber: 1 }, { unique: true });

EnrollmentSchema.index({ groupId: 1, status: 1 });
EnrollmentSchema.index({ memberId: 1, status: 1 });
EnrollmentSchema.index({ groupId: 1, payoutStatus: 1 });
