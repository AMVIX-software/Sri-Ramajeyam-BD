import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { PaymentMethod } from '@/modules/payments/enums/payment.enum';

export type FundChitPenaltyPaymentDocument = HydratedDocument<FundChitPenaltyPayment>;

@Schema({ _id: false })
export class PenaltyPaymentAllocationItem {
  @Prop({ type: Types.ObjectId, ref: 'FundChitPenalty', required: true })
  penaltyId!: Types.ObjectId;

  @Prop({ type: String, required: true })
  penaltyCode!: string;

  @Prop({ type: Number, required: true, min: 1 })
  allocatedAmountPaise!: number;
}

export const PenaltyPaymentAllocationItemSchema = SchemaFactory.createForClass(
  PenaltyPaymentAllocationItem,
);

@Schema({
  timestamps: { createdAt: true, updatedAt: false },
  collection: 'fund_chit_penalty_payments',
})
export class FundChitPenaltyPayment {
  @Prop({ type: String, required: true, unique: true, trim: true, uppercase: true })
  paymentCode!: string;

  @Prop({ type: Types.ObjectId, ref: 'FundChitGroup', required: true })
  groupId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'FundChitTerm', required: true })
  termId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'FundChitEnrollment', required: true })
  enrollmentId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Member', required: true })
  memberId!: Types.ObjectId;

  @Prop({ type: Number, required: true, min: 1 })
  receivedAmountPaise!: number;

  @Prop({ type: String, required: true })
  paymentDate!: string;

  @Prop({ type: String, enum: PaymentMethod, required: true })
  paymentMethod!: PaymentMethod;

  @Prop({ type: String, default: null })
  referenceNumber!: string | null;

  @Prop({ type: String, default: null })
  notes!: string | null;

  @Prop({ type: [PenaltyPaymentAllocationItemSchema], required: true })
  allocations!: PenaltyPaymentAllocationItem[];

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

export const FundChitPenaltyPaymentSchema = SchemaFactory.createForClass(FundChitPenaltyPayment);

FundChitPenaltyPaymentSchema.index({ enrollmentId: 1, paymentDate: -1 });
FundChitPenaltyPaymentSchema.index({ memberId: 1, paymentDate: -1 });
