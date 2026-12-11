import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import {
  AllocationMethod,
  CollectionSchedule,
  EarlyExitPenaltyType,
  FUND_CHIT_DEFAULTS,
  FundChitTermStatus,
} from '@/modules/fund-chit/common/enums/fund-chit.enum';

export type FundChitTermDocument = HydratedDocument<FundChitTerm>;

@Schema({ timestamps: true, collection: 'fund_chit_terms' })
export class FundChitTerm {
  @Prop({ type: String, required: true, unique: true, trim: true, uppercase: true })
  termCode!: string;

  @Prop({ type: Types.ObjectId, ref: 'FundChitGroup', required: true })
  groupId!: Types.ObjectId;

  @Prop({ type: Number, required: true, min: 1 })
  termNumber!: number;

  @Prop({ type: Types.ObjectId, ref: 'FundChitTerm', default: null })
  previousTermId!: Types.ObjectId | null;

  @Prop({ type: String, enum: CollectionSchedule, required: true })
  collectionSchedule!: CollectionSchedule;

  @Prop({
    type: Number,
    required: true,
    min: 1,
    max: 120,
    default: FUND_CHIT_DEFAULTS.durationCycles,
  })
  durationCycles!: number;

  @Prop({ type: String, required: true, trim: true })
  startDate!: string;

  @Prop({ type: String, default: null })
  expectedEndDate!: string | null;

  @Prop({ type: String, default: null })
  actualEndDate!: string | null;

  @Prop({ type: Number, min: 1, max: 31, default: null })
  monthlyCollectionDay!: number | null;

  @Prop({
    type: Number,
    required: true,
    min: 0,
    max: 10000,
    default: FUND_CHIT_DEFAULTS.savingsInterestRateBps,
  })
  savingsInterestRateBps!: number;

  @Prop({ type: Number, required: true, min: 0, default: 20000 })
  penaltyAmountPaise!: number;

  @Prop({ type: Number, required: true, min: 1, default: 1 })
  penaltyConfigVersion!: number;

  @Prop({
    type: Number,
    required: true,
    min: 0,
    default: FUND_CHIT_DEFAULTS.normalPaymentWindowDays,
  })
  normalPaymentWindowDays!: number;

  @Prop({
    type: Number,
    required: true,
    min: 0,
    default: FUND_CHIT_DEFAULTS.extendedPaymentWindowDays,
  })
  extendedPaymentWindowDays!: number;

  @Prop({
    type: String,
    enum: AllocationMethod,
    required: true,
    default: AllocationMethod.OLDEST_FIRST,
  })
  defaultAllocationMethod!: AllocationMethod;

  @Prop({
    type: String,
    enum: EarlyExitPenaltyType,
    required: true,
    default: EarlyExitPenaltyType.FIXED_AMOUNT,
  })
  earlyExitPenaltyType!: EarlyExitPenaltyType;

  @Prop({ type: Number, required: true, min: 0, default: 0 })
  earlyExitPenaltyValue!: number;

  @Prop({ type: String, required: true, default: FUND_CHIT_DEFAULTS.currency })
  currency!: string;

  @Prop({ type: String, required: true, default: FUND_CHIT_DEFAULTS.timezone })
  timezone!: string;

  @Prop({ type: String, required: true, default: FUND_CHIT_DEFAULTS.calculationVersion })
  calculationVersion!: string;

  @Prop({
    type: String,
    enum: FundChitTermStatus,
    required: true,
    default: FundChitTermStatus.DRAFT,
  })
  status!: FundChitTermStatus;

  @Prop({ type: Boolean, required: true, default: false })
  calendarGenerated!: boolean;

  @Prop({ type: Number, required: true, default: 0 })
  termLockVersion!: number;

  @Prop({ type: Date, default: null })
  activatedAt!: Date | null;

  @Prop({ type: Date, default: null })
  maturedAt!: Date | null;

  @Prop({ type: Date, default: null })
  financiallyClosedAt!: Date | null;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  createdBy!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  updatedBy!: Types.ObjectId | null;

  createdAt!: Date;
  updatedAt!: Date;
}

export const FundChitTermSchema = SchemaFactory.createForClass(FundChitTerm);

FundChitTermSchema.index({ groupId: 1, termNumber: 1 }, { unique: true });
FundChitTermSchema.index({ groupId: 1, status: 1 });
FundChitTermSchema.index({ status: 1, createdAt: -1 });
