import { HttpException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import * as crypto from 'crypto';
import { Types } from 'mongoose';
import { hashPassword } from '@/common/utils/password.util';
import { validateEnv } from '@/config/env.validation';
import { AuthService } from '@/modules/auth/auth.service';
import { OTP_PROVIDER } from '@/modules/auth/providers/otp-provider.interface';
import { OtpRequest } from '@/modules/auth/schemas/otp.schema';
import { Session } from '@/modules/auth/schemas/session.schema';
import { AuthRateLimitService } from '@/modules/auth/services/auth-rate-limit.service';
import { OtpService } from '@/modules/auth/services/otp.service';
import { SessionService } from '@/modules/auth/services/session.service';
import { UserRole } from '@/modules/users/enums/user-role.enum';
import { UserStatus } from '@/modules/users/enums/user-status.enum';
import { UsersService } from '@/modules/users/users.service';

describe('AuthService, SessionService & OtpService', () => {
  const mockUsersService = {
    findByPhoneWithPassword: jest.fn(),
    findByIdWithPassword: jest.fn(),
    findUserByIdRaw: jest.fn(),
    findById: jest.fn(),
    updateLastLogin: jest.fn(),
    updatePasswordHash: jest.fn(),
  };

  const mockRateLimitService = {
    assertNotExceeded: jest.fn().mockResolvedValue(undefined),
    consumeAttempt: jest.fn().mockResolvedValue(undefined),
    resetLimit: jest.fn().mockResolvedValue(undefined),
  };

  const mockSessionService = {
    createSession: jest.fn(),
    verifyRefreshJwt: jest.fn(),
    rotateRefreshToken: jest.fn(),
    revokeSession: jest.fn(),
    revokeAllUserSessions: jest.fn(),
  };

  const mockOtpService = {
    issueLoginOtp: jest.fn(),
    verifyAndConsumeLoginOtp: jest.fn(),
  };

  let authService: AuthService;
  let jwtService: JwtService;

  beforeEach(async () => {
    jest.clearAllMocks();
    jwtService = new JwtService({});

    const moduleRef = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: UsersService, useValue: mockUsersService },
        { provide: SessionService, useValue: mockSessionService },
        { provide: OtpService, useValue: mockOtpService },
        { provide: AuthRateLimitService, useValue: mockRateLimitService },
        { provide: JwtService, useValue: jwtService },
        {
          provide: ConfigService,
          useValue: {
            get: (key: string, fallback: unknown) => {
              const map: Record<string, unknown> = {
                'app.jwtAccessSecret': 'unit-test-access-secret-32-chars!!',
                'app.jwtAccessExpiresIn': '15m',
                'app.jwtIssuer': 'sri-ramajeyam-api',
                'app.jwtAudience': 'sri-ramajeyam-app',
                'app.loginMaxAttempts': 5,
                'app.loginRateLimitWindowSeconds': 900,
                'app.otpMaxRequestsPerHour': 5,
                'app.otpExpirySeconds': 300,
                'app.otpResendCooldownSeconds': 60,
              };
              return map[key] ?? fallback;
            },
          },
        },
      ],
    }).compile();

    authService = moduleRef.get(AuthService);
  });

  it('logs in an active administrator with valid password and issues access + refresh tokens', async () => {
    const userId = new Types.ObjectId();
    const passwordHash = await hashPassword('AdminValidPass@2026', 10);
    mockUsersService.findByPhoneWithPassword.mockResolvedValue({
      _id: userId,
      name: 'Admin User',
      phoneNumber: '+919000000001',
      email: null,
      passwordHash,
      role: UserRole.ADMIN,
      status: UserStatus.ACTIVE,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    mockSessionService.createSession.mockResolvedValue({
      sessionId: new Types.ObjectId().toString(),
      refreshToken: 'mock-refresh-jwt',
      expiresAt: new Date(Date.now() + 86400000),
    });

    const result = await authService.loginWithPassword(
      { phoneNumber: '9000000001', password: 'AdminValidPass@2026' },
      '127.0.0.1',
    );

    expect(result.loginResult.accessToken).toBeTruthy();
    expect(result.loginResult.user.role).toBe(UserRole.ADMIN);
    expect('passwordHash' in result.loginResult.user).toBe(false);
    expect(mockRateLimitService.resetLimit).toHaveBeenCalledTimes(1);
  });

  it('rejects invalid password, unknown user, and inactive user with generic UnauthorizedException', async () => {
    const passwordHash = await hashPassword('AdminValidPass@2026', 10);

    // Unknown user
    mockUsersService.findByPhoneWithPassword.mockResolvedValue(null);
    await expect(
      authService.loginWithPassword(
        { phoneNumber: '9000000099', password: 'AnyPassword@123' },
        '127.0.0.1',
      ),
    ).rejects.toThrow(new UnauthorizedException('Invalid credentials.'));

    // Inactive user
    mockUsersService.findByPhoneWithPassword.mockResolvedValue({
      _id: new Types.ObjectId(),
      passwordHash,
      role: UserRole.ADMIN,
      status: UserStatus.INACTIVE,
    });
    await expect(
      authService.loginWithPassword(
        { phoneNumber: '9000000001', password: 'AdminValidPass@2026' },
        '127.0.0.1',
      ),
    ).rejects.toThrow(new UnauthorizedException('Invalid credentials.'));

    // Wrong password
    mockUsersService.findByPhoneWithPassword.mockResolvedValue({
      _id: new Types.ObjectId(),
      passwordHash,
      role: UserRole.ADMIN,
      status: UserStatus.ACTIVE,
    });
    await expect(
      authService.loginWithPassword(
        { phoneNumber: '9000000001', password: 'WrongPassword@2026' },
        '127.0.0.1',
      ),
    ).rejects.toThrow(new UnauthorizedException('Invalid credentials.'));
  });

  it('OtpService enforces generation, resend cooldown, attempt increment, and replay prevention', async () => {
    const sentOtps: string[] = [];
    const mockOtpModel = {
      findOne: jest.fn(),
      updateMany: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue({}) }),
      updateOne: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue({}) }),
      findOneAndUpdate: jest.fn(),
      create: jest.fn().mockResolvedValue({}),
    };

    const otpModule = await Test.createTestingModule({
      providers: [
        OtpService,
        { provide: getModelToken(OtpRequest.name), useValue: mockOtpModel },
        {
          provide: ConfigService,
          useValue: {
            get: (key: string, fallback: unknown) => {
              const map: Record<string, unknown> = {
                'app.otpHashSecret': 'test-otp-hash-secret-32-chars!!!!',
                'app.otpExpirySeconds': 300,
                'app.otpMaxAttempts': 5,
                'app.otpResendCooldownSeconds': 60,
              };
              return map[key] ?? fallback;
            },
          },
        },
        {
          provide: OTP_PROVIDER,
          useValue: {
            sendOtp: (_phone: string, otp: string) => {
              sentOtps.push(otp);
              return Promise.resolve();
            },
          },
        },
      ],
    }).compile();

    const otpService = otpModule.get(OtpService);
    const userId = new Types.ObjectId();

    // 1. Fresh OTP issuance
    mockOtpModel.findOne.mockReturnValueOnce({
      sort: () => ({ exec: jest.fn().mockResolvedValue(null) }),
    });
    await otpService.issueLoginOtp(userId, '+919000000101');
    expect(sentOtps[0]).toMatch(/^\d{6}$/);

    // 2. Resend cooldown violation
    mockOtpModel.findOne.mockReturnValueOnce({
      sort: () => ({ exec: jest.fn().mockResolvedValue({ createdAt: new Date() }) }),
    });
    await expect(otpService.issueLoginOtp(userId, '+919000000101')).rejects.toThrow(HttpException);

    // 3. Incorrect OTP attempt increments atomically
    const secret = 'test-otp-hash-secret-32-chars!!!!';
    const validOtp = sentOtps[0]!;
    const validHash = crypto
      .createHmac('sha256', secret)
      .update(`+919000000101:LOGIN:${validOtp}`)
      .digest('hex');

    mockOtpModel.findOne.mockReturnValueOnce({
      sort: () => ({
        exec: jest.fn().mockResolvedValue({
          _id: new Types.ObjectId(),
          otpHash: validHash,
          attempts: 0,
          maxAttempts: 5,
        }),
      }),
    });
    mockOtpModel.findOneAndUpdate.mockReturnValueOnce({
      exec: jest.fn().mockResolvedValue({ attempts: 1, maxAttempts: 5 }),
    });

    await expect(otpService.verifyAndConsumeLoginOtp('+919000000101', '000000')).rejects.toThrow(
      UnauthorizedException,
    );

    // 4. Replay prevention when atomic consumption returns null
    mockOtpModel.findOne.mockReturnValueOnce({
      sort: () => ({
        exec: jest.fn().mockResolvedValue({
          _id: new Types.ObjectId(),
          otpHash: validHash,
          attempts: 1,
          maxAttempts: 5,
        }),
      }),
    });
    mockOtpModel.findOneAndUpdate.mockReturnValueOnce({
      exec: jest.fn().mockResolvedValue(null),
    });

    await expect(otpService.verifyAndConsumeLoginOtp('+919000000101', validOtp)).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('SessionService detects refresh token reuse and revokes the session', async () => {
    const mockSessionModel = {
      create: jest.fn(),
      findOneAndUpdate: jest.fn(),
      findOne: jest.fn(),
      updateOne: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue({}) }),
      updateMany: jest.fn(),
    };

    const sessModule = await Test.createTestingModule({
      providers: [
        SessionService,
        { provide: getModelToken(Session.name), useValue: mockSessionModel },
        { provide: JwtService, useValue: new JwtService({}) },
        {
          provide: ConfigService,
          useValue: {
            get: (key: string, fallback: unknown) => {
              const map: Record<string, unknown> = {
                'app.jwtRefreshSecret': 'unit-test-refresh-secret-32-chars!',
                'app.jwtRefreshExpiresIn': '7d',
                'app.jwtIssuer': 'sri-ramajeyam-api',
                'app.jwtAudience': 'sri-ramajeyam-app',
              };
              return map[key] ?? fallback;
            },
          },
        },
      ],
    }).compile();

    const sessionService = sessModule.get(SessionService);
    const sid = new Types.ObjectId().toString();
    const uid = new Types.ObjectId().toString();

    // Atomic rotation fails (token hash mismatch), while active session exists -> replay!
    mockSessionModel.findOneAndUpdate.mockReturnValueOnce({
      exec: jest.fn().mockResolvedValue(null),
    });
    mockSessionModel.findOne.mockReturnValueOnce({
      exec: jest.fn().mockResolvedValue({ _id: sid }),
    });

    await expect(sessionService.rotateRefreshToken(sid, uid, 'old-reused-token')).rejects.toThrow(
      UnauthorizedException,
    );
    expect(mockSessionModel.updateOne).toHaveBeenCalledTimes(1);
  });

  it('blocks startup when OTP_PROVIDER=mock in production', () => {
    expect(() =>
      validateEnv({
        NODE_ENV: 'production',
        PORT: 5001,
        API_PREFIX: 'api/v1',
        MONGODB_URI: 'mongodb://localhost:27017/prod',
        FRONTEND_URL: 'https://app.example.com',
        JWT_ACCESS_SECRET: 'prod-access-secret-32-characters-long',
        JWT_REFRESH_SECRET: 'prod-refresh-secret-32-characters-long',
        OTP_HASH_SECRET: 'prod-otp-hash-secret-32-chars-long!!',
        OTP_PROVIDER: 'mock',
      }),
    ).toThrow('Security error: OTP_PROVIDER=mock is strictly forbidden when NODE_ENV=production.');
  });
});
