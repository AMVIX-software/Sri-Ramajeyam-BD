import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { PaymentMethod } from '@/modules/payments/enums/payment.enum';

export type FundPrincipalRepaymentDocument = HydratedDocument<FundPrincipalRepayment>;

@Schema({
  timestamps: { createdAt: true, updatedAt: false },
  collection: 'fund_principal_repayments',
})
export class FundPrincipalRepayment {
  @Prop({ type: String, required: true, unique: true, trim: true, uppercase: true })
  repaymentCode!: string;

  @Prop({ type: Types.ObjectId, ref: 'FundChitGroup', required: true })
  groupId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'FundChitTerm', required: true })
  termId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'FundChitEnrollment', required: true })
  enrollmentId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Member', required: true })
  memberId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'FundAgreement', required: true })
  fundAgreementId!: Types.ObjectId;

  @Prop({ type: Number, required: true, min: 1 })
  repaymentAmountPaise!: number;

  @Prop({ type: Number, required: true, min: 0 })
  principalBeforePaise!: number;

  @Prop({ type: Number, required: true, min: 0 })
  principalAfterPaise!: number;

  @Prop({ type: String, required: true })
  repaymentDate!: string;

  @Prop({ type: Number, required: true, min: 1 })
  repaymentCycleNumber!: number;

  @Prop({ type: Number, required: true, min: 2 })
  interestEffectFromCycleNumber!: number;

  @Prop({ type: String, enum: PaymentMethod, required: true })
  paymentMethod!: PaymentMethod;

  @Prop({ type: String, default: null })
  referenceNumber!: string | null;

  @Prop({ type: String, default: null })
  notes!: string | null;

  @Prop({ type: Types.ObjectId, ref: 'FinancialLedger', required: true })
  ledgerTransactionId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Receipt', required: true })
  receiptId!: Types.ObjectId;

  @Prop({ type: String, required: true })
  idempotencyKey!: string;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  recordedBy!: Types.ObjectId;

  @Prop({ type: Date, required: true })
  recordedAt!: Date;

  createdAt!: Date;
}

export const FundPrincipalRepaymentSchema = SchemaFactory.createForClass(FundPrincipalRepayment);

FundPrincipalRepaymentSchema.index({ fundAgreementId: 1, repaymentCycleNumber: 1, createdAt: 1 });
FundPrincipalRepaymentSchema.index({ enrollmentId: 1, repaymentDate: -1 });
FundPrincipalRepaymentSchema.index({ idempotencyKey: 1, fundAgreementId: 1 }, { unique: true });
