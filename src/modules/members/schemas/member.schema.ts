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

  /** Normalized lowercase fields & token prefixes for index-backed member search. */
  @Prop({ type: String, trim: true, lowercase: true, select: false })
  nameLower?: string;

  @Prop({ type: [String], default: undefined, select: false })
  searchPrefixes?: string[];

  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  createdBy!: Types.ObjectId | null;

  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  updatedBy!: Types.ObjectId | null;

  createdAt!: Date;
  updatedAt!: Date;
}

export function buildMemberSearchMetadata(input: {
  name: string;
  memberCode: string;
  phoneNumber: string;
}): { nameLower: string; searchPrefixes: string[] } {
  const nameLower = input.name.trim().toLowerCase();
  const tokens = new Set<string>();

  if (nameLower) {
    tokens.add(nameLower);
    for (const part of nameLower.split(/\s+/)) {
      const cleaned = part.trim();
      if (cleaned.length > 0) {
        tokens.add(cleaned);
      }
    }
  }

  const codeLower = input.memberCode.trim().toLowerCase();
  if (codeLower) {
    tokens.add(codeLower);
    const codeDigits = codeLower.replace(/^mem-/, '');
    if (codeDigits && codeDigits !== codeLower) {
      tokens.add(codeDigits);
    }
  }

  const phone = input.phoneNumber.trim().toLowerCase();
  if (phone) {
    tokens.add(phone);
    const digitsOnly = phone.replace(/^\+91/, '').replace(/\D/g, '');
    if (digitsOnly) {
      tokens.add(digitsOnly);
    }
  }

  return {
    nameLower,
    searchPrefixes: Array.from(tokens),
  };
}

export const MemberSchema = SchemaFactory.createForClass(Member);

MemberSchema.pre('save', function syncSearchMetadata(next) {
  if (
    this.isNew ||
    this.isModified('name') ||
    this.isModified('memberCode') ||
    this.isModified('phoneNumber') ||
    !this.searchPrefixes?.length
  ) {
    const meta = buildMemberSearchMetadata({
      name: this.name ?? '',
      memberCode: this.memberCode ?? '',
      phoneNumber: this.phoneNumber ?? '',
    });
    this.nameLower = meta.nameLower;
    this.searchPrefixes = meta.searchPrefixes;
  }
  next();
});

MemberSchema.index(
  { userId: 1 },
  {
    unique: true,
    partialFilterExpression: { userId: { $type: 'objectId' } },
  },
);
MemberSchema.index({ status: 1, name: 1, _id: 1 });
MemberSchema.index({ name: 1, _id: 1 });
MemberSchema.index({ status: 1, searchPrefixes: 1 });
MemberSchema.index({ searchPrefixes: 1 });
MemberSchema.index({ joinedAt: -1 });
