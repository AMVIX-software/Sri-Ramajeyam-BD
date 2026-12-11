import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { MemberStatus } from '@/modules/members/enums/member-status.enum';

export type MemberDocument = HydratedDocument<Member>;

/**
 * Member financial profile.
 * Intentionally separated from User authentication accounts so one Member profile
 * holds optional login credentials (`userId`) and independently tracks multiple group enrollments.
 */
@Schema({ timestamps: true, collection: 'members' })
export class Member {
  @Prop({ type: String, required: true, unique: true, trim: true, uppercase: true })
  memberCode!: string;

  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  userId!: Types.ObjectId | null;

  @Prop({ type: String, required: true, trim: true, minlength: 2, maxlength: 100 })
  name!: string;

  @Prop({ type: String, required: true, unique: true, trim: true })
  phoneNumber!: string;

  @Prop({ type: String, trim: true, lowercase: true, default: null })
  email!: string | null;

  @Prop({ type: String, trim: true, maxlength: 250, default: null })
  address!: string | null;

  @Prop({ type: String, trim: true, maxlength: 100, default: null })
  nomineeName!: string | null;

  @Prop({ type: String, trim: true, maxlength: 60, default: null })
  nomineeRelationship!: string | null;

  @Prop({ type: String, trim: true, default: null })
  nomineePhoneNumber!: string | null;

  @Prop({ type: Date, required: true, default: () => new Date() })
  joinedAt!: Date;

  @Prop({ type: String, enum: MemberStatus, required: true, default: MemberStatus.ACTIVE })
  status!: MemberStatus;

  @Prop({ type: String, trim: true, maxlength: 500, default: null })
  notes!: string | null;

  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  createdBy!: Types.ObjectId | null;

  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  updatedBy!: Types.ObjectId | null;

  createdAt!: Date;
  updatedAt!: Date;
}

export const MemberSchema = SchemaFactory.createForClass(Member);

MemberSchema.index(
  { userId: 1 },
  {
    unique: true,
    partialFilterExpression: { userId: { $type: 'objectId' } },
  },
);
MemberSchema.index({ status: 1, name: 1 });
MemberSchema.index({ joinedAt: -1 });
