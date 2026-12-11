import { INestApplication, ValidationPipe } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { Test, TestingModule } from '@nestjs/testing';
import * as cookieParser from 'cookie-parser';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { Model } from 'mongoose';
import * as request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '@/app.module';
import { HttpExceptionFilter } from '@/common/filters/http-exception.filter';
import { ResponseInterceptor } from '@/common/interceptors/response.interceptor';
import { hashPassword } from '@/common/utils/password.util';
import { validateEnv } from '@/config/env.validation';
import { OTP_PROVIDER } from '@/modules/auth/providers/otp-provider.interface';
import { UserRole } from '@/modules/users/enums/user-role.enum';
import { UserStatus } from '@/modules/users/enums/user-status.enum';
import { User, UserDocument } from '@/modules/users/schemas/user.schema';

interface ApiEnvelope<T> {
  success: boolean;
  message: string;
  data: T;
}

function extractRefreshCookie(setCookieHeader: string | string[] | undefined): string {
  const cookies = Array.isArray(setCookieHeader) ? setCookieHeader : [setCookieHeader ?? ''];
  const target = cookies.find((c) => c.startsWith('sr_refresh_token='));
  if (!target) return '';
  return target.split(';')[0] ?? '';
}

describe('Authentication & Users E2E (Isolated MongoMemoryServer)', () => {
  let mongod: MongoMemoryServer;
  let app: INestApplication<App>;
  let userModel: Model<UserDocument>;
  const capturedOtps = new Map<string, string>();

  const ADMIN_PHONE = '+919000000001';
  const ADMIN_PASS = 'AdminSeedPass@2026';

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    process.env.MONGODB_URI = mongod.getUri();

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(OTP_PROVIDER)
      .useValue({
        sendOtp: (phoneNumber: string, otp: string) => {
          capturedOtps.set(phoneNumber, otp);
          return Promise.resolve();
        },
      })
      .compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.use(cookieParser());
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        transformOptions: { enableImplicitConversion: true },
      }),
    );
    app.useGlobalFilters(new HttpExceptionFilter());
    app.useGlobalInterceptors(new ResponseInterceptor());
    await app.init();

    userModel = app.get<Model<UserDocument>>(getModelToken(User.name));
    await userModel.syncIndexes();

    await userModel.create({
      name: 'Seeded Admin',
      phoneNumber: ADMIN_PHONE,
      passwordHash: await hashPassword(ADMIN_PASS, 10),
      role: UserRole.ADMIN,
      status: UserStatus.ACTIVE,
    });
  });

  afterAll(async () => {
    if (app) await app.close();
    if (mongod) await mongod.stop();
  });

  it('keeps /api/v1/health public', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/health').expect(200);
    expect((res.body as ApiEnvelope<{ status: string }>).data.status).toBe('ok');
  });

  it('rejects unauthenticated access to protected routes with 401', async () => {
    await request(app.getHttpServer()).get('/api/v1/auth/me').expect(401);
    await request(app.getHttpServer()).get('/api/v1/users').expect(401);
  });

  it('completes full Admin login, User provisioning, Member OTP (with concurrency), Refresh rotation, Logout & Deactivation', async () => {
    // 1. Admin Login
    const adminLoginRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ phoneNumber: '9000000001', password: ADMIN_PASS })
      .expect(200);

    const adminBody = adminLoginRes.body as ApiEnvelope<{
      accessToken: string;
      user: { id: string; role: string };
    }>;
    const adminToken = adminBody.data.accessToken;
    const adminCookie = extractRefreshCookie(adminLoginRes.headers['set-cookie']);
    expect(adminBody.data.user.role).toBe(UserRole.ADMIN);
    expect(adminCookie).toContain('sr_refresh_token=');

    // 2. Reject invalid / non-whitelisted DTO payloads (mass assignment attempt)
    await request(app.getHttpServer())
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Bad Role Injection',
        phoneNumber: '9000000199',
        role: 'ADMIN',
      })
      .expect(400);

    // 3. Create Member account
    const createMemberRes = await request(app.getHttpServer())
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Aravindhan Murugan',
        phoneNumber: '9000000101',
        email: 'member@example.invalid',
      })
      .expect(201);

    const createdMember = (
      createMemberRes.body as ApiEnvelope<{ id: string; phoneNumber: string; role: string }>
    ).data;
    expect(createdMember.phoneNumber).toBe('+919000000101');
    expect(createdMember.role).toBe(UserRole.MEMBER);

    // 4. Duplicate phone number -> 409 Conflict
    await request(app.getHttpServer())
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Duplicate Phone',
        phoneNumber: '+919000000101',
      })
      .expect(409);

    // 5. Member requests OTP
    const otpReqRes = await request(app.getHttpServer())
      .post('/api/v1/auth/request-otp')
      .send({ phoneNumber: '9000000101' })
      .expect(200);
    expect((otpReqRes.body as ApiEnvelope<{ expiresIn: number }>).data.expiresIn).toBe(300);
    const issuedOtp = capturedOtps.get('+919000000101');
    expect(issuedOtp).toMatch(/^\d{6}$/);

    // 6. Concurrent OTP verification -> exactly ONE succeeds, the other gets 401
    const [otpVerifyA, otpVerifyB] = await Promise.all([
      request(app.getHttpServer())
        .post('/api/v1/auth/verify-otp')
        .send({ phoneNumber: '+919000000101', otp: issuedOtp }),
      request(app.getHttpServer())
        .post('/api/v1/auth/verify-otp')
        .send({ phoneNumber: '+919000000101', otp: issuedOtp }),
    ]);

    const otpStatuses = [otpVerifyA.status, otpVerifyB.status].sort();
    expect(otpStatuses).toEqual([200, 401]);

    const winningOtpRes = otpVerifyA.status === 200 ? otpVerifyA : otpVerifyB;
    const memberToken = (winningOtpRes.body as ApiEnvelope<{ accessToken: string }>).data
      .accessToken;
    const memberCookie1 = extractRefreshCookie(winningOtpRes.headers['set-cookie']);
    expect(memberCookie1).toContain('sr_refresh_token=');

    // 7. Member accesses /auth/me -> 200, accesses /users -> 403 Forbidden
    const meRes = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(200);
    expect((meRes.body as ApiEnvelope<{ phoneNumber: string }>).data.phoneNumber).toBe(
      '+919000000101',
    );

    await request(app.getHttpServer())
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(403);

    // 8. Refresh token rotation -> new cookie works, concurrent refresh only allows ONE winner
    const [refA, refB] = await Promise.all([
      request(app.getHttpServer()).post('/api/v1/auth/refresh').set('Cookie', memberCookie1),
      request(app.getHttpServer()).post('/api/v1/auth/refresh').set('Cookie', memberCookie1),
    ]);
    const refStatuses = [refA.status, refB.status].sort();
    expect(refStatuses).toEqual([200, 401]);

    // 9. Account deactivation revokes active sessions
    await request(app.getHttpServer())
      .patch(`/api/v1/users/${createdMember.id}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: UserStatus.INACTIVE })
      .expect(200);

    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(401);

    // 10. Admin Logout revokes admin session
    await request(app.getHttpServer())
      .post('/api/v1/auth/logout')
      .set('Cookie', adminCookie)
      .expect(200);

    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(401);

    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', adminCookie)
      .expect(401);
  });

  it('supports password change, revokes active sessions, and enforces login rate limits', async () => {
    const newPass = 'AdminUpdatedPass@2026';

    // Login first
    const loginRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ phoneNumber: ADMIN_PHONE, password: ADMIN_PASS })
      .expect(200);

    const token = (loginRes.body as ApiEnvelope<{ accessToken: string }>).data.accessToken;

    // Change password -> revokes session
    await request(app.getHttpServer())
      .post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${token}`)
      .send({ currentPassword: ADMIN_PASS, newPassword: newPass })
      .expect(200);

    // Old token rejected immediately
    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${token}`)
      .expect(401);

    // Rate limit test after 5 failed password attempts
    for (let i = 0; i < 5; i++) {
      await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ phoneNumber: ADMIN_PHONE, password: 'WrongPassword@123' })
        .expect(401);
    }

    await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ phoneNumber: ADMIN_PHONE, password: newPass })
      .expect(429);
  });

  it('blocks mock OTP configuration in production startup validation', () => {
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
    ).toThrow('OTP_PROVIDER=mock is strictly forbidden when NODE_ENV=production');
  });
});
