import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import {
  FundChitEnrollmentStatus,
  LateReviewStatus,
} from '@/modules/fund-chit/common/enums/fund-chit.enum';

export type FundChitEnrollmentDocument = HydratedDocument<FundChitEnrollment>;

/**
 * Independent member savings enrollment within a Fund Chit term.
 * A single member may hold unlimited concurrent enrollments in the same term/group.
 */
@Schema({ timestamps: true, collection: 'fund_chit_enrollments' })
export class FundChitEnrollment {
  @Prop({ type: String, required: true, unique: true, trim: true, uppercase: true })
  enrollmentCode!: string;

  @Prop({ type: Types.ObjectId, ref: 'Member', required: true })
  memberId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'FundChitGroup', required: true })
  groupId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'FundChitTerm', required: true })
  termId!: Types.ObjectId;

  @Prop({ type: Number, required: true, min: 1 })
  enrollmentNumber!: number;

  @Prop({ type: Number, required: true, min: 1 })
  savingsAmountPaise!: number;

  @Prop({ type: Date, required: true })
  enrolledAt!: Date;

  @Prop({ type: Number, required: true, min: 1 })
  joiningCycleNumber!: number;

  @Prop({ type: Number, required: true, min: 1, default: 1 })
  effectiveFromCycleNumber!: number;

  @Prop({ type: Number, required: true, min: 0, max: 10000 })
  savingsInterestRateBps!: number;

  @Prop({ type: Number, required: true, min: 1 })
  totalScheduledSavingsPaise!: number;

  @Prop({
    type: String,
    enum: FundChitEnrollmentStatus,
    required: true,
    default: FundChitEnrollmentStatus.ACTIVE,
  })
  status!: FundChitEnrollmentStatus;

  @Prop({
    type: String,
    enum: LateReviewStatus,
    required: true,
    default: LateReviewStatus.NOT_REQUIRED,
  })
  lateJoiningReviewStatus!: LateReviewStatus;

  @Prop({ type: String, default: null })
  lateJoiningReviewReason!: string | null;

  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  lateJoiningReviewedBy!: Types.ObjectId | null;

  @Prop({ type: Date, default: null })
  lateJoiningReviewedAt!: Date | null;

  @Prop({ type: Types.ObjectId, default: null })
  maturitySettlementId!: Types.ObjectId | null;

  @Prop({ type: Types.ObjectId, default: null })
  earlyExitSettlementId!: Types.ObjectId | null;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  createdBy!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  updatedBy!: Types.ObjectId | null;

  createdAt!: Date;
  updatedAt!: Date;
}

export const FundChitEnrollmentSchema = SchemaFactory.createForClass(FundChitEnrollment);

FundChitEnrollmentSchema.index({ termId: 1, enrollmentNumber: 1 }, { unique: true });
FundChitEnrollmentSchema.index({ memberId: 1, termId: 1 });
FundChitEnrollmentSchema.index({ memberId: 1, groupId: 1 });
FundChitEnrollmentSchema.index({ termId: 1, status: 1 });
FundChitEnrollmentSchema.index({ groupId: 1, status: 1 });
