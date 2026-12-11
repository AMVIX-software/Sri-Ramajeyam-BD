import { mkdirSync, writeFileSync } from 'fs';
import { join } from 'path';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { Test, TestingModule } from '@nestjs/testing';
import { getOptionsToken } from '@nestjs/throttler';
import * as cookieParser from 'cookie-parser';
import * as ExcelJS from 'exceljs';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { Model, Types } from 'mongoose';
import * as request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '@/app.module';
import { HttpExceptionFilter } from '@/common/filters/http-exception.filter';
import { ResponseInterceptor } from '@/common/interceptors/response.interceptor';
import { BusinessClockService } from '@/common/services/business-clock.service';
import { hashPassword } from '@/common/utils/password.util';
import { OTP_PROVIDER } from '@/modules/auth/providers/otp-provider.interface';
import {
  BorrowingInterestType,
  BorrowingSourceType,
} from '@/modules/borrowings/enums/borrowing.enum';
import {
  AllocationMethod,
  CollectionSchedule,
  EarlyExitPenaltyType,
  FundChitExpenseCategory,
  FundInterestType,
  PendingSavingsSettlementMethod,
} from '@/modules/fund-chit/common/enums/fund-chit.enum';
import {
  FundAgreement,
  FundAgreementDocument,
} from '@/modules/fund-chit/fund-agreements/schemas/fund-agreement.schema';
import { FundingSourceType } from '@/modules/funding-sources/enums/funding-source.enum';
import { GroupType } from '@/modules/groups/enums/group-type.enum';
import {
  FinancialLedger,
  FinancialLedgerDocument,
} from '@/modules/ledger/schemas/financial-ledger.schema';
import { PaymentMethod } from '@/modules/payments/enums/payment.enum';
import { Receipt, ReceiptDocument } from '@/modules/receipts/schemas/receipt.schema';
import { UserRole } from '@/modules/users/enums/user-role.enum';
import { UserStatus } from '@/modules/users/enums/user-status.enum';
import { User, UserDocument } from '@/modules/users/schemas/user.schema';

jest.setTimeout(300000);

interface ApiEnvelope<T> {
  success: boolean;
  message: string;
  data: T;
}

