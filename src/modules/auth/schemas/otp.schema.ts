import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type OtpRequestDocument = HydratedDocument<OtpRequest>;

@Schema({
  collection: 'otp_requests',
  timestamps: true,
})
export class OtpRequest {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  userId!: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  phoneNumber!: string;

  @Prop({ type: String, required: true, default: 'LOGIN' })
  purpose!: string;

  @Prop({ type: String, required: true })
  otpHash!: string;

  @Prop({ type: Number, required: true, default: 0 })
  attempts!: number;

  @Prop({ type: Number, required: true, default: 5 })
  maxAttempts!: number;

  @Prop({ type: Date, required: true })
  expiresAt!: Date;

  @Prop({ type: Date, required: false, default: null })
  consumedAt?: Date | null;

  @Prop({ type: Date, required: false, default: null })
  invalidatedAt?: Date | null;

  createdAt!: Date;
  updatedAt!: Date;
}

export const OtpRequestSchema = SchemaFactory.createForClass(OtpRequest);

OtpRequestSchema.index({ phoneNumber: 1, purpose: 1, consumedAt: 1, invalidatedAt: 1 });
OtpRequestSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
