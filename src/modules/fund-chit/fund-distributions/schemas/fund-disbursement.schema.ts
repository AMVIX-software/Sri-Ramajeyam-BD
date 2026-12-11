import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { PaymentMethod, PaymentStatus } from '@/modules/payments/enums/payment.enum';

export type FundDisbursementDocument = HydratedDocument<FundDisbursement>;

@Schema({ timestamps: { createdAt: true, updatedAt: false }, collection: 'fund_disbursements' })
export class FundDisbursement {
  @Prop({ type: String, required: true, unique: true, trim: true, uppercase: true })
  distributionCode!: string;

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
  distributedAmountPaise!: number;

  @Prop({ type: String, required: true })
  distributionDate!: string;

  @Prop({ type: Number, required: true, min: 1 })
  distributionCycleNumber!: number;

  @Prop({ type: Number, required: true, min: 2 })
  interestEffectiveFromCycleNumber!: number;

  @Prop({ type: Number, required: true, min: 0 })
  principalBeforePaise!: number;

  @Prop({ type: Number, required: true, min: 1 })
  principalAfterPaise!: number;

  @Prop({ type: String, enum: PaymentMethod, required: true })
  paymentMethod!: PaymentMethod;

  @Prop({ type: String, default: null })
  referenceNumber!: string | null;

  @Prop({ type: String, default: null })
  notes!: string | null;

  @Prop({ type: String, enum: PaymentStatus, required: true, default: PaymentStatus.CONFIRMED })
  status!: PaymentStatus;

  @Prop({ type: Types.ObjectId, ref: 'FinancialLedger', required: true })
  ledgerTransactionId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Receipt', required: true })
  receiptId!: Types.ObjectId;

  @Prop({ type: String, required: true, unique: true })
  idempotencyKey!: string;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  recordedBy!: Types.ObjectId;

  @Prop({ type: Date, required: true })
  recordedAt!: Date;

  createdAt!: Date;
}

export const FundDisbursementSchema = SchemaFactory.createForClass(FundDisbursement);

FundDisbursementSchema.index({ fundAgreementId: 1, distributionCycleNumber: 1, createdAt: 1 });
FundDisbursementSchema.index({ termId: 1, distributionDate: -1 });
FundDisbursementSchema.index({ memberId: 1, distributionDate: -1 });
