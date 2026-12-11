import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { PenaltySourceType, PenaltyStatus } from '@/modules/fund-chit/common/enums/fund-chit.enum';

export type FundChitPenaltyDocument = HydratedDocument<FundChitPenalty>;

@Schema({ timestamps: true, collection: 'fund_chit_penalties' })
export class FundChitPenalty {
  @Prop({ type: String, required: true, unique: true, trim: true, uppercase: true })
  penaltyCode!: string;

  @Prop({ type: Types.ObjectId, ref: 'FundChitGroup', required: true })
  groupId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'FundChitTerm', required: true })
  termId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'FundChitEnrollment', required: true })
  enrollmentId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Member', required: true })
  memberId!: Types.ObjectId;

  @Prop({ type: String, enum: PenaltySourceType, required: true })
  sourceType!: PenaltySourceType;

  @Prop({ type: Types.ObjectId, required: true })
  sourceObligationId!: Types.ObjectId;

  @Prop({ type: Number, required: true, min: 1 })
  assessmentCycleNumber!: number;

  @Prop({ type: String, required: true })
  assessmentDate!: string;

  @Prop({ type: Number, required: true, min: 1 })
  outstandingSourceAmountPaise!: number;

  @Prop({ type: Number, required: true, min: 0 })
  configuredPenaltyAmountPaise!: number;

  @Prop({ type: Number, required: true, min: 0 })
  assessedPenaltyAmountPaise!: number;

  @Prop({ type: Number, required: true, default: 0, min: 0 })
  paidPenaltyAmountPaise!: number;

  @Prop({ type: Number, required: true, default: 0, min: 0 })
  waivedPenaltyAmountPaise!: number;

  @Prop({ type: Number, required: true, default: 0, min: 0 })
  settlementOffsetAmountPaise!: number;

  @Prop({ type: Number, required: true, min: 0 })
  outstandingPenaltyAmountPaise!: number;

  @Prop({ type: Number, required: true, min: 1 })
  configurationVersion!: number;

  @Prop({
    type: String,
    enum: PenaltyStatus,
    required: true,
    default: PenaltyStatus.UNPAID,
  })
  status!: PenaltyStatus;

  @Prop({ type: Types.ObjectId, ref: 'FinancialLedger', required: true })
  ledgerTransactionId!: Types.ObjectId;

  createdAt!: Date;
  updatedAt!: Date;
}

export const FundChitPenaltySchema = SchemaFactory.createForClass(FundChitPenalty);

FundChitPenaltySchema.index(
  { sourceType: 1, sourceObligationId: 1, assessmentCycleNumber: 1 },
  { unique: true },
);
FundChitPenaltySchema.index({ enrollmentId: 1, status: 1 });
FundChitPenaltySchema.index({ termId: 1, status: 1 });
FundChitPenaltySchema.index({ memberId: 1, status: 1 });
