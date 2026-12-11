import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { FundChitGroupStatus } from '@/modules/fund-chit/common/enums/fund-chit.enum';
import { GroupType } from '@/modules/groups/enums/group-type.enum';

export type FundChitGroupDocument = HydratedDocument<FundChitGroup>;

/**
 * Permanent Fund Chit group identity.
 * Shares `_id` and `groupCode` with the canonical `groups` document (`type: GroupType.FUND_CHIT`)
 * so LedgerService, ReceiptsService, AuditService, and Phase 6 Borrowings integrate seamlessly.
 */
@Schema({ timestamps: true, collection: 'fund_chit_groups' })
export class FundChitGroup {
  @Prop({ type: String, required: true, unique: true, trim: true, uppercase: true })
  groupCode!: string;

  @Prop({ type: String, required: true, trim: true, minlength: 2, maxlength: 120 })
  groupName!: string;

  @Prop({ type: String, trim: true, maxlength: 500, default: null })
  description!: string | null;

  @Prop({
    type: String,
    enum: [GroupType.FUND_CHIT],
    required: true,
    default: GroupType.FUND_CHIT,
  })
  groupType!: GroupType.FUND_CHIT;

  @Prop({
    type: String,
    enum: FundChitGroupStatus,
    required: true,
    default: FundChitGroupStatus.ACTIVE,
  })
  status!: FundChitGroupStatus;

  @Prop({ type: Types.ObjectId, ref: 'FundChitTerm', default: null })
  currentTermId!: Types.ObjectId | null;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  createdBy!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  updatedBy!: Types.ObjectId | null;

  createdAt!: Date;
  updatedAt!: Date;
}

export const FundChitGroupSchema = SchemaFactory.createForClass(FundChitGroup);

FundChitGroupSchema.index({ status: 1, createdAt: -1 });
FundChitGroupSchema.index({ groupName: 1 });
