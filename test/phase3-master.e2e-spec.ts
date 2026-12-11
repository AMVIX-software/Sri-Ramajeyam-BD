import { INestApplication, ValidationPipe } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { Test, TestingModule } from '@nestjs/testing';
import * as cookieParser from 'cookie-parser';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { Model } from 'mongoose';
import * as request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '@/app.module';
import { HttpExceptionFilter } from '@/common/filters/http-exception.filter';
import { ResponseInterceptor } from '@/common/interceptors/response.interceptor';
import { hashPassword } from '@/common/utils/password.util';
import { OTP_PROVIDER } from '@/modules/auth/providers/otp-provider.interface';
import { Enrollment, EnrollmentDocument } from '@/modules/enrollments/schemas/enrollment.schema';
import { GroupType } from '@/modules/groups/enums/group-type.enum';
import { Group, GroupDocument } from '@/modules/groups/schemas/group.schema';
import { Member, MemberDocument } from '@/modules/members/schemas/member.schema';
import { UserRole } from '@/modules/users/enums/user-role.enum';
import { UserStatus } from '@/modules/users/enums/user-status.enum';
import { User, UserDocument } from '@/modules/users/schemas/user.schema';

jest.setTimeout(60000);

interface ApiEnvelope<T> {
  success: boolean;
  message: string;
  data: T;
  meta?: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

describe('Phase 3 — Unlimited Enrollments, Late Joining & Chit Engine E2E (MongoMemoryReplSet)', () => {
  let replSet: MongoMemoryReplSet;
  let app: INestApplication<App>;
  let userModel: Model<UserDocument>;
  let memberModel: Model<MemberDocument>;
  let groupModel: Model<GroupDocument>;
  let enrollmentModel: Model<EnrollmentDocument>;
  const capturedOtps = new Map<string, string>();

  const ADMIN_PHONE = '+919000000001';
  const ADMIN_PASS = 'AdminSeedPass@2026';

  beforeAll(async () => {
    replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    process.env.MONGODB_URI = replSet.getUri();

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
    memberModel = app.get<Model<MemberDocument>>(getModelToken(Member.name));
    groupModel = app.get<Model<GroupDocument>>(getModelToken(Group.name));
    enrollmentModel = app.get<Model<EnrollmentDocument>>(getModelToken(Enrollment.name));

    await Promise.all([
      userModel.syncIndexes(),
      memberModel.syncIndexes(),
      groupModel.syncIndexes(),
      enrollmentModel.syncIndexes(),
    ]);

    await userModel.create({
      name: 'Seeded Admin',
      phoneNumber: ADMIN_PHONE,
      role: UserRole.ADMIN,
      status: UserStatus.ACTIVE,
      passwordHash: await hashPassword(ADMIN_PASS, 10),
    });
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
    if (replSet) {
      await replSet.stop();
    }
  });

  it('supports unlimited >25 enrollments, active late enrollment, multi-chit concurrency, immutability & ownership', async () => {
    // 1. Admin login
    const adminLoginRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ phoneNumber: ADMIN_PHONE, password: ADMIN_PASS })
      .expect(200);
    const adminToken = (adminLoginRes.body as ApiEnvelope<{ accessToken: string }>).data
      .accessToken;

    // 2. Schedule preview check (₹300 & ₹350 interest)
    const preview300 = await request(app.getHttpServer())
      .post('/api/v1/groups/preview-schedule')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        initialPayoutPaise: 5000000,
        baseContributionPaise: 210000,
        monthlyInterestPaise: 30000,
        durationMonths: 25,
        startMonth: '2026-12',
        dueDay: 5,
      })
      .expect(201);
    const p300 = preview300.body as ApiEnvelope<{
      finalMonthPayoutPaise: number;
      postPayoutContributionPaise: number;
      endMonth: string;
    }>;
    expect(p300.data.finalMonthPayoutPaise).toBe(5720000);
    expect(p300.data.postPayoutContributionPaise).toBe(240000);
    expect(p300.data.endMonth).toBe('2028-12');

    // 3. Create Member 1 (Kumar) & Member 2 (Priya)
    const m1Res = await request(app.getHttpServer())
      .post('/api/v1/members')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Kumar', phoneNumber: '9876543210', enableLogin: true })
      .expect(201);
    const member1 = (m1Res.body as ApiEnvelope<{ id: string; memberCode: string }>).data;

