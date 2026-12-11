import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { PenaltyAdjustmentType } from '@/modules/fund-chit/common/enums/fund-chit.enum';

export type FundChitPenaltyAdjustmentDocument = HydratedDocument<FundChitPenaltyAdjustment>;

@Schema({
  timestamps: { createdAt: true, updatedAt: false },
  collection: 'fund_chit_penalty_adjustments',
})
export class FundChitPenaltyAdjustment {
  @Prop({ type: Types.ObjectId, ref: 'FundChitPenalty', required: true })
  penaltyId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'FundChitGroup', required: true })
  groupId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'FundChitTerm', required: true })
  termId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'FundChitEnrollment', required: true })
  enrollmentId!: Types.ObjectId;

  @Prop({ type: Number, required: true, min: 0 })
  originalPenaltyAmountPaise!: number;

  @Prop({ type: Number, required: true, min: 0 })
  adjustmentAmountPaise!: number;

  @Prop({ type: String, enum: PenaltyAdjustmentType, required: true })
  adjustmentType!: PenaltyAdjustmentType;

  @Prop({ type: String, required: true, trim: true })
  reason!: string;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  approvedBy!: Types.ObjectId;

  @Prop({ type: Date, required: true })
  approvedAt!: Date;

  @Prop({ type: Types.ObjectId, ref: 'FinancialLedger', default: null })
  ledgerTransactionId!: Types.ObjectId | null;

  createdAt!: Date;
}

export const FundChitPenaltyAdjustmentSchema =
  SchemaFactory.createForClass(FundChitPenaltyAdjustment);

FundChitPenaltyAdjustmentSchema.index({ penaltyId: 1, createdAt: -1 });
FundChitPenaltyAdjustmentSchema.index({ termId: 1, createdAt: -1 });
