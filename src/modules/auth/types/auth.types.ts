import { UserRole } from '@/modules/users/enums/user-role.enum';
import { SafeUser } from '@/modules/users/types/user.types';

export interface AccessTokenPayload {
  sub: string;
  role: UserRole;
  sid: string;
  type: 'access';
}

export interface RefreshTokenPayload {
  sub: string;
  sid: string;
  jti: string;
  type: 'refresh';
}

export interface AuthLoginResult {
  accessToken: string;
  expiresIn: number;
  user: SafeUser;
}

export interface AuthRefreshResult {
  accessToken: string;
  expiresIn: number;
}

export interface OtpRequestResult {
  expiresIn: number;
  resendAfter: number;
}
