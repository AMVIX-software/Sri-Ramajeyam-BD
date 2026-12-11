import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import {
  FUND_CHIT_DEFAULTS,
  LateReviewStatus,
  SavingsObligationPaymentStatus,
} from '@/modules/fund-chit/common/enums/fund-chit.enum';

export type FundChitObligationDocument = HydratedDocument<FundChitObligation>;

@Schema({ timestamps: true, collection: 'fund_chit_obligations' })
export class FundChitObligation {
  @Prop({ type: String, required: true, unique: true, trim: true, uppercase: true })
  obligationCode!: string;

  @Prop({ type: Types.ObjectId, ref: 'FundChitGroup', required: true })
  groupId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'FundChitTerm', required: true })
  termId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'FundChitEnrollment', required: true })
  enrollmentId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Member', required: true })
  memberId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'FundChitCycle', required: true })
  cycleId!: Types.ObjectId;

  @Prop({ type: Number, required: true, min: 1 })
  cycleNumber!: number;

  @Prop({ type: Number, required: true, min: 1 })
  scheduledAmountPaise!: number;

  @Prop({ type: Number, required: true, default: 0, min: 0 })
  paidAmountPaise!: number;

  @Prop({ type: Number, required: true, min: 0 })
  outstandingAmountPaise!: number;

  @Prop({ type: Number, required: true, min: 0, max: 10000 })
  savingsInterestRateBps!: number;

  @Prop({ type: String, required: true })
  collectionDate!: string;

  @Prop({ type: String, required: true })
  normalDueDate!: string;

  @Prop({ type: String, default: null })
  firstPartialPaymentDate!: string | null;

  @Prop({ type: String, required: true })
  noPaymentExtendedDueDate!: string;

  @Prop({ type: String, default: null })
  partialPaymentExtendedDueDate!: string | null;

  @Prop({ type: String, required: true })
  effectivePaymentDeadline!: string;

  @Prop({ type: String, required: true })
  penaltyStartDate!: string;

  @Prop({
    type: String,
    enum: SavingsObligationPaymentStatus,
    required: true,
    default: SavingsObligationPaymentStatus.UNPAID,
  })
  paymentStatus!: SavingsObligationPaymentStatus;

  @Prop({
    type: String,
    enum: LateReviewStatus,
    required: true,
    default: LateReviewStatus.NOT_REQUIRED,
  })
  latePaymentReviewStatus!: LateReviewStatus;

  @Prop({ type: String, default: null })
  latePaymentReviewDecision!: string | null;

  @Prop({ type: String, default: null })
  latePaymentReviewReason!: string | null;

  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  latePaymentReviewedBy!: Types.ObjectId | null;

  @Prop({ type: Date, default: null })
  latePaymentReviewedAt!: Date | null;

  @Prop({ type: Number, default: null })
  approvedSavingsInterestWeight!: number | null;

  @Prop({ type: Boolean, required: true, default: false })
  isLateJoiningObligation!: boolean;

  @Prop({ type: Number, required: true, default: 0, min: 0 })
  settlementAdjustmentPaise!: number;

  @Prop({ type: String, required: true, default: FUND_CHIT_DEFAULTS.calculationVersion })
  calculationVersion!: string;

  createdAt!: Date;
  updatedAt!: Date;
}

export const FundChitObligationSchema = SchemaFactory.createForClass(FundChitObligation);

FundChitObligationSchema.index({ enrollmentId: 1, cycleNumber: 1 }, { unique: true });
FundChitObligationSchema.index({ termId: 1, cycleNumber: 1 });
FundChitObligationSchema.index({ memberId: 1, termId: 1, paymentStatus: 1 });
FundChitObligationSchema.index({ groupId: 1, paymentStatus: 1 });
