import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema } from 'mongoose';

export type PaymentIdempotencyDocument = HydratedDocument<PaymentIdempotency>;

/**
 * Persistent MongoDB idempotency store (no Redis).
 * Survives restarts and rejects conflicting payloads for the same Idempotency-Key.
 */
@Schema({ timestamps: { createdAt: true, updatedAt: false }, collection: 'payment_idempotency' })
export class PaymentIdempotency {
  @Prop({ type: String, required: true, trim: true })
  operationKey!: string;

  @Prop({ type: String, required: true })
  requestHash!: string;

  @Prop({ type: MongooseSchema.Types.Mixed, required: true })
  responseSnapshot!: Record<string, unknown>;

  createdAt!: Date;
}

export const PaymentIdempotencySchema = SchemaFactory.createForClass(PaymentIdempotency);

PaymentIdempotencySchema.index({ operationKey: 1 }, { unique: true });
