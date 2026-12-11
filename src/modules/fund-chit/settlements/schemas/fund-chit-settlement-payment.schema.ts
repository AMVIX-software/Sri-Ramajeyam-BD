import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { PaymentMethod } from '@/modules/payments/enums/payment.enum';

export type FundChitSettlementPaymentDocument = HydratedDocument<FundChitSettlementPayment>;

@Schema({
  timestamps: { createdAt: true, updatedAt: false },
  collection: 'fund_chit_settlement_payments',
})
export class FundChitSettlementPayment {
  @Prop({ type: String, required: true, unique: true, trim: true, uppercase: true })
  paymentCode!: string;

  @Prop({ type: Types.ObjectId, ref: 'FundChitSettlement', required: true })
  settlementId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'FundChitGroup', required: true })
  groupId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'FundChitTerm', required: true })
  termId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'FundChitEnrollment', required: true })
  enrollmentId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Member', required: true })
  memberId!: Types.ObjectId;

  @Prop({ type: Number, required: true, min: 1 })
  paidAmountPaise!: number;

  @Prop({ type: String, required: true })
  paymentDate!: string;

  @Prop({ type: String, enum: PaymentMethod, required: true })
  paymentMethod!: PaymentMethod;

  @Prop({ type: String, default: null })
  referenceNumber!: string | null;

  @Prop({ type: String, default: null })
  notes!: string | null;

  @Prop({ type: Number, required: true, min: 0 })
  pendingBeforePaise!: number;

  @Prop({ type: Number, required: true, min: 0 })
  pendingAfterPaise!: number;

  @Prop({ type: String, required: true, unique: true })
  idempotencyKey!: string;

  @Prop({ type: Types.ObjectId, ref: 'FinancialLedger', required: true })
  ledgerTransactionId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Receipt', required: true })
  receiptId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  recordedBy!: Types.ObjectId;

  @Prop({ type: Date, required: true })
  recordedAt!: Date;

  createdAt!: Date;
}

export const FundChitSettlementPaymentSchema =
  SchemaFactory.createForClass(FundChitSettlementPayment);

FundChitSettlementPaymentSchema.index({ settlementId: 1, paymentDate: -1 });
FundChitSettlementPaymentSchema.index({ termId: 1, paymentDate: -1 });
