import { INestApplication, ValidationPipe } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { Test, TestingModule } from '@nestjs/testing';
import * as cookieParser from 'cookie-parser';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { Model, Types } from 'mongoose';
import { io as createSocketClient, Socket as ClientSocket } from 'socket.io-client';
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
import { MemberStatus } from '@/modules/members/enums/member-status.enum';
import {
  buildMemberSearchMetadata,
  Member,
  MemberDocument,
} from '@/modules/members/schemas/member.schema';
import {
  MonthlyObligation,
  MonthlyObligationDocument,
} from '@/modules/obligations/schemas/monthly-obligation.schema';
import { Payment, PaymentDocument } from '@/modules/payments/schemas/payment.schema';
import { AuthenticatedSocketIoAdapter } from '@/modules/realtime/socket-io.adapter';
import { UserRole } from '@/modules/users/enums/user-role.enum';
import { UserStatus } from '@/modules/users/enums/user-status.enum';
import { User, UserDocument } from '@/modules/users/schemas/user.schema';

jest.setTimeout(120000);

interface ApiEnvelope<T> {
  success: boolean;
  message: string;
  data: T;
}

function connectRealtime(
  baseUrl: string,
  options: { token?: string; queryToken?: string } = {},
): ClientSocket {
  return createSocketClient(`${baseUrl}/realtime`, {
    path: '/socket.io',
    transports: ['websocket'],
    reconnection: false,
    forceNew: true,
    ...(options.token ? { auth: { token: options.token } } : {}),
    ...(options.queryToken ? { query: { token: options.queryToken } } : {}),
  });
}

function waitForEvent<T = unknown>(
  socket: ClientSocket,
  event: string,
  timeoutMs = 5000,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, onEvent);
      reject(new Error(`Timed out waiting for socket event "${event}"`));
    }, timeoutMs);
    const onEvent = (payload: T): void => {
      clearTimeout(timer);
      socket.off(event, onEvent);
      resolve(payload);
    };
    socket.on(event, onEvent);
  });
}

function waitForDisconnect(socket: ClientSocket, timeoutMs = 5000): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!socket.connected) {
      resolve('already-disconnected');
      return;
    }
    const timer = setTimeout(() => {
      reject(new Error('Timed out waiting for socket disconnect'));
    }, timeoutMs);
    socket.once('disconnect', (reason) => {
      clearTimeout(timer);
      resolve(reason);
    });
  });
}

