import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type PaymentAllocationDocument = HydratedDocument<PaymentAllocation>;

@Schema({ timestamps: { createdAt: true, updatedAt: false }, collection: 'payment_allocations' })
export class PaymentAllocation {
  @Prop({ type: Types.ObjectId, ref: 'Payment', required: true })
  paymentId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'MonthlyObligation', required: true })
  obligationId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Member', required: true })
  memberId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Group', required: true })
  groupId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Enrollment', required: true })
  enrollmentId!: Types.ObjectId;

  @Prop({ type: Number, required: true, min: 1 })
  allocatedAmountPaise!: number;

  @Prop({ type: Boolean, required: true, default: false })
  isReversed!: boolean;

  @Prop({ type: Date, default: null })
  reversedAt!: Date | null;

  createdAt!: Date;
}

export const PaymentAllocationSchema = SchemaFactory.createForClass(PaymentAllocation);

PaymentAllocationSchema.index({ paymentId: 1 });
PaymentAllocationSchema.index({ obligationId: 1, isReversed: 1 });
PaymentAllocationSchema.index({ memberId: 1, groupId: 1 });
PaymentAllocationSchema.index({ enrollmentId: 1 });
