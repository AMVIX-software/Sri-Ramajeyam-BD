import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import {
  BORROWING_POLICIES,
  BorrowingInterestType,
  BorrowingSourceType,
  InterestPaymentStatus,
} from '@/modules/borrowings/enums/borrowing.enum';

export type BorrowingInterestDueDocument = HydratedDocument<BorrowingInterestDue>;

/**
 * Immutable historical snapshot of one calendar month's accrued borrowing interest obligation.
 * Due on the 5th day of the SAME calendar month (`YYYY-MM-05`), rounded ceiling to whole rupees.
 */
@Schema({ timestamps: true, collection: 'borrowing_interest_dues' })
export class BorrowingInterestDue {
  @Prop({ type: String, required: true, unique: true, trim: true, uppercase: true })
  interestDueCode!: string;

  @Prop({ type: Types.ObjectId, ref: 'Borrowing', required: true })
  borrowingId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Group', required: true })
  borrowingGroupId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Group', default: null })
  lendingGroupId!: Types.ObjectId | null;

  @Prop({ type: String, enum: BorrowingSourceType, required: true })
  sourceType!: BorrowingSourceType;

  @Prop({ type: String, required: true, trim: true })
  interestPeriod!: string;

  @Prop({ type: String, required: true, trim: true })
  periodStart!: string;

  @Prop({ type: String, required: true, trim: true })
  periodEnd!: string;

  @Prop({ type: String, required: true, trim: true })
  dueDate!: string;

  @Prop({ type: Number, required: true, min: 1 })
  openingPrincipalPaise!: number;

  @Prop({ type: Number, required: true, min: 0 })
  cumulativeReceiptsAtPeriodStartPaise!: number;

  @Prop({ type: Number, required: true, min: 0 })
  cumulativeRepaymentsAtPeriodStartPaise!: number;

  @Prop({ type: String, enum: BorrowingInterestType, required: true })
  interestType!: BorrowingInterestType;

  @Prop({ type: Number, default: null })
  appliedRateBps!: number | null;

  @Prop({ type: Number, default: null })
  originalMonthlyInterestPaise!: number | null;

  @Prop({ type: Number, default: null })
  fixedInterestReferencePrincipalPaise!: number | null;

  @Prop({ type: String, required: true })
  rawInterestNumerator!: string;

  @Prop({ type: String, required: true })
  rawInterestDenominator!: string;

  @Prop({ type: String, required: true, default: BORROWING_POLICIES.interestRoundingPolicy })
  interestRoundingPolicy!: string;

  @Prop({ type: Number, required: true, min: 1 })
  interestDuePaise!: number;

  @Prop({ type: Number, required: true, default: 0, min: 0 })
  interestPaidPaise!: number;

  @Prop({ type: Number, required: true, min: 0 })
  interestOutstandingPaise!: number;

  @Prop({ type: String, required: true, default: BORROWING_POLICIES.calculationVersion })
  calculationVersion!: string;

  @Prop({
    type: String,
    enum: InterestPaymentStatus,
    required: true,
    default: InterestPaymentStatus.UNPAID,
  })
  status!: InterestPaymentStatus;

  @Prop({ type: Types.ObjectId, ref: 'FinancialLedger', required: true })
  ledgerTransactionId!: Types.ObjectId;

  @Prop({ type: Date, required: true })
  generatedAt!: Date;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  generatedBy!: Types.ObjectId;

  createdAt!: Date;
  updatedAt!: Date;
}

export const BorrowingInterestDueSchema = SchemaFactory.createForClass(BorrowingInterestDue);

BorrowingInterestDueSchema.index({ borrowingId: 1, interestPeriod: 1 }, { unique: true });
BorrowingInterestDueSchema.index({ borrowingGroupId: 1, interestPeriod: 1 });
BorrowingInterestDueSchema.index({ borrowingGroupId: 1, status: 1, dueDate: 1 });
BorrowingInterestDueSchema.index({ lendingGroupId: 1, interestPeriod: 1 });
