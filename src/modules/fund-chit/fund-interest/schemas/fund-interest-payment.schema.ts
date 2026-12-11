import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { AllocationMethod } from '@/modules/fund-chit/common/enums/fund-chit.enum';
import { PaymentMethod } from '@/modules/payments/enums/payment.enum';

export type FundInterestPaymentDocument = HydratedDocument<FundInterestPayment>;

@Schema({
  timestamps: { createdAt: true, updatedAt: false },
  collection: 'fund_interest_payments',
})
export class FundInterestPayment {
  @Prop({ type: String, required: true, unique: true, trim: true, uppercase: true })
  paymentCode!: string;

  @Prop({ type: Types.ObjectId, ref: 'FundAgreement', required: true })
  fundAgreementId!: Types.ObjectId;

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

  @Prop({ type: String, enum: AllocationMethod, required: true })
  allocationMethod!: AllocationMethod;

  @Prop({ type: String, default: null })
  notes!: string | null;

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

export const FundInterestPaymentSchema = SchemaFactory.createForClass(FundInterestPayment);

FundInterestPaymentSchema.index({ fundAgreementId: 1, paymentDate: -1 });
FundInterestPaymentSchema.index({ memberId: 1, paymentDate: -1 });
