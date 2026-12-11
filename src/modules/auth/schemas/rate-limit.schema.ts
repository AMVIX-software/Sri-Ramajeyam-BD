import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type RateLimitDocument = HydratedDocument<RateLimit>;

@Schema({
  collection: 'rate_limits',
  timestamps: true,
})
export class RateLimit {
  @Prop({ type: String, required: true, unique: true })
  key!: string;

  @Prop({ type: Number, required: true, default: 1 })
  count!: number;

  @Prop({ type: Date, required: true })
  expiresAt!: Date;

  createdAt!: Date;
  updatedAt!: Date;
}

export const RateLimitSchema = SchemaFactory.createForClass(RateLimit);

RateLimitSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
