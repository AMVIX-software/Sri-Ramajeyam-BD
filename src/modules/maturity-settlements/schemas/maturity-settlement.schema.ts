import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import {
  MaturityDisbursementStatus,
  MaturityReviewStatus,
} from '@/modules/maturity-settlements/enums/maturity-settlement.enum';

export type MaturitySettlementDocument = HydratedDocument<MaturitySettlement>;

/**
 * End-of-term maturity entitlement for an unpaid chit enrollment.
 * Unique `{ enrollmentId: 1 }` prevents duplicate maturity settlement generation.
 */
@Schema({ timestamps: true, collection: 'maturity_settlements' })
export class MaturitySettlement {
  @Prop({ type: String, required: true, unique: true, trim: true, uppercase: true })
  settlementCode!: string;

  @Prop({ type: Types.ObjectId, ref: 'Enrollment', required: true, unique: true })
  enrollmentId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Member', required: true })
  memberId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Group', required: true })
  groupId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'PayoutRequest', default: null })
  originalPayoutRequestId!: Types.ObjectId | null;

  @Prop({ type: String, required: true })
  maturityDate!: string;

  @Prop({ type: Number, required: true, min: 1 })
  applicablePayoutGroupMonth!: number;

  @Prop({ type: Number, required: true, min: 1 })
  grossEntitlementPaise!: number;

  @Prop({ type: Number, required: true, min: 0 })
  totalContributionDuePaise!: number;

  @Prop({ type: Number, required: true, min: 0 })
  totalContributionPaidPaise!: number;

  @Prop({ type: Number, required: true, min: 0 })
  outstandingDuesAtReviewPaise!: number;

  @Prop({
    type: String,
    enum: MaturityReviewStatus,
    required: true,
    default: MaturityReviewStatus.PENDING,
  })
  reviewStatus!: MaturityReviewStatus;

  @Prop({
    type: String,
    enum: MaturityDisbursementStatus,
    required: true,
    default: MaturityDisbursementStatus.NOT_DISBURSED,
  })
  disbursementStatus!: MaturityDisbursementStatus;

  @Prop({ type: String, default: null })
  reviewReason!: string | null;

  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  reviewedBy!: Types.ObjectId | null;

  @Prop({ type: Date, default: null })
  reviewedAt!: Date | null;

  @Prop({ type: Types.ObjectId, ref: 'FundReservation', default: null })
  fundReservationId!: Types.ObjectId | null;

  @Prop({ type: Types.ObjectId, ref: 'Payout', default: null })
  payoutId!: Types.ObjectId | null;

  @Prop({ type: Types.ObjectId, ref: 'FinancialLedger', default: null })
  ledgerTransactionId!: Types.ObjectId | null;

  @Prop({ type: Types.ObjectId, ref: 'Receipt', default: null })
  receiptId!: Types.ObjectId | null;

  createdAt!: Date;
  updatedAt!: Date;
}

export const MaturitySettlementSchema = SchemaFactory.createForClass(MaturitySettlement);

MaturitySettlementSchema.index({ groupId: 1, disbursementStatus: 1 });
MaturitySettlementSchema.index({ memberId: 1, createdAt: -1 });
MaturitySettlementSchema.index({ reviewStatus: 1 });
