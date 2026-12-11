import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import {
  BorrowingSourceType,
  FinancialTransactionStatus,
} from '@/modules/borrowings/enums/borrowing.enum';
import { PaymentMethod } from '@/modules/payments/enums/payment.enum';

export type BorrowingReceiptDocument = HydratedDocument<BorrowingReceipt>;

/**
 * Actual confirmed cash receipt (or internal transfer receipt) drawn under a borrowing agreement.
 * Only actual receipts increase group cash and actual principal liability.
 */
@Schema({ timestamps: { createdAt: true, updatedAt: false }, collection: 'borrowing_receipts' })
export class BorrowingReceipt {
  @Prop({ type: String, required: true, unique: true, trim: true, uppercase: true })
  borrowingReceiptCode!: string;

  @Prop({ type: Types.ObjectId, ref: 'Borrowing', required: true })
  borrowingId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Group', required: true })
  borrowingGroupId!: Types.ObjectId;

  @Prop({ type: String, enum: BorrowingSourceType, required: true })
  sourceType!: BorrowingSourceType;

  @Prop({ type: Types.ObjectId, ref: 'FundingSource', default: null })
  fundingSourceId!: Types.ObjectId | null;

  @Prop({ type: Types.ObjectId, ref: 'Group', default: null })
  lendingGroupId!: Types.ObjectId | null;

  @Prop({ type: Number, required: true, min: 1 })
  receivedAmountPaise!: number;

  @Prop({ type: String, required: true, trim: true })
  receivedDate!: string;

  @Prop({ type: String, required: true, trim: true })
  receivedPeriod!: string;

  @Prop({ type: String, required: true, trim: true })
  interestEffectiveFromPeriod!: string;

  @Prop({ type: Number, required: true, min: 0 })
  totalReceivedBeforePaise!: number;

  @Prop({ type: Number, required: true, min: 1 })
  totalReceivedAfterPaise!: number;

  @Prop({ type: Number, required: true, min: 0 })
  outstandingPrincipalBeforePaise!: number;

  @Prop({ type: Number, required: true, min: 1 })
  outstandingPrincipalAfterPaise!: number;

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

export const BorrowingReceiptSchema = SchemaFactory.createForClass(BorrowingReceipt);

BorrowingReceiptSchema.index({ idempotencyKey: 1 }, { unique: true });
BorrowingReceiptSchema.index({ borrowingId: 1, receivedDate: 1, createdAt: 1 });
BorrowingReceiptSchema.index({ borrowingGroupId: 1, receivedDate: -1 });
BorrowingReceiptSchema.index({ lendingGroupId: 1, receivedDate: -1 });
