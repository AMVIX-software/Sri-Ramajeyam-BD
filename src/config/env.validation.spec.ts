import { ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Types } from 'mongoose';
import { validateEnv, validateTrustProxy } from '@/config/env.validation';
import { hashPassword } from '@/common/utils/password.util';
import { AuthService } from '@/modules/auth/auth.service';
import { DisabledOtpProvider } from '@/modules/auth/providers/disabled-otp.provider';
import { AuthRateLimitService } from '@/modules/auth/services/auth-rate-limit.service';
import { OtpService } from '@/modules/auth/services/otp.service';
import { SessionService } from '@/modules/auth/services/session.service';
import { UserRole } from '@/modules/users/enums/user-role.enum';
import { UserStatus } from '@/modules/users/enums/user-status.enum';
import { UsersService } from '@/modules/users/users.service';

/** Synthetic, randomly-shaped values only – never real secrets. */
const strong = (tag: string): string => `${tag}-${'k9Qz7Lw2Vb4Nx8Rt'.repeat(3)}`;

const baseEnv = (): Record<string, unknown> => ({
  NODE_ENV: 'development',
  MONGODB_URI: 'mongodb://localhost:27017/sri_ramajeyam_test',
  FRONTEND_URL: 'http://localhost:3000',
  JWT_ACCESS_SECRET: strong('access'),
  JWT_REFRESH_SECRET: strong('refresh'),
  OTP_HASH_SECRET: strong('otp'),
  OTP_PROVIDER: 'mock',
});

const productionEnv = (): Record<string, unknown> => ({
  ...baseEnv(),
  NODE_ENV: 'production',
  MONGODB_URI: 'mongodb+srv://app-user:pw@cluster0.example-host.net/sri_ramajeyam',
  FRONTEND_URL: 'https://app.invalid-placeholder-origin.test',
  OTP_PROVIDER: 'disabled',
  OTP_DEV_LOG_ENABLED: 'false',
});

describe('Phase 10A — environment validation guards', () => {
  it('accepts a normal local development configuration', () => {
    expect(() => validateEnv(baseEnv())).not.toThrow();
  });

  it('accepts a hardened production configuration', () => {
    expect(() => validateEnv(productionEnv())).not.toThrow();
  });

  it.each([
    ['mock OTP provider', { OTP_PROVIDER: 'mock' }, /OTP_PROVIDER=mock/],
    ['OTP dev logging', { OTP_DEV_LOG_ENABLED: 'true' }, /OTP_DEV_LOG_ENABLED/],
    ['short JWT secret', { JWT_ACCESS_SECRET: 'short-but-16-chars!' }, /at least 32/],
    ['placeholder secret', { JWT_REFRESH_SECRET: `replace-me-${'a'.repeat(40)}` }, /placeholder/],
    ['http origin', { FRONTEND_URL: 'http://app.example.test' }, /https/],
    ['TLS disabled', { MONGODB_URI: 'mongodb://h:27017/db?tls=false' }, /TLS/],
    [
      'invalid certs allowed',
      { MONGODB_URI: 'mongodb://h:27017/db?tlsAllowInvalidCertificates=true' },
      /invalid TLS/,
    ],
    ['real-money flag', { REAL_MONEY_OPERATIONS_ENABLED: 'true' }, /legal/],
    ['synthetic fund chit ops', { ALLOW_SYNTHETIC_FUND_CHIT_OPERATIONS: 'true' }, /forbidden/],
  ])('rejects production with %s', (_label, override, message) => {
    expect(() => validateEnv({ ...productionEnv(), ...override })).toThrow(message);
  });

  it('rejects wildcard / malformed origins in every environment', () => {
    expect(() => validateEnv({ ...baseEnv(), FRONTEND_URL: '*' })).toThrow(/wildcard/);
    expect(() => validateEnv({ ...baseEnv(), FRONTEND_URL: 'http://localhost:3000/' })).toThrow(
      /bare origin/,
    );
  });

  it('rejects an OTP hash secret reused from a JWT secret', () => {
    const env = baseEnv();
    expect(() => validateEnv({ ...env, OTP_HASH_SECRET: env.JWT_ACCESS_SECRET })).toThrow(
      /OTP_HASH_SECRET/,
    );
  });

  it('only allows an explicit trusted proxy hop count', () => {
    expect(validateTrustProxy(undefined)).toBe(false);
    expect(validateTrustProxy('false')).toBe(false);
    expect(validateTrustProxy('1')).toBe(1);
    expect(() => validateTrustProxy('true')).toThrow(/TRUST_PROXY/);
  });
});

