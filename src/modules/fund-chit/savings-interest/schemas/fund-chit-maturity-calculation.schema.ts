import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import {
  FUND_CHIT_DEFAULTS,
  LateReviewStatus,
  SettlementType,
} from '@/modules/fund-chit/common/enums/fund-chit.enum';

export type FundChitMaturityCalculationDocument = HydratedDocument<FundChitMaturityCalculation>;

@Schema({ _id: false })
export class InstallmentCalculationBreakdownItem {
  @Prop({ type: Number, required: true, min: 1 })
  cycleNumber!: number;

  @Prop({ type: Number, required: true, min: 1 })
  scheduledAmountPaise!: number;

  @Prop({ type: Number, required: true, min: 0 })
  paidAmountPaise!: number;

  @Prop({ type: Number, required: true, min: 0 })
  outstandingAmountPaise!: number;

  @Prop({ type: Number, required: true, min: 0 })
  eligibleSavingsPaise!: number;

  @Prop({ type: Number, required: true, min: 0 })
  originalEligibilityWeight!: number;

  @Prop({ type: Number, required: true, min: 0 })
  approvedEligibilityWeight!: number;

  @Prop({ type: Number, required: true, min: 0 })
  applicableInterestRateBps!: number;

  @Prop({ type: String, required: true })
  rawInterestNumerator!: string;

  @Prop({ type: String, required: true })
  rawInterestDenominator!: string;

  @Prop({ type: Boolean, required: true, default: false })
  requiresEligibilityReview!: boolean;

  @Prop({ type: String, default: null })
  reviewReason!: string | null;
}

export const InstallmentCalculationBreakdownItemSchema = SchemaFactory.createForClass(
  InstallmentCalculationBreakdownItem,
);

@Schema({
  timestamps: true,
  collection: 'fund_chit_maturity_calculations',
})
export class FundChitMaturityCalculation {
  @Prop({ type: String, required: true, unique: true, trim: true, uppercase: true })
  calculationCode!: string;

  @Prop({ type: Types.ObjectId, ref: 'FundChitGroup', required: true })
  groupId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'FundChitTerm', required: true })
  termId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'FundChitEnrollment', required: true })
  enrollmentId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Member', required: true })
  memberId!: Types.ObjectId;

  @Prop({
    type: String,
    enum: SettlementType,
    required: true,
    default: SettlementType.MATURITY,
  })
  calculationType!: SettlementType;

  @Prop({ type: String, required: true })
  calculationDate!: string;

  @Prop({ type: Number, required: true, min: 1 })
  totalTermCycles!: number;

  @Prop({ type: Number, required: true, min: 0 })
  completedCycles!: number;

  @Prop({ type: Number, required: true, min: 1 })
  savingsAmountPaise!: number;

  @Prop({ type: Number, required: true, min: 0 })
  totalScheduledSavingsPaise!: number;

  @Prop({ type: Number, required: true, min: 0 })
  totalPaidSavingsPaise!: number;

  @Prop({ type: Number, required: true, min: 0 })
  outstandingSavingsPaise!: number;

  @Prop({ type: Number, required: true, min: 0, max: 10000 })
  savingsInterestRateBps!: number;

  @Prop({ type: [InstallmentCalculationBreakdownItemSchema], required: true })
  installmentBreakdown!: InstallmentCalculationBreakdownItem[];

  @Prop({ type: String, required: true })
  rawCalculatedInterestNumerator!: string;

  @Prop({ type: String, required: true })
  rawCalculatedInterestDenominator!: string;

  @Prop({ type: Number, required: true, min: 0 })
  paidPortionCalculatedInterestPaise!: number;

  @Prop({ type: Number, required: true, min: 0 })
  unpaidPortionProposedInterestPaise!: number;

  @Prop({ type: Number, required: true, min: 0 })
  maximumCalculatedInterestPaise!: number;

  @Prop({ type: Number, required: true, default: 0, min: 0 })
  pendingEligibilityReviews!: number;

  @Prop({ type: String, required: true, default: FUND_CHIT_DEFAULTS.calculationVersion })
  calculationVersion!: string;

  @Prop({ type: Number, required: true, default: 1 })
  sourceDataVersion!: number;

  @Prop({
    type: String,
    enum: LateReviewStatus,
    required: true,
    default: LateReviewStatus.NOT_REQUIRED,
  })
  status!: LateReviewStatus;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  calculatedBy!: Types.ObjectId;

  createdAt!: Date;
  updatedAt!: Date;
}

export const FundChitMaturityCalculationSchema = SchemaFactory.createForClass(
  FundChitMaturityCalculation,
);

FundChitMaturityCalculationSchema.index({ enrollmentId: 1, createdAt: -1 });
FundChitMaturityCalculationSchema.index({ termId: 1, calculationType: 1 });
