import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import {
  FundReservationReferenceType,
  FundReservationStatus,
} from '@/modules/fund-reservations/enums/fund-reservation.enum';

export type FundReservationDocument = HydratedDocument<FundReservation>;

/**
 * Tracks funds earmarked for approved payout requests or maturity settlements.
 * Reserving/releasing reduces or restores `availableFundsPaise` without generating cash ledger entries.
 */
@Schema({ timestamps: true, collection: 'fund_reservations' })
export class FundReservation {
  @Prop({ type: String, required: true, unique: true, trim: true, uppercase: true })
  reservationCode!: string;

  @Prop({ type: Types.ObjectId, ref: 'Group', required: true })
  groupId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, default: null })
  termId!: Types.ObjectId | null;

  @Prop({ type: Types.ObjectId, ref: 'Enrollment', required: true })
  enrollmentId!: Types.ObjectId;

  @Prop({ type: String, enum: FundReservationReferenceType, required: true })
  referenceType!: FundReservationReferenceType;

  @Prop({ type: Types.ObjectId, required: true })
  referenceId!: Types.ObjectId;

  @Prop({ type: Number, required: true, min: 1 })
  reservedAmountPaise!: number;

  @Prop({
    type: String,
    enum: FundReservationStatus,
    required: true,
    default: FundReservationStatus.ACTIVE,
  })
  status!: FundReservationStatus;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  reservedBy!: Types.ObjectId;

  @Prop({ type: Date, required: true, default: () => new Date() })
  reservedAt!: Date;

  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  lastAdjustedBy!: Types.ObjectId | null;

  @Prop({ type: Date, default: null })
  lastAdjustedAt!: Date | null;

  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  releasedBy!: Types.ObjectId | null;

  @Prop({ type: Date, default: null })
  releasedAt!: Date | null;

  @Prop({ type: String, default: null })
  releaseReason!: string | null;

  @Prop({ type: Date, default: null })
  consumedAt!: Date | null;

  createdAt!: Date;
  updatedAt!: Date;
}

export const FundReservationSchema = SchemaFactory.createForClass(FundReservation);

FundReservationSchema.index(
  { referenceType: 1, referenceId: 1 },
  {
    unique: true,
    partialFilterExpression: { status: FundReservationStatus.ACTIVE },
  },
);
FundReservationSchema.index({ groupId: 1, status: 1 });
FundReservationSchema.index({ enrollmentId: 1, status: 1 });
