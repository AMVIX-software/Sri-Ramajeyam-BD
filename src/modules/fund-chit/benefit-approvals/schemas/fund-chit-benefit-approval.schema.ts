import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import {
  BenefitApprovalMethod,
  BenefitApprovalStatus,
} from '@/modules/fund-chit/common/enums/fund-chit.enum';

export type FundChitBenefitApprovalDocument = HydratedDocument<FundChitBenefitApproval>;

@Schema({ timestamps: true, collection: 'fund_chit_benefit_approvals' })
export class FundChitBenefitApproval {
  @Prop({ type: String, required: true, unique: true, trim: true, uppercase: true })
  approvalCode!: string;

  @Prop({ type: Types.ObjectId, ref: 'FundChitGroup', required: true })
  groupId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'FundChitTerm', required: true })
  termId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'FundChitEnrollment', required: true })
  enrollmentId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Member', required: true })
  memberId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'FundChitMaturityCalculation', required: true })
  maturityCalculationId!: Types.ObjectId;

  @Prop({ type: String, enum: BenefitApprovalMethod, required: true })
  approvalMethod!: BenefitApprovalMethod;

  @Prop({ type: Number, default: null })
  distributionPercentageBps!: number | null;

  @Prop({ type: Number, required: true, min: 0 })
  maximumCalculatedInterestPaise!: number;

  @Prop({ type: Number, required: true, min: 0 })
  approvedBenefitPaise!: number;

  @Prop({ type: Boolean, required: true, default: false })
  exceedsDistributableProfit!: boolean;

  @Prop({ type: Number, required: true, default: 0, min: 0 })
  profitShortfallPaise!: number;

  @Prop({ type: String, default: null })
  fundingPlan!: string | null;

  @Prop({ type: String, required: true })
  reason!: string;

  @Prop({
    type: String,
    enum: BenefitApprovalStatus,
    required: true,
    default: BenefitApprovalStatus.APPROVED,
  })
  status!: BenefitApprovalStatus;

  @Prop({ type: Types.ObjectId, ref: 'FinancialLedger', required: true })
  ledgerTransactionId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  approvedBy!: Types.ObjectId;

  @Prop({ type: Date, required: true })
  approvedAt!: Date;

  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  revisedBy!: Types.ObjectId | null;

  @Prop({ type: Date, default: null })
  revisedAt!: Date | null;

  @Prop({ type: String, default: null })
  revisionReason!: string | null;

  createdAt!: Date;
  updatedAt!: Date;
}

export const FundChitBenefitApprovalSchema = SchemaFactory.createForClass(FundChitBenefitApproval);

FundChitBenefitApprovalSchema.index({ enrollmentId: 1, status: 1 });
FundChitBenefitApprovalSchema.index({ termId: 1, status: 1 });