describe('Bulk Enrollment, Member Search, Dashboard Overview & Socket.IO E2E (MongoMemoryReplSet)', () => {
  let replSet: MongoMemoryReplSet;
  let app: INestApplication<App>;
  let baseUrl: string;

  let userModel: Model<UserDocument>;
  let memberModel: Model<MemberDocument>;
  let groupModel: Model<GroupDocument>;
  let enrollmentModel: Model<EnrollmentDocument>;
  let obligationModel: Model<MonthlyObligationDocument>;
  let paymentModel: Model<PaymentDocument>;

  const capturedOtps = new Map<string, string>();
  const ADMIN_PHONE = '+919000000001';
  const ADMIN_PASS = 'AdminSeedPass@2026';

  let adminToken = '';
  let mangalMemberId = '';
  let mangalToken = '';
  let mangalCookies: string[] = [];
  let prabhuMemberId = '';
  let prabhuToken = '';
  let karanMemberId = '';
  let inactiveMemberId = '';
  let activeGroupId = '';
  let draftGroupId = '';

  beforeAll(async () => {
    replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    process.env.MONGODB_URI = replSet.getUri();
    process.env.SOCKET_IO_ENABLED = 'true';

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
    app.useWebSocketAdapter(new AuthenticatedSocketIoAdapter(app));

    await app.listen(0);
    const httpServer = app.getHttpServer() as unknown as {
      address: () => { port: number } | string | null;
    };
    const addr = httpServer.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;
    baseUrl = `http://127.0.0.1:${port}`;

    userModel = app.get<Model<UserDocument>>(getModelToken(User.name));
    memberModel = app.get<Model<MemberDocument>>(getModelToken(Member.name));
    groupModel = app.get<Model<GroupDocument>>(getModelToken(Group.name));
    enrollmentModel = app.get<Model<EnrollmentDocument>>(getModelToken(Enrollment.name));
    obligationModel = app.get<Model<MonthlyObligationDocument>>(
      getModelToken(MonthlyObligation.name),
    );
    paymentModel = app.get<Model<PaymentDocument>>(getModelToken(Payment.name));

    await Promise.all([
      userModel.syncIndexes(),
      memberModel.syncIndexes(),
      groupModel.syncIndexes(),
      enrollmentModel.syncIndexes(),
      obligationModel.syncIndexes(),
      paymentModel.syncIndexes(),
    ]);

    const adminHash = await hashPassword(ADMIN_PASS, 10);
    await userModel.create({
      name: 'System Admin',
      phoneNumber: ADMIN_PHONE,
      passwordHash: adminHash,
      role: UserRole.ADMIN,
      status: UserStatus.ACTIVE,
    });

    const adminLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ phoneNumber: ADMIN_PHONE, password: ADMIN_PASS })
      .expect(200);
    adminToken = (adminLogin.body as ApiEnvelope<{ accessToken: string }>).data.accessToken;

    // Create 4 core test members + login for Mangal and Prabhu
    const createMember = async (
      name: string,
      phone: string,
      enableLogin = false,
      password?: string,
    ): Promise<string> => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/members')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ name, phoneNumber: phone, enableLogin, password })
        .expect(201);
      return (res.body as ApiEnvelope<{ id: string }>).data.id;
    };

    mangalMemberId = await createMember('Mangal Kumar', '+919888800001', true, 'MemberPass@2026');
    prabhuMemberId = await createMember('Prabhu Nathan', '+919888800002', true, 'MemberPass@2026');
    karanMemberId = await createMember('Karan Raj', '+919888800003', false);
    inactiveMemberId = await createMember('Inactive Devi', '+919888800004', false);

    await request(app.getHttpServer())
      .patch(`/api/v1/members/${inactiveMemberId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: MemberStatus.INACTIVE })
      .expect(200);

    const mangalLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ phoneNumber: '+919888800001', password: 'MemberPass@2026' })
      .expect(200);
    mangalToken = (mangalLogin.body as ApiEnvelope<{ accessToken: string }>).data.accessToken;
    mangalCookies = mangalLogin.headers['set-cookie'] as unknown as string[];

    const prabhuLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ phoneNumber: '+919888800002', password: 'MemberPass@2026' })
      .expect(200);
    prabhuToken = (prabhuLogin.body as ApiEnvelope<{ accessToken: string }>).data.accessToken;

    // Seed 2,000 synthetic members directly in MongoDB to benchmark indexed search & cursor pagination
    const syntheticDocs = [];
    for (let i = 1; i <= 2000; i += 1) {
      const memberCode = `MEM-SYN-${String(i).padStart(4, '0')}`;
      const name = `Synthetic Member ${String(i).padStart(4, '0')}`;
      const phoneNumber = `+9197000${String(10000 + i).slice(0, 5)}`;
      const meta = buildMemberSearchMetadata({ name, memberCode, phoneNumber });
      syntheticDocs.push({
        memberCode,
        name,
        phoneNumber,
        status: MemberStatus.ACTIVE,
        joinedAt: new Date('2026-01-01T00:00:00Z'),
        nameLower: meta.nameLower,
        searchPrefixes: meta.searchPrefixes,
      });
    }
    await memberModel.insertMany(syntheticDocs);

    // Create DRAFT and ACTIVE Fixed Chit groups (₹2,100 base, ₹300 increment, 25 months)
    const draftRes = await request(app.getHttpServer())
      .post('/api/v1/groups')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Draft Bulk Test Group',
        type: GroupType.FIXED_CHIT,
        initialPayoutPaise: 5000000,
        baseContributionPaise: 210000,
        monthlyInterestPaise: 30000,
        durationMonths: 25,
        startMonth: '2026-10',
        dueDay: 5,
      })
      .expect(201);
    draftGroupId = (draftRes.body as ApiEnvelope<{ id: string }>).data.id;

    const activeGroupRes = await request(app.getHttpServer())
      .post('/api/v1/groups')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Active ₹2,100 Chit',
        type: GroupType.FIXED_CHIT,
        initialPayoutPaise: 5000000,
        baseContributionPaise: 210000,
        monthlyInterestPaise: 30000,
        durationMonths: 25,
        startMonth: '2026-10',
        dueDay: 5,
      })
      .expect(201);
    activeGroupId = (activeGroupRes.body as ApiEnvelope<{ id: string }>).data.id;

    // Seed 1 initial enrollment so activeGroup can be activated
    await request(app.getHttpServer())
      .post('/api/v1/enrollments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ memberId: karanMemberId, groupId: activeGroupId, joiningMonthNumber: 1 })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/groups/${activeGroupId}/activate`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({})
      .expect(201);
  });

  afterAll(async () => {
    await app?.close();
    await replSet?.stop();
  });

  describe('Member Search & Cursor Pagination (2,000+ synthetic members)', () => {
    it('searches by name, memberCode, phoneNumber, handles empty results, and paginates with cursor without duplicates', async () => {
      // Name search
      const byName = await request(app.getHttpServer())
        .get(`/api/v1/members/search?q=Mangal&groupId=${activeGroupId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);
      const nameItems = (
        byName.body as ApiEnvelope<{ items: Array<{ id: string; memberCode: string }> }>
      ).data.items;
      expect(nameItems.some((m) => m.id === mangalMemberId)).toBe(true);

      // Member code search
      const byCode = await request(app.getHttpServer())
        .get('/api/v1/members/search?q=MEM-SYN-0500')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);
      expect(
        (byCode.body as ApiEnvelope<{ items: Array<{ memberCode: string }> }>).data.items[0]
          ?.memberCode,
      ).toBe('MEM-SYN-0500');

      // Phone search
      const byPhone = await request(app.getHttpServer())
        .get('/api/v1/members/search?q=9888800002')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);
      expect(
        (byPhone.body as ApiEnvelope<{ items: Array<{ id: string }> }>).data.items[0]?.id,
      ).toBe(prabhuMemberId);

      // Empty search results
      const emptyRes = await request(app.getHttpServer())
        .get('/api/v1/members/search?q=NoSuchMemberXYZ999')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);
      expect(
        (emptyRes.body as ApiEnvelope<{ items: unknown[]; hasMore: boolean }>).data.items,
      ).toHaveLength(0);
      expect((emptyRes.body as ApiEnvelope<{ hasMore: boolean }>).data.hasMore).toBe(false);

      // Cursor pagination across 2 pages on 2,000+ members & benchmark latency
      const t0 = performance.now();
      const page1 = await request(app.getHttpServer())
        .get(`/api/v1/members/search?q=Synthetic&limit=20&groupId=${activeGroupId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);
      const searchElapsedMs = performance.now() - t0;
      expect(searchElapsedMs).toBeLessThan(1000);

      const p1Data = (
        page1.body as ApiEnvelope<{
          items: Array<{ id: string }>;
          nextCursor: string | null;
          hasMore: boolean;
        }>
      ).data;
      expect(p1Data.items).toHaveLength(20);
      expect(p1Data.hasMore).toBe(true);
      expect(p1Data.nextCursor).toBeTruthy();

      const page2 = await request(app.getHttpServer())
        .get(
          `/api/v1/members/search?q=Synthetic&limit=20&cursor=${encodeURIComponent(p1Data.nextCursor!)}&groupId=${activeGroupId}`,
        )
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);
      const p2Data = (page2.body as ApiEnvelope<{ items: Array<{ id: string }> }>).data;
      expect(p2Data.items).toHaveLength(20);

      const ids1 = new Set(p1Data.items.map((i) => i.id));
      for (const item of p2Data.items) {
        expect(ids1.has(item.id)).toBe(false);
      }
    });
  });

  describe('Bulk Member Enrollment & Financial Integrity', () => {
    it('blocks unauthorized member login from calling bulk enrollment', async () => {
      await request(app.getHttpServer())
        .post(`/api/v1/groups/${activeGroupId}/enrollments/bulk`)
        .set('Authorization', `Bearer ${mangalToken}`)
        .set('Idempotency-Key', 'bulk-unauth-001')
        .send({ members: [{ memberId: mangalMemberId, chitCount: 1, joiningMonthNumber: 1 }] })
        .expect(403);
    });

    it('rejects invalid counts, duplicate members, inactive members, and rolls back atomically', async () => {
      // Zero count
      await request(app.getHttpServer())
        .post(`/api/v1/groups/${draftGroupId}/enrollments/bulk`)
        .set('Authorization', `Bearer ${adminToken}`)
        .set('Idempotency-Key', 'bulk-zero-001')
        .send({ members: [{ memberId: mangalMemberId, chitCount: 0, joiningMonthNumber: 1 }] })
        .expect(400);

      // Negative count
      await request(app.getHttpServer())
        .post(`/api/v1/groups/${draftGroupId}/enrollments/bulk`)
        .set('Authorization', `Bearer ${adminToken}`)
        .set('Idempotency-Key', 'bulk-neg-001')
        .send({ members: [{ memberId: mangalMemberId, chitCount: -1, joiningMonthNumber: 1 }] })
        .expect(400);

      // Excessive per-member count (> 10)
      await request(app.getHttpServer())
        .post(`/api/v1/groups/${draftGroupId}/enrollments/bulk`)
        .set('Authorization', `Bearer ${adminToken}`)
        .set('Idempotency-Key', 'bulk-excess-001')
        .send({ members: [{ memberId: mangalMemberId, chitCount: 11, joiningMonthNumber: 1 }] })
        .expect(400);

      // Duplicate member rows
      await request(app.getHttpServer())
        .post(`/api/v1/groups/${draftGroupId}/enrollments/bulk`)
        .set('Authorization', `Bearer ${adminToken}`)
        .set('Idempotency-Key', 'bulk-dup-001')
        .send({
          members: [
            { memberId: mangalMemberId, chitCount: 1, joiningMonthNumber: 1 },
            { memberId: mangalMemberId, chitCount: 2, joiningMonthNumber: 1 },
          ],
        })
        .expect(400);

      // Atomic rollback: 1 valid + 1 inactive member in batch -> 0 enrollments created
      const beforeCount = await enrollmentModel.countDocuments({ groupId: draftGroupId });
      await request(app.getHttpServer())
        .post(`/api/v1/groups/${draftGroupId}/enrollments/bulk`)
        .set('Authorization', `Bearer ${adminToken}`)
        .set('Idempotency-Key', 'bulk-rollback-001')
        .send({
          members: [
            { memberId: mangalMemberId, chitCount: 3, joiningMonthNumber: 1 },
            { memberId: inactiveMemberId, chitCount: 1, joiningMonthNumber: 1 },
          ],
        })
        .expect(400);
      const afterCount = await enrollmentModel.countDocuments({ groupId: draftGroupId });
      expect(afterCount).toBe(beforeCount);
    });

    it('creates 6 independent enrollments for 3 members with different chit counts and joining months, supports idempotent retry & rejects conflict', async () => {
      const payload = {
        members: [
          { memberId: mangalMemberId, chitCount: 2, joiningMonthNumber: 1 },
          { memberId: prabhuMemberId, chitCount: 1, joiningMonthNumber: 1 },
          { memberId: karanMemberId, chitCount: 3, joiningMonthNumber: 3 },
        ],
      };

      const res1 = await request(app.getHttpServer())
        .post(`/api/v1/groups/${activeGroupId}/enrollments/bulk`)
        .set('Authorization', `Bearer ${adminToken}`)
        .set('Idempotency-Key', 'bulk-active-batch-001')
        .send(payload)
        .expect(201);

      const body1 = (
        res1.body as ApiEnvelope<{
          enrollmentsCreated: number;
          membersProcessed: number;
          obligationsCreated: number;
          createdEnrollments: Array<{
            enrollmentCode: string;
            enrollmentId: string;
            memberId: string;
          }>;
        }>
      ).data;

      expect(body1.membersProcessed).toBe(3);
      expect(body1.enrollmentsCreated).toBe(6);
      // 2*1 + 1*1 + 3*3 = 12 obligations
      expect(body1.obligationsCreated).toBe(12);
      expect(new Set(body1.createdEnrollments.map((e) => e.enrollmentCode)).size).toBe(6);

      // Safe retry with same Idempotency-Key and same payload returns identical snapshot
      const resRetry = await request(app.getHttpServer())
        .post(`/api/v1/groups/${activeGroupId}/enrollments/bulk`)
        .set('Authorization', `Bearer ${adminToken}`)
        .set('Idempotency-Key', 'bulk-active-batch-001')
        .send(payload)
        .expect(201);
      expect((resRetry.body as ApiEnvelope<typeof body1>).data.createdEnrollments).toEqual(
        body1.createdEnrollments,
      );

      // Conflicting payload with same Idempotency-Key -> 409 Conflict
      await request(app.getHttpServer())
        .post(`/api/v1/groups/${activeGroupId}/enrollments/bulk`)
        .set('Authorization', `Bearer ${adminToken}`)
        .set('Idempotency-Key', 'bulk-active-batch-001')
        .send({
          members: [{ memberId: mangalMemberId, chitCount: 5, joiningMonthNumber: 1 }],
        })
        .expect(409);

      // Verify Member Portal shows 1 unique group card for Mangal with 2 enrollments & ₹4,200 base
      const memberGroupsRes = await request(app.getHttpServer())
        .get('/api/v1/dashboard/member/enrollments')
        .set('Authorization', `Bearer ${mangalToken}`)
        .expect(200);
      const memberGroupsSummary = (
        memberGroupsRes.body as ApiEnvelope<{
          summary: {
            groups: Array<{
              groupId: string;
              totalEnrollments: number;
              monthlyBaseContributionPaise: number;
              enrollments: Array<{ enrollmentCode: string }>;
            }>;
          };
        }>
      ).data.summary;
      expect(memberGroupsSummary.groups).toHaveLength(1);
      expect(memberGroupsSummary.groups[0]?.groupId).toBe(activeGroupId);
      expect(memberGroupsSummary.groups[0]?.totalEnrollments).toBe(2);
      expect(memberGroupsSummary.groups[0]?.monthlyBaseContributionPaise).toBe(420000);
    });

    it('handles concurrent bulk submissions with unique sequential codes and enrollment numbers', async () => {
      const [r1, r2] = await Promise.all([
        request(app.getHttpServer())
          .post(`/api/v1/groups/${draftGroupId}/enrollments/bulk`)
          .set('Authorization', `Bearer ${adminToken}`)
          .set('Idempotency-Key', 'bulk-concurrent-1')
          .send({ members: [{ memberId: mangalMemberId, chitCount: 5, joiningMonthNumber: 1 }] }),
        request(app.getHttpServer())
          .post(`/api/v1/groups/${draftGroupId}/enrollments/bulk`)
          .set('Authorization', `Bearer ${adminToken}`)
          .set('Idempotency-Key', 'bulk-concurrent-2')
          .send({ members: [{ memberId: prabhuMemberId, chitCount: 4, joiningMonthNumber: 1 }] }),
      ]);

      expect(r1.status).toBe(201);
      expect(r2.status).toBe(201);

      const refs = [
        ...(
          r1.body as ApiEnvelope<{
            createdEnrollments: Array<{ enrollmentCode: string; enrollmentNumber: number }>;
          }>
        ).data.createdEnrollments,
        ...(
          r2.body as ApiEnvelope<{
            createdEnrollments: Array<{ enrollmentCode: string; enrollmentNumber: number }>;
          }>
        ).data.createdEnrollments,
      ];
      expect(refs).toHaveLength(9);
      expect(new Set(refs.map((r) => r.enrollmentCode)).size).toBe(9);
      expect(new Set(refs.map((r) => r.enrollmentNumber)).size).toBe(9);
    });
  });

  describe('Consolidated Dashboard Overview & Authenticated Socket.IO Real-Time Updates', () => {
    it('returns matching Admin and Member overview snapshots in 1 request and blocks unauthorized access', async () => {
      await request(app.getHttpServer())
        .get('/api/v1/dashboard/admin/overview')
        .set('Authorization', `Bearer ${mangalToken}`)
        .expect(403);

      const tAdminOverview0 = performance.now();
      const overviewRes = await request(app.getHttpServer())
        .get('/api/v1/dashboard/admin/overview')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);
      const adminOverviewMs = performance.now() - tAdminOverview0;

      const tAdminLegacy0 = performance.now();
      const [, legacySummaryRes, legacyFinRes] = await Promise.all([
        request(app.getHttpServer())
          .get('/api/v1/groups?limit=100')
          .set('Authorization', `Bearer ${adminToken}`)
          .expect(200),
        request(app.getHttpServer())
          .get('/api/v1/dashboard/admin/summary')
          .set('Authorization', `Bearer ${adminToken}`)
          .expect(200),
        request(app.getHttpServer())
          .get('/api/v1/dashboard/admin/financial-summary')
          .set('Authorization', `Bearer ${adminToken}`)
          .expect(200),
        request(app.getHttpServer())
          .get('/api/v1/dashboard/admin/collection-trends')
          .set('Authorization', `Bearer ${adminToken}`)
          .expect(200),
        request(app.getHttpServer())
          .get('/api/v1/dashboard/admin/cash-flow-trends')
          .set('Authorization', `Bearer ${adminToken}`)
          .expect(200),
        request(app.getHttpServer())
          .get('/api/v1/dashboard/admin/income-expense-trends')
          .set('Authorization', `Bearer ${adminToken}`)
          .expect(200),
        request(app.getHttpServer())
          .get('/api/v1/dashboard/admin/action-items')
          .set('Authorization', `Bearer ${adminToken}`)
          .expect(200),
        request(app.getHttpServer())
          .get('/api/v1/dashboard/admin/recent-transactions?limit=8')
          .set('Authorization', `Bearer ${adminToken}`)
          .expect(200),
      ]);
      const adminLegacy8CallsMs = performance.now() - tAdminLegacy0;

      const overview = (
        overviewRes.body as ApiEnvelope<{
          version: number;
          operationalSummary: { summary: Record<string, unknown> };
          financialSummary: { summary: Record<string, unknown> };
          groupOptions: unknown[];
        }>
      ).data;
      expect(overview.version).toBeGreaterThanOrEqual(1);
      expect(overview.groupOptions.length).toBeGreaterThanOrEqual(2);
      expect(overview.operationalSummary.summary).toEqual(
        (legacySummaryRes.body as ApiEnvelope<{ summary: Record<string, unknown> }>).data.summary,
      );
      expect(overview.financialSummary.summary).toEqual(
        (legacyFinRes.body as ApiEnvelope<{ summary: Record<string, unknown> }>).data.summary,
      );

      const tMemberOverview0 = performance.now();
      const memberOverviewRes = await request(app.getHttpServer())
        .get('/api/v1/dashboard/member/overview')
        .set('Authorization', `Bearer ${mangalToken}`)
        .expect(200);
      const memberOverviewMs = performance.now() - tMemberOverview0;

      const tMemberLegacy0 = performance.now();
      const [memberLegacySummary] = await Promise.all([
        request(app.getHttpServer())
          .get('/api/v1/dashboard/member/summary')
          .set('Authorization', `Bearer ${mangalToken}`)
          .expect(200),
        request(app.getHttpServer())
          .get('/api/v1/dashboard/member/upcoming-payments')
          .set('Authorization', `Bearer ${mangalToken}`)
          .expect(200),
        request(app.getHttpServer())
          .get('/api/v1/dashboard/member/recent-transactions')
          .set('Authorization', `Bearer ${mangalToken}`)
          .expect(200),
      ]);
      const memberLegacy3CallsMs = performance.now() - tMemberLegacy0;

      console.info(
        `[PERF] adminOverview=${adminOverviewMs.toFixed(1)}ms (1 req) vs adminLegacy8=${adminLegacy8CallsMs.toFixed(1)}ms (8 reqs); memberOverview=${memberOverviewMs.toFixed(1)}ms (1 req) vs memberLegacy3=${memberLegacy3CallsMs.toFixed(1)}ms (3 reqs)`,
      );
      const memOverview = (
        memberOverviewRes.body as ApiEnvelope<{
          version: number;
          summary: { summary: Record<string, unknown> };
          upcomingPayments: { data: unknown[] };
        }>
      ).data;
      expect(memOverview.summary.summary).toEqual(
        (memberLegacySummary.body as ApiEnvelope<{ summary: Record<string, unknown> }>).data
          .summary,
      );
      // Never expose admin-wide totals on member overview
      expect(memOverview.summary.summary.totalRegisteredMembers).toBeUndefined();
    });

    it('enforces Socket.IO auth, rejects query tokens, isolates member rooms, emits after commit, and disconnects on logout', async () => {
      // 1. Reject query-string token
      const querySocket = connectRealtime(baseUrl, { queryToken: adminToken });
      await waitForDisconnect(querySocket);
      querySocket.close();

      // 2. Reject missing token
      const anonSocket = connectRealtime(baseUrl, {});
      await waitForDisconnect(anonSocket);
      anonSocket.close();

      // 3. Connect Admin, Mangal, and Prabhu sockets
      const adminSocket = connectRealtime(baseUrl, { token: adminToken });
      const adminReady = await waitForEvent<{ role: string; snapshotVersion: number }>(
        adminSocket,
        'realtime:ready',
      );
      expect(adminReady.role).toBe('ADMIN');

      const mangalSocket = connectRealtime(baseUrl, { token: mangalToken });
      const mangalReady = await waitForEvent<{ role: string; memberId: string }>(
        mangalSocket,
        'realtime:ready',
      );
      expect(mangalReady.role).toBe('MEMBER');
      expect(mangalReady.memberId).toBe(mangalMemberId);

      const prabhuSocket = connectRealtime(baseUrl, { token: prabhuToken });
      await waitForEvent(prabhuSocket, 'realtime:ready');

      // 4. Member cannot subscribe to an unenrolled group
      const unauthGroupSub = await new Promise<{ ok: boolean; error?: string }>((resolve) => {
        prabhuSocket.emit(
          'group:subscribe',
          { groupId: new Types.ObjectId().toString() },
          (ack: { ok: boolean; error?: string }): void => resolve(ack),
        );
      });
      expect(unauthGroupSub.ok).toBe(false);

      // 5. Rolled-back bulk enrollment emits NO event
      let adminGotUnexpectedEvent = false;
      const onUnexpected = (): void => {
        adminGotUnexpectedEvent = true;
      };
      adminSocket.on('dashboard:event', onUnexpected);
      await request(app.getHttpServer())
        .post(`/api/v1/groups/${activeGroupId}/enrollments/bulk`)
        .set('Authorization', `Bearer ${adminToken}`)
        .set('Idempotency-Key', 'bulk-fail-no-event')
        .send({ members: [{ memberId: inactiveMemberId, chitCount: 1, joiningMonthNumber: 1 }] })
        .expect(400);
      await new Promise((r) => setTimeout(r, 200));
      adminSocket.off('dashboard:event', onUnexpected);
      expect(adminGotUnexpectedEvent).toBe(false);

      // 6. Committed collection for Mangal notifies Admin and Mangal, NOT Prabhu
      let prabhuReceivedMangalEvent = false;
      prabhuSocket.on('dashboard:event', () => {
        prabhuReceivedMangalEvent = true;
      });

      const mangalOblsRes = await request(app.getHttpServer())
        .get(`/api/v1/obligations/member/${mangalMemberId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);
      const firstObl = (
        mangalOblsRes.body as ApiEnvelope<Array<{ id: string; totalDuePaise: number }>>
      ).data[0]!;

      const adminEventPromise = waitForEvent<{ type: string; snapshotVersion: number }>(
        adminSocket,
        'dashboard:event',
      );
      const mangalEventPromise = waitForEvent<{ type: string; affectedMemberIds: string[] }>(
        mangalSocket,
        'dashboard:event',
      );

      const payRes = await request(app.getHttpServer())
        .post('/api/v1/payments')
        .set('Authorization', `Bearer ${adminToken}`)
        .set('Idempotency-Key', 'pay-realtime-test-001')
        .send({
          memberId: mangalMemberId,
          groupId: activeGroupId,
          paymentDate: '2026-10-05',
          receivedAmountPaise: firstObl.totalDuePaise,
          paymentMethod: 'CASH',
          allocations: [
            { obligationId: firstObl.id, allocatedAmountPaise: firstObl.totalDuePaise },
          ],
        })
        .expect(201);

      const paymentId = (payRes.body as ApiEnvelope<{ payment: { id: string } }>).data.payment.id;

      const [adminEvt, mangalEvt] = await Promise.all([adminEventPromise, mangalEventPromise]);
      expect(adminEvt.type).toBe('collection.posted');
      expect(adminEvt.snapshotVersion).toBeGreaterThan(adminReady.snapshotVersion);
      expect(mangalEvt.type).toBe('collection.posted');
      expect(mangalEvt.affectedMemberIds).toContain(mangalMemberId);

      // Reversal emits collection.reversed to Admin & Mangal
      const adminRevPromise = waitForEvent<{ type: string; snapshotVersion: number }>(
        adminSocket,
        'dashboard:event',
      );
      const mangalRevPromise = waitForEvent<{ type: string }>(mangalSocket, 'dashboard:event');

      await request(app.getHttpServer())
        .post(`/api/v1/payments/${paymentId}/reverse`)
        .set('Authorization', `Bearer ${adminToken}`)
        .set('Idempotency-Key', 'rev-realtime-test-001')
        .send({ reason: 'E2E reversal test' })
        .expect(201);

      const [adminRevEvt, mangalRevEvt] = await Promise.all([adminRevPromise, mangalRevPromise]);
      expect(adminRevEvt.type).toBe('collection.reversed');
      expect(adminRevEvt.snapshotVersion).toBeGreaterThan(adminEvt.snapshotVersion);
      expect(mangalRevEvt.type).toBe('collection.reversed');

      await new Promise((r) => setTimeout(r, 200));
      expect(prabhuReceivedMangalEvent).toBe(false);

      // 7. Logout disconnects active socket immediately
      const disconnectPromise = waitForDisconnect(mangalSocket);
      await request(app.getHttpServer())
        .post('/api/v1/auth/logout')
        .set('Cookie', mangalCookies)
        .expect(200);
      await disconnectPromise;

      adminSocket.close();
      mangalSocket.close();
      prabhuSocket.close();
    });
  });
});
