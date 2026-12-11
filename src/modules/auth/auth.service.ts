import {
  BadRequestException,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { randomBytes } from 'crypto';
import { comparePassword, hashPassword } from '@/common/utils/password.util';
import { normalizeIndianPhoneNumber } from '@/common/utils/phone-number.util';
import { ChangePasswordDto } from '@/modules/auth/dto/change-password.dto';
import { LoginDto } from '@/modules/auth/dto/login.dto';
import { RequestOtpDto } from '@/modules/auth/dto/request-otp.dto';
import { VerifyOtpDto } from '@/modules/auth/dto/verify-otp.dto';
import { AuthRateLimitService } from '@/modules/auth/services/auth-rate-limit.service';
import { OtpService } from '@/modules/auth/services/otp.service';
import { parseDurationToSeconds, SessionService } from '@/modules/auth/services/session.service';
import {
  AccessTokenPayload,
  AuthLoginResult,
  AuthRefreshResult,
  OtpRequestResult,
} from '@/modules/auth/types/auth.types';
import { UserRole } from '@/modules/users/enums/user-role.enum';
import { UserStatus } from '@/modules/users/enums/user-status.enum';
import { UserDocument } from '@/modules/users/schemas/user.schema';
import { SafeUser, toSafeUser } from '@/modules/users/types/user.types';
import { UsersService } from '@/modules/users/users.service';

@Injectable()
export class AuthService {
  /** bcrypt hash of a random value, compared against when no eligible account exists. */
  private dummyPasswordHashPromise: Promise<string> | null = null;

  constructor(
    private readonly usersService: UsersService,
    private readonly sessionService: SessionService,
    private readonly otpService: OtpService,
    private readonly rateLimitService: AuthRateLimitService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  private get accessSecret(): string {
    return this.configService.get<string>('app.jwtAccessSecret', '');
  }

  private get accessExpiresInSeconds(): number {
    return parseDurationToSeconds(
      this.configService.get<string>('app.jwtAccessExpiresIn', '15m'),
      900,
    );
  }

  /**
   * Member OTP login is unavailable when no approved OTP delivery channel is configured
   * (OTP_PROVIDER=disabled, mandatory in production until WhatsApp delivery is approved).
   * Rejected before any account lookup so the response cannot reveal whether a number exists.
   */
  private assertOtpLoginAvailable(): void {
    if (this.configService.get<string>('app.otpProvider', 'mock') !== 'mock') {
      throw new ServiceUnavailableException('Member OTP login is not available.');
    }
  }

  /**
   * Performs an equivalent bcrypt comparison when the account is missing/ineligible so that
   * response timing does not reveal whether a phone number belongs to an account.
   */
  private async compareAgainstDummyHash(password: string): Promise<false> {
    if (!this.dummyPasswordHashPromise) {
      const saltRounds = this.configService.get<number>('app.bcryptSaltRounds', 12);
      this.dummyPasswordHashPromise = hashPassword(randomBytes(32).toString('hex'), saltRounds);
    }
    await comparePassword(password, await this.dummyPasswordHashPromise);
    return false;
  }

  private signAccessToken(user: UserDocument, sessionId: string): string {
    const payload: AccessTokenPayload = {
      sub: user._id.toString(),
      role: user.role,
      sid: sessionId,
      type: 'access',
    };
    return this.jwtService.sign(payload, {
      secret: this.accessSecret,
      algorithm: 'HS256',
      expiresIn: this.accessExpiresInSeconds,
      issuer: this.configService.get<string>('app.jwtIssuer', 'sri-ramajeyam-api'),
      audience: this.configService.get<string>('app.jwtAudience', 'sri-ramajeyam-app'),
    });
  }

  private async issueSessionAndTokens(
    user: UserDocument,
  ): Promise<{ loginResult: AuthLoginResult; refreshToken: string; refreshExpiresAt: Date }> {
    const { sessionId, refreshToken, expiresAt } = await this.sessionService.createSession(
      user._id,
    );
    await this.usersService.updateLastLogin(user._id);
    const accessToken = this.signAccessToken(user, sessionId);

    return {
      loginResult: {
        accessToken,
        expiresIn: this.accessExpiresInSeconds,
        user: toSafeUser(user),
      },
      refreshToken,
      refreshExpiresAt: expiresAt,
    };
  }

  async loginWithPassword(
    dto: LoginDto,
    clientIp: string,
  ): Promise<{ loginResult: AuthLoginResult; refreshToken: string; refreshExpiresAt: Date }> {
    const normalizedPhone = normalizeIndianPhoneNumber(dto.phoneNumber);
    const maxAttempts = this.configService.get<number>('app.loginMaxAttempts', 5);
    const windowSeconds = this.configService.get<number>('app.loginRateLimitWindowSeconds', 900);

    const accountLimitKey = `login:phone:${normalizedPhone}`;
    const ipLimitKey = `login:ip:${clientIp}`;

    // Check rate limits before checking credentials so timing/errors stay generic
    await Promise.all([
      this.rateLimitService.assertNotExceeded(accountLimitKey, maxAttempts),
      this.rateLimitService.assertNotExceeded(ipLimitKey, maxAttempts * 3),
    ]);

    const user = await this.usersService.findByPhoneWithPassword(normalizedPhone);
    const isPasswordValid =
      user &&
      user.status === UserStatus.ACTIVE &&
      typeof user.passwordHash === 'string' &&
      user.passwordHash.length > 0
        ? await comparePassword(dto.password, user.passwordHash)
        : await this.compareAgainstDummyHash(dto.password);

    if (!user || !isPasswordValid) {
      await Promise.all([
        this.rateLimitService.consumeAttempt(accountLimitKey, maxAttempts, windowSeconds),
        this.rateLimitService.consumeAttempt(ipLimitKey, maxAttempts * 3, windowSeconds),
      ]);
      throw new UnauthorizedException('Invalid credentials.');
    }

    await this.rateLimitService.resetLimit(accountLimitKey);
    return this.issueSessionAndTokens(user);
  }

  async requestMemberOtp(dto: RequestOtpDto, clientIp: string): Promise<OtpRequestResult> {
    this.assertOtpLoginAvailable();
    const normalizedPhone = normalizeIndianPhoneNumber(dto.phoneNumber);
    const maxOtpRequestsPerHour = this.configService.get<number>('app.otpMaxRequestsPerHour', 5);
    const expirySeconds = this.configService.get<number>('app.otpExpirySeconds', 300);
    const resendAfter = this.configService.get<number>('app.otpResendCooldownSeconds', 60);

    // Enforce phone-based and IP-based rate limits (1 hour = 3600s)
    await Promise.all([
      this.rateLimitService.consumeAttempt(
        `otp:req:phone:${normalizedPhone}`,
        maxOtpRequestsPerHour,
        3600,
      ),
      this.rateLimitService.consumeAttempt(
        `otp:req:ip:${clientIp}`,
        maxOtpRequestsPerHour * 3,
        3600,
      ),
    ]);

    const user = await this.usersService.findByPhoneWithPassword(normalizedPhone);

    // Only ACTIVE MEMBER accounts are eligible for OTP login; avoid account enumeration
    if (user && user.role === UserRole.MEMBER && user.status === UserStatus.ACTIVE) {
      await this.otpService.issueLoginOtp(user._id, normalizedPhone);
    }

    return {
      expiresIn: expirySeconds,
      resendAfter,
    };
  }

  async verifyMemberOtp(
    dto: VerifyOtpDto,
    clientIp: string,
  ): Promise<{ loginResult: AuthLoginResult; refreshToken: string; refreshExpiresAt: Date }> {
    this.assertOtpLoginAvailable();
    const normalizedPhone = normalizeIndianPhoneNumber(dto.phoneNumber);
    const maxAttempts = this.configService.get<number>('app.loginMaxAttempts', 5);
    const windowSeconds = this.configService.get<number>('app.loginRateLimitWindowSeconds', 900);

    await this.rateLimitService.assertNotExceeded(`otp:verify:ip:${clientIp}`, maxAttempts * 3);

    const user = await this.usersService.findByPhoneWithPassword(normalizedPhone);
    if (!user || user.role !== UserRole.MEMBER || user.status !== UserStatus.ACTIVE) {
      await this.rateLimitService.consumeAttempt(
        `otp:verify:ip:${clientIp}`,
        maxAttempts * 3,
        windowSeconds,
      );
      throw new UnauthorizedException('Invalid or expired OTP.');
    }

    try {
      await this.otpService.verifyAndConsumeLoginOtp(normalizedPhone, dto.otp);
    } catch (error) {
      await this.rateLimitService.consumeAttempt(
        `otp:verify:ip:${clientIp}`,
        maxAttempts * 3,
        windowSeconds,
      );
      throw error;
    }

    return this.issueSessionAndTokens(user);
  }

  async refreshTokens(
    presentedRefreshToken: string | undefined,
  ): Promise<{ refreshResult: AuthRefreshResult; refreshToken: string; refreshExpiresAt: Date }> {
    if (!presentedRefreshToken) {
      throw new UnauthorizedException('Refresh token is missing.');
    }

    const payload = await this.sessionService.verifyRefreshJwt(presentedRefreshToken);
    const user = await this.usersService.findUserByIdRaw(payload.sub);

    if (!user || user.status !== UserStatus.ACTIVE) {
      await this.sessionService.revokeSession(payload.sid);
      throw new UnauthorizedException('Account is inactive or unavailable.');
    }

    const rotated = await this.sessionService.rotateRefreshToken(
      payload.sid,
      payload.sub,
      presentedRefreshToken,
    );

    const accessToken = this.signAccessToken(user, payload.sid);

    return {
      refreshResult: {
        accessToken,
        expiresIn: this.accessExpiresInSeconds,
      },
      refreshToken: rotated.refreshToken,
      refreshExpiresAt: rotated.expiresAt,
    };
  }

  async logout(presentedRefreshToken: string | undefined): Promise<void> {
    if (!presentedRefreshToken) {
      return;
    }

    try {
      const payload = await this.sessionService.verifyRefreshJwt(presentedRefreshToken);
      await this.sessionService.revokeSession(payload.sid);
    } catch {
      // Idempotent logout: ignore already-expired or invalid cookie tokens while still clearing cookie
    }
  }

  async getCurrentProfile(userId: string): Promise<SafeUser> {
    return this.usersService.findById(userId);
  }

  async changePassword(userId: string, dto: ChangePasswordDto): Promise<void> {
    const user = await this.usersService.findByIdWithPassword(userId);
    if (!user || user.status !== UserStatus.ACTIVE) {
      throw new UnauthorizedException('Account is inactive or unavailable.');
    }

    if (!user.passwordHash) {
      throw new BadRequestException('Password authentication is not enabled for this account.');
    }

    // Limit current-password guessing with a stolen access token (MongoDB-backed counter).
    const maxAttempts = this.configService.get<number>('app.loginMaxAttempts', 5);
    const windowSeconds = this.configService.get<number>('app.loginRateLimitWindowSeconds', 900);
    const changePasswordLimitKey = `change-password:user:${userId}`;
    await this.rateLimitService.assertNotExceeded(changePasswordLimitKey, maxAttempts);

    const matches = await comparePassword(dto.currentPassword, user.passwordHash);
    if (!matches) {
      await this.rateLimitService.consumeAttempt(
        changePasswordLimitKey,
        maxAttempts,
        windowSeconds,
      );
      throw new UnauthorizedException('Current password is incorrect.');
    }
    await this.rateLimitService.resetLimit(changePasswordLimitKey);

    if (dto.currentPassword === dto.newPassword) {
      throw new BadRequestException('New password must differ from current password.');
    }

    const saltRounds = this.configService.get<number>('app.bcryptSaltRounds', 12);
    const newHash = await hashPassword(dto.newPassword, saltRounds);

    await this.usersService.updatePasswordHash(user._id, newHash);
    await this.sessionService.revokeAllUserSessions(userId);
  }
}
