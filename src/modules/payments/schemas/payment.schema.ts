import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { PaymentMethod, PaymentStatus } from '@/modules/payments/enums/payment.enum';

export type PaymentDocument = HydratedDocument<Payment>;

@Schema({ timestamps: true, collection: 'payments' })
export class Payment {
  @Prop({ type: String, required: true, unique: true, trim: true, uppercase: true })
  paymentCode!: string;

  @Prop({ type: Types.ObjectId, ref: 'Member', required: true })
  memberId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Group', required: true })
  groupId!: Types.ObjectId;

  @Prop({ type: Number, required: true, min: 1 })
  receivedAmountPaise!: number;

  @Prop({ type: String, required: true, trim: true })
  paymentDate!: string;

  @Prop({ type: String, enum: PaymentMethod, required: true })
  paymentMethod!: PaymentMethod;

  @Prop({ type: String, trim: true, maxlength: 120, default: null })
  referenceNumber!: string | null;

  @Prop({ type: String, trim: true, maxlength: 500, default: null })
  notes!: string | null;

  @Prop({ type: String, enum: PaymentStatus, required: true, default: PaymentStatus.CONFIRMED })
  status!: PaymentStatus;

  @Prop({ type: String, required: true, trim: true })
  idempotencyKey!: string;

  @Prop({ type: String, required: true })
  requestHash!: string;

  @Prop({ type: Types.ObjectId, ref: 'FinancialLedger', required: true })
  ledgerTransactionId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'FinancialLedger', default: null })
  reversalLedgerTransactionId!: Types.ObjectId | null;

  @Prop({ type: String, default: null })
  reversalIdempotencyKey!: string | null;

  @Prop({ type: String, default: null })
  reversalReason!: string | null;

  @Prop({ type: Date, default: null })
  reversedAt!: Date | null;

  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  reversedBy!: Types.ObjectId | null;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  recordedBy!: Types.ObjectId;

  @Prop({ type: Date, required: true, default: () => new Date() })
  recordedAt!: Date;

  createdAt!: Date;
  updatedAt!: Date;
}

export const PaymentSchema = SchemaFactory.createForClass(Payment);

PaymentSchema.index({ idempotencyKey: 1 }, { unique: true });
PaymentSchema.index({ memberId: 1, paymentDate: -1 });
PaymentSchema.index({ groupId: 1, paymentDate: -1 });
PaymentSchema.index({ groupId: 1, status: 1, paymentDate: -1 });
PaymentSchema.index({ status: 1, recordedAt: -1 });
PaymentSchema.index({ paymentDate: -1, status: 1 });
