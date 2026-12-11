import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { PaymentMethod } from '@/modules/payments/enums/payment.enum';
import { PayoutRecordStatus, PayoutType } from '@/modules/payouts/enums/payout.enum';

export type PayoutDocument = HydratedDocument<Payout>;

/**
 * Completed payout disbursement record (shared across REGULAR and MATURITY payouts).
 * Partial unique index `{ enrollmentId: 1 }` where `status === COMPLETED` enforces
 * strictly one successful payout per enrollment across the lifetime of the group.
 */
@Schema({ timestamps: { createdAt: true, updatedAt: false }, collection: 'payouts' })
export class Payout {
  @Prop({ type: String, required: true, unique: true, trim: true, uppercase: true })
  payoutCode!: string;

  @Prop({ type: Types.ObjectId, ref: 'PayoutRequest', default: null })
  payoutRequestId!: Types.ObjectId | null;

  @Prop({ type: Types.ObjectId, ref: 'MaturitySettlement', default: null })
  maturitySettlementId!: Types.ObjectId | null;

  @Prop({ type: Types.ObjectId, ref: 'Enrollment', required: true })
  enrollmentId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Member', required: true })
  memberId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Group', required: true })
  groupId!: Types.ObjectId;

  @Prop({ type: String, enum: PayoutType, required: true })
  payoutType!: PayoutType;

  @Prop({ type: Number, default: null })
  requestedGroupMonth!: number | null;

  @Prop({ type: Number, required: true, min: 1 })
  originalQuotedAmountPaise!: number;

  @Prop({ type: Number, required: true, min: 1 })
  actualDisbursementGroupMonth!: number;

  @Prop({ type: Number, required: true, min: 1 })
  applicablePayoutGroupMonth!: number;

  @Prop({ type: Number, required: true, min: 1 })
  payoutAmountPaise!: number;

  @Prop({ type: String, required: true })
  disbursementDate!: string;

  @Prop({ type: String, enum: PaymentMethod, required: true })
  paymentMethod!: PaymentMethod;

  @Prop({ type: String, default: null })
  referenceNumber!: string | null;

  @Prop({ type: String, default: null })
  notes!: string | null;

  @Prop({ type: Number, required: true, default: 1 })
  calculationVersion!: number;

  @Prop({
    type: String,
    enum: PayoutRecordStatus,
    required: true,
    default: PayoutRecordStatus.COMPLETED,
  })
  status!: PayoutRecordStatus;

  @Prop({ type: Types.ObjectId, ref: 'FundReservation', default: null })
  fundReservationId!: Types.ObjectId | null;

  @Prop({ type: Types.ObjectId, ref: 'FinancialLedger', required: true })
  ledgerTransactionId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Receipt', required: true })
  receiptId!: Types.ObjectId;

  @Prop({ type: String, required: true })
  idempotencyKey!: string;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  recordedBy!: Types.ObjectId;

  @Prop({ type: Date, required: true, default: () => new Date() })
  recordedAt!: Date;

  createdAt!: Date;
}

export const PayoutSchema = SchemaFactory.createForClass(Payout);

PayoutSchema.index(
  { enrollmentId: 1 },
  {
    unique: true,
    partialFilterExpression: { status: PayoutRecordStatus.COMPLETED },
  },
);
PayoutSchema.index({ idempotencyKey: 1 }, { unique: true });
PayoutSchema.index({ groupId: 1, disbursementDate: -1 });
PayoutSchema.index({ memberId: 1, recordedAt: -1 });
PayoutSchema.index({ disbursementDate: -1, status: 1 });
