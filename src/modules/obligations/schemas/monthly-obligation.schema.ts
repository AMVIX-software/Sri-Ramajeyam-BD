import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { ObligationPaymentStatus } from '@/modules/obligations/enums/obligation-payment-status.enum';

export type MonthlyObligationDocument = HydratedDocument<MonthlyObligation>;

/**
 * Independent monthly installment obligation per enrollment and group month.
 * Unique compound index { enrollmentId: 1, monthNumber: 1 } guarantees idempotent generation.
 */
@Schema({ timestamps: true, collection: 'monthly_obligations' })
export class MonthlyObligation {
  @Prop({ type: String, required: true, unique: true, trim: true, uppercase: true })
  obligationCode!: string;

  @Prop({ type: Types.ObjectId, ref: 'Enrollment', required: true })
  enrollmentId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Member', required: true })
  memberId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Group', required: true })
  groupId!: Types.ObjectId;

  @Prop({ type: Number, required: true, min: 1, max: 120 })
  monthNumber!: number;

  @Prop({ type: String, required: true, trim: true })
  obligationMonth!: string;

  @Prop({ type: String, required: true, trim: true })
  dueDate!: string;

  @Prop({ type: Number, required: true, min: 0 })
  baseContributionPaise!: number;

  @Prop({ type: Number, required: true, min: 0, default: 0 })
  additionalContributionPaise!: number;

  @Prop({ type: Number, required: true, min: 0 })
  totalDuePaise!: number;

  @Prop({ type: Number, required: true, min: 0, default: 0 })
  paidAmountPaise!: number;

  @Prop({
    type: String,
    enum: ObligationPaymentStatus,
    required: true,
    default: ObligationPaymentStatus.UNPAID,
  })
  paymentStatus!: ObligationPaymentStatus;

  @Prop({ type: Number, required: true, default: 1 })
  calculationVersion!: number;

  createdAt!: Date;
  updatedAt!: Date;
}

export const MonthlyObligationSchema = SchemaFactory.createForClass(MonthlyObligation);

MonthlyObligationSchema.index({ enrollmentId: 1, monthNumber: 1 }, { unique: true });
MonthlyObligationSchema.index({ groupId: 1, obligationMonth: 1 });
MonthlyObligationSchema.index({ groupId: 1, dueDate: 1, paymentStatus: 1 });
MonthlyObligationSchema.index({ memberId: 1, obligationMonth: 1 });
MonthlyObligationSchema.index({ memberId: 1, paymentStatus: 1, dueDate: 1 });
MonthlyObligationSchema.index({ dueDate: 1, paymentStatus: 1 });