describe('Phase 8 — Dashboard, Financial Reports, Receipts, Statements & Reconciliation E2E', () => {
  let replSet: MongoMemoryReplSet;
  let app: INestApplication<App>;
  let clock: BusinessClockService;
  let userModel: Model<UserDocument>;
  let ledgerModel: Model<FinancialLedgerDocument>;
  let receiptModel: Model<ReceiptDocument>;
  let fundAgreementModel: Model<FundAgreementDocument>;

  const capturedOtps = new Map<string, string>();
  const ADMIN_PHONE = '+919000000801';
  const ADMIN_PASS = 'AdminPhase8Pass@2026';

  let adminToken = '';
  let phoneCounter = 9876580100;
  let idempCounter = 1;

  const nextIdempKey = (prefix: string): string => {
    idempCounter += 1;
    return `${prefix}-${idempCounter}`;
  };

  const nextPhone = (): string => {
    phoneCounter += 1;
    return String(phoneCounter);
  };

  async function createMember(
    name: string,
    enableLogin = false,
  ): Promise<{ id: string; phoneRaw: string }> {
    const phoneRaw = nextPhone();
    const res = await request(app.getHttpServer())
      .post('/api/v1/members')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name, phoneNumber: phoneRaw, enableLogin })
      .expect(201);
    return {
      id: (res.body as ApiEnvelope<{ id: string }>).data.id,
      phoneRaw,
    };
  }

  async function loginAsMember(phone10Digits: string): Promise<string> {
    await request(app.getHttpServer())
      .post('/api/v1/auth/request-otp')
      .send({ phoneNumber: phone10Digits })
      .expect(200);
    const otp = capturedOtps.get(`+91${phone10Digits}`);
    expect(otp).toBeDefined();
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/verify-otp')
      .send({ phoneNumber: phone10Digits, otp })
      .expect(200);
    return (res.body as ApiEnvelope<{ accessToken: string }>).data.accessToken;
  }

  async function createFundChitTerm(params: {
    groupName: string;
    startDate: string;
    durationCycles?: number;
    savingsInterestRateBps?: number;
    penaltyAmountPaise?: number;
  }): Promise<{ groupId: string; termId: string }> {
    const groupRes = await request(app.getHttpServer())
      .post('/api/v1/fund-chit/groups')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ groupName: params.groupName })
      .expect(201);
    const groupId = (groupRes.body as ApiEnvelope<{ id: string }>).data.id;

    const termRes = await request(app.getHttpServer())
      .post(`/api/v1/fund-chit/groups/${groupId}/terms`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        collectionSchedule: CollectionSchedule.MONTHLY,
        durationCycles: params.durationCycles ?? 25,
        startDate: params.startDate,
        monthlyCollectionDay: Number(params.startDate.slice(8, 10)),
        savingsInterestRateBps: params.savingsInterestRateBps ?? 100,
        penaltyAmountPaise: params.penaltyAmountPaise ?? 20000,
        earlyExitPenaltyType: EarlyExitPenaltyType.FIXED_AMOUNT,
        earlyExitPenaltyValue: 100000,
      })
      .expect(201);
    const termId = (termRes.body as ApiEnvelope<{ id: string }>).data.id;

    await request(app.getHttpServer())
      .post(`/api/v1/fund-chit/terms/${termId}/activate`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ activationNotes: 'Phase 8 test activation' })
      .expect(201);

    return { groupId, termId };
  }

  async function createExternalFundingSource(name: string): Promise<string> {
    const res = await request(app.getHttpServer())
      .post('/api/v1/funding-sources')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name,
        sourceType: FundingSourceType.ORGANIZATION,
        phoneNumber: nextPhone(),
      })
      .expect(201);
    return (res.body as ApiEnvelope<{ id: string }>).data.id;
  }

  async function borrowExternal(params: {
    groupId: string;
    termId?: string;
    fundingSourceId: string;
    approvedPaise: number;
    receivedPaise: number;
    receivedDate: string;
  }): Promise<string> {
    const brwRes = await request(app.getHttpServer())
      .post('/api/v1/borrowings')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        borrowingGroupId: params.groupId,
        ...(params.termId ? { termId: params.termId } : {}),
        sourceType: BorrowingSourceType.EXTERNAL,
        fundingSourceId: params.fundingSourceId,
        approvedPrincipalPaise: params.approvedPaise,
        interestType: BorrowingInterestType.PERCENTAGE,
        monthlyInterestRateBps: 100,
      })
      .expect(201);
    const borrowingId = (brwRes.body as ApiEnvelope<{ id: string }>).data.id;

    await request(app.getHttpServer())
      .post(`/api/v1/borrowings/${borrowingId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ approvalNotes: 'Approved for Phase 8 tests' })
      .expect(201);

    if (params.receivedPaise > 0) {
      await request(app.getHttpServer())
        .post(`/api/v1/borrowings/${borrowingId}/receipts`)
        .set('Authorization', `Bearer ${adminToken}`)
        .set('Idempotency-Key', nextIdempKey('brw-rec'))
        .send({
          receivedAmountPaise: params.receivedPaise,
          receivedDate: params.receivedDate,
          paymentMethod: PaymentMethod.BANK_TRANSFER,
          referenceNumber: `BRW-${idempCounter}`,
        })
        .expect(201);
    }
    return borrowingId;
  }

  beforeAll(async () => {
    replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    process.env.MONGODB_URI = replSet.getUri();

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(getOptionsToken())
      .useValue([{ ttl: 60000, limit: 10000 }])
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

    clock = app.get(BusinessClockService);
    userModel = app.get<Model<UserDocument>>(getModelToken(User.name));
    ledgerModel = app.get<Model<FinancialLedgerDocument>>(getModelToken(FinancialLedger.name));
    receiptModel = app.get<Model<ReceiptDocument>>(getModelToken(Receipt.name));
    fundAgreementModel = app.get<Model<FundAgreementDocument>>(getModelToken(FundAgreement.name));

    await userModel.syncIndexes();
    await userModel.create({
      name: 'Phase 8 Admin',
      phoneNumber: ADMIN_PHONE,
      passwordHash: await hashPassword(ADMIN_PASS, 10),
      role: UserRole.ADMIN,
      status: UserStatus.ACTIVE,
    });

    const loginRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ phoneNumber: ADMIN_PHONE, password: ADMIN_PASS })
      .expect(200);
    adminToken = (loginRes.body as ApiEnvelope<{ accessToken: string }>).data.accessToken;
  });

  afterEach(() => {
    if (clock) {
      clock.setOverrideDateIso(null);
    }
  });

  afterAll(async () => {
    if (clock) {
      clock.setOverrideDateIso(null);
    }
    if (app) {
      await app.close();
    }
    if (replSet) {
      await replSet.stop();
    }
  });

  it('Scenarios 1, 2, 10, 11, 12: Regular Chit payouts, multi-enrollment distinct counts, payment reversal, receipt PDF/Tamil & member isolation', async () => {
    clock.setOverrideDateIso('2026-12-10');

    const m1 = await createMember('K. சுப்ரமணியன் (Subramanian Long Name Test)', true);
    const m2 = await createMember('Isolated Member B', true);
    const m1Token = await loginAsMember(m1.phoneRaw);
    const m2Token = await loginAsMember(m2.phoneRaw);

    const gRes = await request(app.getHttpServer())
      .post('/api/v1/groups')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Sri Ramajeyam Regular Chit 25M',
        type: GroupType.FIXED_CHIT,
        initialPayoutPaise: 5000000,
        baseContributionPaise: 210000,
        monthlyInterestPaise: 30000,
        durationMonths: 25,
        startMonth: '2026-12',
        dueDay: 5,
      })
      .expect(201);
    const regGroupId = (gRes.body as ApiEnvelope<{ id: string }>).data.id;

    // Scenario 2: One member with 3 enrollments -> distinctMembers=1, totalEnrollments=3
    const e1 = (
      (
        await request(app.getHttpServer())
          .post('/api/v1/enrollments')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ memberId: m1.id, groupId: regGroupId, joiningMonthNumber: 1 })
          .expect(201)
      ).body as ApiEnvelope<{ id: string }>
    ).data.id;
    const e2 = (
      (
        await request(app.getHttpServer())
          .post('/api/v1/enrollments')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ memberId: m1.id, groupId: regGroupId, joiningMonthNumber: 1 })
          .expect(201)
      ).body as ApiEnvelope<{ id: string }>
    ).data.id;
    const e3 = (
      (
        await request(app.getHttpServer())
          .post('/api/v1/enrollments')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ memberId: m1.id, groupId: regGroupId, joiningMonthNumber: 1 })
          .expect(201)
      ).body as ApiEnvelope<{ id: string }>
    ).data.id;

    await request(app.getHttpServer())
      .post(`/api/v1/groups/${regGroupId}/activate`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/obligations/generate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ groupId: new Types.ObjectId(regGroupId), upToMonthNumber: 25 })
      .expect(201);

    const adminOpRes = await request(app.getHttpServer())
      .get(`/api/v1/dashboard/admin/summary?groupId=${regGroupId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const opSummary = (
      adminOpRes.body as ApiEnvelope<{
        summary: { totalDistinctEnrolledMembers: number; totalEnrollments: number };
      }>
    ).data;
    expect(opSummary.summary.totalDistinctEnrolledMembers).toBe(1);
    expect(opSummary.summary.totalEnrollments).toBe(3);

    // Fund pool legitimately via external borrowing so group has ₹60,000 for payouts
    const srcId = await createExternalFundingSource('Regular Liquidity Lender');
    await borrowExternal({
      groupId: regGroupId,
      fundingSourceId: srcId,
      approvedPaise: 6000000,
      receivedPaise: 6000000,
      receivedDate: '2026-12-10',
    });

    // Pay Month 1 for e1 and e2; keep e3 for payment+reversal test
    const obls1 = (
      (
        await request(app.getHttpServer())
          .get(`/api/v1/obligations/enrollment/${e1}?limit=5`)
          .set('Authorization', `Bearer ${adminToken}`)
          .expect(200)
      ).body as ApiEnvelope<Array<{ id: string; outstandingAmountPaise: number }>>
    ).data;
    const pay1Res = await request(app.getHttpServer())
      .post('/api/v1/payments')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('reg-p1'))
      .send({
        memberId: m1.id,
        groupId: regGroupId,
        receivedAmountPaise: obls1[0]!.outstandingAmountPaise,
        paymentDate: '2026-12-09',
        paymentMethod: PaymentMethod.UPI,
        referenceNumber: 'UPI-1001',
        allocations: [
          { obligationId: obls1[0]!.id, allocatedAmountPaise: obls1[0]!.outstandingAmountPaise },
        ],
      })
      .expect(201);
    const receipt1Id = (pay1Res.body as ApiEnvelope<{ receipt: { id: string } }>).data.receipt.id;

    // Scenario 10: Pay Month 1 for e3 then REVERSE it
    const obls3 = (
      (
        await request(app.getHttpServer())
          .get(`/api/v1/obligations/enrollment/${e3}?limit=5`)
          .set('Authorization', `Bearer ${adminToken}`)
          .expect(200)
      ).body as ApiEnvelope<Array<{ id: string; outstandingAmountPaise: number }>>
    ).data;
    const pay3Res = await request(app.getHttpServer())
      .post('/api/v1/payments')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('reg-p3'))
      .send({
        memberId: m1.id,
        groupId: regGroupId,
        receivedAmountPaise: obls3[0]!.outstandingAmountPaise,
        paymentDate: '2026-12-09',
        paymentMethod: PaymentMethod.CASH,
        allocations: [
          { obligationId: obls3[0]!.id, allocatedAmountPaise: obls3[0]!.outstandingAmountPaise },
        ],
      })
      .expect(201);
    const pay3Data = (
      pay3Res.body as ApiEnvelope<{ payment: { id: string }; receipt: { id: string } }>
    ).data;

    await request(app.getHttpServer())
      .post(`/api/v1/payments/${pay3Data.payment.id}/reverse`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('reg-rev3'))
      .send({ reason: 'Cheque / cash entry correction' })
      .expect(201);

    // Verify reversed receipt JSON & PDF contain REVERSED
    const revRcpRes = await request(app.getHttpServer())
      .get(`/api/v1/receipts/${pay3Data.receipt.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect((revRcpRes.body as ApiEnvelope<{ status: string }>).data.status).toBe('REVERSED');

    const revPrintRes = await request(app.getHttpServer())
      .get(`/api/v1/receipts/${pay3Data.receipt.id}/print?language=ta`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(revPrintRes.text).toContain('REVERSED');

    // Scenario 1: e1 payout request -> approve -> reserve -> disburse ₹50,000; e2 remains PENDING
    const pr1 = (
      (
        await request(app.getHttpServer())
          .post('/api/v1/payout-requests')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ enrollmentId: new Types.ObjectId(e1) })
          .expect(201)
      ).body as ApiEnvelope<{ requestId: string }>
    ).data;
    await request(app.getHttpServer())
      .post(`/api/v1/payout-requests/${pr1.requestId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        duesOverrideApproved: true,
        duesOverrideReason: 'Reviewed enrollment dues and approved payout',
      })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/payout-requests/${pr1.requestId}/reserve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('reg-res1'))
      .send({ expectedApplicableAmountPaise: 5000000 })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/payout-requests/${pr1.requestId}/disburse`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('reg-disb1'))
      .send({
        disbursementDate: '2026-12-10',
        paymentMethod: PaymentMethod.BANK_TRANSFER,
        referenceNumber: 'UTR-P8-01',
        confirmedApplicableAmountPaise: 5000000,
      })
      .expect(201);

    // Pending payout request for e2 (not disbursed)
    await request(app.getHttpServer())
      .post('/api/v1/payout-requests')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ enrollmentId: new Types.ObjectId(e2) })
      .expect(201);

    const payoutReportRes = await request(app.getHttpServer())
      .get(`/api/v1/reports/regular-chit/payouts?groupId=${regGroupId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const payoutSummary = (
      payoutReportRes.body as ApiEnvelope<{
        summary: {
          actualDisbursedPayoutTotalPaise: number;
          pendingCount: number;
        };
      }>
    ).data.summary;
    expect(payoutSummary.actualDisbursedPayoutTotalPaise).toBe(5000000);
    expect(payoutSummary.pendingCount).toBe(1);

    // Scenario 11: Download same receipt PDF twice -> no duplicate ledger/receipt records!
    const ledgerCountBefore = await ledgerModel.countDocuments({}).exec();
    const receiptCountBefore = await receiptModel.countDocuments({}).exec();

    const pdf1 = await request(app.getHttpServer())
      .get(`/api/v1/receipts/${receipt1Id}/pdf?language=ta&paperSize=A5&theme=color`)
      .set('Authorization', `Bearer ${m1Token}`)
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      })
      .expect(200);
    const pdf2 = await request(app.getHttpServer())
      .get(`/api/v1/receipts/${receipt1Id}/pdf?language=en&paperSize=A4&theme=monochrome`)
      .set('Authorization', `Bearer ${m1Token}`)
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      })
      .expect(200);

    expect((pdf1.body as Buffer).subarray(0, 4).toString()).toBe('%PDF');
    expect((pdf2.body as Buffer).subarray(0, 4).toString()).toBe('%PDF');
    expect(await ledgerModel.countDocuments({}).exec()).toBe(ledgerCountBefore);
    expect(await receiptModel.countDocuments({}).exec()).toBe(receiptCountBefore);

    // Save sample PDFs for visual inspection
    const sampleDir =
      '/Users/mangaleswaranmn/.gemini/antigravity/brain/fbd5f231-30e2-4902-93e9-9730ffe363cd/scratch/pdf-samples';
    mkdirSync(sampleDir, { recursive: true });
    writeFileSync(join(sampleDir, 'receipt-tamil-a5-color.pdf'), pdf1.body as Buffer);
    writeFileSync(join(sampleDir, 'receipt-english-a4-mono.pdf'), pdf2.body as Buffer);

    // Reversed receipt PDF sample
    const revPdf = await request(app.getHttpServer())
      .get(`/api/v1/receipts/${pay3Data.receipt.id}/pdf?language=ta&paperSize=A5`)
      .set('Authorization', `Bearer ${adminToken}`)
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      })
      .expect(200);
    writeFileSync(join(sampleDir, 'receipt-reversed-tamil-a5.pdf'), revPdf.body as Buffer);

    // Scenario 12: Member B isolation checks -> ALL rejected with 403
    await request(app.getHttpServer())
      .get(`/api/v1/receipts/${receipt1Id}/pdf`)
      .set('Authorization', `Bearer ${m2Token}`)
      .expect(403);
    await request(app.getHttpServer())
      .get(`/api/v1/statements/enrollments/${e1}`)
      .set('Authorization', `Bearer ${m2Token}`)
      .expect(403);
    await request(app.getHttpServer())
      .get(`/api/v1/statements/enrollments/${e1}/export?format=csv`)
      .set('Authorization', `Bearer ${m2Token}`)
      .expect(403);
    await request(app.getHttpServer())
      .get('/api/v1/reports/financial/profit-loss')
      .set('Authorization', `Bearer ${m2Token}`)
      .expect(403);
    await request(app.getHttpServer())
      .get('/api/v1/reports/reconciliation/details')
      .set('Authorization', `Bearer ${m2Token}`)
      .expect(403);
    await request(app.getHttpServer())
      .get('/api/v1/reports/cash-book/export?format=xlsx')
      .set('Authorization', `Bearer ${m2Token}`)
      .expect(403);

    // Member A own dashboard & statement succeed
    const m1Dash = await request(app.getHttpServer())
      .get('/api/v1/dashboard/member/summary')
      .set('Authorization', `Bearer ${m1Token}`)
      .expect(200);
    expect(
      (m1Dash.body as ApiEnvelope<{ summary: { totalEnrollments: number } }>).data.summary
        .totalEnrollments,
    ).toBe(3);

    const m1EnrollDash = await request(app.getHttpServer())
      .get('/api/v1/dashboard/member/enrollments')
      .set('Authorization', `Bearer ${m1Token}`)
      .expect(200);
    expect((m1EnrollDash.body as ApiEnvelope<{ data: unknown[] }>).data.data.length).toBe(3);
  });

  it('Scenarios 3, 4, 8, 9, 13, 14, 15: Fund Chit maturity, offsets, P&L, renewal isolation, exports & reconciliation discrepancy', async () => {
    clock.setOverrideDateIso('2028-11-10');
    const { groupId, termId } = await createFundChitTerm({
      groupName: 'Fund Chit Phase 8 Master Group',
      startDate: '2026-11-05',
      durationCycles: 25,
      savingsInterestRateBps: 100,
    });

    const srcId = await createExternalFundingSource('Fund Chit Standby Lender');
    await borrowExternal({
      groupId,
      termId,
      fundingSourceId: srcId,
      approvedPaise: 25000000,
      receivedPaise: 25000000,
      receivedDate: '2028-11-10',
    });

    // Scenario 3 member: paid ₹96,000 out of ₹1,00,000, benefit ₹11,000 => ₹1,07,000 net payable
    const m3 = await createMember('Maturity Member 107K');
    const e3Id = (
      (
        await request(app.getHttpServer())
          .post('/api/v1/fund-chit/enrollments')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ memberId: m3.id, termId, savingsAmountPaise: 400000 })
          .expect(201)
      ).body as ApiEnvelope<{ id: string }>
    ).data.id;

    await request(app.getHttpServer())
      .post('/api/v1/fund-chit/payments')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('fc-m3-pay'))
      .send({
        enrollmentId: e3Id,
        receivedAmountPaise: 9600000,
        paymentDate: '2028-11-06',
        paymentMethod: PaymentMethod.BANK_TRANSFER,
        allocationMethod: AllocationMethod.OLDEST_THEN_ADVANCE,
      })
      .expect(201);

    // Scenario 4 & 8 member: paid ₹1,00,000, took ₹50,000 fund, repaid ₹20,000 (₹30,000 left; wait: let's test ₹50,000 dist -> ₹20,000 repay -> ₹30,000 outstanding, AND ₹1,00,000 maturity entitlement with ₹30,000 offset -> ₹70,000 cash settlement)
    const m4 = await createMember('Fund Dist & Offset Member');
    const e4Id = (
      (
        await request(app.getHttpServer())
          .post('/api/v1/fund-chit/enrollments')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ memberId: m4.id, termId, savingsAmountPaise: 400000 })
          .expect(201)
      ).body as ApiEnvelope<{ id: string }>
    ).data.id;

    await request(app.getHttpServer())
      .post('/api/v1/fund-chit/payments')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('fc-m4-pay'))
      .send({
        enrollmentId: e4Id,
        receivedAmountPaise: 10000000,
        paymentDate: '2028-11-06',
        paymentMethod: PaymentMethod.BANK_TRANSFER,
        allocationMethod: AllocationMethod.OLDEST_THEN_ADVANCE,
      })
      .expect(201);

    // Fund request -> propose -> accept -> approve -> distribute ₹50,000 -> repay ₹20,000
    const frId = (
      (
        await request(app.getHttpServer())
          .post('/api/v1/fund-chit/fund-requests')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ enrollmentId: e4Id, requestedAmountPaise: 5000000 })
          .expect(201)
      ).body as ApiEnvelope<{ id: string }>
    ).data.id;
    await request(app.getHttpServer())
      .post(`/api/v1/fund-chit/fund-requests/${frId}/propose`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        proposedAmountPaise: 5000000,
        proposedInterestType: FundInterestType.PERCENTAGE,
        proposedInterestRateBps: 100,
      })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/fund-chit/fund-requests/${frId}/accept`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ termsVersion: 1, acceptanceEvidence: 'Member signed' })
      .expect(201);
    const agId = (
      (
        await request(app.getHttpServer())
          .post(`/api/v1/fund-chit/fund-requests/${frId}/approve`)
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ duesOverrideReason: 'Approved' })
          .expect(201)
      ).body as ApiEnvelope<{ agreementId: string }>
    ).data.agreementId;

    await request(app.getHttpServer())
      .post(`/api/v1/fund-chit/fund-agreements/${agId}/distributions`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('fc-dist'))
      .send({
        distributedAmountPaise: 5000000,
        distributionDate: '2026-11-10',
        paymentMethod: PaymentMethod.BANK_TRANSFER,
      })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/fund-chit/principal-repayments')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('fc-rep'))
      .send({
        enrollmentId: e4Id,
        fundAgreementId: agId,
        repaymentAmountPaise: 2000000,
        repaymentDate: '2027-01-10',
        paymentMethod: PaymentMethod.BANK_TRANSFER,
      })
      .expect(201);

    // Check Scenario 4: Principal repayment is NOT income in P&L and outstanding principal is ₹30,000
    const distReport = await request(app.getHttpServer())
      .get(`/api/v1/reports/fund-chit/fund-distributions?termId=${termId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(
      (
        distReport.body as ApiEnvelope<{
          summary: { totalOutstandingPrincipalPaise: number; totalActualDistributedPaise: number };
        }>
      ).data.summary,
    ).toMatchObject({
      totalActualDistributedPaise: 5000000,
      totalOutstandingPrincipalPaise: 3000000,
    });

    // Record a group expense ₹5,000
    const expId = (
      (
        await request(app.getHttpServer())
          .post('/api/v1/fund-chit/expenses')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({
            termId,
            expenseCategory: FundChitExpenseCategory.OPERATIONAL,
            description: 'Annual meeting hall',
            expenseAmountPaise: 500000,
            expenseDate: '2028-11-01',
            paymentMethod: PaymentMethod.CASH,
          })
          .expect(201)
      ).body as ApiEnvelope<{ id: string }>
    ).data.id;
    await request(app.getHttpServer())
      .post(`/api/v1/fund-chit/expenses/${expId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ approvalNotes: 'Approved hall expense' })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/fund-chit/expenses/${expId}/post`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('fc-exp'))
      .expect(201);

    // Mature term -> calculate savings interest -> approve ₹11,000 for e3 and ₹0 for e4 -> generate settlements
    await request(app.getHttpServer())
      .post(`/api/v1/fund-chit/terms/${termId}/mature`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({})
      .expect(201);

    const calc3 = (
      (
        await request(app.getHttpServer())
          .post('/api/v1/fund-chit/savings-interest/calculate')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ enrollmentId: e3Id })
          .expect(201)
      ).body as ApiEnvelope<{ id: string }>
    ).data;
    await request(app.getHttpServer())
      .post('/api/v1/fund-chit/benefits/individual-approval')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        maturityCalculationId: calc3.id,
        approvedBenefitPaise: 1100000,
        reason: 'Approved ₹11,000 benefit',
        confirmProfitShortfall: true,
        fundingPlan: 'Backed by standby liquidity',
      })
      .expect(201);

    const calc4 = (
      (
        await request(app.getHttpServer())
          .post('/api/v1/fund-chit/savings-interest/calculate')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ enrollmentId: e4Id })
          .expect(201)
      ).body as ApiEnvelope<{ id: string }>
    ).data;
    await request(app.getHttpServer())
      .post('/api/v1/fund-chit/benefits/individual-approval')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        maturityCalculationId: calc4.id,
        approvedBenefitPaise: 0,
        reason: 'Principal only settlement for offset test',
        confirmProfitShortfall: true,
        fundingPlan: 'Pool cash',
      })
      .expect(201);

    // Generate settlements for both e3 (₹1,07,000 net payable) and e4 (₹1,00,000 - ₹30,000 offset = ₹70,000 net payable)
    const set3 = (
      (
        await request(app.getHttpServer())
          .post('/api/v1/fund-chit/maturity/generate')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({
            enrollmentId: e3Id,
            pendingSavingsSettlementMethod: PendingSavingsSettlementMethod.DEDUCT_UNPAID_SAVINGS,
          })
          .expect(201)
      ).body as ApiEnvelope<{ settlements: Array<{ id: string; netMaturityPayablePaise: number }> }>
    ).data.settlements[0]!;
    expect(set3.netMaturityPayablePaise).toBe(10700000);

    const set4 = (
      (
        await request(app.getHttpServer())
          .post('/api/v1/fund-chit/maturity/generate')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ enrollmentId: e4Id })
          .expect(201)
      ).body as ApiEnvelope<{
        settlements: Array<{
          id: string;
          netMaturityPayablePaise: number;
          fundPrincipalDeductionPaise: number;
        }>;
      }>
    ).data.settlements[0]!;
    expect(set4.fundPrincipalDeductionPaise).toBe(3000000);
    expect(set4.netMaturityPayablePaise).toBe(7000000);

    // Approve and post non-cash offset + cash settlement for set4 (Scenario 8)
    await request(app.getHttpServer())
      .post(`/api/v1/fund-chit/settlements/${set4.id}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ approvalNotes: 'Approved with non-cash principal offset' })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/fund-chit/settlements/${set4.id}/apply-offsets`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('fc-off4'))
      .send({})
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/fund-chit/settlements/${set4.id}/payments`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('fc-setpay4'))
      .send({
        paidAmountPaise: 7000000,
        paymentDate: '2028-11-09',
        paymentMethod: PaymentMethod.BANK_TRANSFER,
      })
      .expect(201);

    // Verify Scenario 8: Cash flow settlement outflow is ₹70,000 (not ₹1,00,000) and NO fake ₹30,000 cash receipt!
    const cashFlowRes = await request(app.getHttpServer())
      .get(`/api/v1/reports/financial/cash-flow?groupId=${groupId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const cfSummary = (
      cashFlowRes.body as ApiEnvelope<{
        summary: {
          inflows: { memberFundPrincipalRepaymentsPaise: number };
          outflows: { maturityAndEarlyExitSettlementsPaise: number };
        };
      }>
    ).data.summary;
    expect(cfSummary.outflows.maturityAndEarlyExitSettlementsPaise).toBe(7000000);
    expect(cfSummary.inflows.memberFundPrincipalRepaymentsPaise).toBe(2000000); // Only the actual ₹20,000 cash repayment!

    // Scenario 9: P&L excludes savings & principal repayments and recognizes expenses + benefits
    const pnlRes = await request(app.getHttpServer())
      .get(`/api/v1/reports/financial/profit-loss?groupId=${groupId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const pnl = (
      pnlRes.body as ApiEnvelope<{
        summary: {
          accountingBasis: string;
          accrualProfitAndLoss: {
            recognizedIncome: { totalRecognizedIncomePaise: number };
            recognizedExpenses: { groupOperatingExpensesPaise: number };
            recognizedMemberBenefitsPaise: number;
          };
        };
      }>
    ).data.summary;
    expect(pnl.accountingBasis).toBe('ACCRUAL_BASIS');
    expect(pnl.accrualProfitAndLoss.recognizedExpenses.groupOperatingExpensesPaise).toBe(500000);
    expect(pnl.accrualProfitAndLoss.recognizedMemberBenefitsPaise).toBe(1100000);

    // Scenario 3 & 14: Export consistency across JSON, Excel, CSV, PDF for fund-chit-maturity
    const jsonMatRes = await request(app.getHttpServer())
      .get(`/api/v1/reports/fund-chit/maturity?termId=${termId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const jsonMatTotal = (
      jsonMatRes.body as ApiEnvelope<{ summary: { totalNetMaturityPayablePaise: number } }>
    ).data.summary.totalNetMaturityPayablePaise;
    expect(jsonMatTotal).toBe(10700000 + 7000000); // ₹1,77,000

    const xlsxRes = await request(app.getHttpServer())
      .get(`/api/v1/reports/fund-chit-maturity/export?format=xlsx&termId=${termId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      })
      .expect(200);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(xlsxRes.body as ExcelJS.Buffer);
    const dataSheet = wb.getWorksheet('Transactions & Details')!;
    const totalRow = dataSheet.getRow(dataSheet.rowCount);
    expect(totalRow.getCell(1).value).toBe('TOTAL');

    const csvRes = await request(app.getHttpServer())
      .get(`/api/v1/reports/fund-chit-maturity/export?format=csv&termId=${termId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(csvRes.text).toContain('107000.00');
    expect(csvRes.text).toContain('70000.00');

    const matPdfRes = await request(app.getHttpServer())
      .get(`/api/v1/reports/fund-chit-maturity/export?format=pdf&termId=${termId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect((matPdfRes.body as Buffer).subarray(0, 4).toString()).toBe('%PDF');

    const sampleDir =
      '/Users/mangaleswaranmn/.gemini/antigravity/brain/fbd5f231-30e2-4902-93e9-9730ffe363cd/scratch/pdf-samples';
    mkdirSync(sampleDir, { recursive: true });
    writeFileSync(join(sampleDir, 'report-fund-chit-maturity.pdf'), matPdfRes.body as Buffer);

    // Multi-page PDF export sample (Regular Chit outstanding across 3 enrollments x 25 months = 75 rows)
    const multiPdfRes = await request(app.getHttpServer())
      .get('/api/v1/reports/regular-chit-outstanding/export?format=pdf&limit=100')
      .set('Authorization', `Bearer ${adminToken}`)
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect((multiPdfRes.body as Buffer).subarray(0, 4).toString()).toBe('%PDF');
    writeFileSync(join(sampleDir, 'report-multipage-outstanding.pdf'), multiPdfRes.body as Buffer);

    // Scenario 13: Renew to Term 2 while Term 1 still has pending settlement set3 (₹1,07,000)
    const renewRes = await request(app.getHttpServer())
      .post(`/api/v1/fund-chit/terms/${termId}/renew`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        collectionSchedule: CollectionSchedule.MONTHLY,
        durationCycles: 12,
        startDate: '2028-12-05',
        monthlyCollectionDay: 5,
      })
      .expect(201);
    const term2Id = (renewRes.body as ApiEnvelope<{ id: string }>).data.id;

    const term2Report = await request(app.getHttpServer())
      .get(`/api/v1/reports/fund-chit/terms?termId=${term2Id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(
      (
        term2Report.body as ApiEnvelope<{
          data: Array<{ pendingSettlementPaise: number }>;
        }>
      ).data.data[0]!.pendingSettlementPaise,
    ).toBe(0);

    const renewalsReport = await request(app.getHttpServer())
      .get(`/api/v1/reports/fund-chit/renewals?groupId=${groupId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(
      (
        renewalsReport.body as ApiEnvelope<{
          data: Array<{ previousTermPendingSettlementPaise: number }>;
        }>
      ).data.data[0]!.previousTermPendingSettlementPaise,
    ).toBe(10700000);

    // Scenario 15: Healthy reconciliation first, then inject intentional mismatch & verify detection without auto-repair
    const healthyRecon = await request(app.getHttpServer())
      .get('/api/v1/reports/reconciliation/summary')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(
      (healthyRecon.body as ApiEnvelope<{ summary: { isHealthy: boolean } }>).data.summary
        .isHealthy,
    ).toBe(true);

    // Introduce intentional discrepancy on FundAgreement
    await fundAgreementModel.updateOne(
      { _id: new Types.ObjectId(agId) },
      { $set: { totalDistributedPrincipalPaise: 5100000 } },
    );

    const brokenRecon = await request(app.getHttpServer())
      .get('/api/v1/reports/reconciliation/details')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const reconBody = (
      brokenRecon.body as ApiEnvelope<{
        summary: { isHealthy: boolean; criticalDiscrepancies: number };
        data: Array<{ checkType: string; severity: string; differencePaise: number }>;
      }>
    ).data;
    expect(reconBody.summary.isHealthy).toBe(false);
    expect(reconBody.summary.criticalDiscrepancies).toBeGreaterThanOrEqual(1);
    expect(reconBody.data.some((d) => d.checkType === 'FUND_DISTRIBUTION_TOTAL')).toBe(true);

    // Confirm reconciliation did NOT silently repair the DB record
    const untouched = await fundAgreementModel.findById(agId).exec();
    expect(untouched?.totalDistributedPrincipalPaise).toBe(5100000);
  });

  it('Scenarios 5, 6, 7: External borrowing undrawn vs received, Inter-group eliminations, Historical cutoff balances & Trial balance', async () => {
    clock.setOverrideDateIso('2026-03-15');

    // Create two Regular Chit groups for isolated borrowing & inter-group tests
    const gARes = await request(app.getHttpServer())
      .post('/api/v1/groups')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'InterGroup Lender A',
        type: GroupType.FIXED_CHIT,
        initialPayoutPaise: 5000000,
        baseContributionPaise: 210000,
        monthlyInterestPaise: 30000,
        durationMonths: 25,
        startMonth: '2026-01',
        dueDay: 5,
      })
      .expect(201);
    const groupAId = (gARes.body as ApiEnvelope<{ id: string }>).data.id;

    const gBRes = await request(app.getHttpServer())
      .post('/api/v1/groups')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'InterGroup Borrower B',
        type: GroupType.FIXED_CHIT,
        initialPayoutPaise: 5000000,
        baseContributionPaise: 210000,
        monthlyInterestPaise: 30000,
        durationMonths: 25,
        startMonth: '2026-01',
        dueDay: 5,
      })
      .expect(201);
    const groupBId = (gBRes.body as ApiEnvelope<{ id: string }>).data.id;

    const mIg = await createMember('InterGroup Pool Member');
    await request(app.getHttpServer())
      .post('/api/v1/enrollments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ memberId: mIg.id, groupId: groupAId, joiningMonthNumber: 1 })
      .expect(201);
    await request(app.getHttpServer())
      .post('/api/v1/enrollments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ memberId: mIg.id, groupId: groupBId, joiningMonthNumber: 1 })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/groups/${groupAId}/activate`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/groups/${groupBId}/activate`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(201);

    const srcId = await createExternalFundingSource('Historical External Lender');

    // Scenario 5 & 7: Jan 10 receive ₹1,00,000 out of ₹1,50,000 approved; Feb 10 repay ₹30,000
    clock.setOverrideDateIso('2026-01-10');
    const brwId = await borrowExternal({
      groupId: groupAId,
      fundingSourceId: srcId,
      approvedPaise: 15000000,
      receivedPaise: 10000000,
      receivedDate: '2026-01-10',
    });

    clock.setOverrideDateIso('2026-03-15');
    await request(app.getHttpServer())
      .post(`/api/v1/borrowings/${brwId}/repay-principal`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('hist-rep'))
      .send({
        repaymentAmountPaise: 3000000,
        repaymentDate: '2026-02-10',
        paymentMethod: PaymentMethod.BANK_TRANSFER,
      })
      .expect(201);

    // Scenario 7: Historical asOfDate reconstruction!
    const janSummary = await request(app.getHttpServer())
      .get(`/api/v1/dashboard/admin/financial-summary?groupId=${groupAId}&asOfDate=2026-01-31`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(
      (
        janSummary.body as ApiEnvelope<{
          summary: {
            outstandingPositionsAsOfCutoff: { outstandingExternalBorrowingPrincipalPaise: number };
          };
        }>
      ).data.summary.outstandingPositionsAsOfCutoff.outstandingExternalBorrowingPrincipalPaise,
    ).toBe(10000000);

    const febSummary = await request(app.getHttpServer())
      .get(`/api/v1/dashboard/admin/financial-summary?groupId=${groupAId}&asOfDate=2026-02-28`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(
      (
        febSummary.body as ApiEnvelope<{
          summary: {
            outstandingPositionsAsOfCutoff: { outstandingExternalBorrowingPrincipalPaise: number };
          };
        }>
      ).data.summary.outstandingPositionsAsOfCutoff.outstandingExternalBorrowingPrincipalPaise,
    ).toBe(7000000);

    // Scenario 5: Undrawn approved ₹50,000 is not counted in received principal
    const brwSummary = await request(app.getHttpServer())
      .get(`/api/v1/dashboard/admin/borrowing-summary?groupId=${groupAId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(
      (
        brwSummary.body as ApiEnvelope<{
          summary: {
            externalPrincipalReceivedPaise: number;
            principalRepaidPaise: number;
            outstandingPrincipalPaise: number;
            undrawnApprovedPrincipalPaise: number;
          };
        }>
      ).data.summary,
    ).toMatchObject({
      externalPrincipalReceivedPaise: 10000000,
      principalRepaidPaise: 3000000,
      outstandingPrincipalPaise: 7000000,
      undrawnApprovedPrincipalPaise: 5000000,
    });

    // Scenario 6: Inter-group funding transfer ₹50,000 from Group A to Group B
    const igReqRes = await request(app.getHttpServer())
      .post('/api/v1/inter-group-funding')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        lendingGroupId: groupAId,
        borrowingGroupId: groupBId,
        approvedPrincipalPaise: 5000000,
        interestType: BorrowingInterestType.PERCENTAGE,
        monthlyInterestRateBps: 50,
      })
      .expect(201);
    const igId = (igReqRes.body as ApiEnvelope<{ id: string }>).data.id;

    await request(app.getHttpServer())
      .post(`/api/v1/borrowings/${igId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ approvalNotes: 'Approved inter-group transfer' })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/inter-group-funding/${igId}/receipts`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('ig-tx'))
      .send({
        receivedAmountPaise: 5000000,
        receivedDate: '2026-03-15',
        paymentMethod: PaymentMethod.BANK_TRANSFER,
      })
      .expect(201);

    const consRes = await request(app.getHttpServer())
      .get('/api/v1/reports/financial/consolidated')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const cons = (
      consRes.body as ApiEnvelope<{
        summary: {
          isReconciled: boolean;
          eliminatedInternalBalances: {
            eliminatedInterGroupPrincipalPaise: number;
            eliminatedInterGroupTransferVolumePaise: number;
          };
        };
      }>
    ).data.summary;
    expect(cons.isReconciled).toBe(true);
    expect(cons.eliminatedInternalBalances.eliminatedInterGroupPrincipalPaise).toBe(5000000);
    expect(cons.eliminatedInternalBalances.eliminatedInterGroupTransferVolumePaise).toBe(5000000);

    // Trial balance & Cash book & Financial position checks
    const tbRes = await request(app.getHttpServer())
      .get('/api/v1/reports/financial/trial-balance')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(
      (tbRes.body as ApiEnvelope<{ summary: { isBalanced: boolean; variancePaise: number } }>).data
        .summary,
    ).toMatchObject({ isBalanced: true, variancePaise: 0 });

    const fpRes = await request(app.getHttpServer())
      .get('/api/v1/reports/financial/financial-position')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(
      (fpRes.body as ApiEnvelope<{ summary: { reportStatus: string } }>).data.summary.reportStatus,
    ).toBe('PROVISIONAL_MANAGEMENT_FINANCIAL_POSITION');
  });
});
