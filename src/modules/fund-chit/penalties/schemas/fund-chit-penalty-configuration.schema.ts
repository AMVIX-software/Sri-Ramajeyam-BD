import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type FundChitPenaltyConfigurationDocument = HydratedDocument<FundChitPenaltyConfiguration>;

@Schema({
  timestamps: { createdAt: true, updatedAt: false },
  collection: 'fund_chit_penalty_configurations',
})
export class FundChitPenaltyConfiguration {
  @Prop({ type: Types.ObjectId, ref: 'FundChitGroup', required: true })
  groupId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'FundChitTerm', required: true })
  termId!: Types.ObjectId;

  @Prop({ type: Number, required: true, min: 1 })
  version!: number;

  @Prop({ type: Number, required: true, min: 0 })
  penaltyAmountPaise!: number;

  @Prop({ type: Number, required: true, min: 1 })
  effectiveFromCycleNumber!: number;

  @Prop({ type: String, required: true })
  effectiveFromDate!: string;

  @Prop({ type: String, required: true, trim: true })
  reason!: string;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  approvedBy!: Types.ObjectId;

  @Prop({ type: Date, required: true })
  approvedAt!: Date;

  createdAt!: Date;
}

export const FundChitPenaltyConfigurationSchema = SchemaFactory.createForClass(
  FundChitPenaltyConfiguration,
);

FundChitPenaltyConfigurationSchema.index({ termId: 1, version: 1 }, { unique: true });
FundChitPenaltyConfigurationSchema.index({ termId: 1, effectiveFromCycleNumber: -1 });
