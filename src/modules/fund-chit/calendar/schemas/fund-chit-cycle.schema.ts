import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import {
  CalendarSource,
  FUND_CHIT_DEFAULTS,
  FundChitCycleStatus,
} from '@/modules/fund-chit/common/enums/fund-chit.enum';

export type FundChitCycleDocument = HydratedDocument<FundChitCycle>;

@Schema({ _id: false })
export class CycleCorrectionHistoryEntry {
  @Prop({ type: String, required: true })
  previousDate!: string;

  @Prop({ type: String, required: true })
  newDate!: string;

  @Prop({ type: String, required: true })
  previousNormalDueDate!: string;

  @Prop({ type: String, required: true })
  previousExtendedDueDate!: string;

  @Prop({ type: String, required: true })
  reason!: string;

  @Prop({ type: Boolean, required: true, default: false })
  hadPostedFinancialRecords!: boolean;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  correctedBy!: Types.ObjectId;

  @Prop({ type: Date, required: true })
  correctedAt!: Date;
}

export const CycleCorrectionHistoryEntrySchema = SchemaFactory.createForClass(
  CycleCorrectionHistoryEntry,
);

@Schema({ timestamps: true, collection: 'fund_chit_cycles' })
export class FundChitCycle {
  @Prop({ type: Types.ObjectId, ref: 'FundChitGroup', required: true })
  groupId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'FundChitTerm', required: true })
  termId!: Types.ObjectId;

  @Prop({ type: Number, required: true, min: 1 })
  cycleNumber!: number;

  @Prop({ type: String, required: true, trim: true })
  collectionDate!: string;

  @Prop({ type: String, required: true, trim: true })
  normalDueDate!: string;

  @Prop({ type: String, required: true, trim: true })
  noPaymentExtendedDueDate!: string;

  @Prop({ type: String, enum: CalendarSource, required: true })
  calendarSource!: CalendarSource;

  @Prop({ type: String, required: true, default: FUND_CHIT_DEFAULTS.calendarVersion })
  calendarVersion!: string;

  @Prop({ type: Boolean, required: true, default: false })
  isManuallyAdjusted!: boolean;

  @Prop({ type: String, required: true })
  originalCollectionDate!: string;

  @Prop({ type: Boolean, required: true, default: false })
  isContinuationCycle!: boolean;

  @Prop({
    type: String,
    enum: FundChitCycleStatus,
    required: true,
    default: FundChitCycleStatus.SCHEDULED,
  })
  status!: FundChitCycleStatus;

  @Prop({ type: [CycleCorrectionHistoryEntrySchema], default: [] })
  correctionHistory!: CycleCorrectionHistoryEntry[];

  @Prop({ type: String, default: null })
  notes!: string | null;

  createdAt!: Date;
  updatedAt!: Date;
}

export const FundChitCycleSchema = SchemaFactory.createForClass(FundChitCycle);

FundChitCycleSchema.index({ termId: 1, cycleNumber: 1 }, { unique: true });
FundChitCycleSchema.index({ termId: 1, collectionDate: 1 }, { unique: true });
FundChitCycleSchema.index({ groupId: 1, termId: 1, isContinuationCycle: 1 });
