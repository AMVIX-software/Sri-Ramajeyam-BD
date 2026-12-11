import { INestApplication, ValidationPipe } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { Test, TestingModule } from '@nestjs/testing';
import { getOptionsToken } from '@nestjs/throttler';
import * as cookieParser from 'cookie-parser';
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
  BorrowingInterestDue,
  BorrowingInterestDueDocument,
} from '@/modules/borrowing-interest/schemas/borrowing-interest-due.schema';
import {
  InterestPaymentAllocation,
  InterestPaymentAllocationDocument,
} from '@/modules/borrowing-interest/schemas/interest-payment-allocation.schema';
import {
  InterestPayment,
  InterestPaymentDocument,
} from '@/modules/borrowing-interest/schemas/interest-payment.schema';
import {
  PrincipalRepayment,
  PrincipalRepaymentDocument,
} from '@/modules/borrowing-repayments/schemas/principal-repayment.schema';
import {
  BorrowingAgreementStatus,
  BorrowingInterestType,
  BorrowingReceiptStatus,
  BorrowingRepaymentStatus,
  BorrowingSourceType,
  InterestPaymentStatus,
} from '@/modules/borrowings/enums/borrowing.enum';
import {
  BorrowingReceipt,
  BorrowingReceiptDocument,
} from '@/modules/borrowings/schemas/borrowing-receipt.schema';
import { Borrowing, BorrowingDocument } from '@/modules/borrowings/schemas/borrowing.schema';
import { FundingSourceType } from '@/modules/funding-sources/enums/funding-source.enum';
import {
  FundingSource,
  FundingSourceDocument,
} from '@/modules/funding-sources/schemas/funding-source.schema';
import { GroupType } from '@/modules/groups/enums/group-type.enum';
import { Group, GroupDocument } from '@/modules/groups/schemas/group.schema';
import {
  FinancialLedger,
  FinancialLedgerDocument,
} from '@/modules/ledger/schemas/financial-ledger.schema';
import { PaymentMethod } from '@/modules/payments/enums/payment.enum';
import { ReceiptsService } from '@/modules/receipts/receipts.service';
import { Receipt, ReceiptDocument } from '@/modules/receipts/schemas/receipt.schema';
import { UserRole } from '@/modules/users/enums/user-role.enum';
import { UserStatus } from '@/modules/users/enums/user-status.enum';
import { User, UserDocument } from '@/modules/users/schemas/user.schema';

jest.setTimeout(180000);

interface ApiEnvelope<T> {
  success: boolean;
  message: string;
  data: T;
}

