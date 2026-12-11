import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import {
  BorrowingSourceType,
  FinancialTransactionStatus,
} from '@/modules/borrowings/enums/borrowing.enum';
import { PaymentMethod } from '@/modules/payments/enums/payment.enum';

export type InterestPaymentDocument = HydratedDocument<InterestPayment>;

/**
 * Actual confirmed cash interest payment referencing explicit manual month allocations.
 * Never alters principal balance or calculates compound interest.
 */
@Schema({ timestamps: { createdAt: true, updatedAt: false }, collection: 'interest_payments' })
export class InterestPayment {
  @Prop({ type: String, required: true, unique: true, trim: true, uppercase: true })
  interestPaymentCode!: string;

  @Prop({ type: Types.ObjectId, ref: 'Borrowing', required: true })
  borrowingId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Group', required: true })
  borrowingGroupId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Group', default: null })
  lendingGroupId!: Types.ObjectId | null;

  @Prop({ type: String, enum: BorrowingSourceType, required: true })
  sourceType!: BorrowingSourceType;

  @Prop({ type: Number, required: true, min: 1 })
  paidAmountPaise!: number;

  @Prop({ type: String, required: true, trim: true })
  paymentDate!: string;

  @Prop({ type: String, enum: PaymentMethod, required: true })
  paymentMethod!: PaymentMethod;

  @Prop({ type: String, default: null, trim: true })
  referenceNumber!: string | null;

  @Prop({ type: String, default: null, trim: true })
  notes!: string | null;

  @Prop({
    type: String,
    enum: FinancialTransactionStatus,
    required: true,
    default: FinancialTransactionStatus.CONFIRMED,
  })
  status!: FinancialTransactionStatus;

  @Prop({ type: Types.ObjectId, ref: 'FinancialLedger', required: true })
  ledgerTransactionId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Receipt', required: true })
  voucherId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Receipt', default: null })
  lendingVoucherId!: Types.ObjectId | null;

  @Prop({ type: String, required: true, trim: true })
  idempotencyKey!: string;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  recordedBy!: Types.ObjectId;

  @Prop({ type: Date, required: true })
  recordedAt!: Date;

  createdAt!: Date;
}

export const InterestPaymentSchema = SchemaFactory.createForClass(InterestPayment);

InterestPaymentSchema.index({ idempotencyKey: 1 }, { unique: true });
InterestPaymentSchema.index({ borrowingId: 1, paymentDate: 1, createdAt: 1 });
InterestPaymentSchema.index({ borrowingGroupId: 1, paymentDate: -1 });
InterestPaymentSchema.index({ lendingGroupId: 1, paymentDate: -1 });
