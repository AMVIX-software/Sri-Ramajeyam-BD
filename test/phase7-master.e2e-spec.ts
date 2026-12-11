import { INestApplication, ValidationPipe } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { Test, TestingModule } from '@nestjs/testing';
import { getOptionsToken } from '@nestjs/throttler';
import * as cookieParser from 'cookie-parser';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { Model } from 'mongoose';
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
import { FundingSourceType } from '@/modules/funding-sources/enums/funding-source.enum';
import {
  AllocationMethod,
  CollectionSchedule,
  EarlyExitPenaltyType,
  FundChitEnrollmentStatus,
  FundChitExpenseCategory,
  FundChitSettlementStatus,
  FundChitTermStatus,
  FundInterestType,
  PendingSavingsSettlementMethod,
} from '@/modules/fund-chit/common/enums/fund-chit.enum';
import {
  FinancialLedger,
  FinancialLedgerDocument,
} from '@/modules/ledger/schemas/financial-ledger.schema';
import { PaymentMethod } from '@/modules/payments/enums/payment.enum';
import { Receipt, ReceiptDocument } from '@/modules/receipts/schemas/receipt.schema';
import { UserRole } from '@/modules/users/enums/user-role.enum';
import { UserStatus } from '@/modules/users/enums/user-status.enum';
import { User, UserDocument } from '@/modules/users/schemas/user.schema';

jest.setTimeout(240000);

interface ApiEnvelope<T> {
  success: boolean;
  message: string;
  data: T;
}

