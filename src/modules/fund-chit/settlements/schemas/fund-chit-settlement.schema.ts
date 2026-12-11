import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import {
  EarlyExitPenaltyType,
  FUND_CHIT_DEFAULTS,
  FundChitSettlementStatus,
  LateReviewStatus,
  PendingSavingsSettlementMethod,
  SettlementType,
} from '@/modules/fund-chit/common/enums/fund-chit.enum';

export type FundChitSettlementDocument = HydratedDocument<FundChitSettlement>;

@Schema({ _id: false })
export class AdditionalSettlementInterestEntry {
  @Prop({ type: Number, required: true, min: 1 })
  amountPaise!: number;

  @Prop({ type: String, required: true })
  reason!: string;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  approvedBy!: Types.ObjectId;

  @Prop({ type: Date, required: true })
  approvedAt!: Date;

  @Prop({ type: Types.ObjectId, ref: 'FinancialLedger', required: true })
  ledgerTransactionId!: Types.ObjectId;
}

export const AdditionalSettlementInterestEntrySchema = SchemaFactory.createForClass(
  AdditionalSettlementInterestEntry,
);

@Schema({ _id: false })
export class SettlementOffsetAllocationEntry {
  @Prop({ type: String, required: true })
  liabilityType!: 'FUND_PRINCIPAL' | 'FUND_INTEREST' | 'PENALTY';

  @Prop({ type: Types.ObjectId, required: true })
  targetId!: Types.ObjectId;

  @Prop({ type: String, required: true })
  targetCode!: string;

  @Prop({ type: Number, required: true, min: 1 })
  offsetAmountPaise!: number;
}

export const SettlementOffsetAllocationEntrySchema = SchemaFactory.createForClass(
  SettlementOffsetAllocationEntry,
);

@Schema({ timestamps: true, collection: 'fund_chit_settlements' })
export class FundChitSettlement {
  @Prop({ type: String, required: true, unique: true, trim: true, uppercase: true })
  settlementCode!: string;

  @Prop({ type: String, enum: SettlementType, required: true })
  settlementType!: SettlementType;

  @Prop({ type: Types.ObjectId, ref: 'FundChitGroup', required: true })
  groupId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'FundChitTerm', required: true })
  termId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'FundChitEnrollment', required: true })
  enrollmentId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Member', required: true })
  memberId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'FundChitMaturityCalculation', default: null })
  maturityCalculationId!: Types.ObjectId | null;

  @Prop({ type: Types.ObjectId, ref: 'FundChitBenefitApproval', default: null })
  benefitApprovalId!: Types.ObjectId | null;

  @Prop({ type: Types.ObjectId, ref: 'FundChitEarlyExitRequest', default: null })
  earlyExitRequestId!: Types.ObjectId | null;

  @Prop({ type: Number, required: true, min: 0 })
  scheduledSavingsPaise!: number;

  @Prop({ type: Number, required: true, min: 0 })
  paidSavingsPaise!: number;

  @Prop({ type: Number, required: true, min: 0 })
  outstandingSavingsPaise!: number;

  @Prop({
    type: String,
    enum: PendingSavingsSettlementMethod,
    default: null,
  })
  pendingSavingsSettlementMethod!: PendingSavingsSettlementMethod | null;

  @Prop({ type: Number, required: true, min: 0 })
  approvedBenefitPaise!: number;

  @Prop({ type: Number, required: true, min: 0 })
  grossScheduledMaturityPaise!: number;

  @Prop({ type: Number, required: true, default: 0, min: 0 })
  savingsDeductionPaise!: number;

  @Prop({ type: Number, required: true, default: 0, min: 0 })
  fundPrincipalDeductionPaise!: number;

  @Prop({ type: Number, required: true, default: 0, min: 0 })
  fundInterestDeductionPaise!: number;

  @Prop({ type: Number, required: true, default: 0, min: 0 })
  penaltyDeductionPaise!: number;

  @Prop({ type: String, enum: EarlyExitPenaltyType, default: null })
  earlyExitPenaltyType!: EarlyExitPenaltyType | null;

  @Prop({ type: Number, required: true, default: 0, min: 0 })
  earlyExitPenaltyPaise!: number;

  @Prop({ type: Number, required: true, default: 0, min: 0 })
  additionalSettlementInterestPaise!: number;

  @Prop({ type: [AdditionalSettlementInterestEntrySchema], default: [] })
  additionalSettlementInterestHistory!: AdditionalSettlementInterestEntry[];

  @Prop({ type: Number, required: true, min: 0 })
  netMaturityPayablePaise!: number;

  @Prop({ type: Number, required: true, default: 0, min: 0 })
  totalSettlementPaidPaise!: number;

  @Prop({ type: Number, required: true, min: 0 })
  pendingSettlementPaise!: number;

  @Prop({ type: Number, required: true, default: 0, min: 0 })
  remainingRecoveryPaise!: number;

  @Prop({ type: Boolean, required: true, default: false })
  offsetsPosted!: boolean;

  @Prop({ type: [SettlementOffsetAllocationEntrySchema], default: [] })
  offsetAllocations!: SettlementOffsetAllocationEntry[];

  @Prop({ type: Types.ObjectId, ref: 'FinancialLedger', default: null })
  recognitionLedgerTransactionId!: Types.ObjectId | null;

  @Prop({ type: Types.ObjectId, ref: 'FinancialLedger', default: null })
  offsetLedgerTransactionId!: Types.ObjectId | null;

  @Prop({
    type: String,
    enum: LateReviewStatus,
    required: true,
    default: LateReviewStatus.NOT_REQUIRED,
  })
  reviewStatus!: LateReviewStatus;

  @Prop({ type: String, default: null })
  reviewNotes!: string | null;

  @Prop({
    type: String,
    enum: FundChitSettlementStatus,
    required: true,
    default: FundChitSettlementStatus.CALCULATION_PENDING,
  })
  settlementStatus!: FundChitSettlementStatus;

  @Prop({ type: Number, required: true, default: 1 })
  sourceDataVersion!: number;

  @Prop({ type: String, required: true, default: FUND_CHIT_DEFAULTS.calculationVersion })
  calculationVersion!: string;

  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  approvedBy!: Types.ObjectId | null;

  @Prop({ type: Date, default: null })
  approvedAt!: Date | null;

  @Prop({ type: Date, default: null })
  settlementStartedAt!: Date | null;

  @Prop({ type: Date, default: null })
  settledAt!: Date | null;

  @Prop({ type: Number, required: true, default: 0 })
  settlementLockVersion!: number;

  createdAt!: Date;
  updatedAt!: Date;
}

export const FundChitSettlementSchema = SchemaFactory.createForClass(FundChitSettlement);

FundChitSettlementSchema.index({ enrollmentId: 1 }, { unique: true });
FundChitSettlementSchema.index({ termId: 1, settlementStatus: 1 });
FundChitSettlementSchema.index({ memberId: 1, settlementStatus: 1 });
