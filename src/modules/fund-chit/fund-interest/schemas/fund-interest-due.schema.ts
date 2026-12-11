import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import {
  FUND_CHIT_DEFAULTS,
  FundInterestType,
  LateReviewStatus,
  SavingsObligationPaymentStatus,
} from '@/modules/fund-chit/common/enums/fund-chit.enum';

export type FundInterestDueDocument = HydratedDocument<FundInterestDue>;

@Schema({ timestamps: true, collection: 'fund_interest_dues' })
export class FundInterestDue {
  @Prop({ type: String, required: true, unique: true, trim: true, uppercase: true })
  interestDueCode!: string;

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
  interestCycleNumber!: number;

  @Prop({ type: String, required: true })
  cycleDate!: string;

  @Prop({ type: Number, required: true, min: 0 })
  openingPrincipalPaise!: number;

  @Prop({ type: Number, required: true, min: 0 })
  eligibleDistributedPrincipalPaise!: number;

  @Prop({ type: Number, required: true, min: 0 })
  eligibleRepaidPrincipalPaise!: number;

  @Prop({ type: String, enum: FundInterestType, required: true })
  interestType!: FundInterestType;

  @Prop({ type: Number, default: null })
  appliedRateBps!: number | null;

  @Prop({ type: Number, default: null })
  appliedFixedInterestPaise!: number | null;

  @Prop({ type: Number, default: null })
  referencePrincipalPaise!: number | null;

  @Prop({ type: String, required: true })
  rawInterestNumerator!: string;

  @Prop({ type: String, required: true })
  rawInterestDenominator!: string;

  @Prop({ type: Number, required: true, min: 0 })
  roundedInterestPaise!: number;

  @Prop({ type: Number, required: true, default: 0, min: 0 })
  paidInterestPaise!: number;

  @Prop({ type: Number, required: true, default: 0, min: 0 })
  settlementAdjustmentPaise!: number;

  @Prop({ type: Number, required: true, min: 0 })
  outstandingInterestPaise!: number;

  @Prop({ type: String, required: true })
  normalDueDate!: string;

  @Prop({ type: String, required: true })
  noPaymentExtendedDueDate!: string;

  @Prop({ type: String, default: null })
  firstPartialPaymentDate!: string | null;

  @Prop({ type: String, default: null })
  partialPaymentExtendedDueDate!: string | null;

  @Prop({ type: String, required: true })
  effectivePaymentDeadline!: string;

  @Prop({ type: String, required: true })
  penaltyStartDate!: string;

  @Prop({
    type: String,
    enum: LateReviewStatus,
    required: true,
    default: LateReviewStatus.NOT_REQUIRED,
  })
  latePaymentReviewStatus!: LateReviewStatus;

  @Prop({ type: Number, required: true, min: 1 })
  termsVersion!: number;

  @Prop({ type: String, required: true, default: FUND_CHIT_DEFAULTS.calculationVersion })
  calculationVersion!: string;

  @Prop({
    type: String,
    enum: SavingsObligationPaymentStatus,
    required: true,
    default: SavingsObligationPaymentStatus.UNPAID,
  })
  status!: SavingsObligationPaymentStatus;

  @Prop({ type: Types.ObjectId, ref: 'FinancialLedger', required: true })
  ledgerTransactionId!: Types.ObjectId;

  @Prop({ type: Date, required: true })
  generatedAt!: Date;

  createdAt!: Date;
  updatedAt!: Date;
}

export const FundInterestDueSchema = SchemaFactory.createForClass(FundInterestDue);

FundInterestDueSchema.index({ fundAgreementId: 1, interestCycleNumber: 1 }, { unique: true });
FundInterestDueSchema.index({ termId: 1, interestCycleNumber: 1 });
FundInterestDueSchema.index({ memberId: 1, status: 1 });
FundInterestDueSchema.index({ enrollmentId: 1, status: 1 });
