import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { UserRole } from '@/modules/users/enums/user-role.enum';
import { UserStatus } from '@/modules/users/enums/user-status.enum';

export type UserDocument = HydratedDocument<User>;

@Schema({
  collection: 'users',
  timestamps: true,
})
export class User {
  @Prop({ type: String, required: true, trim: true, minlength: 2, maxlength: 100 })
  name!: string;

  @Prop({ type: String, required: true, unique: true, trim: true })
  phoneNumber!: string;

  @Prop({ type: String, required: false, trim: true, lowercase: true, default: null })
  email?: string | null;

  @Prop({ type: String, required: false, select: false, default: null })
  passwordHash?: string | null;

  @Prop({ type: String, enum: UserRole, required: true, default: UserRole.MEMBER })
  role!: UserRole;

  @Prop({ type: String, enum: UserStatus, required: true, default: UserStatus.ACTIVE })
  status!: UserStatus;

  @Prop({ type: Date, required: false, default: null })
  lastLoginAt?: Date | null;

  @Prop({ type: Date, required: false, default: null })
  passwordChangedAt?: Date | null;

  @Prop({ type: Types.ObjectId, ref: 'User', required: false, default: null })
  createdBy?: Types.ObjectId | null;

  @Prop({ type: Types.ObjectId, ref: 'User', required: false, default: null })
  updatedBy?: Types.ObjectId | null;

  createdAt!: Date;
  updatedAt!: Date;
}

export const UserSchema = SchemaFactory.createForClass(User);

UserSchema.index({ role: 1, status: 1 });
