import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { FundInterestType } from '@/modules/fund-chit/common/enums/fund-chit.enum';

export type FundAgreementVersionDocument = HydratedDocument<FundAgreementVersion>;

@Schema({
  timestamps: { createdAt: true, updatedAt: false },
  collection: 'fund_agreement_versions',
})
export class FundAgreementVersion {
  @Prop({ type: Types.ObjectId, ref: 'FundAgreement', required: true })
  fundAgreementId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'FundChitGroup', required: true })
  groupId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'FundChitTerm', required: true })
  termId!: Types.ObjectId;

  @Prop({ type: Number, required: true, min: 1 })
  termsVersion!: number;

  @Prop({ type: String, enum: FundInterestType, required: true })
  interestType!: FundInterestType;

  @Prop({ type: Number, default: null })
  interestRateBps!: number | null;

  @Prop({ type: Number, default: null })
  fixedInterestPaise!: number | null;

  @Prop({ type: Number, default: null })
  referencePrincipalPaise!: number | null;

  @Prop({ type: Number, required: true, min: 1 })
  effectiveFromCycleNumber!: number;

  @Prop({ type: String, required: true })
  reason!: string;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  approvedBy!: Types.ObjectId;

  @Prop({ type: Date, required: true })
  approvedAt!: Date;

  createdAt!: Date;
}

export const FundAgreementVersionSchema = SchemaFactory.createForClass(FundAgreementVersion);

FundAgreementVersionSchema.index({ fundAgreementId: 1, termsVersion: 1 }, { unique: true });
FundAgreementVersionSchema.index({ fundAgreementId: 1, effectiveFromCycleNumber: -1 });
