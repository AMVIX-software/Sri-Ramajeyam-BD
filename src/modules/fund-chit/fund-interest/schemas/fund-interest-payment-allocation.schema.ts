import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type FundInterestPaymentAllocationDocument = HydratedDocument<FundInterestPaymentAllocation>;

@Schema({
  timestamps: { createdAt: true, updatedAt: false },
  collection: 'fund_interest_payment_allocations',
})
export class FundInterestPaymentAllocation {
  @Prop({ type: Types.ObjectId, ref: 'FundInterestPayment', required: true })
  interestPaymentId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'FundInterestDue', required: true })
  interestDueId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'FundAgreement', required: true })
  fundAgreementId!: Types.ObjectId;

  @Prop({ type: Number, required: true, min: 1 })
  interestCycleNumber!: number;

  @Prop({ type: Number, required: true, min: 1 })
  allocatedAmountPaise!: number;

  createdAt!: Date;
}

export const FundInterestPaymentAllocationSchema = SchemaFactory.createForClass(
  FundInterestPaymentAllocation,
);

FundInterestPaymentAllocationSchema.index(
  { interestPaymentId: 1, interestDueId: 1 },
  { unique: true },
);
FundInterestPaymentAllocationSchema.index({ interestDueId: 1 });
