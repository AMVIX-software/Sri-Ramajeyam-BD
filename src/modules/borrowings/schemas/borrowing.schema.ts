import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import {
  BORROWING_POLICIES,
  BorrowingAgreementStatus,
  BorrowingInterestType,
  BorrowingReceiptStatus,
  BorrowingRepaymentStatus,
  BorrowingSourceType,
} from '@/modules/borrowings/enums/borrowing.enum';

export type BorrowingDocument = HydratedDocument<Borrowing>;

/**
 * Borrowing agreement header supporting external or inter-group funding,
 * multiple partial actual receipts, reducing balance interest, and principal repayments.
 * Server-controlled financial balances are mutated atomically inside MongoDB transactions only.
 */
@Schema({ timestamps: true, collection: 'borrowings' })
export class Borrowing {
  @Prop({ type: String, required: true, unique: true, trim: true, uppercase: true })
  borrowingCode!: string;

  @Prop({ type: Types.ObjectId, ref: 'Group', required: true })
  borrowingGroupId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, default: null })
  termId!: Types.ObjectId | null;

  @Prop({ type: String, enum: BorrowingSourceType, required: true })
  sourceType!: BorrowingSourceType;

  @Prop({ type: Types.ObjectId, ref: 'FundingSource', default: null })
  fundingSourceId!: Types.ObjectId | null;

  @Prop({ type: Types.ObjectId, ref: 'Group', default: null })
  lendingGroupId!: Types.ObjectId | null;

  @Prop({ type: Number, required: true, min: 1 })
  approvedPrincipalPaise!: number;

  @Prop({ type: Number, required: true, default: 0, min: 0 })
  totalReceivedPrincipalPaise!: number;

  @Prop({ type: Number, required: true, min: 0 })
  undrawnApprovedPrincipalPaise!: number;

  @Prop({ type: Number, required: true, default: 0, min: 0 })
  totalPrincipalRepaidPaise!: number;

  @Prop({ type: Number, required: true, default: 0, min: 0 })
  outstandingPrincipalPaise!: number;

  @Prop({ type: String, enum: BorrowingInterestType, required: true })
  interestType!: BorrowingInterestType;

  @Prop({ type: String, required: true, default: BORROWING_POLICIES.interestCalculationMethod })
  interestCalculationMethod!: string;

  @Prop({ type: Number, default: null })
  monthlyInterestRateBps!: number | null;

  @Prop({ type: Number, default: null })
  originalMonthlyInterestPaise!: number | null;

  @Prop({ type: Number, default: null })
  fixedInterestReferencePrincipalPaise!: number | null;

  @Prop({ type: String, required: true, default: BORROWING_POLICIES.firstMonthInterestPolicy })
  firstMonthInterestPolicy!: string;

  @Prop({ type: String, required: true, default: BORROWING_POLICIES.interestPeriodType })
  interestPeriodType!: string;

  @Prop({ type: Number, required: true, default: BORROWING_POLICIES.interestDueDay })
  interestDueDay!: number;

  @Prop({ type: String, required: true, default: BORROWING_POLICIES.interestDueDateConvention })
  interestDueDateConvention!: string;

  @Prop({ type: String, required: true, default: BORROWING_POLICIES.interestRoundingPolicy })
  interestRoundingPolicy!: string;

  @Prop({ type: String, required: true, default: BORROWING_POLICIES.principalRepaymentEffect })
  principalRepaymentEffect!: string;

  @Prop({ type: String, trim: true, default: null })
  purpose!: string | null;

  @Prop({ type: [Types.ObjectId], ref: 'PayoutRequest', default: [] })
  relatedPayoutRequestIds!: Types.ObjectId[];

  @Prop({ type: Number, required: true, default: 0, min: 0 })
  receiptCount!: number;

  @Prop({ type: Number, required: true, default: 0, min: 0 })
  repaymentCount!: number;

  @Prop({ type: Number, required: true, default: 0, min: 0 })
  interestPaymentCount!: number;

  @Prop({
    type: String,
    enum: BorrowingReceiptStatus,
    required: true,
    default: BorrowingReceiptStatus.NOT_RECEIVED,
  })
  receiptStatus!: BorrowingReceiptStatus;

  @Prop({
    type: String,
    enum: BorrowingRepaymentStatus,
    required: true,
    default: BorrowingRepaymentStatus.NOT_APPLICABLE,
  })
  repaymentStatus!: BorrowingRepaymentStatus;

  @Prop({
    type: String,
    enum: BorrowingAgreementStatus,
    required: true,
    default: BorrowingAgreementStatus.PENDING,
  })
  agreementStatus!: BorrowingAgreementStatus;

  @Prop({ type: Date, required: true })
  agreedAt!: Date;

  @Prop({ type: Date, default: null })
  approvedAt!: Date | null;

  @Prop({ type: String, default: null })
  approvedDateIst!: string | null;

  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  approvedBy!: Types.ObjectId | null;

  @Prop({ type: String, default: null })
  approvalNotes!: string | null;

  @Prop({ type: Date, default: null })
  firstReceivedAt!: Date | null;

  @Prop({ type: Date, default: null })
  lastReceivedAt!: Date | null;

  @Prop({ type: Boolean, required: true, default: false })
  drawdownClosed!: boolean;

  @Prop({ type: Date, default: null })
  drawdownClosedAt!: Date | null;

  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  drawdownClosedBy!: Types.ObjectId | null;

  @Prop({ type: String, default: null })
  drawdownClosureReason!: string | null;

  @Prop({ type: Date, default: null })
  cancelledAt!: Date | null;

  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  cancelledBy!: Types.ObjectId | null;

  @Prop({ type: String, default: null })
  cancellationReason!: string | null;

  @Prop({ type: Date, default: null })
  closedAt!: Date | null;

  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  closedBy!: Types.ObjectId | null;

  @Prop({ type: String, default: null })
  closureReason!: string | null;

  @Prop({ type: Number, default: null })
  finalPrincipalBalancePaise!: number | null;

  @Prop({ type: Number, default: null })
  finalInterestBalancePaise!: number | null;

  @Prop({ type: Number, required: true, default: 0 })
  borrowingLockVersion!: number;

  @Prop({ type: String, required: true, default: BORROWING_POLICIES.calculationVersion })
  calculationVersion!: string;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  createdBy!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  updatedBy!: Types.ObjectId | null;

  createdAt!: Date;
  updatedAt!: Date;
}

export const BorrowingSchema = SchemaFactory.createForClass(Borrowing);

BorrowingSchema.index({ borrowingGroupId: 1, agreementStatus: 1 });
BorrowingSchema.index({ lendingGroupId: 1, agreementStatus: 1 });
BorrowingSchema.index({ fundingSourceId: 1, agreementStatus: 1 });
BorrowingSchema.index({ sourceType: 1, agreementStatus: 1 });
BorrowingSchema.index({ agreementStatus: 1, createdAt: -1 });
