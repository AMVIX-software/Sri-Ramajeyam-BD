import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';
import { ReceiptStatus, ReceiptType } from '@/modules/receipts/enums/receipt-status.enum';

export type ReceiptDocument = HydratedDocument<Receipt>;

@Schema({ _id: false })
export class ReceiptAllocationSnapshot {
  @Prop({ type: String, required: true })
  obligationId!: string;

  @Prop({ type: String, required: true })
  obligationCode!: string;

  @Prop({ type: String, required: true })
  enrollmentId!: string;

  @Prop({ type: String, required: true })
  enrollmentCode!: string;

  @Prop({ type: Number, required: true })
  enrollmentNumber!: number;

  @Prop({ type: Number, required: true })
  monthNumber!: number;

  @Prop({ type: String, required: true })
  obligationMonth!: string;

  @Prop({ type: Number, required: true })
  allocatedAmountPaise!: number;
}

export const ReceiptAllocationSnapshotSchema =
  SchemaFactory.createForClass(ReceiptAllocationSnapshot);

@Schema({ timestamps: true, collection: 'receipts' })
export class Receipt {
  @Prop({ type: String, required: true, unique: true, trim: true, uppercase: true })
  receiptNumber!: string;

  @Prop({
    type: String,
    enum: ReceiptType,
    required: true,
    default: ReceiptType.COLLECTION_RECEIPT,
  })
  receiptType!: ReceiptType;

  @Prop({ type: Types.ObjectId, ref: 'Payment', default: null })
  paymentId!: Types.ObjectId | null;

  @Prop({ type: Types.ObjectId, ref: 'Payout', default: null })
  payoutId!: Types.ObjectId | null;

  @Prop({ type: Types.ObjectId, ref: 'Borrowing', default: null })
  borrowingId!: Types.ObjectId | null;

  @Prop({ type: Types.ObjectId, default: null })
  borrowingTransactionId!: Types.ObjectId | null;

  @Prop({ type: Types.ObjectId, default: null })
  fundChitTransactionId!: Types.ObjectId | null;

  @Prop({ type: Types.ObjectId, default: null })
  termId!: Types.ObjectId | null;

  @Prop({ type: Types.ObjectId, ref: 'Member', default: null })
  memberId!: Types.ObjectId | null;

  @Prop({ type: Types.ObjectId, ref: 'Group', required: true })
  groupId!: Types.ObjectId;

  @Prop({ type: Number, required: true, min: 1 })
  receivedAmountPaise!: number;

  @Prop({ type: String, required: true })
  paymentDate!: string;

  @Prop({ type: String, required: true })
  paymentMethod!: string;

  @Prop({ type: String, default: null })
  referenceNumber!: string | null;

  @Prop({ type: String, default: null })
  memberCode!: string | null;

  @Prop({ type: String, default: null })
  memberName!: string | null;

  @Prop({ type: String, default: null })
  memberPhoneNumber!: string | null;

  @Prop({ type: String, required: true })
  groupCode!: string;

  @Prop({ type: String, required: true })
  groupName!: string;

  @Prop({ type: [ReceiptAllocationSnapshotSchema], default: [] })
  allocationSnapshot!: ReceiptAllocationSnapshot[];

  @Prop({ type: MongooseSchema.Types.Mixed, default: null })
  payoutSnapshot!: Record<string, unknown> | null;

  @Prop({ type: MongooseSchema.Types.Mixed, default: null })
  voucherSnapshot!: Record<string, unknown> | null;

  @Prop({ type: String, enum: ReceiptStatus, required: true, default: ReceiptStatus.ISSUED })
  status!: ReceiptStatus;

  @Prop({ type: Date, required: true, default: () => new Date() })
  issuedAt!: Date;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  issuedBy!: Types.ObjectId;

  @Prop({ type: Date, default: null })
  reversedAt!: Date | null;

  @Prop({ type: String, default: null })
  reversalReason!: string | null;

  createdAt!: Date;
  updatedAt!: Date;
}

export const ReceiptSchema = SchemaFactory.createForClass(Receipt);

ReceiptSchema.index(
  { paymentId: 1 },
  { unique: true, partialFilterExpression: { paymentId: { $type: 'objectId' } } },
);
ReceiptSchema.index(
  { payoutId: 1 },
  { unique: true, partialFilterExpression: { payoutId: { $type: 'objectId' } } },
);
ReceiptSchema.index(
  { borrowingTransactionId: 1, groupId: 1 },
  { unique: true, partialFilterExpression: { borrowingTransactionId: { $type: 'objectId' } } },
);
ReceiptSchema.index(
  { fundChitTransactionId: 1, groupId: 1 },
  { unique: true, partialFilterExpression: { fundChitTransactionId: { $type: 'objectId' } } },
);
ReceiptSchema.index({ borrowingId: 1, issuedAt: -1 });
ReceiptSchema.index({ memberId: 1, issuedAt: -1 });
ReceiptSchema.index({ groupId: 1, issuedAt: -1 });
ReceiptSchema.index({ receiptType: 1, status: 1 });
ReceiptSchema.index({ paymentDate: -1, receiptType: 1 });
