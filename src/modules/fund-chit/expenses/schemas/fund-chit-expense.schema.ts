import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import {
  FundChitExpenseApprovalStatus,
  FundChitExpenseCategory,
} from '@/modules/fund-chit/common/enums/fund-chit.enum';
import { PaymentMethod } from '@/modules/payments/enums/payment.enum';

export type FundChitExpenseDocument = HydratedDocument<FundChitExpense>;

@Schema({ timestamps: true, collection: 'fund_chit_expenses' })
export class FundChitExpense {
  @Prop({ type: String, required: true, unique: true, trim: true, uppercase: true })
  expenseCode!: string;

  @Prop({ type: Types.ObjectId, ref: 'FundChitGroup', required: true })
  groupId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'FundChitTerm', required: true })
  termId!: Types.ObjectId;

  @Prop({ type: String, enum: FundChitExpenseCategory, required: true })
  expenseCategory!: FundChitExpenseCategory;

  @Prop({ type: String, required: true, trim: true, maxlength: 500 })
  description!: string;

  @Prop({ type: Number, required: true, min: 1 })
  expenseAmountPaise!: number;

  @Prop({ type: String, required: true })
  expenseDate!: string;

  @Prop({ type: String, enum: PaymentMethod, required: true })
  paymentMethod!: PaymentMethod;

  @Prop({ type: String, default: null })
  referenceNumber!: string | null;

  @Prop({
    type: String,
    enum: FundChitExpenseApprovalStatus,
    required: true,
    default: FundChitExpenseApprovalStatus.PENDING,
  })
  approvalStatus!: FundChitExpenseApprovalStatus;

  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  approvedBy!: Types.ObjectId | null;

  @Prop({ type: Date, default: null })
  approvedAt!: Date | null;

  @Prop({ type: String, default: null })
  approvalNotes!: string | null;

  @Prop({ type: Types.ObjectId, ref: 'FinancialLedger', default: null })
  ledgerTransactionId!: Types.ObjectId | null;

  @Prop({ type: Types.ObjectId, ref: 'Receipt', default: null })
  receiptId!: Types.ObjectId | null;

  @Prop({ type: String, default: null })
  postIdempotencyKey!: string | null;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  createdBy!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  postedBy!: Types.ObjectId | null;

  @Prop({ type: Date, default: null })
  postedAt!: Date | null;

  createdAt!: Date;
  updatedAt!: Date;
}

export const FundChitExpenseSchema = SchemaFactory.createForClass(FundChitExpense);

FundChitExpenseSchema.index({ termId: 1, approvalStatus: 1, expenseDate: -1 });
FundChitExpenseSchema.index({ groupId: 1, approvalStatus: 1 });
FundChitExpenseSchema.index(
  { postIdempotencyKey: 1 },
  { unique: true, partialFilterExpression: { postIdempotencyKey: { $type: 'string' } } },
);
