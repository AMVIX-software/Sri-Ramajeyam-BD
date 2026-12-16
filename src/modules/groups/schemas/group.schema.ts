import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { GroupStatus } from '@/modules/groups/enums/group-status.enum';
import {
  ElaCollectionFrequency,
  ElaScheduleMode,
  GroupType,
} from '@/modules/groups/enums/group-type.enum';

export type GroupDocument = HydratedDocument<Group>;

@Schema({ _id: false })
export class ElaChitCycleItem {
  @Prop({ type: Number, required: true, min: 1, max: 120 })
  cycleNumber!: number;

  @Prop({ type: String, trim: true, default: null })
  dueDate!: string | null;

  @Prop({ type: String, trim: true, maxlength: 40, default: null })
  monthLabel!: string | null;

  @Prop({ type: Number, required: true, min: 100 })
  contributionPaise!: number;

  @Prop({ type: Number, required: true, min: 100 })
  scheduledPayoutPaise!: number;
}

export const ElaChitCycleItemSchema = SchemaFactory.createForClass(ElaChitCycleItem);

/**
 * Savings / Chit Group schema.
 * Monetary values are stored strictly in integer paise.
 * Group duration defines the chit term only; enrollments are unlimited (no maxSlots limit).
 */
@Schema({ timestamps: true, collection: 'groups' })
export class Group {
  @Prop({ type: String, required: true, unique: true, trim: true, uppercase: true })
  groupCode!: string;

  @Prop({ type: String, required: true, trim: true, minlength: 2, maxlength: 120 })
  name!: string;

  @Prop({ type: String, trim: true, maxlength: 500, default: null })
  description!: string | null;

  @Prop({ type: String, enum: GroupType, required: true })
  type!: GroupType;

  @Prop({ type: Number, default: null })
  initialPayoutPaise!: number | null;

  @Prop({ type: Number, default: null })
  baseContributionPaise!: number | null;

  /**
   * Used identically for both monthly payout increment and post-payout additional contribution
   * in the approved fixed chit model.
   */
  @Prop({ type: Number, default: null })
  monthlyInterestPaise!: number | null;

  @Prop({ type: Number, required: true, min: 1, max: 120 })
  durationMonths!: number;

  @Prop({ type: String, required: true, trim: true })
  startMonth!: string;

  @Prop({ type: Number, required: true, min: 1, max: 28 })
  dueDay!: number;

  @Prop({ type: String, required: true, default: 'INR' })
  currency!: string;

  @Prop({ type: String, enum: GroupStatus, required: true, default: GroupStatus.DRAFT })
  status!: GroupStatus;

  @Prop({ type: Number, required: true, default: 1 })
  calculationVersion!: number;

  /**
   * Monotonic concurrency lock counter incremented inside financial transactions
   * to serialize cash-affecting operations (payments, reversals, reservations, payouts).
   */
  @Prop({ type: Number, required: true, default: 0 })
  financialLockVersion!: number;

  @Prop({ type: Types.ObjectId, default: null })
  currentTermId!: Types.ObjectId | null;

  @Prop({ type: String, enum: ElaCollectionFrequency, default: null })
  collectionFrequency!: ElaCollectionFrequency | null;

  @Prop({ type: String, enum: ElaScheduleMode, default: null })
  scheduleMode!: ElaScheduleMode | null;

  @Prop({ type: String, trim: true, maxlength: 60, default: null })
  templateKey!: string | null;

  @Prop({ type: [ElaChitCycleItemSchema], default: null })
  elaSchedule!: ElaChitCycleItem[] | null;

  @Prop({ type: Date, default: null })
  activatedAt!: Date | null;

  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  createdBy!: Types.ObjectId | null;

  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  updatedBy!: Types.ObjectId | null;

  createdAt!: Date;
  updatedAt!: Date;
}

export const GroupSchema = SchemaFactory.createForClass(Group);

GroupSchema.index({ status: 1, type: 1 });
GroupSchema.index({ startMonth: 1 });