describe('Phase 7 — Fund Chit Management System Master E2E', () => {
  let replSet: MongoMemoryReplSet;
  let app: INestApplication<App>;
  let clock: BusinessClockService;
  let userModel: Model<UserDocument>;
  let ledgerModel: Model<FinancialLedgerDocument>;
  let receiptModel: Model<ReceiptDocument>;

  const capturedOtps = new Map<string, string>();
  const ADMIN_PHONE = '+919000000701';
  const ADMIN_PASS = 'AdminPhase7Pass@2026';

  let adminToken = '';
  let phoneCounter = 9876570100;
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

  async function createActiveMonthlyTerm(params: {
    groupName: string;
    startDate: string;
    durationCycles?: number;
    monthlyCollectionDay?: number;
    penaltyAmountPaise?: number;
    savingsInterestRateBps?: number;
    earlyExitPenaltyType?: EarlyExitPenaltyType;
    earlyExitPenaltyValue?: number;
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
        monthlyCollectionDay: params.monthlyCollectionDay ?? Number(params.startDate.slice(8, 10)),
        savingsInterestRateBps: params.savingsInterestRateBps ?? 100,
        penaltyAmountPaise: params.penaltyAmountPaise ?? 20000,
        earlyExitPenaltyType: params.earlyExitPenaltyType ?? EarlyExitPenaltyType.FIXED_AMOUNT,
        earlyExitPenaltyValue: params.earlyExitPenaltyValue ?? 100000,
      })
      .expect(201);
    const termId = (termRes.body as ApiEnvelope<{ id: string }>).data.id;

    await request(app.getHttpServer())
      .post(`/api/v1/fund-chit/terms/${termId}/activate`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ activationNotes: 'Activated for automated E2E verification' })
      .expect(201);

    return { groupId, termId };
  }

  /**
   * Legitimately funds a Fund Chit group/term via Phase 6 external borrowing (no fabricated cash).
   */
  async function fundTermViaExternalBorrowing(
    groupId: string,
    termId: string,
    amountPaise: number,
  ): Promise<void> {
    const receiptDate = clock.getTodayIstIsoDate();
    const srcRes = await request(app.getHttpServer())
      .post('/api/v1/funding-sources')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: `Liquidity Lender ${idempCounter}`,
        sourceType: FundingSourceType.ORGANIZATION,
        phoneNumber: nextPhone(),
      })
      .expect(201);
    const fundingSourceId = (srcRes.body as ApiEnvelope<{ id: string }>).data.id;

    const brwRes = await request(app.getHttpServer())
      .post('/api/v1/borrowings')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        borrowingGroupId: groupId,
        termId,
        sourceType: BorrowingSourceType.EXTERNAL,
        fundingSourceId,
        approvedPrincipalPaise: amountPaise,
        interestType: BorrowingInterestType.PERCENTAGE,
        monthlyInterestRateBps: 50,
        purpose: 'Term liquidity backing for settlements/distributions',
      })
      .expect(201);
    const borrowingId = (brwRes.body as ApiEnvelope<{ id: string }>).data.id;

    await request(app.getHttpServer())
      .post(`/api/v1/borrowings/${borrowingId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ approvalNotes: 'Approved standby facility' })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/borrowings/${borrowingId}/receipts`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('brw-rcp'))
      .send({
        receivedAmountPaise: amountPaise,
        receivedDate: receiptDate,
        paymentMethod: PaymentMethod.BANK_TRANSFER,
        referenceNumber: `BRW-${idempCounter}`,
      })
      .expect(201);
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

    await userModel.syncIndexes();
    await userModel.create({
      name: 'Phase 7 Seeded Admin',
      phoneNumber: ADMIN_PHONE,
      passwordHash: await hashPassword(ADMIN_PASS),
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
    clock.setOverrideDateIso(null);
  });

  afterAll(async () => {
    clock.setOverrideDateIso(null);
    await app.close();
    await replSet.stop();
  });

  it('Scenario 1: Complete savings-only maturity (₹4,000 × 25 = ₹1,00,000, max ₹13,000, benefit ₹11,000, settle ₹1,11,000)', async () => {
    clock.setOverrideDateIso('2028-11-10');
    const { groupId, termId } = await createActiveMonthlyTerm({
      groupName: 'Scenario 1 Savings Only Group',
      startDate: '2026-11-05',
      durationCycles: 25,
    });

    const member = await createMember('Mangal Savings Only', true);
    const enrRes = await request(app.getHttpServer())
      .post('/api/v1/fund-chit/enrollments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        memberId: member.id,
        termId,
        savingsAmountPaise: 400000,
      })
      .expect(201);
    const enrollmentId = (enrRes.body as ApiEnvelope<{ id: string }>).data.id;

    // Pay all 25 cycles (₹1,00,000)
    await request(app.getHttpServer())
      .post('/api/v1/fund-chit/payments')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('s1-pay'))
      .send({
        enrollmentId,
        receivedAmountPaise: 10000000,
        paymentDate: '2028-11-06',
        paymentMethod: PaymentMethod.BANK_TRANSFER,
        allocationMethod: AllocationMethod.OLDEST_THEN_ADVANCE,
      })
      .expect(201);

    // Legitimately supply ₹15,000 interest liquidity via external borrowing
    await fundTermViaExternalBorrowing(groupId, termId, 1500000);

    await request(app.getHttpServer())
      .post(`/api/v1/fund-chit/terms/${termId}/mature`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Completed 25 cycles' })
      .expect(201);

    const calcRes = await request(app.getHttpServer())
      .post('/api/v1/fund-chit/savings-interest/calculate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ enrollmentId })
      .expect(201);
    const calcData = (
      calcRes.body as ApiEnvelope<{
        id: string;
        maximumCalculatedInterestPaise: number;
        totalPaidSavingsPaise: number;
      }>
    ).data;
    expect(calcData.totalPaidSavingsPaise).toBe(10000000);
    expect(calcData.maximumCalculatedInterestPaise).toBe(1300000); // ₹13,000

    await request(app.getHttpServer())
      .post('/api/v1/fund-chit/benefits/individual-approval')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        maturityCalculationId: calcData.id,
        approvedBenefitPaise: 1100000, // ₹11,000
        reason: 'Approved ₹11,000 benefit',
        confirmProfitShortfall: true,
        fundingPlan: 'Backed by external standby liquidity facility',
      })
      .expect(201);

    const genSetRes = await request(app.getHttpServer())
      .post('/api/v1/fund-chit/maturity/generate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ enrollmentId })
      .expect(201);
    const settlement = (
      genSetRes.body as ApiEnvelope<{
        settlements: Array<{ id: string; netMaturityPayablePaise: number }>;
      }>
    ).data.settlements[0]!;
    expect(settlement.netMaturityPayablePaise).toBe(11100000); // ₹1,11,000

    await request(app.getHttpServer())
      .post(`/api/v1/fund-chit/settlements/${settlement.id}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ approvalNotes: 'Approved full maturity payout' })
      .expect(201);

    const paySetRes = await request(app.getHttpServer())
      .post(`/api/v1/fund-chit/settlements/${settlement.id}/payments`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('s1-set-pay'))
      .send({
        paidAmountPaise: 11100000,
        paymentDate: '2028-11-08',
        paymentMethod: PaymentMethod.BANK_TRANSFER,
      })
      .expect(201);

    const setPayData = (
      paySetRes.body as ApiEnvelope<{
        settlementStatus: FundChitSettlementStatus;
        receiptId: string;
        ledgerTransactionId: string;
      }>
    ).data;
    expect(setPayData.settlementStatus).toBe(FundChitSettlementStatus.SETTLED);

    const enrCheck = await request(app.getHttpServer())
      .get(`/api/v1/fund-chit/enrollments/${enrollmentId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect((enrCheck.body as ApiEnvelope<{ status: FundChitEnrollmentStatus }>).data.status).toBe(
      FundChitEnrollmentStatus.SETTLED,
    );

    const receipt = await receiptModel.findById(setPayData.receiptId).exec();
    expect(receipt).not.toBeNull();
    expect(receipt?.receivedAmountPaise).toBe(11100000);

    const ledger = await ledgerModel.findById(setPayData.ledgerTransactionId).exec();
    expect(ledger).not.toBeNull();
  });

  it('Scenario 2 & 3: Pending final installment (Method A = ₹1,07,000 with zero imaginary deductions; Method B = collect ₹4,000 then ₹1,11,000)', async () => {
    clock.setOverrideDateIso('2028-11-10');
    const { groupId, termId } = await createActiveMonthlyTerm({
      groupName: 'Scenario 2 & 3 Pending Final Group',
      startDate: '2026-11-05',
      durationCycles: 25,
    });

    const mA = await createMember('Member Method A');
    const mB = await createMember('Member Method B');

    const eARes = await request(app.getHttpServer())
      .post('/api/v1/fund-chit/enrollments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ memberId: mA.id, termId, savingsAmountPaise: 400000 })
      .expect(201);
    const eAId = (eARes.body as ApiEnvelope<{ id: string }>).data.id;

    const eBRes = await request(app.getHttpServer())
      .post('/api/v1/fund-chit/enrollments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ memberId: mB.id, termId, savingsAmountPaise: 400000 })
      .expect(201);
    const eBId = (eBRes.body as ApiEnvelope<{ id: string }>).data.id;

    // Pay 24 installments (₹96,000) for both A and B
    await request(app.getHttpServer())
      .post('/api/v1/fund-chit/payments')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('s2-payA'))
      .send({
        enrollmentId: eAId,
        receivedAmountPaise: 9600000,
        paymentDate: '2028-11-06',
        paymentMethod: PaymentMethod.CASH,
        allocationMethod: AllocationMethod.OLDEST_THEN_ADVANCE,
      })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/fund-chit/payments')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('s3-payB'))
      .send({
        enrollmentId: eBId,
        receivedAmountPaise: 9600000,
        paymentDate: '2028-11-06',
        paymentMethod: PaymentMethod.CASH,
        allocationMethod: AllocationMethod.OLDEST_THEN_ADVANCE,
      })
      .expect(201);

    await fundTermViaExternalBorrowing(groupId, termId, 3000000);

    await request(app.getHttpServer())
      .post(`/api/v1/fund-chit/terms/${termId}/mature`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({})
      .expect(201);

    // Scenario 2 — Method A: ₹96,000 paid + ₹11,000 benefit = ₹1,07,000 (NO imaginary ₹20,000 deduction!)
    const calcARes = await request(app.getHttpServer())
      .post('/api/v1/fund-chit/savings-interest/calculate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ enrollmentId: eAId })
      .expect(201);
    const calcAId = (calcARes.body as ApiEnvelope<{ id: string }>).data.id;

    await request(app.getHttpServer())
      .post('/api/v1/fund-chit/benefits/individual-approval')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        maturityCalculationId: calcAId,
        approvedBenefitPaise: 1100000,
        reason: 'Approved ₹11,000 benefit',
        confirmProfitShortfall: true,
        fundingPlan: 'External standby facility',
      })
      .expect(201);

    const previewARes = await request(app.getHttpServer())
      .post('/api/v1/fund-chit/maturity/preview')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        enrollmentId: eAId,
        pendingSavingsSettlementMethod: PendingSavingsSettlementMethod.DEDUCT_UNPAID_SAVINGS,
      })
      .expect(201);
    const previewA = (
      previewARes.body as ApiEnvelope<{
        preview: {
          grossScheduledMaturityPaise: number;
          savingsDeductionPaise: number;
          fundPrincipalDeductionPaise: number;
          fundInterestDeductionPaise: number;
          penaltyDeductionPaise: number;
          netCashPayablePaise: number;
        };
      }>
    ).data.preview;
    expect(previewA.grossScheduledMaturityPaise).toBe(11100000);
    expect(previewA.savingsDeductionPaise).toBe(400000);
    expect(previewA.fundPrincipalDeductionPaise).toBe(0);
    expect(previewA.fundInterestDeductionPaise).toBe(0);
    expect(previewA.penaltyDeductionPaise).toBe(0);
    expect(previewA.netCashPayablePaise).toBe(10700000); // ₹1,07,000

    // Scenario 3 — Method B: Collect remaining ₹4,000 first, then settle ₹1,11,000
    await request(app.getHttpServer())
      .post('/api/v1/fund-chit/payments')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('s3-final'))
      .send({
        enrollmentId: eBId,
        receivedAmountPaise: 400000,
        paymentDate: '2028-11-07',
        paymentMethod: PaymentMethod.UPI,
        allocationMethod: AllocationMethod.OLDEST_THEN_ADVANCE,
      })
      .expect(201);

    const calcBRes = await request(app.getHttpServer())
      .post('/api/v1/fund-chit/savings-interest/calculate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ enrollmentId: eBId })
      .expect(201);
    const calcBId = (calcBRes.body as ApiEnvelope<{ id: string }>).data.id;

    await request(app.getHttpServer())
      .post('/api/v1/fund-chit/benefits/individual-approval')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        maturityCalculationId: calcBId,
        approvedBenefitPaise: 1100000,
        reason: 'Approved ₹11,000 benefit after full collection',
        confirmProfitShortfall: true,
        fundingPlan: 'External standby facility',
      })
      .expect(201);

    const previewBRes = await request(app.getHttpServer())
      .post('/api/v1/fund-chit/maturity/preview')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        enrollmentId: eBId,
        pendingSavingsSettlementMethod:
          PendingSavingsSettlementMethod.COLLECT_PENDING_SAVINGS_FIRST,
      })
      .expect(201);
    expect(
      (previewBRes.body as ApiEnvelope<{ preview: { netCashPayablePaise: number } }>).data.preview
        .netCashPayablePaise,
    ).toBe(11100000);
  });

  it('Scenario 4 & 5: Recurring overdue penalties (₹12,000 + ₹1,200) & Partial payment deadline (Jan 5 -> Jan 8 -> Jan 12 -> Jan 20)', async () => {
    clock.setOverrideDateIso('2027-03-25');
    const { termId } = await createActiveMonthlyTerm({
      groupName: 'Scenario 4 & 5 Penalties & Deadlines',
      startDate: '2027-01-05',
      durationCycles: 6,
      penaltyAmountPaise: 20000, // ₹200
    });

    const m4 = await createMember('Overdue Member');
    const m5 = await createMember('Partial Window Member');

    const e4Res = await request(app.getHttpServer())
      .post('/api/v1/fund-chit/enrollments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ memberId: m4.id, termId, savingsAmountPaise: 400000 })
      .expect(201);
    const e4Id = (e4Res.body as ApiEnvelope<{ id: string }>).data.id;

    const e5Res = await request(app.getHttpServer())
      .post('/api/v1/fund-chit/enrollments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ memberId: m5.id, termId, savingsAmountPaise: 400000 })
      .expect(201);
    const e5Id = (e5Res.body as ApiEnvelope<{ id: string }>).data.id;

    // Generate cycles 1..3 obligations (Jan 5, Feb 5, Mar 5)
    await request(app.getHttpServer())
      .post('/api/v1/fund-chit/obligations/generate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ termId, upToCycleNumber: 3 })
      .expect(201);

    // Scenario 5: Partial payments on Cycle 1 for e5 on Jan 8 and Jan 12
    await request(app.getHttpServer())
      .post('/api/v1/fund-chit/payments')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('s5-p1'))
      .send({
        enrollmentId: e5Id,
        receivedAmountPaise: 100000,
        paymentDate: '2027-01-08',
        paymentMethod: PaymentMethod.CASH,
        allocationMethod: AllocationMethod.MANUAL,
        allocations: [{ cycleNumber: 1, allocatedAmountPaise: 100000 }],
      })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/fund-chit/payments')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('s5-p2'))
      .send({
        enrollmentId: e5Id,
        receivedAmountPaise: 100000,
        paymentDate: '2027-01-12',
        paymentMethod: PaymentMethod.CASH,
        allocationMethod: AllocationMethod.MANUAL,
        allocations: [{ cycleNumber: 1, allocatedAmountPaise: 100000 }],
      })
      .expect(201);

    const obls5Res = await request(app.getHttpServer())
      .get(`/api/v1/fund-chit/enrollments/${e5Id}/obligations`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const c1Obl5 = (
      obls5Res.body as ApiEnvelope<
        Array<{ cycleNumber: number; effectivePaymentDeadline: string; penaltyStartDate: string }>
      >
    ).data.find((o) => o.cycleNumber === 1)!;
    expect(c1Obl5.effectivePaymentDeadline).toBe('2027-01-20');
    expect(c1Obl5.penaltyStartDate).toBe('2027-01-21');

    // Verify 0 penalty on Jan 20 for e5
    const penJan20 = await request(app.getHttpServer())
      .post('/api/v1/fund-chit/penalties/preview')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ termId, enrollmentId: e5Id, asOfDate: '2027-01-20' })
      .expect(201);
    expect(
      (penJan20.body as ApiEnvelope<{ pendingAssessmentCount: number }>).data
        .pendingAssessmentCount,
    ).toBe(0);

    // Scenario 4: Generate penalties as of 2027-03-21 for e4 (3 missed cycles -> 6 assessments * ₹200 = ₹1,200)
    const genPenRes = await request(app.getHttpServer())
      .post('/api/v1/fund-chit/penalties/generate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ termId, enrollmentId: e4Id, asOfDate: '2027-03-21' })
      .expect(201);
    const penData = (
      genPenRes.body as ApiEnvelope<{ assessedCount: number; totalAssessedPaise: number }>
    ).data;
    expect(penData.assessedCount).toBe(6);
    expect(penData.totalAssessedPaise).toBe(120000); // ₹1,200

    const sum4Res = await request(app.getHttpServer())
      .get(`/api/v1/fund-chit/enrollments/${e4Id}/summary`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const sum4 = (
      sum4Res.body as ApiEnvelope<{
        savings: { outstandingSavingsPaise: number };
        penalties: { outstandingPenaltiesPaise: number };
      }>
    ).data;
    expect(sum4.savings.outstandingSavingsPaise).toBe(1200000); // ₹12,000
    expect(sum4.penalties.outstandingPenaltiesPaise).toBe(120000); // ₹1,200
  });

  it('Scenario 6, 7 & 8: Negotiated fund request + ₹1,00,000 reducing balance (₹3,850 interest) + Fixed interest partial distribution (₹500 -> ₹250)', async () => {
    clock.setOverrideDateIso('2027-09-10');
    const { groupId, termId } = await createActiveMonthlyTerm({
      groupName: 'Scenario 6-8 Fund Request & Interest Group',
      startDate: '2027-01-05',
      durationCycles: 12,
    });

    await fundTermViaExternalBorrowing(groupId, termId, 30000000);

    const m6 = await createMember('Negotiating Member', true);
    const m6Token = await loginAsMember(m6.phoneRaw);

    const e6Res = await request(app.getHttpServer())
      .post('/api/v1/fund-chit/enrollments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ memberId: m6.id, termId, savingsAmountPaise: 500000 })
      .expect(201);
    const e6Id = (e6Res.body as ApiEnvelope<{ id: string }>).data.id;

    // Scenario 6: Member requests ₹50,000, Admin proposes ₹30,000
    const req6Res = await request(app.getHttpServer())
      .post('/api/v1/fund-chit/fund-requests')
      .set('Authorization', `Bearer ${m6Token}`)
      .send({ enrollmentId: e6Id, requestedAmountPaise: 5000000 })
      .expect(201);
    const req6Id = (req6Res.body as ApiEnvelope<{ id: string }>).data.id;

    await request(app.getHttpServer())
      .post(`/api/v1/fund-chit/fund-requests/${req6Id}/propose`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        proposedAmountPaise: 3000000, // ₹30,000
        proposedInterestType: FundInterestType.PERCENTAGE,
        proposedInterestRateBps: 100,
      })
      .expect(201);

    // Attempt approval before member acceptance -> must be rejected (400)
    await request(app.getHttpServer())
      .post(`/api/v1/fund-chit/fund-requests/${req6Id}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ duesOverrideReason: 'Test override' })
      .expect(400);

    // Member accepts terms version 1
    await request(app.getHttpServer())
      .post(`/api/v1/fund-chit/fund-requests/${req6Id}/accept`)
      .set('Authorization', `Bearer ${m6Token}`)
      .send({ termsVersion: 1 })
      .expect(201);

    const app6Res = await request(app.getHttpServer())
      .post(`/api/v1/fund-chit/fund-requests/${req6Id}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ duesOverrideReason: 'Approved with override' })
      .expect(201);
    const ag6Id = (app6Res.body as ApiEnvelope<{ agreementId: string }>).data.agreementId;

    await request(app.getHttpServer())
      .post(`/api/v1/fund-chit/fund-agreements/${ag6Id}/distributions`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('s6-dist'))
      .send({
        distributedAmountPaise: 3000000,
        distributionDate: '2027-01-06',
        paymentMethod: PaymentMethod.BANK_TRANSFER,
      })
      .expect(201);

    // Scenario 7: Complete ₹1,00,000 reducing balance interest example (total = ₹3,850)
    const m7 = await createMember('Reducing Balance Member', true);
    const e7Res = await request(app.getHttpServer())
      .post('/api/v1/fund-chit/enrollments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ memberId: m7.id, termId, savingsAmountPaise: 500000 })
      .expect(201);
    const e7Id = (e7Res.body as ApiEnvelope<{ id: string }>).data.id;

    const req7Res = await request(app.getHttpServer())
      .post('/api/v1/fund-chit/fund-requests')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ enrollmentId: e7Id, requestedAmountPaise: 10000000 })
      .expect(201);
    const req7Id = (req7Res.body as ApiEnvelope<{ id: string }>).data.id;

    await request(app.getHttpServer())
      .post(`/api/v1/fund-chit/fund-requests/${req7Id}/propose`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        proposedAmountPaise: 10000000,
        proposedInterestType: FundInterestType.PERCENTAGE,
        proposedInterestRateBps: 100,
      })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/fund-chit/fund-requests/${req7Id}/accept`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ termsVersion: 1, acceptanceEvidence: 'Signed offline consent form' })
      .expect(201);
    const app7Res = await request(app.getHttpServer())
      .post(`/api/v1/fund-chit/fund-requests/${req7Id}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ duesOverrideReason: 'Approved ₹1,00,000' })
      .expect(201);
    const ag7Id = (app7Res.body as ApiEnvelope<{ agreementId: string }>).data.agreementId;

    // Cycle 1: +₹50,000; Cycle 2: +₹30,000; Cycle 3: +₹20,000
    await request(app.getHttpServer())
      .post(`/api/v1/fund-chit/fund-agreements/${ag7Id}/distributions`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('s7-d1'))
      .send({
        distributedAmountPaise: 5000000,
        distributionDate: '2027-01-06',
        paymentMethod: PaymentMethod.BANK_TRANSFER,
      })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/fund-chit/fund-agreements/${ag7Id}/distributions`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('s7-d2'))
      .send({
        distributedAmountPaise: 3000000,
        distributionDate: '2027-02-06',
        paymentMethod: PaymentMethod.BANK_TRANSFER,
      })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/fund-chit/fund-agreements/${ag7Id}/distributions`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('s7-d3'))
      .send({
        distributedAmountPaise: 2000000,
        distributionDate: '2027-03-06',
        paymentMethod: PaymentMethod.BANK_TRANSFER,
      })
      .expect(201);

    // Repayments: Cycle 4: -₹25,000; Cycle 5: -₹25,000; Cycle 6: -₹20,000; Cycle 7: -₹30,000
    const repays = [
      { amount: 2500000, date: '2027-04-06' },
      { amount: 2500000, date: '2027-05-06' },
      { amount: 2000000, date: '2027-06-06' },
      { amount: 3000000, date: '2027-07-06' },
    ];
    for (const r of repays) {
      await request(app.getHttpServer())
        .post('/api/v1/fund-chit/principal-repayments')
        .set('Authorization', `Bearer ${adminToken}`)
        .set('Idempotency-Key', nextIdempKey('s7-rep'))
        .send({
          enrollmentId: e7Id,
          fundAgreementId: ag7Id,
          repaymentAmountPaise: r.amount,
          repaymentDate: r.date,
          paymentMethod: PaymentMethod.BANK_TRANSFER,
        })
        .expect(201);
    }

    await request(app.getHttpServer())
      .post('/api/v1/fund-chit/fund-interest/generate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ termId, fundAgreementId: ag7Id, upToCycleNumber: 8 })
      .expect(201);

    const stmt7Res = await request(app.getHttpServer())
      .get(`/api/v1/fund-chit/fund-agreements/${ag7Id}/statement`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(
      (stmt7Res.body as ApiEnvelope<{ totals: { totalAccruedInterestPaise: number } }>).data.totals
        .totalAccruedInterestPaise,
    ).toBe(385000); // ₹3,850

    // Scenario 8: Fixed interest partial distribution (₹1,00,000 approved, ₹1,000 fixed, distribute ₹50,000 -> ₹500; repay ₹25,000 -> ₹250)
    const req8Res = await request(app.getHttpServer())
      .post('/api/v1/fund-chit/fund-requests')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ enrollmentId: e7Id, requestedAmountPaise: 10000000 })
      .expect(201);
    const req8Id = (req8Res.body as ApiEnvelope<{ id: string }>).data.id;

    await request(app.getHttpServer())
      .post(`/api/v1/fund-chit/fund-requests/${req8Id}/propose`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        proposedAmountPaise: 10000000,
        proposedInterestType: FundInterestType.FIXED_AMOUNT,
        proposedFixedInterestPaise: 100000, // ₹1,000
      })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/fund-chit/fund-requests/${req8Id}/accept`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ termsVersion: 1, acceptanceEvidence: 'Signed form' })
      .expect(201);
    const app8Res = await request(app.getHttpServer())
      .post(`/api/v1/fund-chit/fund-requests/${req8Id}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ duesOverrideReason: 'Approved fixed interest facility' })
      .expect(201);
    const ag8Id = (app8Res.body as ApiEnvelope<{ agreementId: string }>).data.agreementId;

    await request(app.getHttpServer())
      .post(`/api/v1/fund-chit/fund-agreements/${ag8Id}/distributions`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('s8-d1'))
      .send({
        distributedAmountPaise: 5000000,
        distributionDate: '2027-01-06',
        paymentMethod: PaymentMethod.BANK_TRANSFER,
      })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/fund-chit/principal-repayments')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('s8-r1'))
      .send({
        enrollmentId: e7Id,
        fundAgreementId: ag8Id,
        repaymentAmountPaise: 2500000,
        repaymentDate: '2027-02-06',
        paymentMethod: PaymentMethod.BANK_TRANSFER,
      })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/fund-chit/fund-interest/generate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ termId, fundAgreementId: ag8Id, upToCycleNumber: 3 })
      .expect(201);

    const dues8Res = await request(app.getHttpServer())
      .get(`/api/v1/fund-chit/fund-agreements/${ag8Id}/interest-dues`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const dues8 = (
      dues8Res.body as ApiEnvelope<
        Array<{ interestCycleNumber: number; roundedInterestPaise: number }>
      >
    ).data;
    expect(dues8.find((d) => d.interestCycleNumber === 2)?.roundedInterestPaise).toBe(50000);
    expect(dues8.find((d) => d.interestCycleNumber === 3)?.roundedInterestPaise).toBe(25000);
  });

  it('Scenario 9: Actual fund deductions at maturity (₹96,000 + ₹11,000 - ₹20,000 - ₹1,500 - ₹500 = ₹85,000) and non-cash offsets reduce actual receivables', async () => {
    clock.setOverrideDateIso('2027-07-01');
    const { groupId, termId } = await createActiveMonthlyTerm({
      groupName: 'Scenario 9 Actual Deductions Group',
      startDate: '2027-01-05',
      durationCycles: 6,
      penaltyAmountPaise: 50000, // ₹500
      savingsInterestRateBps: 400, // 4% -> max interest ₹15,680 so ₹11,000 benefit is within cap
    });

    await fundTermViaExternalBorrowing(groupId, termId, 15000000);

    const m9 = await createMember('Member With Liabilities');
    const e9Res = await request(app.getHttpServer())
      .post('/api/v1/fund-chit/enrollments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ memberId: m9.id, termId, savingsAmountPaise: 2000000 }) // ₹20,000 * 6 = ₹1,20,000; pay 4.8x -> ₹96,000
      .expect(201);
    const e9Id = (e9Res.body as ApiEnvelope<{ id: string }>).data.id;

    // Pay ₹96,000 across cycles 1..5 (leaving ₹4,000 on cycle 5 and ₹20,000 on cycle 6 -> ₹24,000 unpaid; actually pay ₹96,000)
    await request(app.getHttpServer())
      .post('/api/v1/fund-chit/payments')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('s9-sav'))
      .send({
        enrollmentId: e9Id,
        receivedAmountPaise: 9600000,
        paymentDate: '2027-01-06',
        paymentMethod: PaymentMethod.BANK_TRANSFER,
        allocationMethod: AllocationMethod.OLDEST_THEN_ADVANCE,
      })
      .expect(201);

    // Fund agreement: ₹20,000 principal at 7.5% (750 bps) on cycle 1 -> cycle 2 interest = ₹1,500
    const reqRes = await request(app.getHttpServer())
      .post('/api/v1/fund-chit/fund-requests')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ enrollmentId: e9Id, requestedAmountPaise: 2000000 })
      .expect(201);
    const reqId = (reqRes.body as ApiEnvelope<{ id: string }>).data.id;

    await request(app.getHttpServer())
      .post(`/api/v1/fund-chit/fund-requests/${reqId}/propose`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        proposedAmountPaise: 2000000,
        proposedInterestType: FundInterestType.PERCENTAGE,
        proposedInterestRateBps: 750,
      })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/fund-chit/fund-requests/${reqId}/accept`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ termsVersion: 1, acceptanceEvidence: 'Signed' })
      .expect(201);
    const appRes = await request(app.getHttpServer())
      .post(`/api/v1/fund-chit/fund-requests/${reqId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ duesOverrideReason: 'Approved' })
      .expect(201);
    const agId = (appRes.body as ApiEnvelope<{ agreementId: string }>).data.agreementId;

    await request(app.getHttpServer())
      .post(`/api/v1/fund-chit/fund-agreements/${agId}/distributions`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('s9-dist'))
      .send({
        distributedAmountPaise: 2000000,
        distributionDate: '2027-01-06',
        paymentMethod: PaymentMethod.BANK_TRANSFER,
      })
      .expect(201);

    // Generate cycle 2 interest (₹1,500 due Feb 5, penalty starts Feb 21)
    await request(app.getHttpServer())
      .post('/api/v1/fund-chit/fund-interest/generate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ termId, fundAgreementId: agId, upToCycleNumber: 2 })
      .expect(201);

    // Generate 1 penalty (₹500) as of Feb 22 on cycle 2 interest due
    await request(app.getHttpServer())
      .post('/api/v1/fund-chit/penalties/generate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ termId, enrollmentId: e9Id, asOfDate: '2027-02-22' })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/fund-chit/terms/${termId}/mature`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({})
      .expect(201);

    const calcRes = await request(app.getHttpServer())
      .post('/api/v1/fund-chit/savings-interest/calculate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ enrollmentId: e9Id })
      .expect(201);
    const calcId = (calcRes.body as ApiEnvelope<{ id: string }>).data.id;

    await request(app.getHttpServer())
      .post('/api/v1/fund-chit/benefits/individual-approval')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        maturityCalculationId: calcId,
        approvedBenefitPaise: 1100000, // ₹11,000
        reason: 'Approved ₹11,000 benefit',
        confirmProfitShortfall: true,
        fundingPlan: 'Standby facility',
      })
      .expect(201);

    const genSet = await request(app.getHttpServer())
      .post('/api/v1/fund-chit/maturity/generate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ enrollmentId: e9Id })
      .expect(201);
    const settlement = (
      genSet.body as ApiEnvelope<{
        settlements: Array<{
          id: string;
          fundPrincipalDeductionPaise: number;
          fundInterestDeductionPaise: number;
          penaltyDeductionPaise: number;
          netMaturityPayablePaise: number;
        }>;
      }>
    ).data.settlements[0]!;
    expect(settlement.fundPrincipalDeductionPaise).toBe(2000000);
    expect(settlement.fundInterestDeductionPaise).toBe(150000);
    expect(settlement.penaltyDeductionPaise).toBe(50000);
    expect(settlement.netMaturityPayablePaise).toBe(8500000); // ₹85,000

    await request(app.getHttpServer())
      .post(`/api/v1/fund-chit/settlements/${settlement.id}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({})
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/fund-chit/settlements/${settlement.id}/apply-offsets`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('s9-off'))
      .expect(201);

    // Verify actual fund agreement outstanding principal is now 0
    const agAfter = await request(app.getHttpServer())
      .get(`/api/v1/fund-chit/fund-agreements/${agId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(
      (agAfter.body as ApiEnvelope<{ outstandingPrincipalPaise: number }>).data
        .outstandingPrincipalPaise,
    ).toBe(0);

    await request(app.getHttpServer())
      .post(`/api/v1/fund-chit/settlements/${settlement.id}/payments`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('s9-pay'))
      .send({
        paidAmountPaise: 8500000,
        paymentDate: '2027-07-01',
        paymentMethod: PaymentMethod.BANK_TRANSFER,
      })
      .expect(201);
  });

  it('Scenario 10 & 11: Partial maturity settlement + additional interest + Term renewal preserving old pending liabilities', async () => {
    clock.setOverrideDateIso('2027-07-01');
    const { groupId, termId: term1Id } = await createActiveMonthlyTerm({
      groupName: 'Scenario 10 & 11 Renewal Group',
      startDate: '2027-01-05',
      durationCycles: 6,
      savingsInterestRateBps: 400, // max interest = 15,000 * 4% * 21 = ₹12,600 so ₹10,000 benefit is valid
    });

    const m10 = await createMember('Partial Settlement Member');
    const e10Res = await request(app.getHttpServer())
      .post('/api/v1/fund-chit/enrollments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ memberId: m10.id, termId: term1Id, savingsAmountPaise: 1500000 }) // 15k * 6 = 90k
      .expect(201);
    const e10Id = (e10Res.body as ApiEnvelope<{ id: string }>).data.id;

    await request(app.getHttpServer())
      .post('/api/v1/fund-chit/payments')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('s10-sav'))
      .send({
        enrollmentId: e10Id,
        receivedAmountPaise: 9000000, // ₹90,000 cash
        paymentDate: '2027-01-06',
        paymentMethod: PaymentMethod.BANK_TRANSFER,
        allocationMethod: AllocationMethod.OLDEST_THEN_ADVANCE,
      })
      .expect(201);

    // Spend ₹30,000 via approved expense so Term 1 has exactly ₹60,000 available cash!
    const expRes = await request(app.getHttpServer())
      .post('/api/v1/fund-chit/expenses')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        termId: term1Id,
        expenseCategory: FundChitExpenseCategory.OPERATIONAL,
        description: 'Group operational expense reducing available cash to ₹60,000',
        expenseAmountPaise: 3000000,
        expenseDate: '2027-02-01',
        paymentMethod: PaymentMethod.BANK_TRANSFER,
      })
      .expect(201);
    const expId = (expRes.body as ApiEnvelope<{ id: string }>).data.id;
    await request(app.getHttpServer())
      .post(`/api/v1/fund-chit/expenses/${expId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({})
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/fund-chit/expenses/${expId}/post`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('s10-exp'))
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/fund-chit/terms/${term1Id}/mature`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({})
      .expect(201);

    const calcRes = await request(app.getHttpServer())
      .post('/api/v1/fund-chit/savings-interest/calculate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ enrollmentId: e10Id })
      .expect(201);
    const calcId = (calcRes.body as ApiEnvelope<{ id: string }>).data.id;

    await request(app.getHttpServer())
      .post('/api/v1/fund-chit/benefits/individual-approval')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        maturityCalculationId: calcId,
        approvedBenefitPaise: 1000000, // ₹10,000 -> total maturity ₹1,00,000
        reason: 'Approved ₹10,000 benefit',
        confirmProfitShortfall: true,
        fundingPlan: 'Will settle remaining ₹40,000 once funds collected',
      })
      .expect(201);

    const genSet = await request(app.getHttpServer())
      .post('/api/v1/fund-chit/maturity/generate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ enrollmentId: e10Id })
      .expect(201);
    const settlementId = (genSet.body as ApiEnvelope<{ settlements: Array<{ id: string }> }>).data
      .settlements[0]!.id;

    await request(app.getHttpServer())
      .post(`/api/v1/fund-chit/settlements/${settlementId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({})
      .expect(201);

    // Partial settlement payment of ₹60,000 (leaving ₹40,000 pending)
    await request(app.getHttpServer())
      .post(`/api/v1/fund-chit/settlements/${settlementId}/payments`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('s10-part'))
      .send({
        paidAmountPaise: 6000000,
        paymentDate: '2027-07-01',
        paymentMethod: PaymentMethod.BANK_TRANSFER,
      })
      .expect(201);

    // Admin approves explicit ₹400 additional settlement interest (separate from approvedBenefitPaise)
    const addIntRes = await request(app.getHttpServer())
      .post(`/api/v1/fund-chit/settlements/${settlementId}/approve-additional-interest`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('s10-addint'))
      .send({
        additionalInterestPaise: 40000,
        reason: 'Approved 1% additional settlement interest on ₹40,000 delayed maturity',
      })
      .expect(201);
    const updatedSet = (
      addIntRes.body as ApiEnvelope<{
        approvedBenefitPaise: number;
        additionalSettlementInterestPaise: number;
        pendingSettlementPaise: number;
      }>
    ).data;
    expect(updatedSet.approvedBenefitPaise).toBe(1000000);
    expect(updatedSet.additionalSettlementInterestPaise).toBe(40000);
    expect(updatedSet.pendingSettlementPaise).toBe(4040000);

    // Scenario 11: Renew group into Term 2 even while Term 1 has ₹40,400 pending settlement
    const renewRes = await request(app.getHttpServer())
      .post(`/api/v1/fund-chit/terms/${term1Id}/renew`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        collectionSchedule: CollectionSchedule.MONTHLY,
        durationCycles: 12,
        startDate: '2027-07-05',
        savingsInterestRateBps: 150,
        penaltyAmountPaise: 30000,
        renewalNotes: 'Renewed into Term 2 with Term 1 pending settlement intact',
      })
      .expect(201);
    const term2Id = (renewRes.body as ApiEnvelope<{ id: string }>).data.id;

    await request(app.getHttpServer())
      .post(`/api/v1/fund-chit/terms/${term2Id}/activate`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({})
      .expect(201);

    // Individual member renewal blocked while m10 still has unsettled Term 1 enrollment!
    await request(app.getHttpServer())
      .post('/api/v1/fund-chit/enrollments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ memberId: m10.id, termId: term2Id, savingsAmountPaise: 500000 })
      .expect(409);

    // New member enrolls in Term 2 and pays ₹50,000 -> Term 2 cash is strictly isolated from Term 1!
    const mNew = await createMember('Term 2 New Member');
    const eNewRes = await request(app.getHttpServer())
      .post('/api/v1/fund-chit/enrollments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ memberId: mNew.id, termId: term2Id, savingsAmountPaise: 500000 })
      .expect(201);
    const eNewId = (eNewRes.body as ApiEnvelope<{ id: string }>).data.id;

    await request(app.getHttpServer())
      .post('/api/v1/fund-chit/payments')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('s11-t2pay'))
      .send({
        enrollmentId: eNewId,
        receivedAmountPaise: 5000000,
        paymentDate: '2027-07-01',
        paymentMethod: PaymentMethod.BANK_TRANSFER,
        allocationMethod: AllocationMethod.OLDEST_THEN_ADVANCE,
      })
      .expect(201);

    // Term 1 CANNOT consume Term 2's ₹50,000 cash to pay Term 1's ₹40,400 pending settlement!
    await request(app.getHttpServer())
      .post(`/api/v1/fund-chit/settlements/${settlementId}/payments`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('s11-cross'))
      .send({
        paidAmountPaise: 4040000,
        paymentDate: '2027-07-01',
        paymentMethod: PaymentMethod.BANK_TRANSFER,
      })
      .expect(422);

    // Fund Term 1 explicitly and settle Term 1 cleanly
    await fundTermViaExternalBorrowing(groupId, term1Id, 4040000);
    await request(app.getHttpServer())
      .post(`/api/v1/fund-chit/settlements/${settlementId}/payments`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('s11-final'))
      .send({
        paidAmountPaise: 4040000,
        paymentDate: '2027-07-01',
        paymentMethod: PaymentMethod.BANK_TRANSFER,
      })
      .expect(201);

    const t1Check = await request(app.getHttpServer())
      .get(`/api/v1/fund-chit/terms/${term1Id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect((t1Check.body as ApiEnvelope<{ status: FundChitTermStatus }>).data.status).toBe(
      FundChitTermStatus.SETTLEMENT_IN_PROGRESS,
    );
  });

  it('Scenario 12 & 13 & 14: Concurrent cash protection, Member isolation, Early Exit & Reconciliation', async () => {
    clock.setOverrideDateIso('2027-03-10');
    const { groupId, termId } = await createActiveMonthlyTerm({
      groupName: 'Scenario 12-14 Concurrency & Isolation',
      startDate: '2027-01-05',
      durationCycles: 6,
      earlyExitPenaltyType: EarlyExitPenaltyType.FIXED_AMOUNT,
      earlyExitPenaltyValue: 100000, // ₹1,000
    });

    const mA = await createMember('Member Alpha', true);
    const mB = await createMember('Member Beta', true);
    const tokenA = await loginAsMember(mA.phoneRaw);
    const tokenB = await loginAsMember(mB.phoneRaw);

    const eARes = await request(app.getHttpServer())
      .post('/api/v1/fund-chit/enrollments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ memberId: mA.id, termId, savingsAmountPaise: 4000000 }) // ₹40,000
      .expect(201);
    const eAId = (eARes.body as ApiEnvelope<{ id: string }>).data.id;

    const eBRes = await request(app.getHttpServer())
      .post('/api/v1/fund-chit/enrollments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ memberId: mB.id, termId, savingsAmountPaise: 4000000 })
      .expect(201);
    const eBId = (eBRes.body as ApiEnvelope<{ id: string }>).data.id;

    // Pay ₹40,000 each -> total term cash = ₹80,000
    await request(app.getHttpServer())
      .post('/api/v1/fund-chit/payments')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('s12-pA'))
      .send({
        enrollmentId: eAId,
        receivedAmountPaise: 4000000,
        paymentDate: '2027-01-06',
        paymentMethod: PaymentMethod.BANK_TRANSFER,
        allocationMethod: AllocationMethod.OLDEST_THEN_ADVANCE,
      })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/fund-chit/payments')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('s12-pB'))
      .send({
        enrollmentId: eBId,
        receivedAmountPaise: 4000000,
        paymentDate: '2027-01-06',
        paymentMethod: PaymentMethod.BANK_TRANSFER,
        allocationMethod: AllocationMethod.OLDEST_THEN_ADVANCE,
      })
      .expect(201);

    // Create two ₹60,000 agreements (one for A, one for B) against ₹80,000 total cash
    const createAg = async (eid: string, tok: string): Promise<string> => {
      const rq = await request(app.getHttpServer())
        .post('/api/v1/fund-chit/fund-requests')
        .set('Authorization', `Bearer ${tok}`)
        .send({ enrollmentId: eid, requestedAmountPaise: 6000000 })
        .expect(201);
      const rqid = (rq.body as ApiEnvelope<{ id: string }>).data.id;
      await request(app.getHttpServer())
        .post(`/api/v1/fund-chit/fund-requests/${rqid}/propose`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          proposedAmountPaise: 6000000,
          proposedInterestType: FundInterestType.PERCENTAGE,
          proposedInterestRateBps: 100,
        })
        .expect(201);
      await request(app.getHttpServer())
        .post(`/api/v1/fund-chit/fund-requests/${rqid}/accept`)
        .set('Authorization', `Bearer ${tok}`)
        .send({ termsVersion: 1 })
        .expect(201);
      const ap = await request(app.getHttpServer())
        .post(`/api/v1/fund-chit/fund-requests/${rqid}/approve`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ duesOverrideReason: 'Concurrent test' })
        .expect(201);
      return (ap.body as ApiEnvelope<{ agreementId: string }>).data.agreementId;
    };

    const agAId = await createAg(eAId, tokenA);
    const agBId = await createAg(eBId, tokenB);

    // Scenario 12: Concurrent ₹60,000 distributions against ₹80,000 cash -> only 1 succeeds, 1 fails cleanly!
    const [res1, res2] = await Promise.all([
      request(app.getHttpServer())
        .post(`/api/v1/fund-chit/fund-agreements/${agAId}/distributions`)
        .set('Authorization', `Bearer ${adminToken}`)
        .set('Idempotency-Key', nextIdempKey('s12-c1'))
        .send({
          distributedAmountPaise: 6000000,
          distributionDate: '2027-01-07',
          paymentMethod: PaymentMethod.BANK_TRANSFER,
        }),
      request(app.getHttpServer())
        .post(`/api/v1/fund-chit/fund-agreements/${agBId}/distributions`)
        .set('Authorization', `Bearer ${adminToken}`)
        .set('Idempotency-Key', nextIdempKey('s12-c2'))
        .send({
          distributedAmountPaise: 6000000,
          distributionDate: '2027-01-07',
          paymentMethod: PaymentMethod.BANK_TRANSFER,
        }),
    ]);

    const statuses = [res1.status, res2.status].sort();
    expect(statuses).toEqual([201, 422]);

    const balAfter = await request(app.getHttpServer())
      .get(`/api/v1/fund-chit/terms/${termId}/fund-balance`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(
      (balAfter.body as ApiEnvelope<{ actualTermCashBalancePaise: number }>).data
        .actualTermCashBalancePaise,
    ).toBe(2000000); // ₹20,000 remaining, never negative!

    // Scenario 13: Member A isolation checks
    await request(app.getHttpServer())
      .get(`/api/v1/fund-chit/enrollments/${eBId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(403);
    await request(app.getHttpServer())
      .get(`/api/v1/fund-chit/fund-agreements/${agBId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(403);
    await request(app.getHttpServer())
      .get('/api/v1/fund-chit/reports/profit-loss')
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(403);

    // Member A own summary & statement succeed
    await request(app.getHttpServer())
      .get('/api/v1/fund-chit/members/me/summary')
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    await request(app.getHttpServer())
      .get('/api/v1/fund-chit/members/me/statement')
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);

    // Scenario 14: Early Exit on enrollment B (if agB was not distributed) + Reconciliation
    if (res2.status === 422) {
      const eeRes = await request(app.getHttpServer())
        .post('/api/v1/fund-chit/early-exit/requests')
        .set('Authorization', `Bearer ${tokenB}`)
        .send({
          enrollmentId: eBId,
          requestDate: '2027-03-01',
          reason: 'Relocating',
        })
        .expect(201);
      const eeId = (eeRes.body as ApiEnvelope<{ id: string }>).data.id;

      await request(app.getHttpServer())
        .post(`/api/v1/fund-chit/early-exit/${eeId}/approve`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          approvedEarlyExitInterestPaise: 0,
          interestEligibilityRationale: 'Zero interest approved on early exit',
        })
        .expect(201);
    }

    const reconRes = await request(app.getHttpServer())
      .get('/api/v1/fund-chit/reports/reconciliation')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const recon = (reconRes.body as ApiEnvelope<{ isHealthy: boolean; discrepancyCount: number }>)
      .data;
    expect(recon.isHealthy).toBe(true);
    expect(recon.discrepancyCount).toBe(0);

    // Also verify group report endpoint returns clean data
    await request(app.getHttpServer())
      .get(`/api/v1/fund-chit/reports/groups?groupId=${groupId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
  });
});
