import { UserRole } from '@/modules/users/enums/user-role.enum';
import { UserStatus } from '@/modules/users/enums/user-status.enum';
import { UserDocument } from '@/modules/users/schemas/user.schema';

export interface SafeUser {
  id: string;
  name: string;
  phoneNumber: string;
  email: string | null;
  role: UserRole;
  status: UserStatus;
  lastLoginAt: Date | null;
  passwordChangedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export function toSafeUser(user: UserDocument): SafeUser {
  return {
    id: user._id.toString(),
    name: user.name,
    phoneNumber: user.phoneNumber,
    email: user.email ?? null,
    role: user.role,
    status: user.status,
    lastLoginAt: user.lastLoginAt ?? null,
    passwordChangedAt: user.passwordChangedAt ?? null,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}
