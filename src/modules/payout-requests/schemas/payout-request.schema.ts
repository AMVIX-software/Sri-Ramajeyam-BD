import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import {
  ACTIVE_PAYOUT_REQUEST_STATUSES,
  PayoutRequestStatus,
} from '@/modules/payout-requests/enums/payout-request-status.enum';

export type PayoutRequestDocument = HydratedDocument<PayoutRequest>;

@Schema({ timestamps: true, collection: 'payout_requests' })
export class PayoutRequest {
  @Prop({ type: String, required: true, unique: true, trim: true, uppercase: true })
  requestCode!: string;

  @Prop({ type: Types.ObjectId, ref: 'Enrollment', required: true })
  enrollmentId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Member', required: true })
  memberId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Group', required: true })
  groupId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  requestedBy!: Types.ObjectId;

  @Prop({ type: Date, required: true, default: () => new Date() })
  requestedAt!: Date;

  @Prop({ type: Number, required: true, min: 1 })
  requestedGroupMonth!: number;

  @Prop({ type: Number, required: true, min: 1 })
  quotedPayoutAmountPaise!: number;

  @Prop({ type: Number, required: true, default: 1 })
  quoteCalculationVersion!: number;

  @Prop({ type: Number, default: null })
  priorityRank!: number | null;

  @Prop({ type: String, default: null })
  priorityReason!: string | null;

  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  priorityUpdatedBy!: Types.ObjectId | null;

  @Prop({ type: Date, default: null })
  priorityUpdatedAt!: Date | null;

  @Prop({
    type: String,
    enum: PayoutRequestStatus,
    required: true,
    default: PayoutRequestStatus.PENDING,
  })
  status!: PayoutRequestStatus;

  @Prop({ type: String, default: null })
  requestNotes!: string | null;

  @Prop({ type: Number, default: null })
  outstandingDuesAtApprovalPaise!: number | null;

  @Prop({ type: Boolean, required: true, default: false })
  duesOverrideApproved!: boolean;

  @Prop({ type: String, default: null })
  duesOverrideReason!: string | null;

  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  duesOverrideApprovedBy!: Types.ObjectId | null;

  @Prop({ type: Date, default: null })
  duesOverrideApprovedAt!: Date | null;

  @Prop({ type: Number, default: null })
  approvedPayoutAmountPaise!: number | null;

  @Prop({ type: Number, default: null })
  approvedGroupMonth!: number | null;

  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  approvedBy!: Types.ObjectId | null;

  @Prop({ type: Date, default: null })
  approvedAt!: Date | null;

  @Prop({ type: Number, default: null })
  confirmedApplicableAmountPaise!: number | null;

  @Prop({ type: Number, default: null })
  confirmedApplicableGroupMonth!: number | null;

  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  amountConfirmedBy!: Types.ObjectId | null;

  @Prop({ type: Date, default: null })
  amountConfirmedAt!: Date | null;

  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  rejectedBy!: Types.ObjectId | null;

  @Prop({ type: Date, default: null })
  rejectedAt!: Date | null;

  @Prop({ type: String, default: null })
  rejectionReason!: string | null;

  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  cancelledBy!: Types.ObjectId | null;

  @Prop({ type: Date, default: null })
  cancelledAt!: Date | null;

  @Prop({ type: String, default: null })
  cancellationReason!: string | null;

  @Prop({ type: Types.ObjectId, ref: 'FundReservation', default: null })
  fundReservationId!: Types.ObjectId | null;

  @Prop({ type: Types.ObjectId, ref: 'MaturitySettlement', default: null })
  maturitySettlementId!: Types.ObjectId | null;

  @Prop({ type: Types.ObjectId, ref: 'Payout', default: null })
  payoutId!: Types.ObjectId | null;

  createdAt!: Date;
  updatedAt!: Date;
}

export const PayoutRequestSchema = SchemaFactory.createForClass(PayoutRequest);

// Partial unique index prevents duplicate active payout requests for the same enrollment
PayoutRequestSchema.index(
  { enrollmentId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      status: { $in: ACTIVE_PAYOUT_REQUEST_STATUSES },
    },
  },
);
PayoutRequestSchema.index({ groupId: 1, status: 1, priorityRank: 1 });
PayoutRequestSchema.index({ memberId: 1, requestedAt: -1 });
PayoutRequestSchema.index({ requestedAt: -1 });
