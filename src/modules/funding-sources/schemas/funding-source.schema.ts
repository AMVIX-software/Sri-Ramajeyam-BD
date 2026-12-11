import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import {
  FundingSourceStatus,
  FundingSourceType,
} from '@/modules/funding-sources/enums/funding-source.enum';

export type FundingSourceDocument = HydratedDocument<FundingSource>;

/**
 * External lender profile (individual or organization).
 * Historical lenders with borrowing history remain immutable against hard deletion.
 */
@Schema({ timestamps: true, collection: 'funding_sources' })
export class FundingSource {
  @Prop({ type: String, required: true, unique: true, trim: true, uppercase: true })
  fundingSourceCode!: string;

  @Prop({ type: String, required: true, trim: true, maxlength: 140 })
  name!: string;

  @Prop({ type: String, enum: FundingSourceType, required: true })
  sourceType!: FundingSourceType;

  @Prop({ type: String, default: null, trim: true })
  phoneNumber!: string | null;

  @Prop({ type: String, default: null, trim: true, lowercase: true })
  email!: string | null;

  @Prop({ type: String, default: null, trim: true, maxlength: 300 })
  address!: string | null;

  @Prop({ type: String, default: null, trim: true, maxlength: 500 })
  notes!: string | null;

  @Prop({
    type: String,
    enum: FundingSourceStatus,
    required: true,
    default: FundingSourceStatus.ACTIVE,
  })
  status!: FundingSourceStatus;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  createdBy!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  updatedBy!: Types.ObjectId | null;

  createdAt!: Date;
  updatedAt!: Date;
}

export const FundingSourceSchema = SchemaFactory.createForClass(FundingSource);

FundingSourceSchema.index({ status: 1, name: 1 });
FundingSourceSchema.index({ sourceType: 1, status: 1 });
FundingSourceSchema.index({ phoneNumber: 1 });