describe('Phase 6 — External Borrowing, Partial Receipts, Inter-Group Funding, Reducing Interest & Repayments E2E', () => {
  let replSet: MongoMemoryReplSet;
  let app: INestApplication<App>;
  let clock: BusinessClockService;
  let receiptsService: ReceiptsService;

  let userModel: Model<UserDocument>;
  let groupModel: Model<GroupDocument>;
  let sourceModel: Model<FundingSourceDocument>;
  let borrowingModel: Model<BorrowingDocument>;
  let borrowingReceiptModel: Model<BorrowingReceiptDocument>;
  let interestDueModel: Model<BorrowingInterestDueDocument>;
  let interestPaymentModel: Model<InterestPaymentDocument>;
  let allocationModel: Model<InterestPaymentAllocationDocument>;
  let repaymentModel: Model<PrincipalRepaymentDocument>;
  let ledgerModel: Model<FinancialLedgerDocument>;
  let receiptModel: Model<ReceiptDocument>;

  const capturedOtps = new Map<string, string>();
  const ADMIN_PHONE = '+919000000001';
  const ADMIN_PASS = 'AdminSeedPass@2026';

  let adminToken = '';
  let phoneCounter = 9876540100;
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

  async function createAndActivateFixedGroup(
    name: string,
    startMonth = '2026-12',
  ): Promise<string> {
    const groupRes = await request(app.getHttpServer())
      .post('/api/v1/groups')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name,
        type: GroupType.FIXED_CHIT,
        initialPayoutPaise: 5000000,
        baseContributionPaise: 210000,
        monthlyInterestPaise: 30000,
        durationMonths: 25,
        startMonth,
        dueDay: 5,
      })
      .expect(201);
    return (groupRes.body as ApiEnvelope<{ id: string }>).data.id;
  }

  async function createEnrollment(
    memberId: string,
    groupId: string,
    joiningMonthNumber = 1,
  ): Promise<string> {
    const res = await request(app.getHttpServer())
      .post('/api/v1/enrollments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ memberId, groupId, joiningMonthNumber })
      .expect(201);
    return (res.body as ApiEnvelope<{ id: string }>).data.id;
  }

  async function activateGroup(groupId: string): Promise<void> {
    await request(app.getHttpServer())
      .post(`/api/v1/groups/${groupId}/activate`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(201);
  }

  /**
   * Legitimately funds a group via verified member installment collections (no fabricated cash!).
   * Supports any target amount via batch member enrollments * months.
   */
  async function fundGroupWithCollections(
    groupId: string,
    targetCashPaise: number,
    paymentDate: string,
    upToMonthNumber = 25,
  ): Promise<{ memberId: string; enrollmentIds: string[] }> {
    const member = await createMember(`Collector ${idempCounter}`);
    const perEnrollment = upToMonthNumber * 210000;
    const countNeeded = Math.ceil(targetCashPaise / perEnrollment);
    const enrollmentIds: string[] = [];

    for (let i = 0; i < countNeeded; i += 1) {
      enrollmentIds.push(await createEnrollment(member.id, groupId, 1));
    }

    await request(app.getHttpServer())
      .post('/api/v1/obligations/generate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ groupId, upToMonthNumber })
      .expect(201);

    let remaining = targetCashPaise;
    for (const eid of enrollmentIds) {
      if (remaining <= 0) break;
      const oblRes = await request(app.getHttpServer())
        .get(`/api/v1/obligations/enrollment/${eid}?limit=100`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);
      const obls = (
        oblRes.body as ApiEnvelope<Array<{ id: string; outstandingAmountPaise: number }>>
      ).data.filter((o) => o.outstandingAmountPaise > 0);
      const allocations: Array<{ obligationId: string; allocatedAmountPaise: number }> = [];
      let total = 0;
      for (const o of obls) {
        if (remaining <= 0) break;
        const alloc = Math.min(remaining, o.outstandingAmountPaise);
        allocations.push({ obligationId: o.id, allocatedAmountPaise: alloc });
        total += alloc;
        remaining -= alloc;
      }
      if (total > 0) {
        await request(app.getHttpServer())
          .post('/api/v1/payments')
          .set('Authorization', `Bearer ${adminToken}`)
          .set('Idempotency-Key', nextIdempKey('colFund'))
          .send({
            memberId: member.id,
            groupId,
            receivedAmountPaise: total,
            paymentDate,
            paymentMethod: PaymentMethod.BANK_TRANSFER,
            referenceNumber: `COL-${idempCounter}`,
            allocations,
          })
          .expect(201);
      }
    }
    return { memberId: member.id, enrollmentIds };
  }

  async function getGroupBalance(groupId: string): Promise<{
    actualCashBalancePaise: number;
    reservedFundsPaise: number;
    availableFundsPaise: number;
    outstandingExternalPrincipalPaise: number;
    outstandingInterGroupPayablePaise: number;
    interGroupPrincipalReceivablePaise: number;
    outstandingInterestPayablePaise: number;
    interGroupInterestReceivablePaise: number;
  }> {
    const res = await request(app.getHttpServer())
      .get(`/api/v1/groups/${groupId}/fund-balance`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    return (
      res.body as ApiEnvelope<{
        actualCashBalancePaise: number;
        reservedFundsPaise: number;
        availableFundsPaise: number;
        outstandingExternalPrincipalPaise: number;
        outstandingInterGroupPayablePaise: number;
        interGroupPrincipalReceivablePaise: number;
        outstandingInterestPayablePaise: number;
        interGroupInterestReceivablePaise: number;
      }>
    ).data;
  }

  async function createExternalFundingSource(name = 'Kaveri Finance Trust'): Promise<string> {
    const res = await request(app.getHttpServer())
      .post('/api/v1/funding-sources')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name,
        sourceType: FundingSourceType.ORGANIZATION,
        phoneNumber: nextPhone(),
        email: 'lender@example.com',
      })
      .expect(201);
    return (res.body as ApiEnvelope<{ id: string }>).data.id;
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
    receiptsService = app.get(ReceiptsService);

    userModel = app.get<Model<UserDocument>>(getModelToken(User.name));
    groupModel = app.get<Model<GroupDocument>>(getModelToken(Group.name));
    sourceModel = app.get<Model<FundingSourceDocument>>(getModelToken(FundingSource.name));
    borrowingModel = app.get<Model<BorrowingDocument>>(getModelToken(Borrowing.name));
    borrowingReceiptModel = app.get<Model<BorrowingReceiptDocument>>(
      getModelToken(BorrowingReceipt.name),
    );
    interestDueModel = app.get<Model<BorrowingInterestDueDocument>>(
      getModelToken(BorrowingInterestDue.name),
    );
    interestPaymentModel = app.get<Model<InterestPaymentDocument>>(
      getModelToken(InterestPayment.name),
    );
    allocationModel = app.get<Model<InterestPaymentAllocationDocument>>(
      getModelToken(InterestPaymentAllocation.name),
    );
    repaymentModel = app.get<Model<PrincipalRepaymentDocument>>(
      getModelToken(PrincipalRepayment.name),
    );
    ledgerModel = app.get<Model<FinancialLedgerDocument>>(getModelToken(FinancialLedger.name));
    receiptModel = app.get<Model<ReceiptDocument>>(getModelToken(Receipt.name));

    await Promise.all([
      userModel.syncIndexes(),
      groupModel.syncIndexes(),
      sourceModel.syncIndexes(),
      borrowingModel.syncIndexes(),
      borrowingReceiptModel.syncIndexes(),
      interestDueModel.syncIndexes(),
      interestPaymentModel.syncIndexes(),
      allocationModel.syncIndexes(),
      repaymentModel.syncIndexes(),
      ledgerModel.syncIndexes(),
      receiptModel.syncIndexes(),
    ]);

    await userModel.create({
      name: 'Seeded Admin',
      phoneNumber: ADMIN_PHONE,
      role: UserRole.ADMIN,
      status: UserStatus.ACTIVE,
      passwordHash: await hashPassword(ADMIN_PASS, 10),
    });

    const loginRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ phoneNumber: ADMIN_PHONE, password: ADMIN_PASS })
      .expect(200);
    adminToken = (loginRes.body as ApiEnvelope<{ accessToken: string }>).data.accessToken;
  });

  afterEach(() => {
    clock.setOverrideDateIso(null);
    jest.restoreAllMocks();
  });

  afterAll(async () => {
    clock.setOverrideDateIso(null);
    if (app) await app.close();
    if (replSet) await replSet.stop();
  });

  it('Scenario A: Complete External Borrowing — Dec to Jun receipts, interest accrual, manual allocation, principal repayments & closure', async () => {
    clock.setOverrideDateIso('2026-12-10');
    const sourceId = await createExternalFundingSource('Scenario A Trust');
    const groupId = await createAndActivateFixedGroup('Scenario A Borrowing Chit', '2026-12');
    const mPool = await createMember('Seed Member A');
    await createEnrollment(mPool.id, groupId, 1);
    await activateGroup(groupId);

    // 1. Create ₹1,00,000 approved principal @ 1% (100 bps) -> zero cash & liability
    const createRes = await request(app.getHttpServer())
      .post('/api/v1/borrowings')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        borrowingGroupId: groupId,
        sourceType: BorrowingSourceType.EXTERNAL,
        fundingSourceId: sourceId,
        approvedPrincipalPaise: 10000000,
        interestType: BorrowingInterestType.PERCENTAGE,
        monthlyInterestRateBps: 100,
        purpose: 'Scenario A full lifecycle test',
      })
      .expect(201);
    const borrowingId = (createRes.body as ApiEnvelope<{ id: string }>).data.id;
    expect((await getGroupBalance(groupId)).actualCashBalancePaise).toBe(0);

    // 2. Approve on Dec 10 -> still zero cash & liability
    await request(app.getHttpServer())
      .post(`/api/v1/borrowings/${borrowingId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ approvalNotes: 'Approved ₹1L standby' })
      .expect(201);
    expect((await getGroupBalance(groupId)).outstandingExternalPrincipalPaise).toBe(0);

    // 3. Dec 15, 2026: receive ₹50,000
    clock.setOverrideDateIso('2026-12-15');
    await request(app.getHttpServer())
      .post(`/api/v1/borrowings/${borrowingId}/receipts`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('rcpA1'))
      .send({
        receivedAmountPaise: 5000000,
        receivedDate: '2026-12-15',
        paymentMethod: PaymentMethod.BANK_TRANSFER,
        referenceNumber: 'BRW-A-01',
      })
      .expect(201);

    const decBal = await getGroupBalance(groupId);
    expect(decBal.actualCashBalancePaise).toBe(5000000);
    expect(decBal.outstandingExternalPrincipalPaise).toBe(5000000);

    // Dec interest = ₹0 (zero opening principal in receipt month)
    const decGen = (
      (
        await request(app.getHttpServer())
          .post('/api/v1/borrowing-interest/generate')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ borrowingId, interestPeriod: '2026-12' })
          .expect(201)
      ).body as ApiEnvelope<{ generatedCount: number; skippedZeroPrincipalCount: number }>
    ).data;
    expect(decGen.generatedCount).toBe(0);
    expect(decGen.skippedZeroPrincipalCount).toBe(1);

    // 4. Jan 1, 2027: Jan interest = ₹500, due 2027-01-05
    clock.setOverrideDateIso('2027-01-01');
    const janGen = (
      (
        await request(app.getHttpServer())
          .post('/api/v1/borrowing-interest/generate')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ borrowingId, interestPeriod: '2027-01' })
          .expect(201)
      ).body as ApiEnvelope<{
        generatedCount: number;
        obligations: Array<{
          id: string;
          openingPrincipalPaise: number;
          interestDuePaise: number;
          dueDate: string;
        }>;
      }>
    ).data;
    expect(janGen.generatedCount).toBe(1);
    const janObl = janGen.obligations[0]!;
    expect(janObl.openingPrincipalPaise).toBe(5000000);
    expect(janObl.interestDuePaise).toBe(50000);
    expect(janObl.dueDate).toBe('2027-01-05');

    // 5. Jan 20, 2027: receive ₹30,000 -> principal ₹80,000; Jan interest stays ₹500
    clock.setOverrideDateIso('2027-01-20');
    await request(app.getHttpServer())
      .post(`/api/v1/borrowings/${borrowingId}/receipts`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('rcpA2'))
      .send({
        receivedAmountPaise: 3000000,
        receivedDate: '2027-01-20',
        paymentMethod: PaymentMethod.BANK_TRANSFER,
        referenceNumber: 'BRW-A-02',
      })
      .expect(201);
    expect((await getGroupBalance(groupId)).outstandingExternalPrincipalPaise).toBe(8000000);
    expect((await interestDueModel.findById(janObl.id).exec())?.interestDuePaise).toBe(50000);

    // 6. Feb 1, 2027: Feb interest = ₹800
    clock.setOverrideDateIso('2027-02-01');
    const febGen = (
      (
        await request(app.getHttpServer())
          .post('/api/v1/borrowing-interest/generate')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ borrowingId, interestPeriod: '2027-02' })
          .expect(201)
      ).body as ApiEnvelope<{ obligations: Array<{ id: string; interestDuePaise: number }> }>
    ).data;
    const febObl = febGen.obligations[0]!;
    expect(febObl.interestDuePaise).toBe(80000);

    // 7. Feb 10, 2027: final receipt ₹20,000 -> received ₹1,00,000, undrawn 0
    clock.setOverrideDateIso('2027-02-10');
    await request(app.getHttpServer())
      .post(`/api/v1/borrowings/${borrowingId}/receipts`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('rcpA3'))
      .send({
        receivedAmountPaise: 2000000,
        receivedDate: '2027-02-10',
        paymentMethod: PaymentMethod.UPI,
        referenceNumber: 'BRW-A-03',
      })
      .expect(201);

    // 8. Mar 1, 2027: Mar interest = ₹1,000 + inject collection liquidity so repayments & interest can be paid
    clock.setOverrideDateIso('2027-03-01');
    const marGen = (
      (
        await request(app.getHttpServer())
          .post('/api/v1/borrowing-interest/generate')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ borrowingId, interestPeriod: '2027-03' })
          .expect(201)
      ).body as ApiEnvelope<{ obligations: Array<{ id: string; interestDuePaise: number }> }>
    ).data;
    const marObl = marGen.obligations[0]!;
    expect(marObl.interestDuePaise).toBe(100000);

    await fundGroupWithCollections(groupId, 1000000, '2027-03-01', 25); // + ₹10,000 collections => ₹1,10,000 total cash

    // 9. Mar 9, 2027: pay ₹1,000 manually -> Jan ₹300, Mar ₹700
    clock.setOverrideDateIso('2027-03-09');
    await request(app.getHttpServer())
      .post(`/api/v1/borrowings/${borrowingId}/pay-interest`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('intPayA1'))
      .send({
        paidAmountPaise: 100000,
        paymentDate: '2027-03-09',
        paymentMethod: PaymentMethod.BANK_TRANSFER,
        allocations: [
          { interestObligationId: janObl.id, allocatedAmountPaise: 30000 },
          { interestObligationId: marObl.id, allocatedAmountPaise: 70000 },
        ],
      })
      .expect(201);

    const bAfterIntPay1 = (
      (
        await request(app.getHttpServer())
          .get(`/api/v1/borrowings/${borrowingId}`)
          .set('Authorization', `Bearer ${adminToken}`)
          .expect(200)
      ).body as ApiEnvelope<{
        outstandingPrincipalPaise: number;
        totalInterestOutstandingPaise: number;
      }>
    ).data;
    expect(bAfterIntPay1.outstandingPrincipalPaise).toBe(10000000);
    expect(bAfterIntPay1.totalInterestOutstandingPaise).toBe(130000); // ₹1,300 left

    // 10. Mar 15: repay ₹20,000 principal -> principal ₹80,000; Mar interest remains ₹1,000
    clock.setOverrideDateIso('2027-03-15');
    await request(app.getHttpServer())
      .post(`/api/v1/borrowings/${borrowingId}/repay-principal`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('repA1'))
      .send({
        repaymentAmountPaise: 2000000,
        repaymentDate: '2027-03-15',
        paymentMethod: PaymentMethod.BANK_TRANSFER,
      })
      .expect(201);
    expect((await interestDueModel.findById(marObl.id).exec())?.interestDuePaise).toBe(100000);

    // 11. Apr 1: Apr interest = ₹800; Apr 15: repay ₹30,000
    clock.setOverrideDateIso('2027-04-01');
    const aprObl = (
      (
        await request(app.getHttpServer())
          .post('/api/v1/borrowing-interest/generate')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ borrowingId, interestPeriod: '2027-04' })
          .expect(201)
      ).body as ApiEnvelope<{ obligations: Array<{ id: string; interestDuePaise: number }> }>
    ).data.obligations[0]!;
    expect(aprObl.interestDuePaise).toBe(80000);

    clock.setOverrideDateIso('2027-04-15');
    await request(app.getHttpServer())
      .post(`/api/v1/borrowings/${borrowingId}/repay-principal`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('repA2'))
      .send({
        repaymentAmountPaise: 3000000,
        repaymentDate: '2027-04-15',
        paymentMethod: PaymentMethod.BANK_TRANSFER,
      })
      .expect(201);

    // 12. May 1: May interest = ₹500; May 15: full principal repayment ₹50,000
    clock.setOverrideDateIso('2027-05-01');
    const mayObl = (
      (
        await request(app.getHttpServer())
          .post('/api/v1/borrowing-interest/generate')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ borrowingId, interestPeriod: '2027-05' })
          .expect(201)
      ).body as ApiEnvelope<{ obligations: Array<{ id: string; interestDuePaise: number }> }>
    ).data.obligations[0]!;
    expect(mayObl.interestDuePaise).toBe(50000);

    clock.setOverrideDateIso('2027-05-15');
    await request(app.getHttpServer())
      .post(`/api/v1/borrowings/${borrowingId}/repay-principal`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('repA3'))
      .send({
        repaymentAmountPaise: 5000000,
        repaymentDate: '2027-05-15',
        paymentMethod: PaymentMethod.BANK_TRANSFER,
      })
      .expect(201);

    // 13. Jun 1: zero new interest, accrued ₹3,600, paid ₹1,000, outstanding ₹2,600; closure blocked
    clock.setOverrideDateIso('2027-06-01');
    const junGen = (
      (
        await request(app.getHttpServer())
          .post('/api/v1/borrowing-interest/generate')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ borrowingId, interestPeriod: '2027-06' })
          .expect(201)
      ).body as ApiEnvelope<{ generatedCount: number }>
    ).data;
    expect(junGen.generatedCount).toBe(0);

    const juneBorrowing = (
      (
        await request(app.getHttpServer())
          .get(`/api/v1/borrowings/${borrowingId}`)
          .set('Authorization', `Bearer ${adminToken}`)
          .expect(200)
      ).body as ApiEnvelope<{
        outstandingPrincipalPaise: number;
        totalInterestAccruedPaise: number;
        totalInterestPaidPaise: number;
        totalInterestOutstandingPaise: number;
        agreementStatus: BorrowingAgreementStatus;
      }>
    ).data;
    expect(juneBorrowing.outstandingPrincipalPaise).toBe(0);
    expect(juneBorrowing.totalInterestAccruedPaise).toBe(360000);
    expect(juneBorrowing.totalInterestPaidPaise).toBe(100000);
    expect(juneBorrowing.totalInterestOutstandingPaise).toBe(260000);
    expect(juneBorrowing.agreementStatus).toBe(BorrowingAgreementStatus.PRINCIPAL_REPAID);

    await request(app.getHttpServer())
      .post(`/api/v1/borrowings/${borrowingId}/close`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Unpaid interest check' })
      .expect(400);

    // Cancel must fail because receipts exist
    await request(app.getHttpServer())
      .post(`/api/v1/borrowings/${borrowingId}/cancel`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Try cancel after receipts' })
      .expect(409);

    // 14. Pay remaining ₹2,600 interest explicitly & close cleanly
    await request(app.getHttpServer())
      .post(`/api/v1/borrowings/${borrowingId}/pay-interest`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('intPayA2'))
      .send({
        paidAmountPaise: 260000,
        paymentDate: '2027-06-01',
        paymentMethod: PaymentMethod.BANK_TRANSFER,
        allocations: [
          { interestObligationId: janObl.id, allocatedAmountPaise: 20000 },
          { interestObligationId: febObl.id, allocatedAmountPaise: 80000 },
          { interestObligationId: marObl.id, allocatedAmountPaise: 30000 },
          { interestObligationId: aprObl.id, allocatedAmountPaise: 80000 },
          { interestObligationId: mayObl.id, allocatedAmountPaise: 50000 },
        ],
      })
      .expect(201);

    const closedRes = await request(app.getHttpServer())
      .post(`/api/v1/borrowings/${borrowingId}/close`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Principal and all interest fully settled' })
      .expect(201);
    expect(
      (closedRes.body as ApiEnvelope<{ agreementStatus: BorrowingAgreementStatus }>).data
        .agreementStatus,
    ).toBe(BorrowingAgreementStatus.CLOSED);

    // Statement, Summary & Reconciliation health checks
    const stmt = (
      (
        await request(app.getHttpServer())
          .get(`/api/v1/borrowings/${borrowingId}/statement?limit=100`)
          .set('Authorization', `Bearer ${adminToken}`)
          .expect(200)
      ).body as ApiEnvelope<Array<{ eventType: string }>>
    ).data;
    expect(stmt.some((e) => e.eventType === 'AGREEMENT_CLOSED')).toBe(true);

    const recon = (
      (
        await request(app.getHttpServer())
          .get('/api/v1/reports/reconciliation')
          .set('Authorization', `Bearer ${adminToken}`)
          .expect(200)
      ).body as ApiEnvelope<{ isHealthy: boolean }>
    ).data;
    expect(recon.isHealthy).toBe(true);
  });

  it('Scenario B: Fixed Proportional Reducing Balance Interest — fixed reference principal preserved', async () => {
    clock.setOverrideDateIso('2026-12-10');
    const sourceId = await createExternalFundingSource('Fixed Source B');
    const groupId = await createAndActivateFixedGroup('Scenario B Fixed Chit', '2026-12');
    const m = await createMember('Member B');
    await createEnrollment(m.id, groupId, 1);
    await activateGroup(groupId);
    await fundGroupWithCollections(groupId, 3000000, '2026-12-10', 20);

    const brwId = (
      (
        await request(app.getHttpServer())
          .post('/api/v1/borrowings')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({
            borrowingGroupId: groupId,
            sourceType: BorrowingSourceType.EXTERNAL,
            fundingSourceId: sourceId,
            approvedPrincipalPaise: 10000000, // ₹1,00,000 fixed reference
            interestType: BorrowingInterestType.FIXED_AMOUNT,
            originalMonthlyInterestPaise: 100000, // ₹1,000
          })
          .expect(201)
      ).body as ApiEnvelope<{ id: string }>
    ).data.id;

    await request(app.getHttpServer())
      .post(`/api/v1/borrowings/${brwId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({})
      .expect(201);

    // Dec: receive ₹50,000
    clock.setOverrideDateIso('2026-12-15');
    await request(app.getHttpServer())
      .post(`/api/v1/borrowings/${brwId}/receipts`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('rcpB1'))
      .send({
        receivedAmountPaise: 5000000,
        receivedDate: '2026-12-15',
        paymentMethod: PaymentMethod.CASH,
      })
      .expect(201);

    // Jan: ₹500 + receive ₹30,000
    clock.setOverrideDateIso('2027-01-15');
    const janB = (
      (
        await request(app.getHttpServer())
          .post('/api/v1/borrowing-interest/generate')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ borrowingId: brwId, interestPeriod: '2027-01' })
          .expect(201)
      ).body as ApiEnvelope<{ obligations: Array<{ interestDuePaise: number }> }>
    ).data;
    expect(janB.obligations[0]?.interestDuePaise).toBe(50000);

    await request(app.getHttpServer())
      .post(`/api/v1/borrowings/${brwId}/receipts`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('rcpB2'))
      .send({
        receivedAmountPaise: 3000000,
        receivedDate: '2027-01-15',
        paymentMethod: PaymentMethod.CASH,
      })
      .expect(201);

    // Feb: ₹800 + repay ₹20,000
    clock.setOverrideDateIso('2027-02-15');
    const febB = (
      (
        await request(app.getHttpServer())
          .post('/api/v1/borrowing-interest/generate')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ borrowingId: brwId, interestPeriod: '2027-02' })
          .expect(201)
      ).body as ApiEnvelope<{ obligations: Array<{ interestDuePaise: number }> }>
    ).data;
    expect(febB.obligations[0]?.interestDuePaise).toBe(80000);

    await request(app.getHttpServer())
      .post(`/api/v1/borrowings/${brwId}/repay-principal`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('repB1'))
      .send({
        repaymentAmountPaise: 2000000,
        repaymentDate: '2027-02-15',
        paymentMethod: PaymentMethod.BANK_TRANSFER,
      })
      .expect(201);

    // Mar: opening ₹60,000 => ₹600 fixed proportional interest, ref remains ₹1,00,000
    clock.setOverrideDateIso('2027-03-01');
    const marB = (
      (
        await request(app.getHttpServer())
          .post('/api/v1/borrowing-interest/generate')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ borrowingId: brwId, interestPeriod: '2027-03' })
          .expect(201)
      ).body as ApiEnvelope<{
        obligations: Array<{
          openingPrincipalPaise: number;
          interestDuePaise: number;
          fixedInterestReferencePrincipalPaise: number;
        }>;
      }>
    ).data;
    expect(marB.obligations[0]?.openingPrincipalPaise).toBe(6000000);
    expect(marB.obligations[0]?.interestDuePaise).toBe(60000);
    expect(marB.obligations[0]?.fixedInterestReferencePrincipalPaise).toBe(10000000);
  });

  it('Scenario C: Whole-Rupee Upward Interest Rounding — ₹333.333 => ₹334 & Exact ₹333 => ₹333', async () => {
    clock.setOverrideDateIso('2026-12-10');
    const sourceId = await createExternalFundingSource('Rounding Source C');
    const groupId = await createAndActivateFixedGroup('Scenario C Rounding', '2026-12');
    const m = await createMember('Member C');
    await createEnrollment(m.id, groupId, 1);
    await activateGroup(groupId);

    const bRoundId = (
      (
        await request(app.getHttpServer())
          .post('/api/v1/borrowings')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({
            borrowingGroupId: groupId,
            sourceType: BorrowingSourceType.EXTERNAL,
            fundingSourceId: sourceId,
            approvedPrincipalPaise: 3333330,
            interestType: BorrowingInterestType.PERCENTAGE,
            monthlyInterestRateBps: 100,
          })
          .expect(201)
      ).body as ApiEnvelope<{ id: string }>
    ).data.id;
    await request(app.getHttpServer())
      .post(`/api/v1/borrowings/${bRoundId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({})
      .expect(201);
    clock.setOverrideDateIso('2026-12-15');
    await request(app.getHttpServer())
      .post(`/api/v1/borrowings/${bRoundId}/receipts`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('rcpC1'))
      .send({
        receivedAmountPaise: 3333330,
        receivedDate: '2026-12-15',
        paymentMethod: PaymentMethod.BANK_TRANSFER,
      })
      .expect(201);

    const bExactId = (
      (
        await request(app.getHttpServer())
          .post('/api/v1/borrowings')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({
            borrowingGroupId: groupId,
            sourceType: BorrowingSourceType.EXTERNAL,
            fundingSourceId: sourceId,
            approvedPrincipalPaise: 3330000,
            interestType: BorrowingInterestType.PERCENTAGE,
            monthlyInterestRateBps: 100,
          })
          .expect(201)
      ).body as ApiEnvelope<{ id: string }>
    ).data.id;
    await request(app.getHttpServer())
      .post(`/api/v1/borrowings/${bExactId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({})
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/borrowings/${bExactId}/receipts`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('rcpC2'))
      .send({
        receivedAmountPaise: 3330000,
        receivedDate: '2026-12-15',
        paymentMethod: PaymentMethod.BANK_TRANSFER,
      })
      .expect(201);

    clock.setOverrideDateIso('2027-01-01');
    const janRound = (
      (
        await request(app.getHttpServer())
          .post('/api/v1/borrowing-interest/generate')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ borrowingId: bRoundId, interestPeriod: '2027-01' })
          .expect(201)
      ).body as ApiEnvelope<{
        obligations: Array<{ rawInterestNumerator: string; interestDuePaise: number }>;
      }>
    ).data.obligations[0]!;
    expect(janRound.rawInterestNumerator).toBe('333333000');
    expect(janRound.interestDuePaise).toBe(33400); // ₹334!

    const janExact = (
      (
        await request(app.getHttpServer())
          .post('/api/v1/borrowing-interest/generate')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ borrowingId: bExactId, interestPeriod: '2027-01' })
          .expect(201)
      ).body as ApiEnvelope<{ obligations: Array<{ interestDuePaise: number }> }>
    ).data.obligations[0]!;
    expect(janExact.interestDuePaise).toBe(33300); // Exact ₹333!
  });

  it('Scenario D & E: Partial Interest Payments (₹500 + ₹300 + ₹200) & Manual Non-FIFO Allocation', async () => {
    clock.setOverrideDateIso('2026-12-10');
    const sourceId = await createExternalFundingSource('Alloc Source DE');
    const groupId = await createAndActivateFixedGroup('Scenario DE Chit', '2026-12');
    const m = await createMember('Member DE');
    await createEnrollment(m.id, groupId, 1);
    await activateGroup(groupId);
    await fundGroupWithCollections(groupId, 500000, '2026-12-10', 10);

    // Borrowing 1 (Scenario D): ₹1,00,000 => Jan interest ₹1,000 -> pay ₹500, ₹300, ₹200
    const bD = (
      (
        await request(app.getHttpServer())
          .post('/api/v1/borrowings')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({
            borrowingGroupId: groupId,
            sourceType: BorrowingSourceType.EXTERNAL,
            fundingSourceId: sourceId,
            approvedPrincipalPaise: 10000000,
            interestType: BorrowingInterestType.PERCENTAGE,
            monthlyInterestRateBps: 100,
          })
          .expect(201)
      ).body as ApiEnvelope<{ id: string }>
    ).data.id;
    await request(app.getHttpServer())
      .post(`/api/v1/borrowings/${bD}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({})
      .expect(201);
    clock.setOverrideDateIso('2026-12-15');
    await request(app.getHttpServer())
      .post(`/api/v1/borrowings/${bD}/receipts`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('rcpD'))
      .send({
        receivedAmountPaise: 10000000,
        receivedDate: '2026-12-15',
        paymentMethod: PaymentMethod.BANK_TRANSFER,
      })
      .expect(201);

    clock.setOverrideDateIso('2027-01-06');
    const oblD = (
      (
        await request(app.getHttpServer())
          .post('/api/v1/borrowing-interest/generate')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ borrowingId: bD, interestPeriod: '2027-01' })
          .expect(201)
      ).body as ApiEnvelope<{ obligations: Array<{ id: string }> }>
    ).data.obligations[0]!;

    for (const [amt, expectedLeft, expectedStatus] of [
      [50000, 50000, InterestPaymentStatus.PARTIALLY_PAID],
      [30000, 20000, InterestPaymentStatus.PARTIALLY_PAID],
      [20000, 0, InterestPaymentStatus.PAID],
    ] as const) {
      const pRes = (
        (
          await request(app.getHttpServer())
            .post(`/api/v1/borrowings/${bD}/pay-interest`)
            .set('Authorization', `Bearer ${adminToken}`)
            .set('Idempotency-Key', nextIdempKey(`payD_${amt}`))
            .send({
              paidAmountPaise: amt,
              paymentDate: '2027-01-06',
              paymentMethod: PaymentMethod.CASH,
              allocations: [{ interestObligationId: oblD.id, allocatedAmountPaise: amt }],
            })
            .expect(201)
        ).body as ApiEnvelope<{
          updatedObligations: Array<{
            interestOutstandingPaise: number;
            status: InterestPaymentStatus;
          }>;
        }>
      ).data;
      expect(pRes.updatedObligations[0]?.interestOutstandingPaise).toBe(expectedLeft);
      expect(pRes.updatedObligations[0]?.status).toBe(expectedStatus);
    }

    // Scenario E: Manual Allocation across Jan (₹500), Feb (₹800), Mar (₹1,000) -> pay Jan ₹300 + Mar ₹700
    clock.setOverrideDateIso('2026-12-10');
    const bE = (
      (
        await request(app.getHttpServer())
          .post('/api/v1/borrowings')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({
            borrowingGroupId: groupId,
            sourceType: BorrowingSourceType.EXTERNAL,
            fundingSourceId: sourceId,
            approvedPrincipalPaise: 10000000,
            interestType: BorrowingInterestType.PERCENTAGE,
            monthlyInterestRateBps: 100,
          })
          .expect(201)
      ).body as ApiEnvelope<{ id: string }>
    ).data.id;
    await request(app.getHttpServer())
      .post(`/api/v1/borrowings/${bE}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({})
      .expect(201);
    clock.setOverrideDateIso('2026-12-15');
    await request(app.getHttpServer())
      .post(`/api/v1/borrowings/${bE}/receipts`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('rcpE1'))
      .send({
        receivedAmountPaise: 5000000,
        receivedDate: '2026-12-15',
        paymentMethod: PaymentMethod.CASH,
      })
      .expect(201);

    clock.setOverrideDateIso('2027-01-10');
    await request(app.getHttpServer())
      .post(`/api/v1/borrowings/${bE}/receipts`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('rcpE2'))
      .send({
        receivedAmountPaise: 3000000,
        receivedDate: '2027-01-10',
        paymentMethod: PaymentMethod.CASH,
      })
      .expect(201);

    clock.setOverrideDateIso('2027-02-10');
    await request(app.getHttpServer())
      .post(`/api/v1/borrowings/${bE}/receipts`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('rcpE3'))
      .send({
        receivedAmountPaise: 2000000,
        receivedDate: '2027-02-10',
        paymentMethod: PaymentMethod.CASH,
      })
      .expect(201);

    clock.setOverrideDateIso('2027-03-09');
    const catchupE = (
      (
        await request(app.getHttpServer())
          .post('/api/v1/borrowing-interest/generate')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ borrowingId: bE })
          .expect(201)
      ).body as ApiEnvelope<{ obligations: Array<{ id: string; interestPeriod: string }> }>
    ).data.obligations;

    const eJanId = catchupE.find((o) => o.interestPeriod === '2027-01')!.id;
    const eFebId = catchupE.find((o) => o.interestPeriod === '2027-02')!.id;
    const eMarId = catchupE.find((o) => o.interestPeriod === '2027-03')!.id;

    // Duplicate obligation allocation and mismatched total rejected
    await request(app.getHttpServer())
      .post(`/api/v1/borrowings/${bE}/pay-interest`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('payE_dup'))
      .send({
        paidAmountPaise: 60000,
        paymentDate: '2027-03-09',
        paymentMethod: PaymentMethod.CASH,
        allocations: [
          { interestObligationId: eJanId, allocatedAmountPaise: 30000 },
          { interestObligationId: eJanId, allocatedAmountPaise: 30000 },
        ],
      })
      .expect(400);

    await request(app.getHttpServer())
      .post(`/api/v1/borrowings/${bE}/pay-interest`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('payE_ok'))
      .send({
        paidAmountPaise: 100000,
        paymentDate: '2027-03-09',
        paymentMethod: PaymentMethod.CASH,
        allocations: [
          { interestObligationId: eJanId, allocatedAmountPaise: 30000 },
          { interestObligationId: eMarId, allocatedAmountPaise: 70000 },
        ],
      })
      .expect(201);

    const [dJan, dFeb, dMar] = await Promise.all([
      interestDueModel.findById(eJanId).exec(),
      interestDueModel.findById(eFebId).exec(),
      interestDueModel.findById(eMarId).exec(),
    ]);
    expect(dJan?.interestOutstandingPaise).toBe(20000);
    expect(dFeb?.interestOutstandingPaise).toBe(80000); // Untouched because manual allocation skipped Feb!
    expect(dMar?.interestOutstandingPaise).toBe(30000);
  });

  it('Scenario F: Partial Drawdown, Repayment Before Full Drawdown, Zero-Principal Re-Receipt & Close Drawdown', async () => {
    clock.setOverrideDateIso('2026-12-10');
    const sourceId = await createExternalFundingSource('Drawdown Source F');
    const groupId = await createAndActivateFixedGroup('Scenario F Drawdown', '2026-12');
    const m = await createMember('Member F');
    await createEnrollment(m.id, groupId, 1);
    await activateGroup(groupId);
    await fundGroupWithCollections(groupId, 4000000, '2026-12-10', 20);

    const brwId = (
      (
        await request(app.getHttpServer())
          .post('/api/v1/borrowings')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({
            borrowingGroupId: groupId,
            sourceType: BorrowingSourceType.EXTERNAL,
            fundingSourceId: sourceId,
            approvedPrincipalPaise: 10000000,
            interestType: BorrowingInterestType.PERCENTAGE,
            monthlyInterestRateBps: 100,
          })
          .expect(201)
      ).body as ApiEnvelope<{ id: string }>
    ).data.id;
    await request(app.getHttpServer())
      .post(`/api/v1/borrowings/${brwId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({})
      .expect(201);

    // 1. Receive ₹50,000, repay ₹20,000 -> outstanding ₹30,000, available drawdown STILL ₹50,000
    await request(app.getHttpServer())
      .post(`/api/v1/borrowings/${brwId}/receipts`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('rcpF1'))
      .send({
        receivedAmountPaise: 5000000,
        receivedDate: '2026-12-10',
        paymentMethod: PaymentMethod.BANK_TRANSFER,
      })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/borrowings/${brwId}/repay-principal`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('repF1'))
      .send({
        repaymentAmountPaise: 2000000,
        repaymentDate: '2026-12-10',
        paymentMethod: PaymentMethod.BANK_TRANSFER,
      })
      .expect(201);

    const midView = (
      (
        await request(app.getHttpServer())
          .get(`/api/v1/borrowings/${brwId}`)
          .set('Authorization', `Bearer ${adminToken}`)
          .expect(200)
      ).body as ApiEnvelope<{
        outstandingPrincipalPaise: number;
        availableDrawdownPaise: number;
      }>
    ).data;
    expect(midView.outstandingPrincipalPaise).toBe(3000000);
    expect(midView.availableDrawdownPaise).toBe(5000000); // Non-revolving!

    // Repay remaining ₹30,000 -> principal 0 (PRINCIPAL_REPAID) while drawdown open -> new receipt ₹30,000 transitions back to ACTIVE!
    await request(app.getHttpServer())
      .post(`/api/v1/borrowings/${brwId}/repay-principal`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('repF2'))
      .send({
        repaymentAmountPaise: 3000000,
        repaymentDate: '2026-12-10',
        paymentMethod: PaymentMethod.BANK_TRANSFER,
      })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/borrowings/${brwId}/receipts`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('rcpF2'))
      .send({
        receivedAmountPaise: 3000000,
        receivedDate: '2026-12-10',
        paymentMethod: PaymentMethod.BANK_TRANSFER,
      })
      .expect(201);

    // Close remaining ₹20,000 unused drawdown
    const closeDd = (
      (
        await request(app.getHttpServer())
          .post(`/api/v1/borrowings/${brwId}/close-drawdown`)
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ reason: 'Remaining ₹20,000 facility not required' })
          .expect(201)
      ).body as ApiEnvelope<{
        approvedPrincipalPaise: number;
        undrawnApprovedPrincipalPaise: number;
        availableDrawdownPaise: number;
        receiptStatus: BorrowingReceiptStatus;
        agreementStatus: BorrowingAgreementStatus;
        repaymentStatus: BorrowingRepaymentStatus;
      }>
    ).data;
    expect(closeDd.approvedPrincipalPaise).toBe(10000000);
    expect(closeDd.undrawnApprovedPrincipalPaise).toBe(2000000);
    expect(closeDd.availableDrawdownPaise).toBe(0);
    expect(closeDd.receiptStatus).toBe(BorrowingReceiptStatus.DRAWDOWN_CLOSED);
    expect(closeDd.agreementStatus).toBe(BorrowingAgreementStatus.ACTIVE);
    expect(closeDd.repaymentStatus).toBe(BorrowingRepaymentStatus.PARTIALLY_REPAID);

    // Further receipt rejected cleanly
    await request(app.getHttpServer())
      .post(`/api/v1/borrowings/${brwId}/receipts`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('rcpF_block'))
      .send({
        receivedAmountPaise: 1000000,
        receivedDate: '2026-12-10',
        paymentMethod: PaymentMethod.CASH,
      })
      .expect(409);
  });

  it('Scenario G: Member Payout Shortage Integration — borrowing never auto-executes payout', async () => {
    clock.setOverrideDateIso('2026-12-09');
    const sourceId = await createExternalFundingSource('Payout Bridge G');
    const groupId = await createAndActivateFixedGroup('Scenario G Shortage Chit', '2026-12');
    const m1 = await createMember('Shortage Payout Member');
    const e1 = await createEnrollment(m1.id, groupId, 1);
    await activateGroup(groupId);
    await fundGroupWithCollections(groupId, 3000000, '2026-12-09', 20); // ₹30,000 cash (< ₹50,000 payout)

    // Create & approve payout request -> AWAITING_FUNDS
    const reqId = (
      (
        await request(app.getHttpServer())
          .post('/api/v1/payout-requests')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ enrollmentId: e1 })
          .expect(201)
      ).body as ApiEnvelope<{ requestId: string }>
    ).data.requestId;

    await request(app.getHttpServer())
      .post(`/api/v1/payout-requests/${reqId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ duesOverrideApproved: true, duesOverrideReason: 'Shortage payout test' })
      .expect(201);

    // Create & approve ₹25,000 borrowing -> payout STILL fails with 422!
    const brwId = (
      (
        await request(app.getHttpServer())
          .post('/api/v1/borrowings')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({
            borrowingGroupId: groupId,
            sourceType: BorrowingSourceType.EXTERNAL,
            fundingSourceId: sourceId,
            approvedPrincipalPaise: 2500000,
            interestType: BorrowingInterestType.PERCENTAGE,
            monthlyInterestRateBps: 100,
            relatedPayoutRequestIds: [reqId],
          })
          .expect(201)
      ).body as ApiEnvelope<{ id: string }>
    ).data.id;
    await request(app.getHttpServer())
      .post(`/api/v1/borrowings/${brwId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({})
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/payout-requests/${reqId}/disburse`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('disbG_before'))
      .send({
        disbursementDate: '2026-12-09',
        paymentMethod: PaymentMethod.BANK_TRANSFER,
        confirmedApplicableAmountPaise: 5000000,
      })
      .expect(422);

    // Record ₹25,000 borrowing receipt -> group cash ₹55,000, request remains AWAITING_FUNDS (not auto-executed!)
    await request(app.getHttpServer())
      .post(`/api/v1/borrowings/${brwId}/receipts`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('rcpG'))
      .send({
        receivedAmountPaise: 2500000,
        receivedDate: '2026-12-09',
        paymentMethod: PaymentMethod.BANK_TRANSFER,
      })
      .expect(201);

    const prAfterBorrow = (
      (
        await request(app.getHttpServer())
          .get(`/api/v1/payout-requests/${reqId}`)
          .set('Authorization', `Bearer ${adminToken}`)
          .expect(200)
      ).body as ApiEnvelope<{ status: string; actualGroupCashPaise: number }>
    ).data;
    expect(prAfterBorrow.status).toBe('AWAITING_FUNDS');
    expect(prAfterBorrow.actualGroupCashPaise).toBe(5500000);

    // Now reserve and disburse full payout via normal Phase 5 workflow
    await request(app.getHttpServer())
      .post(`/api/v1/payout-requests/${reqId}/reserve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('resG'))
      .send({ expectedApplicableAmountPaise: 5000000 })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/payout-requests/${reqId}/disburse`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('disbG_ok'))
      .send({
        disbursementDate: '2026-12-09',
        paymentMethod: PaymentMethod.BANK_TRANSFER,
        confirmedApplicableAmountPaise: 5000000,
      })
      .expect(201);

    const balG = await getGroupBalance(groupId);
    expect(balG.actualCashBalancePaise).toBe(500000);
    expect(balG.outstandingExternalPrincipalPaise).toBe(2500000);
  });

  it('Scenario H: Inter-Group Funding — reciprocal cash/balances, reserved payout protection & consolidated elimination', async () => {
    clock.setOverrideDateIso('2026-12-10');
    const groupA = await createAndActivateFixedGroup('Group A Lender', '2026-12');
    const groupB = await createAndActivateFixedGroup('Group B Borrower', '2026-12');
    const mA = await createMember('Member A');
    const mB = await createMember('Member B');
    const eA = await createEnrollment(mA.id, groupA, 1);
    await createEnrollment(mB.id, groupB, 1);
    await activateGroup(groupA);
    await activateGroup(groupB);

    await fundGroupWithCollections(groupA, 20000000, '2026-12-10', 25); // ₹2,00,000
    await fundGroupWithCollections(groupB, 3000000, '2026-12-10', 20); // ₹30,000

    // Reserve ₹50,000 in Group A for a member payout -> only ₹1,50,000 available cash in Group A
    const prA = (
      (
        await request(app.getHttpServer())
          .post('/api/v1/payout-requests')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ enrollmentId: eA })
          .expect(201)
      ).body as ApiEnvelope<{ requestId: string }>
    ).data.requestId;
    await request(app.getHttpServer())
      .post(`/api/v1/payout-requests/${prA}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ duesOverrideApproved: true, duesOverrideReason: 'Payout reserve test' })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/payout-requests/${prA}/reserve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('resH_A'))
      .send({ expectedApplicableAmountPaise: 5000000 })
      .expect(201);

    // Try inter-group borrowing > ₹1,50,000 (₹1,60,000 would consume Group A's reserved payout funds -> blocked!)
    const igTooBigId = (
      (
        await request(app.getHttpServer())
          .post('/api/v1/inter-group-funding')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({
            borrowingGroupId: groupB,
            lendingGroupId: groupA,
            approvedPrincipalPaise: 16000000,
            interestType: BorrowingInterestType.PERCENTAGE,
            monthlyInterestRateBps: 100,
          })
          .expect(201)
      ).body as ApiEnvelope<{ id: string }>
    ).data.id;
    await request(app.getHttpServer())
      .post(`/api/v1/inter-group-funding/${igTooBigId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({})
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/inter-group-funding/${igTooBigId}/receipts`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('igBig_block'))
      .send({
        receivedAmountPaise: 16000000,
        receivedDate: '2026-12-10',
        paymentMethod: PaymentMethod.BANK_TRANSFER,
      })
      .expect(422);

    // Execute ₹50,000 transfer Group A -> Group B
    const igId = (
      (
        await request(app.getHttpServer())
          .post('/api/v1/inter-group-funding')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({
            borrowingGroupId: groupB,
            lendingGroupId: groupA,
            approvedPrincipalPaise: 5000000,
            interestType: BorrowingInterestType.PERCENTAGE,
            monthlyInterestRateBps: 100,
          })
          .expect(201)
      ).body as ApiEnvelope<{ id: string }>
    ).data.id;
    await request(app.getHttpServer())
      .post(`/api/v1/inter-group-funding/${igId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({})
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/inter-group-funding/${igId}/receipts`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('ig_transfer'))
      .send({
        receivedAmountPaise: 5000000,
        receivedDate: '2026-12-10',
        paymentMethod: PaymentMethod.BANK_TRANSFER,
      })
      .expect(201);

    const [balA1, balB1] = await Promise.all([getGroupBalance(groupA), getGroupBalance(groupB)]);
    expect(balA1.actualCashBalancePaise).toBe(15000000); // ₹1,50,000
    expect(balB1.actualCashBalancePaise).toBe(8000000); // ₹80,000
    expect(balA1.interGroupPrincipalReceivablePaise).toBe(5000000);
    expect(balB1.outstandingInterGroupPayablePaise).toBe(5000000);

    // Jan 2027 interest accrual (₹500), partial interest payment (₹300), partial principal repayment (₹20,000)
    clock.setOverrideDateIso('2027-01-10');
    const janIg = (
      (
        await request(app.getHttpServer())
          .post('/api/v1/borrowing-interest/generate')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ borrowingId: igId, interestPeriod: '2027-01' })
          .expect(201)
      ).body as ApiEnvelope<{ obligations: Array<{ id: string; interestDuePaise: number }> }>
    ).data.obligations[0]!;
    expect(janIg.interestDuePaise).toBe(50000);

    await request(app.getHttpServer())
      .post(`/api/v1/borrowings/${igId}/pay-interest`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('igIntPay'))
      .send({
        paidAmountPaise: 30000,
        paymentDate: '2027-01-10',
        paymentMethod: PaymentMethod.BANK_TRANSFER,
        allocations: [{ interestObligationId: janIg.id, allocatedAmountPaise: 30000 }],
      })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/borrowings/${igId}/repay-principal`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('igRepay'))
      .send({
        repaymentAmountPaise: 2000000,
        repaymentDate: '2027-01-10',
        paymentMethod: PaymentMethod.BANK_TRANSFER,
      })
      .expect(201);

    const [balA2, balB2] = await Promise.all([getGroupBalance(groupA), getGroupBalance(groupB)]);
    expect(balA2.actualCashBalancePaise).toBe(17030000); // 1,50,000 + 20,000 + 300
    expect(balB2.actualCashBalancePaise).toBe(5970000); // 80,000 - 20,300
    expect(balA2.actualCashBalancePaise + balB2.actualCashBalancePaise).toBe(23000000); // Combined ₹2,30,000 invariant!
    expect(balA2.interGroupInterestReceivablePaise).toBe(20000);
    expect(balB2.outstandingInterestPayablePaise).toBe(20000);

    // Consolidated report eliminates all internal principal, interest, income & transfers cleanly
    const consolidated = (
      (
        await request(app.getHttpServer())
          .get('/api/v1/reports/consolidated')
          .set('Authorization', `Bearer ${adminToken}`)
          .expect(200)
      ).body as ApiEnvelope<{
        isReconciled: boolean;
        reconciliationErrors: unknown[];
        eliminatedInternalBalances: {
          eliminatedInterGroupPrincipalPaise: number;
          eliminatedInterGroupInterestPayablePaise: number;
          eliminatedInterGroupInterestIncomeAndExpensePaise: number;
        };
      }>
    ).data;
    expect(consolidated.isReconciled).toBe(true);
    expect(consolidated.reconciliationErrors).toHaveLength(0);
    expect(
      consolidated.eliminatedInternalBalances.eliminatedInterGroupPrincipalPaise,
    ).toBeGreaterThanOrEqual(3000000);
  });

  it('Scenario I: Concurrency, Idempotency, Backdating Rejection & Full Transaction Rollback', async () => {
    clock.setOverrideDateIso('2026-12-10');
    const sourceId = await createExternalFundingSource('Concurrency Source I');
    const groupId = await createAndActivateFixedGroup('Scenario I Concurrency', '2026-12');
    const m = await createMember('Member I');
    const e1 = await createEnrollment(m.id, groupId, 1);
    await activateGroup(groupId);
    await fundGroupWithCollections(groupId, 6000000, '2026-12-10', 25);

    const brwId = (
      (
        await request(app.getHttpServer())
          .post('/api/v1/borrowings')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({
            borrowingGroupId: groupId,
            sourceType: BorrowingSourceType.EXTERNAL,
            fundingSourceId: sourceId,
            approvedPrincipalPaise: 5000000,
            interestType: BorrowingInterestType.PERCENTAGE,
            monthlyInterestRateBps: 100,
          })
          .expect(201)
      ).body as ApiEnvelope<{ id: string }>
    ).data.id;
    await request(app.getHttpServer())
      .post(`/api/v1/borrowings/${brwId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({})
      .expect(201);

    // 1. Concurrent receipts exceeding approved ₹50,000 -> 1x 201, 1x 409
    clock.setOverrideDateIso('2026-12-15');
    const [r1, r2] = await Promise.all([
      request(app.getHttpServer())
        .post(`/api/v1/borrowings/${brwId}/receipts`)
        .set('Authorization', `Bearer ${adminToken}`)
        .set('Idempotency-Key', nextIdempKey('concRcp1'))
        .send({
          receivedAmountPaise: 4000000,
          receivedDate: '2026-12-15',
          paymentMethod: PaymentMethod.BANK_TRANSFER,
        }),
      request(app.getHttpServer())
        .post(`/api/v1/borrowings/${brwId}/receipts`)
        .set('Authorization', `Bearer ${adminToken}`)
        .set('Idempotency-Key', nextIdempKey('concRcp2'))
        .send({
          receivedAmountPaise: 4000000,
          receivedDate: '2026-12-15',
          paymentMethod: PaymentMethod.BANK_TRANSFER,
        }),
    ]);
    expect([r1.status, r2.status].sort()).toEqual([201, 409]);
    expect((await borrowingModel.findById(brwId).exec())?.totalReceivedPrincipalPaise).toBe(
      4000000,
    );

    // 2. Concurrent repayments exceeding outstanding ₹40,000 -> 1x 201, 1x 409
    const [p1, p2] = await Promise.all([
      request(app.getHttpServer())
        .post(`/api/v1/borrowings/${brwId}/repay-principal`)
        .set('Authorization', `Bearer ${adminToken}`)
        .set('Idempotency-Key', nextIdempKey('concRep1'))
        .send({
          repaymentAmountPaise: 3000000,
          repaymentDate: '2026-12-15',
          paymentMethod: PaymentMethod.BANK_TRANSFER,
        }),
      request(app.getHttpServer())
        .post(`/api/v1/borrowings/${brwId}/repay-principal`)
        .set('Authorization', `Bearer ${adminToken}`)
        .set('Idempotency-Key', nextIdempKey('concRep2'))
        .send({
          repaymentAmountPaise: 3000000,
          repaymentDate: '2026-12-15',
          paymentMethod: PaymentMethod.BANK_TRANSFER,
        }),
    ]);
    expect([p1.status, p2.status].sort()).toEqual([201, 409]);
    expect((await borrowingModel.findById(brwId).exec())?.outstandingPrincipalPaise).toBe(1000000);

    // 3. Generate Jan 2027 interest = ₹100 -> reject backdated Dec 2026 receipt/repayment!
    clock.setOverrideDateIso('2027-01-10');
    const janI = (
      (
        await request(app.getHttpServer())
          .post('/api/v1/borrowing-interest/generate')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ borrowingId: brwId, interestPeriod: '2027-01' })
          .expect(201)
      ).body as ApiEnvelope<{ obligations: Array<{ id: string }> }>
    ).data.obligations[0]!;

    // Duplicate generate -> 0 new dues
    const janDup = (
      (
        await request(app.getHttpServer())
          .post('/api/v1/borrowing-interest/generate')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ borrowingId: brwId, interestPeriod: '2027-01' })
          .expect(201)
      ).body as ApiEnvelope<{ generatedCount: number; skippedExistingCount: number }>
    ).data;
    expect(janDup.generatedCount).toBe(0);
    expect(janDup.skippedExistingCount).toBe(1);

    // Unsupported backdated transaction into 2026-12 rejected
    await request(app.getHttpServer())
      .post(`/api/v1/borrowings/${brwId}/receipts`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('backdate_block'))
      .send({
        receivedAmountPaise: 500000,
        receivedDate: '2026-12-20',
        paymentMethod: PaymentMethod.CASH,
      })
      .expect(400);

    // 4. Injected voucher failure inside transaction rolls back receipt & ledger completely
    jest
      .spyOn(receiptsService, 'issueBorrowingVoucherInSession')
      .mockRejectedValueOnce(new Error('Simulated borrowing voucher crash'));
    const receiptsBeforeCrash = await borrowingReceiptModel.countDocuments({
      borrowingId: new Types.ObjectId(brwId),
    });
    await request(app.getHttpServer())
      .post(`/api/v1/borrowings/${brwId}/receipts`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('crashRcp'))
      .send({
        receivedAmountPaise: 500000,
        receivedDate: '2027-01-10',
        paymentMethod: PaymentMethod.CASH,
      })
      .expect(500);
    expect(
      await borrowingReceiptModel.countDocuments({ borrowingId: new Types.ObjectId(brwId) }),
    ).toBe(receiptsBeforeCrash);

    // 5. Concurrent interest payment exceeding due + idempotency replay check
    const [ip1, ip2] = await Promise.all([
      request(app.getHttpServer())
        .post(`/api/v1/borrowings/${brwId}/pay-interest`)
        .set('Authorization', `Bearer ${adminToken}`)
        .set('Idempotency-Key', nextIdempKey('concInt1'))
        .send({
          paidAmountPaise: 10000,
          paymentDate: '2027-01-10',
          paymentMethod: PaymentMethod.CASH,
          allocations: [{ interestObligationId: janI.id, allocatedAmountPaise: 10000 }],
        }),
      request(app.getHttpServer())
        .post(`/api/v1/borrowings/${brwId}/pay-interest`)
        .set('Authorization', `Bearer ${adminToken}`)
        .set('Idempotency-Key', nextIdempKey('concInt2'))
        .send({
          paidAmountPaise: 10000,
          paymentDate: '2027-01-10',
          paymentMethod: PaymentMethod.CASH,
          allocations: [{ interestObligationId: janI.id, allocatedAmountPaise: 10000 }],
        }),
    ]);
    expect([ip1.status, ip2.status].sort()).toEqual([201, 409]);

    // 6. Concurrent payout & principal repayment cannot overspend group cash (cash = 60,000+40,000-30,000-100 = ₹69,900; Month 2 payout = ₹50,300):
    const e2 = await createEnrollment(m.id, groupId, 1);
    const prConc = (
      (
        await request(app.getHttpServer())
          .post('/api/v1/payout-requests')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ enrollmentId: e1 })
          .expect(201)
      ).body as ApiEnvelope<{ requestId: string }>
    ).data.requestId;
    const prConc2 = (
      (
        await request(app.getHttpServer())
          .post('/api/v1/payout-requests')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ enrollmentId: e2 })
          .expect(201)
      ).body as ApiEnvelope<{ requestId: string }>
    ).data.requestId;
    await request(app.getHttpServer())
      .post(`/api/v1/payout-requests/${prConc}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ duesOverrideApproved: true, duesOverrideReason: 'Concurrent test' })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/payout-requests/${prConc2}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ duesOverrideApproved: true, duesOverrideReason: 'Concurrent test 2' })
      .expect(201);

    const [resA, resB] = await Promise.all([
      request(app.getHttpServer())
        .post(`/api/v1/payout-requests/${prConc}/reserve`)
        .set('Authorization', `Bearer ${adminToken}`)
        .set('Idempotency-Key', nextIdempKey('resI_concA'))
        .send({ expectedApplicableAmountPaise: 5030000 }),
      request(app.getHttpServer())
        .post(`/api/v1/payout-requests/${prConc2}/reserve`)
        .set('Authorization', `Bearer ${adminToken}`)
        .set('Idempotency-Key', nextIdempKey('resI_concB'))
        .send({ expectedApplicableAmountPaise: 5030000 }),
    ]);
    expect([resA.status, resB.status].sort()).toEqual([201, 422]);
    const wonPr = resA.status === 201 ? prConc : prConc2;
    const lostPr = resA.status === 201 ? prConc2 : prConc;

    await request(app.getHttpServer())
      .post(`/api/v1/payout-requests/${wonPr}/disburse`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('disbI_conc'))
      .send({
        disbursementDate: '2027-01-10',
        paymentMethod: PaymentMethod.BANK_TRANSFER,
        confirmedApplicableAmountPaise: 5030000,
      })
      .expect(201);

    const [repAfterDisb, resLost] = await Promise.all([
      request(app.getHttpServer())
        .post(`/api/v1/borrowings/${brwId}/repay-principal`)
        .set('Authorization', `Bearer ${adminToken}`)
        .set('Idempotency-Key', nextIdempKey('repI_conc'))
        .send({
          repaymentAmountPaise: 1000000,
          repaymentDate: '2027-01-10',
          paymentMethod: PaymentMethod.BANK_TRANSFER,
        }),
      request(app.getHttpServer())
        .post(`/api/v1/payout-requests/${lostPr}/reserve`)
        .set('Authorization', `Bearer ${adminToken}`)
        .set('Idempotency-Key', nextIdempKey('resI_lost'))
        .send({ expectedApplicableAmountPaise: 5030000 }),
    ]);
    expect([repAfterDisb.status, resLost.status].sort()).toEqual([201, 422]);
    expect((await getGroupBalance(groupId)).availableFundsPaise).toBeGreaterThanOrEqual(0);
  });

  it('Scenario J: Role-Based Authorization — MEMBER receives 403 Forbidden on all Phase 6 endpoints', async () => {
    clock.setOverrideDateIso('2026-12-10');
    const member = await createMember('Member Isolation J', true);
    const memberToken = await loginAsMember(member.phoneRaw);
    const groupId = await createAndActivateFixedGroup('Scenario J Auth Chit', '2026-12');
    const fakeId = new Types.ObjectId().toString();

    await request(app.getHttpServer())
      .get('/api/v1/funding-sources')
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .post('/api/v1/funding-sources')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ name: 'Hacker Lender', sourceType: FundingSourceType.INDIVIDUAL })
      .expect(403);
    await request(app.getHttpServer())
      .get('/api/v1/borrowings')
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .post(`/api/v1/borrowings/${fakeId}/approve`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({})
      .expect(403);
    await request(app.getHttpServer())
      .post('/api/v1/borrowing-interest/generate')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({})
      .expect(403);
    await request(app.getHttpServer())
      .post(`/api/v1/borrowings/${fakeId}/pay-interest`)
      .set('Authorization', `Bearer ${memberToken}`)
      .set('Idempotency-Key', 'hack-key-1')
      .send({})
      .expect(403);
    await request(app.getHttpServer())
      .post(`/api/v1/borrowings/${fakeId}/repay-principal`)
      .set('Authorization', `Bearer ${memberToken}`)
      .set('Idempotency-Key', 'hack-key-2')
      .send({})
      .expect(403);
    await request(app.getHttpServer())
      .get('/api/v1/inter-group-funding')
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .get(`/api/v1/groups/${groupId}/borrowing-summary`)
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .get('/api/v1/reports/consolidated')
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(403);
  });
});
