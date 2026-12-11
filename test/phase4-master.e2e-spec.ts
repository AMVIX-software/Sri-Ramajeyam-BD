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
import { GroupType } from '@/modules/groups/enums/group-type.enum';
import {
  FinancialLedger,
  FinancialLedgerDocument,
} from '@/modules/ledger/schemas/financial-ledger.schema';
import { ObligationPaymentStatus } from '@/modules/obligations/enums/obligation-payment-status.enum';
import {
  MonthlyObligation,
  MonthlyObligationDocument,
} from '@/modules/obligations/schemas/monthly-obligation.schema';
import { PaymentMethod, PaymentStatus } from '@/modules/payments/enums/payment.enum';
import { Payment, PaymentDocument } from '@/modules/payments/schemas/payment.schema';
import { ReceiptStatus } from '@/modules/receipts/enums/receipt-status.enum';
import { ReceiptsService } from '@/modules/receipts/receipts.service';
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

describe('Phase 4 — Obligations, Collections, Partial Payments & Ledger E2E (MongoMemoryReplSet)', () => {
  let replSet: MongoMemoryReplSet;
  let app: INestApplication<App>;
  let userModel: Model<UserDocument>;
  let obligationModel: Model<MonthlyObligationDocument>;
  let paymentModel: Model<PaymentDocument>;
  let ledgerModel: Model<FinancialLedgerDocument>;
  let receiptsService: ReceiptsService;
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
    obligationModel = app.get<Model<MonthlyObligationDocument>>(
      getModelToken(MonthlyObligation.name),
    );
    paymentModel = app.get<Model<PaymentDocument>>(getModelToken(Payment.name));
    ledgerModel = app.get<Model<FinancialLedgerDocument>>(getModelToken(FinancialLedger.name));
    receiptsService = app.get(ReceiptsService);

    await Promise.all([
      userModel.syncIndexes(),
      obligationModel.syncIndexes(),
      paymentModel.syncIndexes(),
      ledgerModel.syncIndexes(),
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

  it('executes complete partial payments, allocations, ledger, receipts, reversals, concurrency, idempotency & rollback', async () => {
    // 1. Authenticate as ADMIN
    const adminLoginRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ phoneNumber: ADMIN_PHONE, password: ADMIN_PASS })
      .expect(200);
    const adminToken = (adminLoginRes.body as ApiEnvelope<{ accessToken: string }>).data
      .accessToken;

    // 2. Create Member 1 (Kumar) and Member 2 (Priya) with OTP login enabled
    const m1Res = await request(app.getHttpServer())
      .post('/api/v1/members')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Kumar', phoneNumber: '9876543210', enableLogin: true })
      .expect(201);
    const member1 = (m1Res.body as ApiEnvelope<{ id: string }>).data;

    const m2Res = await request(app.getHttpServer())
      .post('/api/v1/members')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Priya', phoneNumber: '9876543211', enableLogin: true })
      .expect(201);
    const member2 = (m2Res.body as ApiEnvelope<{ id: string }>).data;

    // 3. Create Fixed Chit Group & 4. Enroll Priya + Activate Group
    const groupRes = await request(app.getHttpServer())
      .post('/api/v1/groups')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Sri Ramajeyam Chit Phase 4',
        type: GroupType.FIXED_CHIT,
        initialPayoutPaise: 5000000,
        baseContributionPaise: 210000,
        monthlyInterestPaise: 30000,
        durationMonths: 25,
        startMonth: '2026-12',
        dueDay: 5,
      })
      .expect(201);
    const groupId = (groupRes.body as ApiEnvelope<{ id: string }>).data.id;

    await request(app.getHttpServer())
      .post('/api/v1/enrollments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ memberId: member2.id, groupId, joiningMonthNumber: 1 })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/groups/${groupId}/activate`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(201);

    // 5. Enroll Member 1 (Kumar) during ACTIVE term at Month 5 (atomically generates Months 1..5 = ₹10,500!)
    const lateEnrollRes = await request(app.getHttpServer())
      .post('/api/v1/enrollments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ memberId: member1.id, groupId, joiningMonthNumber: 5 })
      .expect(201);
    const lateEnrollmentId = (lateEnrollRes.body as ApiEnvelope<{ id: string }>).data.id;

    // 6. Generate applicable obligations idempotently via POST /obligations/generate (catch-up Month 1 for Priya; Months 1..5 for Kumar already exist)
    const gen1Res = await request(app.getHttpServer())
      .post('/api/v1/obligations/generate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ groupId, upToMonthNumber: 5 })
      .expect(201);
    const gen1Data = (
      gen1Res.body as ApiEnvelope<{ createdCount: number; skippedExistingCount: number }>
    ).data;
    expect(gen1Data.createdCount).toBe(5); // Priya got 1..5
    expect(gen1Data.skippedExistingCount).toBe(5); // Kumar's 1..5 were skipped without duplicate

    // Re-running generation creates 0 new obligations
    const gen2Res = await request(app.getHttpServer())
      .post('/api/v1/obligations/generate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ groupId, upToMonthNumber: 5 })
      .expect(201);
    expect((gen2Res.body as ApiEnvelope<{ createdCount: number }>).data.createdCount).toBe(0);

    // 7. Fetch Kumar's outstanding installments
    const m1OblRes = await request(app.getHttpServer())
      .get(`/api/v1/obligations/enrollment/${lateEnrollmentId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const m1Obligations = (
      m1OblRes.body as ApiEnvelope<
        Array<{ id: string; monthNumber: number; totalDuePaise: number }>
      >
    ).data;
    expect(m1Obligations).toHaveLength(5);
    const oblMonth1 = m1Obligations.find((o) => o.monthNumber === 1)!;
    const oblMonth2 = m1Obligations.find((o) => o.monthNumber === 2)!;

    // 8. Record partial payment #1: ₹1,000 against Month 1 obligation (₹2,100)
    const pay1Res = await request(app.getHttpServer())
      .post('/api/v1/payments')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', 'phase4-pay-001')
      .send({
        memberId: member1.id,
        groupId,
        receivedAmountPaise: 100000,
        paymentDate: '2026-12-09',
        paymentMethod: PaymentMethod.UPI,
        referenceNumber: 'UPI-001',
        allocations: [{ obligationId: oblMonth1.id, allocatedAmountPaise: 100000 }],
      })
      .expect(201);
    const pay1 = (
      pay1Res.body as ApiEnvelope<{
        payment: { id: string; paymentCode: string };
        updatedObligations: Array<{
          outstandingAmountPaise: number;
          paymentStatus: ObligationPaymentStatus;
        }>;
        receipt: { id: string; receiptNumber: string };
        ledgerTransaction: { id: string; transactionCode: string };
      }>
    ).data;
    expect(pay1.updatedObligations[0]?.outstandingAmountPaise).toBe(110000);
    expect(pay1.updatedObligations[0]?.paymentStatus).toBe(ObligationPaymentStatus.PARTIALLY_PAID);

    // 9 & 10. Record partial payment #2 (₹500 -> ₹600 remaining) and final payment #3 (₹600 -> PAID)
    const pay2Res = await request(app.getHttpServer())
      .post('/api/v1/payments')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', 'phase4-pay-002')
      .send({
        memberId: member1.id,
        groupId,
        receivedAmountPaise: 50000,
        paymentDate: '2026-12-09',
        paymentMethod: PaymentMethod.CASH,
        allocations: [{ obligationId: oblMonth1.id, allocatedAmountPaise: 50000 }],
      })
      .expect(201);
    const pay2Id = (pay2Res.body as ApiEnvelope<{ payment: { id: string } }>).data.payment.id;

    const pay3Res = await request(app.getHttpServer())
      .post('/api/v1/payments')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', 'phase4-pay-003')
      .send({
        memberId: member1.id,
        groupId,
        receivedAmountPaise: 60000,
        paymentDate: '2026-12-09',
        paymentMethod: PaymentMethod.BANK_TRANSFER,
        referenceNumber: 'NEFT-003',
        allocations: [{ obligationId: oblMonth1.id, allocatedAmountPaise: 60000 }],
      })
      .expect(201);
    // 11. Verify fully PAID
    const pay3Obl = (
      pay3Res.body as ApiEnvelope<{
        updatedObligations: Array<{
          outstandingAmountPaise: number;
          paymentStatus: ObligationPaymentStatus;
        }>;
      }>
    ).data.updatedObligations[0];
    expect(pay3Obl?.outstandingAmountPaise).toBe(0);
    expect(pay3Obl?.paymentStatus).toBe(ObligationPaymentStatus.PAID);

    // 12. Verify payment allocations & collection summary
    const payDetails = await request(app.getHttpServer())
      .get(`/api/v1/payments/${pay1.payment.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(
      (payDetails.body as ApiEnvelope<{ allocations: Array<{ allocatedAmountPaise: number }> }>)
        .data.allocations[0]?.allocatedAmountPaise,
    ).toBe(100000);

    const summaryRes = await request(app.getHttpServer())
      .get(`/api/v1/collections/summary?groupId=${groupId}&obligationMonth=2026-12`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const summaryData = (
      summaryRes.body as ApiEnvelope<{
        totalAllocatedToObligationsPaise: number;
        cashReceivedInPeriodPaise: number;
      }>
    ).data;
    expect(summaryData.totalAllocatedToObligationsPaise).toBe(210000);
    expect(summaryData.cashReceivedInPeriodPaise).toBe(210000);

    // 13. Verify actual group cash balance = ₹2,100 (210000 paise)
    const fundRes1 = await request(app.getHttpServer())
      .get(`/api/v1/groups/${groupId}/fund-balance`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(
      (fundRes1.body as ApiEnvelope<{ actualCashBalancePaise: number; reservedFundsPaise: number }>)
        .data,
    ).toMatchObject({ actualCashBalancePaise: 210000, reservedFundsPaise: 0 });

    // 14. Verify balanced ledger transaction
    const ledgerRes = await request(app.getHttpServer())
      .get(`/api/v1/ledger/${pay1.ledgerTransaction.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const ledgerData = (
      ledgerRes.body as ApiEnvelope<{ totalDebitPaise: number; totalCreditPaise: number }>
    ).data;
    expect(ledgerData.totalDebitPaise).toBe(100000);
    expect(ledgerData.totalCreditPaise).toBe(100000);

    // 15. Verify receipt snapshot
    const receiptRes = await request(app.getHttpServer())
      .get(`/api/v1/receipts/${pay1.receipt.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect((receiptRes.body as ApiEnvelope<{ status: ReceiptStatus }>).data.status).toBe(
      ReceiptStatus.ISSUED,
    );

    // 16. Reverse payment #2 (₹500) + verify duplicate reversal rejected (409)
    await request(app.getHttpServer())
      .post(`/api/v1/payments/${pay2Id}/reverse`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', 'phase4-rev-002')
      .send({ reason: 'Cashier entered wrong receipt entry' })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/payments/${pay2Id}/reverse`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', 'phase4-rev-002-second')
      .send({ reason: 'Retry reversal' })
      .expect(409);

    // 17 & 18. Verify restored obligation outstanding = ₹500, original payment preserved as REVERSED, cash reduced to ₹1,600
    const restoredOblRes = await request(app.getHttpServer())
      .get(`/api/v1/obligations/${oblMonth1.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(
      (
        restoredOblRes.body as ApiEnvelope<{
          outstandingAmountPaise: number;
          paymentStatus: ObligationPaymentStatus;
        }>
      ).data,
    ).toMatchObject({
      outstandingAmountPaise: 50000,
      paymentStatus: ObligationPaymentStatus.PARTIALLY_PAID,
    });

    const reversedPaymentRes = await request(app.getHttpServer())
      .get(`/api/v1/payments/${pay2Id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect((reversedPaymentRes.body as ApiEnvelope<{ status: PaymentStatus }>).data.status).toBe(
      PaymentStatus.REVERSED,
    );

    const fundRes2 = await request(app.getHttpServer())
      .get(`/api/v1/groups/${groupId}/fund-balance`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(
      (fundRes2.body as ApiEnvelope<{ actualCashBalancePaise: number }>).data
        .actualCashBalancePaise,
    ).toBe(160000);

    // 19. Verify audit records exist
    const auditRes = await request(app.getHttpServer())
      .get(`/api/v1/audit-logs?groupId=${groupId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect((auditRes.body as ApiEnvelope<unknown[]>).data.length).toBeGreaterThanOrEqual(5);

    // 20-23. Authenticate Member 1 & Member 2; check MEMBER ownership and RBAC restrictions
    await request(app.getHttpServer())
      .post('/api/v1/auth/request-otp')
      .send({ phoneNumber: '+919876543210' })
      .expect(200);
    const m1Login = await request(app.getHttpServer())
      .post('/api/v1/auth/verify-otp')
      .send({ phoneNumber: '+919876543210', otp: capturedOtps.get('+919876543210') })
      .expect(200);
    const m1Token = (m1Login.body as ApiEnvelope<{ accessToken: string }>).data.accessToken;

    const myPaymentsRes = await request(app.getHttpServer())
      .get('/api/v1/payments/me')
      .set('Authorization', `Bearer ${m1Token}`)
      .expect(200);
    expect((myPaymentsRes.body as ApiEnvelope<unknown[]>).data).toHaveLength(3);

    await request(app.getHttpServer())
      .get('/api/v1/receipts/me')
      .set('Authorization', `Bearer ${m1Token}`)
      .expect(200);
    await request(app.getHttpServer())
      .get('/api/v1/obligations/me')
      .set('Authorization', `Bearer ${m1Token}`)
      .expect(200);

    // Member writes & restricted admin endpoints return 403
    await request(app.getHttpServer())
      .post('/api/v1/payments')
      .set('Authorization', `Bearer ${m1Token}`)
      .set('Idempotency-Key', 'member-forbidden')
      .send({
        memberId: member1.id,
        groupId,
        receivedAmountPaise: 50000,
        paymentDate: '2026-12-09',
        paymentMethod: PaymentMethod.UPI,
        allocations: [{ obligationId: oblMonth2.id, allocatedAmountPaise: 50000 }],
      })
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/ledger')
      .set('Authorization', `Bearer ${m1Token}`)
      .expect(403);
    await request(app.getHttpServer())
      .get('/api/v1/audit-logs')
      .set('Authorization', `Bearer ${m1Token}`)
      .expect(403);

    // Cross-member isolation (Member 2 cannot view Member 1 receipt/payment/obligation)
    await request(app.getHttpServer())
      .post('/api/v1/auth/request-otp')
      .send({ phoneNumber: '+919876543211' })
      .expect(200);
    const m2Login = await request(app.getHttpServer())
      .post('/api/v1/auth/verify-otp')
      .send({ phoneNumber: '+919876543211', otp: capturedOtps.get('+919876543211') })
      .expect(200);
    const m2Token = (m2Login.body as ApiEnvelope<{ accessToken: string }>).data.accessToken;

    await request(app.getHttpServer())
      .get(`/api/v1/payments/${pay1.payment.id}`)
      .set('Authorization', `Bearer ${m2Token}`)
      .expect(403);
    await request(app.getHttpServer())
      .get(`/api/v1/receipts/${pay1.receipt.id}`)
      .set('Authorization', `Bearer ${m2Token}`)
      .expect(403);

    // 24. Concurrent payments racing for the exact remaining ₹500 on oblMonth1: strictly one 201 and one 409
    const [raceA, raceB] = await Promise.all([
      request(app.getHttpServer())
        .post('/api/v1/payments')
        .set('Authorization', `Bearer ${adminToken}`)
        .set('Idempotency-Key', 'phase4-race-A')
        .send({
          memberId: member1.id,
          groupId,
          receivedAmountPaise: 50000,
          paymentDate: '2026-12-09',
          paymentMethod: PaymentMethod.UPI,
          allocations: [{ obligationId: oblMonth1.id, allocatedAmountPaise: 50000 }],
        }),
      request(app.getHttpServer())
        .post('/api/v1/payments')
        .set('Authorization', `Bearer ${adminToken}`)
        .set('Idempotency-Key', 'phase4-race-B')
        .send({
          memberId: member1.id,
          groupId,
          receivedAmountPaise: 50000,
          paymentDate: '2026-12-09',
          paymentMethod: PaymentMethod.UPI,
          allocations: [{ obligationId: oblMonth1.id, allocatedAmountPaise: 50000 }],
        }),
    ]);
    expect([raceA.status, raceB.status].sort((a, b) => a - b)).toEqual([201, 409]);

    // 25. Concurrent duplicate Idempotency-Key returns same paymentCode without double-posting; conflicting payload returns 409
    const [dup1, dup2] = await Promise.all([
      request(app.getHttpServer())
        .post('/api/v1/payments')
        .set('Authorization', `Bearer ${adminToken}`)
        .set('Idempotency-Key', 'phase4-dup-check')
        .send({
          memberId: member1.id,
          groupId,
          receivedAmountPaise: 100000,
          paymentDate: '2026-12-09',
          paymentMethod: PaymentMethod.UPI,
          allocations: [{ obligationId: oblMonth2.id, allocatedAmountPaise: 100000 }],
        }),
      request(app.getHttpServer())
        .post('/api/v1/payments')
        .set('Authorization', `Bearer ${adminToken}`)
        .set('Idempotency-Key', 'phase4-dup-check')
        .send({
          memberId: member1.id,
          groupId,
          receivedAmountPaise: 100000,
          paymentDate: '2026-12-09',
          paymentMethod: PaymentMethod.UPI,
          allocations: [{ obligationId: oblMonth2.id, allocatedAmountPaise: 100000 }],
        }),
    ]);
    expect(dup1.status).toBe(201);
    expect(dup2.status).toBe(201);
    expect(
      (dup1.body as ApiEnvelope<{ payment: { paymentCode: string } }>).data.payment.paymentCode,
    ).toBe(
      (dup2.body as ApiEnvelope<{ payment: { paymentCode: string } }>).data.payment.paymentCode,
    );

    // Conflicting payload with same key -> 409 Conflict
    await request(app.getHttpServer())
      .post('/api/v1/payments')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', 'phase4-dup-check')
      .send({
        memberId: member1.id,
        groupId,
        receivedAmountPaise: 110000,
        paymentDate: '2026-12-09',
        paymentMethod: PaymentMethod.UPI,
        allocations: [{ obligationId: oblMonth2.id, allocatedAmountPaise: 110000 }],
      })
      .expect(409);

    // 26. Injected transaction failure must roll back ALL writes atomically
    const oblBeforeRollback = await obligationModel.findById(oblMonth2.id).exec();
    const paymentsCountBefore = await paymentModel.countDocuments({}).exec();
    const ledgerCountBefore = await ledgerModel.countDocuments({}).exec();

    jest
      .spyOn(receiptsService, 'issueForPaymentInSession')
      .mockRejectedValueOnce(new Error('Injected receipt creation crash'));

    await request(app.getHttpServer())
      .post('/api/v1/payments')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', 'phase4-rollback-test')
      .send({
        memberId: member1.id,
        groupId,
        receivedAmountPaise: 50000,
        paymentDate: '2026-12-09',
        paymentMethod: PaymentMethod.CASH,
        allocations: [{ obligationId: oblMonth2.id, allocatedAmountPaise: 50000 }],
      })
      .expect(500);

    const oblAfterRollback = await obligationModel.findById(oblMonth2.id).exec();
    expect(oblAfterRollback?.paidAmountPaise).toBe(oblBeforeRollback?.paidAmountPaise);
    expect(await paymentModel.countDocuments({}).exec()).toBe(paymentsCountBefore);
    expect(await ledgerModel.countDocuments({}).exec()).toBe(ledgerCountBefore);
  });
});
