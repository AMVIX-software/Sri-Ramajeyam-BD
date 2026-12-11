import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import {
  EarlyExitPenaltyType,
  EarlyExitRequestStatus,
} from '@/modules/fund-chit/common/enums/fund-chit.enum';

export type FundChitEarlyExitRequestDocument = HydratedDocument<FundChitEarlyExitRequest>;

@Schema({ timestamps: true, collection: 'fund_chit_early_exit_requests' })
export class FundChitEarlyExitRequest {
  @Prop({ type: String, required: true, unique: true, trim: true, uppercase: true })
  requestCode!: string;

  @Prop({ type: Types.ObjectId, ref: 'FundChitGroup', required: true })
  groupId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'FundChitTerm', required: true })
  termId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'FundChitEnrollment', required: true })
  enrollmentId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Member', required: true })
  memberId!: Types.ObjectId;

  @Prop({ type: String, required: true })
  requestDate!: string;

  @Prop({ type: String, required: true, trim: true })
  reason!: string;

  @Prop({ type: Number, required: true, min: 0 })
  completedCyclesAtRequest!: number;

  @Prop({ type: Number, required: true, min: 0 })
  paidSavingsAtRequestPaise!: number;

  @Prop({ type: Number, required: true, default: 0, min: 0 })
  completedPeriodInterestCapPaise!: number;

  @Prop({ type: Number, default: null })
  approvedEarlyExitInterestPaise!: number | null;

  @Prop({ type: String, default: null })
  interestEligibilityRationale!: string | null;

  @Prop({ type: String, enum: EarlyExitPenaltyType, default: null })
  appliedPenaltyType!: EarlyExitPenaltyType | null;

  @Prop({ type: Number, default: null })
  appliedPenaltyValue!: number | null;

  @Prop({ type: Number, default: null })
  earlyExitPenaltyPaise!: number | null;

  @Prop({
    type: String,
    enum: EarlyExitRequestStatus,
    required: true,
    default: EarlyExitRequestStatus.PENDING,
  })
  status!: EarlyExitRequestStatus;

  @Prop({ type: Types.ObjectId, ref: 'FundChitSettlement', default: null })
  settlementId!: Types.ObjectId | null;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  requestedBy!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  reviewedBy!: Types.ObjectId | null;

  @Prop({ type: Date, default: null })
  reviewedAt!: Date | null;

  @Prop({ type: String, default: null })
  rejectionReason!: string | null;

  createdAt!: Date;
  updatedAt!: Date;
}

export const FundChitEarlyExitRequestSchema =
  SchemaFactory.createForClass(FundChitEarlyExitRequest);

FundChitEarlyExitRequestSchema.index({ enrollmentId: 1, status: 1 });
FundChitEarlyExitRequestSchema.index({ termId: 1, status: 1 });
