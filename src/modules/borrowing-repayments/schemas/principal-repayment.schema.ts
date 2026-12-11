import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import {
  BorrowingSourceType,
  FinancialTransactionStatus,
} from '@/modules/borrowings/enums/borrowing.enum';
import { PaymentMethod } from '@/modules/payments/enums/payment.enum';

export type PrincipalRepaymentDocument = HydratedDocument<PrincipalRepayment>;

/**
 * Actual confirmed principal repayment against a borrowing agreement.
 * Reduces outstanding principal immediately; reduces monthly interest from the FOLLOWING calendar month.
 */
@Schema({ timestamps: { createdAt: true, updatedAt: false }, collection: 'principal_repayments' })
export class PrincipalRepayment {
  @Prop({ type: String, required: true, unique: true, trim: true, uppercase: true })
  repaymentCode!: string;

  @Prop({ type: Types.ObjectId, ref: 'Borrowing', required: true })
  borrowingId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Group', required: true })
  borrowingGroupId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Group', default: null })
  lendingGroupId!: Types.ObjectId | null;

  @Prop({ type: String, enum: BorrowingSourceType, required: true })
  sourceType!: BorrowingSourceType;

  @Prop({ type: Number, required: true, min: 1 })
  repaymentAmountPaise!: number;

  @Prop({ type: Number, required: true, min: 1 })
  principalBeforePaise!: number;

  @Prop({ type: Number, required: true, min: 0 })
  principalAfterPaise!: number;

  @Prop({ type: String, required: true, trim: true })
  repaymentDate!: string;

  @Prop({ type: String, required: true, trim: true })
  repaymentPeriod!: string;

  @Prop({ type: String, required: true, trim: true })
  interestEffectFromPeriod!: string;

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

export const PrincipalRepaymentSchema = SchemaFactory.createForClass(PrincipalRepayment);

PrincipalRepaymentSchema.index({ idempotencyKey: 1 }, { unique: true });
PrincipalRepaymentSchema.index({ borrowingId: 1, repaymentDate: 1, createdAt: 1 });
PrincipalRepaymentSchema.index({ borrowingGroupId: 1, repaymentDate: -1 });
PrincipalRepaymentSchema.index({ lendingGroupId: 1, repaymentDate: -1 });
