import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type FundChitPaymentAllocationDocument = HydratedDocument<FundChitPaymentAllocation>;

@Schema({
  timestamps: { createdAt: true, updatedAt: false },
  collection: 'fund_chit_payment_allocations',
})
export class FundChitPaymentAllocation {
  @Prop({ type: Types.ObjectId, ref: 'FundChitPayment', required: true })
  paymentId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'FundChitObligation', required: true })
  obligationId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'FundChitEnrollment', required: true })
  enrollmentId!: Types.ObjectId;

  @Prop({ type: Number, required: true, min: 1 })
  cycleNumber!: number;

  @Prop({ type: Number, required: true, min: 1 })
  allocatedAmountPaise!: number;

  @Prop({ type: Boolean, required: true, default: false })
  isAdvanceAllocation!: boolean;

  createdAt!: Date;
}

export const FundChitPaymentAllocationSchema =
  SchemaFactory.createForClass(FundChitPaymentAllocation);

FundChitPaymentAllocationSchema.index({ paymentId: 1, obligationId: 1 }, { unique: true });
FundChitPaymentAllocationSchema.index({ obligationId: 1 });
FundChitPaymentAllocationSchema.index({ enrollmentId: 1, cycleNumber: 1 });
