import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import {
  FundInterestType,
  FundRequestStatus,
  MemberAcceptanceStatus,
} from '@/modules/fund-chit/common/enums/fund-chit.enum';

export type FundRequestDocument = HydratedDocument<FundRequest>;

@Schema({ timestamps: true, collection: 'fund_requests' })
export class FundRequest {
  @Prop({ type: String, required: true, unique: true, trim: true, uppercase: true })
  requestCode!: string;

  @Prop({ type: Types.ObjectId, ref: 'FundChitGroup', required: true })
  groupId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'FundChitTerm', required: true })
  termId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'FundChitEnrollment', required: true })
  enrollmentId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Member', required: true })
  memberId!: Types.ObjectId;

  @Prop({ type: Number, required: true, min: 1 })
  requestedAmountPaise!: number;

  @Prop({ type: String, trim: true, maxlength: 500, default: null })
  requestedPurpose!: string | null;

  @Prop({ type: Date, required: true })
  requestedAt!: Date;

  @Prop({ type: Number, default: null })
  proposedAmountPaise!: number | null;

  @Prop({ type: String, enum: FundInterestType, default: null })
  proposedInterestType!: FundInterestType | null;

  @Prop({ type: Number, default: null })
  proposedInterestRateBps!: number | null;

  @Prop({ type: Number, default: null })
  proposedFixedInterestPaise!: number | null;

  @Prop({ type: Number, required: true, default: 0 })
  proposedTermsVersion!: number;

  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  proposedBy!: Types.ObjectId | null;

  @Prop({ type: Date, default: null })
  proposedAt!: Date | null;

  @Prop({ type: String, default: null })
  proposalNotes!: string | null;

  @Prop({
    type: String,
    enum: MemberAcceptanceStatus,
    required: true,
    default: MemberAcceptanceStatus.NOT_APPLICABLE,
  })
  memberAcceptanceStatus!: MemberAcceptanceStatus;

  @Prop({ type: Number, default: null })
  acceptedTermsVersion!: number | null;

  @Prop({ type: Date, default: null })
  acceptedAt!: Date | null;

  @Prop({ type: String, default: null })
  acceptanceEvidence!: string | null;

  @Prop({ type: String, default: null })
  declineReason!: string | null;

  @Prop({ type: Number, required: true, default: 0, min: 0 })
  pendingSavingsAtReviewPaise!: number;

  @Prop({ type: String, default: null })
  duesOverrideReason!: string | null;

  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  approvedBy!: Types.ObjectId | null;

  @Prop({ type: Date, default: null })
  approvedAt!: Date | null;

  @Prop({ type: String, default: null })
  rejectionReason!: string | null;

  @Prop({ type: String, default: null })
  cancellationReason!: string | null;

  @Prop({
    type: String,
    enum: FundRequestStatus,
    required: true,
    default: FundRequestStatus.PENDING,
  })
  status!: FundRequestStatus;

  @Prop({ type: Types.ObjectId, ref: 'FundAgreement', default: null })
  fundAgreementId!: Types.ObjectId | null;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  createdBy!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  updatedBy!: Types.ObjectId | null;

  createdAt!: Date;
  updatedAt!: Date;
}

export const FundRequestSchema = SchemaFactory.createForClass(FundRequest);

FundRequestSchema.index({ termId: 1, status: 1, createdAt: -1 });
FundRequestSchema.index({ enrollmentId: 1, createdAt: -1 });
FundRequestSchema.index({ memberId: 1, status: 1 });
