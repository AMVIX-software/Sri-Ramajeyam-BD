import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type InterestPaymentAllocationDocument = HydratedDocument<InterestPaymentAllocation>;

/**
 * Manual allocation line linking an interest payment to specific monthly interest obligations.
 * Unique compound index prevents duplicate obligation lines inside the same payment.
 */
@Schema({
  timestamps: { createdAt: true, updatedAt: false },
  collection: 'interest_payment_allocations',
})
export class InterestPaymentAllocation {
  @Prop({ type: Types.ObjectId, ref: 'InterestPayment', required: true })
  interestPaymentId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'BorrowingInterestDue', required: true })
  interestObligationId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Borrowing', required: true })
  borrowingId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Group', required: true })
  borrowingGroupId!: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  interestPeriod!: string;

  @Prop({ type: Number, required: true, min: 1 })
  allocatedAmountPaise!: number;

  createdAt!: Date;
}

export const InterestPaymentAllocationSchema =
  SchemaFactory.createForClass(InterestPaymentAllocation);

InterestPaymentAllocationSchema.index(
  { interestPaymentId: 1, interestObligationId: 1 },
  { unique: true },
);
InterestPaymentAllocationSchema.index({ interestObligationId: 1 });
InterestPaymentAllocationSchema.index({ borrowingId: 1, interestPeriod: 1 });