    const m2Res = await request(app.getHttpServer())
      .post('/api/v1/members')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Priya', phoneNumber: '9876543211', enableLogin: true })
      .expect(201);
    const member2 = (m2Res.body as ApiEnvelope<{ id: string }>).data;

    // 4. Reject obsolete maxSlots field via forbidNonWhitelisted
    await request(app.getHttpServer())
      .post('/api/v1/groups')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Legacy Field Group',
        type: GroupType.FIXED_CHIT,
        initialPayoutPaise: 5000000,
        baseContributionPaise: 210000,
        monthlyInterestPaise: 30000,
        durationMonths: 25,
        maxSlots: 25,
        startMonth: '2026-12',
        dueDay: 5,
      })
      .expect(400);

    // Create 25-month FIXED_CHIT Group A and AMAVASAI_SAVINGS Group B
    const groupARes = await request(app.getHttpServer())
      .post('/api/v1/groups')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Sri Ramajeyam Chit A',
        type: GroupType.FIXED_CHIT,
        initialPayoutPaise: 5000000,
        baseContributionPaise: 210000,
        monthlyInterestPaise: 30000,
        durationMonths: 25,
        startMonth: '2026-12',
        dueDay: 5,
      })
      .expect(201);
    const groupAId = (groupARes.body as ApiEnvelope<{ id: string }>).data.id;

    await request(app.getHttpServer())
      .post('/api/v1/groups')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Amavasai Savings Scheme',
        type: GroupType.AMAVASAI_SAVINGS,
        durationMonths: 25,
        startMonth: '2026-12',
        dueDay: 5,
      })
      .expect(201);

    // 5. Provisionally reject empty group activation (0 enrollments)
    await request(app.getHttpServer())
      .post(`/api/v1/groups/${groupAId}/activate`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(400);

    // Enroll 1st initial chit in DRAFT, then activate Group A cleanly
    await request(app.getHttpServer())
      .post('/api/v1/enrollments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        memberId: member2.id,
        groupId: groupAId,
        joiningMonthNumber: 1,
      })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/groups/${groupAId}/activate`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(201);

    // Immutable financial config check after activation
    await request(app.getHttpServer())
      .patch(`/api/v1/groups/${groupAId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ durationMonths: 30 })
      .expect(400);

    // 6. Preview late enrollment in Month 5 for 3 chits (₹10,500 * 3 = ₹31,500)
    const latePreviewRes = await request(app.getHttpServer())
      .post('/api/v1/enrollments/preview-late-joining')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ groupId: groupAId, joiningMonthNumber: 5, chitCount: 3 })
      .expect(201);
    const latePreview = (
      latePreviewRes.body as ApiEnvelope<{
        previousMonthDuesPaise: number;
        currentMonthDuePaise: number;
        totalJoiningMonthPayablePaise: number;
        totalPayableAllChitsPaise: number;
      }>
    ).data;
    expect(latePreview.previousMonthDuesPaise).toBe(840000);
    expect(latePreview.currentMonthDuePaise).toBe(210000);
    expect(latePreview.totalJoiningMonthPayablePaise).toBe(1050000);
    expect(latePreview.totalPayableAllChitsPaise).toBe(3150000);

    // 7. Create 26 MORE sequential enrollments in the 25-month ACTIVE group (total = 27 > 25 durationMonths!)
    // Enroll Kumar 3 times in Month 5 + 23 additional chits for Priya
    const kumarEnrollIds: string[] = [];
    for (let i = 2; i <= 27; i += 1) {
      const targetMemberId = i <= 4 ? member1.id : member2.id;
      const res = await request(app.getHttpServer())
        .post('/api/v1/enrollments')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          memberId: targetMemberId,
          groupId: groupAId,
          joiningMonthNumber: i <= 4 ? 5 : 1,
        })
        .expect(201);
      const data = (
        res.body as ApiEnvelope<{
          id: string;
          enrollmentNumber: number;
          confirmedPayoutMonth: number | null;
        }>
      ).data;
      expect(data.enrollmentNumber).toBe(i);
      expect(data.confirmedPayoutMonth).toBeNull();
      if (i <= 4) {
        kumarEnrollIds.push(data.id);
      }
    }

    // Verify Group summary shows distinctMemberCount = 2, totalEnrollments = 27 (> durationMonths 25!)
    const groupSummaryRes = await request(app.getHttpServer())
      .get(`/api/v1/groups/${groupAId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const groupSummary = (
      groupSummaryRes.body as ApiEnvelope<{
        durationMonths: number;
        distinctMemberCount: number;
        totalEnrollments: number;
      }>
    ).data;
    expect(groupSummary.durationMonths).toBe(25);
    expect(groupSummary.distinctMemberCount).toBe(2);
    expect(groupSummary.totalEnrollments).toBe(27);

    // Verify only 1 Member & 1 User document for Kumar despite 3 chits
    expect(await memberModel.countDocuments({ phoneNumber: '+919876543210' })).toBe(1);
    expect(await userModel.countDocuments({ phoneNumber: '+919876543210' })).toBe(1);

    // Verify enrollment after group term ends (month 26) is rejected
    await request(app.getHttpServer())
      .post('/api/v1/enrollments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ memberId: member1.id, groupId: groupAId, joiningMonthNumber: 26 })
      .expect(400);

    // 8. Concurrent enrollment requests receive distinct atomic enrollmentNumbers without collision
    const [conc1, conc2] = await Promise.all([
      request(app.getHttpServer())
        .post('/api/v1/enrollments')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ memberId: member1.id, groupId: groupAId, joiningMonthNumber: 5 }),
      request(app.getHttpServer())
        .post('/api/v1/enrollments')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ memberId: member2.id, groupId: groupAId, joiningMonthNumber: 5 }),
    ]);
    expect(conc1.status).toBe(201);
    expect(conc2.status).toBe(201);
    const num1 = (conc1.body as ApiEnvelope<{ enrollmentNumber: number }>).data.enrollmentNumber;
    const num2 = (conc2.body as ApiEnvelope<{ enrollmentNumber: number }>).data.enrollmentNumber;
    expect(new Set([num1, num2])).toEqual(new Set([28, 29]));

    // 9. Member 1 OTP login & strict cross-member ownership enforcement
    await request(app.getHttpServer())
      .post('/api/v1/auth/request-otp')
      .send({ phoneNumber: '+919876543210' })
      .expect(200);
    const otp1 = capturedOtps.get('+919876543210');
    const m1Login = await request(app.getHttpServer())
      .post('/api/v1/auth/verify-otp')
      .send({ phoneNumber: '+919876543210', otp: otp1 })
      .expect(200);
    const m1Token = (m1Login.body as ApiEnvelope<{ accessToken: string }>).data.accessToken;

    const m1Enrollments = await request(app.getHttpServer())
      .get('/api/v1/enrollments/me')
      .set('Authorization', `Bearer ${m1Token}`)
      .expect(200);
    expect((m1Enrollments.body as ApiEnvelope<unknown[]>).data).toHaveLength(4); // 3 earlier + 1 concurrent

    // Member 2 cannot inspect Kumar's enrollment
    await request(app.getHttpServer())
      .post('/api/v1/auth/request-otp')
      .send({ phoneNumber: '+919876543211' })
      .expect(200);
    const otp2 = capturedOtps.get('+919876543211');
    const m2Login = await request(app.getHttpServer())
      .post('/api/v1/auth/verify-otp')
      .send({ phoneNumber: '+919876543211', otp: otp2 })
      .expect(200);
    const m2Token = (m2Login.body as ApiEnvelope<{ accessToken: string }>).data.accessToken;

    await request(app.getHttpServer())
      .get(`/api/v1/enrollments/${kumarEnrollIds[0]}`)
      .set('Authorization', `Bearer ${m2Token}`)
      .expect(403);

    // 10. Disabling Kumar login revokes active sessions immediately
    await request(app.getHttpServer())
      .post(`/api/v1/members/${member1.id}/disable-login`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(201);
    await request(app.getHttpServer())
      .get('/api/v1/enrollments/me')
      .set('Authorization', `Bearer ${m1Token}`)
      .expect(401);
  });
});