describe('Phase 10A — authentication hardening', () => {
  interface AuthHarness {
    service: AuthService;
    usersService: {
      findByPhoneWithPassword: jest.Mock;
      findByIdWithPassword: jest.Mock;
      updatePasswordHash: jest.Mock;
    };
    rateLimit: { assertNotExceeded: jest.Mock; consumeAttempt: jest.Mock; resetLimit: jest.Mock };
    otpService: { issueLoginOtp: jest.Mock; verifyAndConsumeLoginOtp: jest.Mock };
  }

  const buildAuthService = (otpProvider: string): AuthHarness => {
    const usersService = {
      findByPhoneWithPassword: jest.fn(),
      findByIdWithPassword: jest.fn(),
      updatePasswordHash: jest.fn(),
    };
    const rateLimit = {
      assertNotExceeded: jest.fn().mockResolvedValue(undefined),
      consumeAttempt: jest.fn().mockResolvedValue(undefined),
      resetLimit: jest.fn().mockResolvedValue(undefined),
    };
    const otpService = { issueLoginOtp: jest.fn(), verifyAndConsumeLoginOtp: jest.fn() };
    const sessionService = { revokeAllUserSessions: jest.fn() };
    const config = {
      get: (key: string, fallback: unknown) =>
        ({ 'app.otpProvider': otpProvider, 'app.bcryptSaltRounds': 10 })[key] ?? fallback,
    };
    const service = new AuthService(
      usersService as unknown as UsersService,
      sessionService as unknown as SessionService,
      otpService as unknown as OtpService,
      rateLimit as unknown as AuthRateLimitService,
      new JwtService({}),
      config as unknown as ConfigService,
    );
    return { service, usersService, rateLimit, otpService };
  };

  it('rejects OTP request/verify uniformly with 503 when OTP_PROVIDER=disabled (no account lookup)', async () => {
    const { service, usersService, otpService } = buildAuthService('disabled');
    await expect(
      service.requestMemberOtp({ phoneNumber: '9000000101' }, '127.0.0.1'),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    await expect(
      service.verifyMemberOtp({ phoneNumber: '9000000101', otp: '123456' }, '127.0.0.1'),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(usersService.findByPhoneWithPassword).not.toHaveBeenCalled();
    expect(otpService.issueLoginOtp).not.toHaveBeenCalled();
  });

  it('DisabledOtpProvider never delivers an OTP', async () => {
    await expect(new DisabledOtpProvider().sendOtp()).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it('still performs a bcrypt comparison and counts the attempt when the account does not exist', async () => {
    const { service, usersService, rateLimit } = buildAuthService('mock');
    usersService.findByPhoneWithPassword.mockResolvedValue(null);
    await expect(
      service.loginWithPassword(
        { phoneNumber: '9000000102', password: 'Whatever@2026' },
        '127.0.0.1',
      ),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(rateLimit.consumeAttempt).toHaveBeenCalledTimes(2);
  });

  it('rate-limits wrong current-password attempts on change-password', async () => {
    const { service, usersService, rateLimit } = buildAuthService('mock');
    const userId = new Types.ObjectId();
    usersService.findByIdWithPassword.mockResolvedValue({
      _id: userId,
      role: UserRole.ADMIN,
      status: UserStatus.ACTIVE,
      passwordHash: await hashPassword('CorrectPass@2026', 10),
    });
    await expect(
      service.changePassword(userId.toString(), {
        currentPassword: 'WrongPass@2026',
        newPassword: 'NewStrongPass@2026',
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(rateLimit.assertNotExceeded).toHaveBeenCalledWith(
      `change-password:user:${userId.toString()}`,
      5,
    );
    expect(rateLimit.consumeAttempt).toHaveBeenCalledTimes(1);
    expect(usersService.updatePasswordHash).not.toHaveBeenCalled();
  });
});
