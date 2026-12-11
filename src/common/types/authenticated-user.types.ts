import { UserRole } from '@/common/enums/role.enum';

export interface AuthenticatedUser {
  userId: string;
  name: string;
  phoneNumber: string;
  role: UserRole;
  sessionId: string;
}
