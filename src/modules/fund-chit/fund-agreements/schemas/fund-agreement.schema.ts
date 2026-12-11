import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import {
  FUND_CHIT_DEFAULTS,
  FundAgreementStatus,
  FundDistributionStatus,
  FundInterestType,
  FundRepaymentStatus,
} from '@/modules/fund-chit/common/enums/fund-chit.enum';

export type FundAgreementDocument = HydratedDocument<FundAgreement>;

@Schema({ timestamps: true, collection: 'fund_agreements' })
export class FundAgreement {
  @Prop({ type: String, required: true, unique: true, trim: true, uppercase: true })
  agreementCode!: string;

  @Prop({ type: Types.ObjectId, ref: 'FundRequest', required: true, unique: true })
  fundRequestId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'FundChitGroup', required: true })
  groupId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'FundChitTerm', required: true })
  termId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'FundChitEnrollment', required: true })
  enrollmentId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Member', required: true })
  memberId!: Types.ObjectId;

  @Prop({ type: Number, required: true, min: 1 })
  approvedPrincipalPaise!: number;

  @Prop({ type: Number, required: true, default: 0, min: 0 })
  totalDistributedPrincipalPaise!: number;

  @Prop({ type: Number, required: true, min: 0 })
  undistributedPrincipalPaise!: number;

  @Prop({ type: Number, required: true, default: 0, min: 0 })
  totalPrincipalRepaidPaise!: number;

  @Prop({ type: Number, required: true, default: 0, min: 0 })
  outstandingPrincipalPaise!: number;

  @Prop({ type: String, enum: FundInterestType, required: true })
  interestType!: FundInterestType;

  @Prop({ type: String, required: true, default: 'REDUCING_BALANCE' })
  interestCalculationMethod!: string;

  @Prop({ type: Number, default: null })
  interestRateBps!: number | null;

  @Prop({ type: Number, default: null })
  originalFixedInterestPaise!: number | null;

  @Prop({ type: Number, default: null })
  fixedInterestReferencePrincipalPaise!: number | null;

  @Prop({ type: String, required: true, default: 'NEXT_COLLECTION_CYCLE_AFTER_DISTRIBUTION' })
  firstInterestPolicy!: string;

  @Prop({ type: String, required: true, default: 'NEXT_COLLECTION_CYCLE_AFTER_REPAYMENT' })
  repaymentEffectPolicy!: string;

  @Prop({ type: String, required: true, default: 'HALF_UP_NEAREST_WHOLE_RUPEE' })
  interestRoundingPolicy!: string;

  @Prop({ type: Number, required: true, min: 1, default: 1 })
  currentTermsVersion!: number;

  @Prop({
    type: String,
    enum: FundDistributionStatus,
    required: true,
    default: FundDistributionStatus.NOT_DISTRIBUTED,
  })
  distributionStatus!: FundDistributionStatus;

  @Prop({
    type: String,
    enum: FundRepaymentStatus,
    required: true,
    default: FundRepaymentStatus.NOT_APPLICABLE,
  })
  repaymentStatus!: FundRepaymentStatus;

  @Prop({
    type: String,
    enum: FundAgreementStatus,
    required: true,
    default: FundAgreementStatus.APPROVED,
  })
  agreementStatus!: FundAgreementStatus;

  @Prop({ type: Date, required: true })
  approvedAt!: Date;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  approvedBy!: Types.ObjectId;

  @Prop({ type: Date, default: null })
  firstDistributedAt!: Date | null;

  @Prop({ type: Date, default: null })
  lastDistributedAt!: Date | null;

  @Prop({ type: Boolean, required: true, default: false })
  drawdownClosed!: boolean;

  @Prop({ type: Boolean, required: true, default: false })
  drawdownCloseRequested!: boolean;

  @Prop({ type: Date, default: null })
  drawdownCloseRequestedAt!: Date | null;

  @Prop({ type: String, default: null })
  drawdownCloseRequestReason!: string | null;

  @Prop({ type: Date, default: null })
  drawdownCloseAcceptedAt!: Date | null;

  @Prop({ type: String, default: null })
  drawdownCloseAcceptanceEvidence!: string | null;

  @Prop({ type: Date, default: null })
  drawdownClosedAt!: Date | null;

  @Prop({ type: Date, default: null })
  closedAt!: Date | null;

  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  closedBy!: Types.ObjectId | null;

  @Prop({ type: String, default: null })
  closureReason!: string | null;

  @Prop({ type: Number, required: true, default: 0 })
  agreementLockVersion!: number;

  @Prop({ type: String, required: true, default: FUND_CHIT_DEFAULTS.calculationVersion })
  calculationVersion!: string;

  createdAt!: Date;
  updatedAt!: Date;
}

export const FundAgreementSchema = SchemaFactory.createForClass(FundAgreement);

FundAgreementSchema.index({ termId: 1, agreementStatus: 1 });
FundAgreementSchema.index({ enrollmentId: 1, agreementStatus: 1 });
FundAgreementSchema.index({ memberId: 1, agreementStatus: 1 });
