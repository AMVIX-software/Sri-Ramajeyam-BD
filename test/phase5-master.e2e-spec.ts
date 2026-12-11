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
  EnrollmentPayoutStatus,
  EnrollmentStatus,
} from '@/modules/enrollments/enums/enrollment-status.enum';
import { Enrollment, EnrollmentDocument } from '@/modules/enrollments/schemas/enrollment.schema';
import { FundReservationStatus } from '@/modules/fund-reservations/enums/fund-reservation.enum';
import {
  FundReservation,
  FundReservationDocument,
} from '@/modules/fund-reservations/schemas/fund-reservation.schema';
import { GroupType } from '@/modules/groups/enums/group-type.enum';
import { Group, GroupDocument } from '@/modules/groups/schemas/group.schema';
import {
  FinancialLedger,
  FinancialLedgerDocument,
} from '@/modules/ledger/schemas/financial-ledger.schema';
import {
  MaturityDisbursementStatus,
  MaturityReviewStatus,
} from '@/modules/maturity-settlements/enums/maturity-settlement.enum';
import {
  MaturitySettlement,
  MaturitySettlementDocument,
} from '@/modules/maturity-settlements/schemas/maturity-settlement.schema';
import { Member, MemberDocument } from '@/modules/members/schemas/member.schema';
import { ObligationPaymentStatus } from '@/modules/obligations/enums/obligation-payment-status.enum';
import {
  MonthlyObligation,
  MonthlyObligationDocument,
} from '@/modules/obligations/schemas/monthly-obligation.schema';
import { PaymentMethod } from '@/modules/payments/enums/payment.enum';
import { Payment, PaymentDocument } from '@/modules/payments/schemas/payment.schema';
import { PayoutRequestStatus } from '@/modules/payout-requests/enums/payout-request-status.enum';
import {
  PayoutRequest,
  PayoutRequestDocument,
} from '@/modules/payout-requests/schemas/payout-request.schema';
import { PayoutType } from '@/modules/payouts/enums/payout.enum';
import { Payout, PayoutDocument } from '@/modules/payouts/schemas/payout.schema';
import { ReceiptType } from '@/modules/receipts/enums/receipt-status.enum';
import { ReceiptsService } from '@/modules/receipts/receipts.service';
import { Receipt, ReceiptDocument } from '@/modules/receipts/schemas/receipt.schema';
import { UserRole } from '@/modules/users/enums/user-role.enum';
import { UserStatus } from '@/modules/users/enums/user-status.enum';
import { User, UserDocument } from '@/modules/users/schemas/user.schema';

jest.setTimeout(120000);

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

describe('Phase 5 — Payout Management, Cross-Month Requests, Fund Reservations & Maturity E2E', () => {
  let replSet: MongoMemoryReplSet;
  let app: INestApplication<App>;
  let clock: BusinessClockService;
  let receiptsService: ReceiptsService;

  let userModel: Model<UserDocument>;
  let memberModel: Model<MemberDocument>;
  let groupModel: Model<GroupDocument>;
  let enrollmentModel: Model<EnrollmentDocument>;
  let obligationModel: Model<MonthlyObligationDocument>;
  let paymentModel: Model<PaymentDocument>;
  let ledgerModel: Model<FinancialLedgerDocument>;
  let receiptModel: Model<ReceiptDocument>;
  let reservationModel: Model<FundReservationDocument>;
  let payoutRequestModel: Model<PayoutRequestDocument>;
  let payoutModel: Model<PayoutDocument>;
  let settlementModel: Model<MaturitySettlementDocument>;

  const capturedOtps = new Map<string, string>();
  const ADMIN_PHONE = '+919000000001';
  const ADMIN_PASS = 'AdminSeedPass@2026';

  let adminToken = '';
  let phoneCounter = 9876500100;
  let idempCounter = 1;

  const nextIdempKey = (prefix: string): string => {
    idempCounter += 1;
    return `${prefix}-${idempCounter}`;
  };

  const nextPhone = (): string => {
    phoneCounter += 1;
    return String(phoneCounter);
  };

  async function loginAsMember(phone10Digits: string): Promise<string> {
    await request(app.getHttpServer())
      .post('/api/v1/auth/request-otp')
      .send({ phoneNumber: phone10Digits })
      .expect(200);
    const e164 = `+91${phone10Digits}`;
    const otp = capturedOtps.get(e164);
    expect(otp).toBeDefined();
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/verify-otp')
      .send({ phoneNumber: phone10Digits, otp })
      .expect(200);
    return (res.body as ApiEnvelope<{ accessToken: string }>).data.accessToken;
  }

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
        initialPayoutPaise: 5000000, // ₹50,000
        baseContributionPaise: 210000, // ₹2,100
        monthlyInterestPaise: 30000, // ₹300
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

  async function generateObligations(groupId: string, upToMonthNumber?: number): Promise<void> {
    await request(app.getHttpServer())
      .post('/api/v1/obligations/generate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send(
        upToMonthNumber !== undefined
          ? { groupId: new Types.ObjectId(groupId), upToMonthNumber }
          : { groupId: new Types.ObjectId(groupId) },
      )
      .expect(201);
  }

  async function payEnrollmentObligations(
    memberId: string,
    groupId: string,
    enrollmentId: string,
    paymentDate: string,
    maxObligations?: number,
    exactAmountPaise?: number,
  ): Promise<string> {
    const oblRes = await request(app.getHttpServer())
      .get(`/api/v1/obligations/enrollment/${enrollmentId}?limit=100`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const obligations = (
      oblRes.body as ApiEnvelope<
        Array<{ id: string; outstandingAmountPaise: number; monthNumber: number }>
      >
    ).data.filter((o) => o.outstandingAmountPaise > 0);

    const selected =
      maxObligations !== undefined ? obligations.slice(0, maxObligations) : obligations;

    const allocations: Array<{ obligationId: string; allocatedAmountPaise: number }> = [];
    let total = 0;

    if (exactAmountPaise !== undefined) {
      let remaining = exactAmountPaise;
      for (const obl of selected) {
        if (remaining <= 0) break;
        const alloc = Math.min(remaining, obl.outstandingAmountPaise);
        allocations.push({ obligationId: obl.id, allocatedAmountPaise: alloc });
        total += alloc;
        remaining -= alloc;
      }
    } else {
      for (const obl of selected) {
        allocations.push({
          obligationId: obl.id,
          allocatedAmountPaise: obl.outstandingAmountPaise,
        });
        total += obl.outstandingAmountPaise;
      }
    }

    const payRes = await request(app.getHttpServer())
      .post('/api/v1/payments')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('pay'))
      .send({
        memberId,
        groupId,
        receivedAmountPaise: total,
        paymentDate,
        paymentMethod: PaymentMethod.BANK_TRANSFER,
        referenceNumber: `REF-${idempCounter}`,
        allocations,
      })
      .expect(201);

    return (payRes.body as ApiEnvelope<{ payment: { id: string } }>).data.payment.id;
  }

  async function fundGroupMonth1ViaFunder(
    groupId: string,
    enrollmentCount: number,
    paymentDate: string,
    name = 'Pool Funder',
  ): Promise<{ funderId: string; enrollmentIds: string[] }> {
    const funder = await createMember(name);
    const enrollmentIds: string[] = [];
    for (let i = 0; i < enrollmentCount; i += 1) {
      enrollmentIds.push(await createEnrollment(funder.id, groupId, 1));
    }
    await generateObligations(groupId, 1);
    const oblRes = await request(app.getHttpServer())
      .get(`/api/v1/obligations?groupId=${groupId}&memberId=${funder.id}&limit=100`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const obls = (
      oblRes.body as ApiEnvelope<Array<{ id: string; outstandingAmountPaise: number }>>
    ).data.filter((o) => o.outstandingAmountPaise > 0);
    const total = obls.reduce((acc, o) => acc + o.outstandingAmountPaise, 0);
    if (total > 0) {
      await request(app.getHttpServer())
        .post('/api/v1/payments')
        .set('Authorization', `Bearer ${adminToken}`)
        .set('Idempotency-Key', nextIdempKey('poolPay'))
        .send({
          memberId: funder.id,
          groupId,
          receivedAmountPaise: total,
          paymentDate,
          paymentMethod: PaymentMethod.BANK_TRANSFER,
          referenceNumber: `POOL-${idempCounter}`,
          allocations: obls.map((o) => ({
            obligationId: o.id,
            allocatedAmountPaise: o.outstandingAmountPaise,
          })),
        })
        .expect(201);
    }
    return { funderId: funder.id, enrollmentIds };
  }

  async function getGroupBalance(groupId: string): Promise<{
    actualCashBalancePaise: number;
    reservedFundsPaise: number;
    availableFundsPaise: number;
    totalCollectionsPaise: number;
    totalPayoutsDisbursedPaise: number;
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
        totalCollectionsPaise: number;
        totalPayoutsDisbursedPaise: number;
      }>
    ).data;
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
    memberModel = app.get<Model<MemberDocument>>(getModelToken(Member.name));
    groupModel = app.get<Model<GroupDocument>>(getModelToken(Group.name));
    enrollmentModel = app.get<Model<EnrollmentDocument>>(getModelToken(Enrollment.name));
    obligationModel = app.get<Model<MonthlyObligationDocument>>(
      getModelToken(MonthlyObligation.name),
    );
    paymentModel = app.get<Model<PaymentDocument>>(getModelToken(Payment.name));
    ledgerModel = app.get<Model<FinancialLedgerDocument>>(getModelToken(FinancialLedger.name));
    receiptModel = app.get<Model<ReceiptDocument>>(getModelToken(Receipt.name));
    reservationModel = app.get<Model<FundReservationDocument>>(getModelToken(FundReservation.name));
    payoutRequestModel = app.get<Model<PayoutRequestDocument>>(getModelToken(PayoutRequest.name));
    payoutModel = app.get<Model<PayoutDocument>>(getModelToken(Payout.name));
    settlementModel = app.get<Model<MaturitySettlementDocument>>(
      getModelToken(MaturitySettlement.name),
    );

    await Promise.all([
      userModel.syncIndexes(),
      memberModel.syncIndexes(),
      groupModel.syncIndexes(),
      enrollmentModel.syncIndexes(),
      obligationModel.syncIndexes(),
      paymentModel.syncIndexes(),
      ledgerModel.syncIndexes(),
      receiptModel.syncIndexes(),
      reservationModel.syncIndexes(),
      payoutRequestModel.syncIndexes(),
      payoutModel.syncIndexes(),
      settlementModel.syncIndexes(),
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
    if (app) {
      await app.close();
    }
    if (replSet) {
      await replSet.stop();
    }
  });

  it('Scenario A: Normal Same-Month Payout — request, approve, reserve, disburse, ledger, receipt & next-month ₹2,400', async () => {
    clock.setOverrideDateIso('2026-12-09');

    const m1 = await createMember('Kumar Scenario A');
    const groupId = await createAndActivateFixedGroup('Scenario A Chit', '2026-12');

    const e1 = await createEnrollment(m1.id, groupId, 1);
    await activateGroup(groupId);

    // Fund 25 Month-1 enrollments = ₹52,500 + E1 Month 1 = ₹2,100 => total ₹54,600 (zero future prepaid dues!)
    const { enrollmentIds: funderEnrollments } = await fundGroupMonth1ViaFunder(
      groupId,
      25,
      '2026-12-09',
      'Funder Pool A',
    );
    const poolEnrollment = funderEnrollments[0]!;
    await payEnrollmentObligations(m1.id, groupId, e1, '2026-12-09', 1);

    // Ensure E1 has NO overdue Month 1 dues; check balance
    const initialBal = await getGroupBalance(groupId);
    expect(initialBal.actualCashBalancePaise).toBe(5460000);

    // Create payout request in Month 1 (Dec 2026) -> quoted ₹50,000
    const reqRes = await request(app.getHttpServer())
      .post('/api/v1/payout-requests')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ enrollmentId: new Types.ObjectId(e1), requestNotes: 'Medical need' })
      .expect(201);
    const pr = (
      reqRes.body as ApiEnvelope<{
        requestId: string;
        status: PayoutRequestStatus;
        requestedGroupMonth: number;
        originalQuotedAmountPaise: number;
      }>
    ).data;
    expect(pr.status).toBe(PayoutRequestStatus.PENDING);
    expect(pr.requestedGroupMonth).toBe(1);
    expect(pr.originalQuotedAmountPaise).toBe(5000000);

    // Approve (Wait: M1 paid Month 1, Months 2..25 are future dates > 2026-12-09 so 0 overdue/due-to-date!)
    const appRes = await request(app.getHttpServer())
      .post(`/api/v1/payout-requests/${pr.requestId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({})
      .expect(201);
    expect((appRes.body as ApiEnvelope<{ status: PayoutRequestStatus }>).data.status).toBe(
      PayoutRequestStatus.APPROVED,
    );

    // Reserve ₹50,000
    const resRes = await request(app.getHttpServer())
      .post(`/api/v1/payout-requests/${pr.requestId}/reserve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('resA'))
      .send({ expectedApplicableAmountPaise: 5000000 })
      .expect(201);
    expect(
      (
        resRes.body as ApiEnvelope<{
          status: PayoutRequestStatus;
          ownReservedAmountPaise: number;
        }>
      ).data.ownReservedAmountPaise,
    ).toBe(5000000);

    // Verify cash unchanged, availableFunds decreased!
    const reservedBal = await getGroupBalance(groupId);
    expect(reservedBal.actualCashBalancePaise).toBe(5460000);
    expect(reservedBal.reservedFundsPaise).toBe(5000000);
    expect(reservedBal.availableFundsPaise).toBe(460000);

    // Disburse ₹50,000
    const disbRes = await request(app.getHttpServer())
      .post(`/api/v1/payout-requests/${pr.requestId}/disburse`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('disbA'))
      .send({
        disbursementDate: '2026-12-09',
        paymentMethod: PaymentMethod.BANK_TRANSFER,
        referenceNumber: 'UTR-A-001',
        confirmedApplicableAmountPaise: 5000000,
      })
      .expect(201);
    const disb = (
      disbRes.body as ApiEnvelope<{
        payout: {
          id: string;
          payoutType: PayoutType;
          applicablePayoutGroupMonth: number;
          payoutAmountPaise: number;
        };
        receipt: { id: string; receiptType: ReceiptType };
        ledgerTransaction: { id: string; transactionType: string };
      }>
    ).data;
    expect(disb.payout.payoutType).toBe(PayoutType.REGULAR);
    expect(disb.payout.applicablePayoutGroupMonth).toBe(1);
    expect(disb.payout.payoutAmountPaise).toBe(5000000);
    expect(disb.receipt.receiptType).toBe(ReceiptType.PAYOUT_RECEIPT);
    const recA = await receiptModel.findById(disb.receipt.id).exec();
    expect(recA?.receivedAmountPaise).toBe(5000000);

    // Verify Enrollment locked RECEIVED; move clock to Month 2 and generate Month 2 obligations
    const enrDoc = await enrollmentModel.findById(e1).exec();
    expect(enrDoc?.payoutStatus).toBe(EnrollmentPayoutStatus.RECEIVED);
    expect(enrDoc?.confirmedPayoutMonth).toBe(1);

    clock.setOverrideDateIso('2027-01-06');
    await generateObligations(groupId, 2);

    const obls = await obligationModel
      .find({ enrollmentId: new Types.ObjectId(e1) })
      .sort({ monthNumber: 1 })
      .exec();
    expect(obls.find((o) => o.monthNumber === 1)?.totalDuePaise).toBe(210000);
    expect(obls.find((o) => o.monthNumber === 2)?.totalDuePaise).toBe(240000);
    expect(obls.find((o) => o.monthNumber === 2)?.additionalContributionPaise).toBe(30000);

    // Pool enrollment (not paid out) stays ₹2,100 in Month 2
    const poolM2 = await obligationModel
      .findOne({ enrollmentId: new Types.ObjectId(poolEnrollment), monthNumber: 2 })
      .exec();
    expect(poolM2?.totalDuePaise).toBe(210000);

    // Post-disbursement fund balance: actual cash 460000, reserved 0, available 460000
    const finalBal = await getGroupBalance(groupId);
    expect(finalBal.actualCashBalancePaise).toBe(460000);
    expect(finalBal.reservedFundsPaise).toBe(0);
    expect(finalBal.availableFundsPaise).toBe(460000);
    expect(finalBal.totalPayoutsDisbursedPaise).toBe(5000000);
  });

  it('Scenario B: Multiple Payouts in Same Month & Same Member Multiple Enrollments', async () => {
    clock.setOverrideDateIso('2026-12-09');
    const m1 = await createMember('Lakshmi Multi');
    const m2 = await createMember('Ravi Second');
    const groupId = await createAndActivateFixedGroup('Scenario B Multi Chit', '2026-12');

    const e1 = await createEnrollment(m1.id, groupId, 1);
    const e2 = await createEnrollment(m1.id, groupId, 1);
    const e3 = await createEnrollment(m1.id, groupId, 1); // Untouched 3rd chit!
    const e4 = await createEnrollment(m2.id, groupId, 1);
    await activateGroup(groupId);

    // 75 Month-1 enrollments * ₹2,100 = ₹1,57,500 (> 3 * ₹50,300 = ₹1,50,900)
    await fundGroupMonth1ViaFunder(groupId, 75, '2026-12-09', 'Funder B');
    await payEnrollmentObligations(m1.id, groupId, e1, '2026-12-09', 1);
    await payEnrollmentObligations(m1.id, groupId, e2, '2026-12-09', 1);
    await payEnrollmentObligations(m1.id, groupId, e3, '2026-12-09', 1);
    await payEnrollmentObligations(m2.id, groupId, e4, '2026-12-09', 1);

    // Move clock to Month 2 (Jan 2027), generate ONLY Month 2 & pay e1..e4 Month 2
    clock.setOverrideDateIso('2027-01-06');
    await generateObligations(groupId, 2);
    await payEnrollmentObligations(m1.id, groupId, e1, '2027-01-06', 1);
    await payEnrollmentObligations(m1.id, groupId, e2, '2027-01-06', 1);
    await payEnrollmentObligations(m1.id, groupId, e3, '2027-01-06', 1);
    await payEnrollmentObligations(m2.id, groupId, e4, '2027-01-06', 1);

    // 3 requests in Month 2: e1, e2 (same member M1) and e4 (M2)
    const r1 = (
      (
        await request(app.getHttpServer())
          .post('/api/v1/payout-requests')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ enrollmentId: new Types.ObjectId(e1) })
          .expect(201)
      ).body as ApiEnvelope<{ requestId: string }>
    ).data.requestId;

    const r2 = (
      (
        await request(app.getHttpServer())
          .post('/api/v1/payout-requests')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ enrollmentId: e2 })
          .expect(201)
      ).body as ApiEnvelope<{ requestId: string }>
    ).data.requestId;

    const r4 = (
      (
        await request(app.getHttpServer())
          .post('/api/v1/payout-requests')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ enrollmentId: e4 })
          .expect(201)
      ).body as ApiEnvelope<{ requestId: string }>
    ).data.requestId;

    // Manually update priority rank
    await request(app.getHttpServer())
      .patch(`/api/v1/payout-requests/${r4}/priority`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ priorityRank: 1, priorityReason: 'Urgent medical priority override' })
      .expect(200);

    // Approve and disburse all 3 in Month 2 (₹50,300 each)
    for (const reqId of [r4, r1, r2]) {
      await request(app.getHttpServer())
        .post(`/api/v1/payout-requests/${reqId}/approve`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({})
        .expect(201);
      await request(app.getHttpServer())
        .post(`/api/v1/payout-requests/${reqId}/disburse`)
        .set('Authorization', `Bearer ${adminToken}`)
        .set('Idempotency-Key', nextIdempKey('disbB'))
        .send({
          disbursementDate: '2027-01-06',
          paymentMethod: PaymentMethod.BANK_TRANSFER,
          confirmedApplicableAmountPaise: 5030000,
        })
        .expect(201);
    }

    const payoutsInGroup = await payoutModel.find({ groupId: new Types.ObjectId(groupId) }).exec();
    expect(payoutsInGroup).toHaveLength(3);
    expect(payoutsInGroup.every((p) => p.payoutAmountPaise === 5030000)).toBe(true);

    // Verify e1 & e2 received payout, e3 remains untouched; advance to Month 3 and generate obligations
    clock.setOverrideDateIso('2027-02-06');
    await generateObligations(groupId, 3);
    const [doc1, doc2, doc3] = await Promise.all([
      enrollmentModel.findById(e1).exec(),
      enrollmentModel.findById(e2).exec(),
      enrollmentModel.findById(e3).exec(),
    ]);
    expect(doc1?.payoutStatus).toBe(EnrollmentPayoutStatus.RECEIVED);
    expect(doc2?.payoutStatus).toBe(EnrollmentPayoutStatus.RECEIVED);
    expect(doc3?.payoutStatus).toBe(EnrollmentPayoutStatus.NOT_RECEIVED);
    expect(doc3?.confirmedPayoutMonth).toBeNull();

    // Verify Month 3 obligation: e1 & e2 = ₹2,400; e3 = ₹2,100
    const m3e1 = await obligationModel
      .findOne({ enrollmentId: new Types.ObjectId(e1), monthNumber: 3 })
      .exec();
    const m3e3 = await obligationModel
      .findOne({ enrollmentId: new Types.ObjectId(e3), monthNumber: 3 })
      .exec();
    expect(m3e1?.totalDuePaise).toBe(240000);
    expect(m3e3?.totalDuePaise).toBe(210000);
  });

  it('Scenario C: Payout With Pending Installments — override enforcement & unpaid dues preserved', async () => {
    clock.setOverrideDateIso('2026-12-09');
    const m1 = await createMember('Pending Dues Member');
    const groupId = await createAndActivateFixedGroup('Scenario C Chit', '2026-12');

    const e1 = await createEnrollment(m1.id, groupId, 1); // Unpaid Month 1 (₹2,100 overdue)
    await activateGroup(groupId);
    await fundGroupMonth1ViaFunder(groupId, 25, '2026-12-09', 'Funder C');

    const reqRes = await request(app.getHttpServer())
      .post('/api/v1/payout-requests')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ enrollmentId: new Types.ObjectId(e1) })
      .expect(201);
    const reqId = (reqRes.body as ApiEnvelope<{ requestId: string }>).data.requestId;

    // 1. Approval without explicit duesOverrideApproved MUST fail
    await request(app.getHttpServer())
      .post(`/api/v1/payout-requests/${reqId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({})
      .expect(400);

    // 2. Approval WITH duesOverrideApproved + reason succeeds
    const appRes = await request(app.getHttpServer())
      .post(`/api/v1/payout-requests/${reqId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        duesOverrideApproved: true,
        duesOverrideReason: 'Member promised full installment settlement next week',
      })
      .expect(201);
    const appData = (
      appRes.body as ApiEnvelope<{
        status: PayoutRequestStatus;
        duesOverrideApproved: boolean;
        outstandingDuesAtApprovalPaise: number;
      }>
    ).data;
    expect(appData.status).toBe(PayoutRequestStatus.APPROVED);
    expect(appData.duesOverrideApproved).toBe(true);
    expect(appData.outstandingDuesAtApprovalPaise).toBe(210000);

    // 3. Disburse full ₹50,000 (no deduction!)
    const disbRes = await request(app.getHttpServer())
      .post(`/api/v1/payout-requests/${reqId}/disburse`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('disbC'))
      .send({
        disbursementDate: '2026-12-09',
        paymentMethod: PaymentMethod.CASH,
        confirmedApplicableAmountPaise: 5000000,
      })
      .expect(201);
    expect(
      (disbRes.body as ApiEnvelope<{ payout: { payoutAmountPaise: number } }>).data.payout
        .payoutAmountPaise,
    ).toBe(5000000);

    // Verify Month 1 installment REMAINS UNPAID (₹2,100) — no silent netting/deduction!
    const m1Obl = await obligationModel
      .findOne({ enrollmentId: new Types.ObjectId(e1), monthNumber: 1 })
      .exec();
    expect(m1Obl?.paymentStatus).toBe(ObligationPaymentStatus.UNPAID);
    expect(m1Obl?.paidAmountPaise).toBe(0);
    expect(m1Obl?.totalDuePaise).toBe(210000);
  });

  it('Scenario D: Insufficient Group Funds — marks AWAITING_FUNDS and blocks reserve/disburse', async () => {
    clock.setOverrideDateIso('2026-12-09');
    const m1 = await createMember('Low Fund Member');
    const groupId = await createAndActivateFixedGroup('Scenario D Chit', '2026-12');
    const e1 = await createEnrollment(m1.id, groupId, 1);
    await activateGroup(groupId);
    await generateObligations(groupId, 12);
    // Pay 12 months = ₹25,200 (< ₹50,000 needed!)
    await payEnrollmentObligations(m1.id, groupId, e1, '2026-12-09', 12);

    const reqId = (
      (
        await request(app.getHttpServer())
          .post('/api/v1/payout-requests')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ enrollmentId: new Types.ObjectId(e1) })
          .expect(201)
      ).body as ApiEnvelope<{ requestId: string }>
    ).data.requestId;

    // Approve -> transitions cleanly to AWAITING_FUNDS
    const appRes = await request(app.getHttpServer())
      .post(`/api/v1/payout-requests/${reqId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ duesOverrideApproved: true, duesOverrideReason: 'Approve into queue' })
      .expect(201);
    expect((appRes.body as ApiEnvelope<{ status: PayoutRequestStatus }>).data.status).toBe(
      PayoutRequestStatus.AWAITING_FUNDS,
    );

    const availRes = await request(app.getHttpServer())
      .get(`/api/v1/payout-requests/${reqId}/fund-availability`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const avail = (
      availRes.body as ApiEnvelope<{
        fundingShortfallPaise: number;
        usableFundsForRequestPaise: number;
        additionalReservationRequiredPaise: number;
      }>
    ).data;
    expect(avail.fundingShortfallPaise).toBe(5000000 - 2520000); // ₹24,800 shortfall
    expect(avail.usableFundsForRequestPaise).toBe(2520000);
    expect(avail.additionalReservationRequiredPaise).toBe(5000000);

    // Reserve and Disburse MUST fail cleanly with 422 UnprocessableEntity
    await request(app.getHttpServer())
      .post(`/api/v1/payout-requests/${reqId}/reserve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('resD'))
      .send({})
      .expect(422);

    await request(app.getHttpServer())
      .post(`/api/v1/payout-requests/${reqId}/disburse`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('disbD'))
      .send({
        disbursementDate: '2026-12-09',
        paymentMethod: PaymentMethod.BANK_TRANSFER,
        confirmedApplicableAmountPaise: 5000000,
      })
      .expect(422);

    expect(await payoutModel.countDocuments({ groupId: new Types.ObjectId(groupId) })).toBe(0);
    expect((await getGroupBalance(groupId)).actualCashBalancePaise).toBe(2520000);
  });

  it('Scenario E: Cross-Month Payout (Month 1 -> Month 4 = ₹50,900), future-date block & payment reversal reserve guard', async () => {
    clock.setOverrideDateIso('2026-12-09');
    const m1 = await createMember('Cross Month Member');
    const funder = await createMember('Funder E');
    const groupId = await createAndActivateFixedGroup('Scenario E Cross-Month', '2026-12');

    const e1 = await createEnrollment(m1.id, groupId, 1);
    const f1 = await createEnrollment(funder.id, groupId, 1);
    const f2 = await createEnrollment(funder.id, groupId, 1);
    await activateGroup(groupId);
    await generateObligations(groupId, 25);
    await payEnrollmentObligations(funder.id, groupId, f1, '2026-12-09');
    const f2PayId = await payEnrollmentObligations(funder.id, groupId, f2, '2026-12-09', 2); // ₹4,200

    // M1 creates payout request in Month 1 (quoted ₹50,000)
    const reqId = (
      (
        await request(app.getHttpServer())
          .post('/api/v1/payout-requests')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ enrollmentId: new Types.ObjectId(e1) })
          .expect(201)
      ).body as ApiEnvelope<{ requestId: string }>
    ).data.requestId;

    // Advance clock Month 2 -> ₹50,300
    clock.setOverrideDateIso('2027-01-06');
    const m2View = (
      (
        await request(app.getHttpServer())
          .get(`/api/v1/payout-requests/${reqId}`)
          .set('Authorization', `Bearer ${adminToken}`)
          .expect(200)
      ).body as ApiEnvelope<{
        originalQuotedAmountPaise: number;
        currentApplicableGroupMonth: number;
        currentApplicablePayoutPaise: number;
      }>
    ).data;
    expect(m2View.originalQuotedAmountPaise).toBe(5000000);
    expect(m2View.currentApplicableGroupMonth).toBe(2);
    expect(m2View.currentApplicablePayoutPaise).toBe(5030000);

    // Advance clock Month 3 -> ₹50,600
    clock.setOverrideDateIso('2027-02-06');
    const m3View = (
      (
        await request(app.getHttpServer())
          .get(`/api/v1/payout-requests/${reqId}`)
          .set('Authorization', `Bearer ${adminToken}`)
          .expect(200)
      ).body as ApiEnvelope<{ currentApplicablePayoutPaise: number }>
    ).data;
    expect(m3View.currentApplicablePayoutPaise).toBe(5060000);

    // Advance clock Month 4 (Mar 2027) -> ₹50,900
    clock.setOverrideDateIso('2027-03-09');
    const m4View = (
      (
        await request(app.getHttpServer())
          .get(`/api/v1/payout-requests/${reqId}`)
          .set('Authorization', `Bearer ${adminToken}`)
          .expect(200)
      ).body as ApiEnvelope<{
        requestedGroupMonth: number;
        originalQuotedAmountPaise: number;
        currentApplicableGroupMonth: number;
        currentApplicablePayoutPaise: number;
      }>
    ).data;
    expect(m4View.requestedGroupMonth).toBe(1);
    expect(m4View.originalQuotedAmountPaise).toBe(5000000);
    expect(m4View.currentApplicableGroupMonth).toBe(4);
    expect(m4View.currentApplicablePayoutPaise).toBe(5090000);

    // Approve (with dues override for Months 1..4)
    await request(app.getHttpServer())
      .post(`/api/v1/payout-requests/${reqId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ duesOverrideApproved: true, duesOverrideReason: 'Cross-month approval' })
      .expect(201);

    // Stale quoted amount confirmation rejected
    await request(app.getHttpServer())
      .post(`/api/v1/payout-requests/${reqId}/confirm-updated-amount`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ confirmedApplicableAmountPaise: 5000000 })
      .expect(400);

    // Confirm updated Month 4 amount ₹50,900
    await request(app.getHttpServer())
      .post(`/api/v1/payout-requests/${reqId}/confirm-updated-amount`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        confirmedApplicableAmountPaise: 5090000,
        confirmationNotes: 'Confirmed Month 4 ₹50,900',
      })
      .expect(201);

    // Reserve ₹50,900 (total cash = 52,500 + 4,200 = 56,700; reserved = 50,900; available = 5,800)
    await request(app.getHttpServer())
      .post(`/api/v1/payout-requests/${reqId}/reserve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('resE'))
      .send({ expectedApplicableAmountPaise: 5090000 })
      .expect(201);

    // Future-dated disbursement MUST fail
    await request(app.getHttpServer())
      .post(`/api/v1/payout-requests/${reqId}/disburse`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('disbE_future'))
      .send({
        disbursementDate: '2027-03-15',
        paymentMethod: PaymentMethod.BANK_TRANSFER,
        confirmedApplicableAmountPaise: 5090000,
      })
      .expect(400);

    // Disburse ₹50,900 on 2027-03-09
    const disbRes = await request(app.getHttpServer())
      .post(`/api/v1/payout-requests/${reqId}/disburse`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('disbE'))
      .send({
        disbursementDate: '2027-03-09',
        paymentMethod: PaymentMethod.BANK_TRANSFER,
        referenceNumber: 'UTR-E-50900',
        confirmedApplicableAmountPaise: 5090000,
      })
      .expect(201);
    const disb = (
      disbRes.body as ApiEnvelope<{
        payout: { payoutAmountPaise: number; applicablePayoutGroupMonth: number };
        receipt: { id: string; receiptType: ReceiptType };
      }>
    ).data;
    expect(disb.payout.payoutAmountPaise).toBe(5090000);
    expect(disb.payout.applicablePayoutGroupMonth).toBe(4);
    const recE = await receiptModel.findById(disb.receipt.id).exec();
    expect(recE?.receivedAmountPaise).toBe(5090000);

    // Verify Months 1..4 remain ₹2,100 and Month 5 increases to ₹2,400!
    const obls = await obligationModel
      .find({ enrollmentId: new Types.ObjectId(e1) })
      .sort({ monthNumber: 1 })
      .exec();
    for (const m of [1, 2, 3, 4]) {
      expect(obls.find((o) => o.monthNumber === m)?.totalDuePaise).toBe(210000);
    }
    expect(obls.find((o) => o.monthNumber === 5)?.totalDuePaise).toBe(240000);

    // Verify payment reversal guard respects reserved/available funds: f2PayId (₹4,200) succeeds while cash left = ₹5,800 -> reversed!
    await request(app.getHttpServer())
      .post(`/api/v1/payments/${f2PayId}/reverse`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('revE'))
      .send({ reason: 'Reverse test payment' })
      .expect(201);
  });

  it('Scenario F: Cross-Month Reservation Increment (₹50,000 -> ₹50,300 after ₹300 funding, no double deduction)', async () => {
    clock.setOverrideDateIso('2026-12-09');
    const m1 = await createMember('Res Adjust Member');
    const funder = await createMember('Funder F');
    const groupId = await createAndActivateFixedGroup('Scenario F Chit', '2026-12');

    const e1 = await createEnrollment(m1.id, groupId, 1);
    const pool = await createEnrollment(funder.id, groupId, 1);
    await activateGroup(groupId);
    await generateObligations(groupId, 25);

    // Fund pool 23 full months + partial 24th so total cash = EXACT ₹50,000 (5000000 paise)!
    // 23 * 210000 = 4830000; + 170000 on 24th month = 5000000!
    await payEnrollmentObligations(funder.id, groupId, pool, '2026-12-09', 24, 5000000);
    expect((await getGroupBalance(groupId)).actualCashBalancePaise).toBe(5000000);

    const reqId = (
      (
        await request(app.getHttpServer())
          .post('/api/v1/payout-requests')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ enrollmentId: new Types.ObjectId(e1) })
          .expect(201)
      ).body as ApiEnvelope<{ requestId: string }>
    ).data.requestId;

    await request(app.getHttpServer())
      .post(`/api/v1/payout-requests/${reqId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ duesOverrideApproved: true, duesOverrideReason: 'Approved Month 1' })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/payout-requests/${reqId}/reserve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('resF1'))
      .send({ expectedApplicableAmountPaise: 5000000 })
      .expect(201);

    expect((await getGroupBalance(groupId)).availableFundsPaise).toBe(0);

    // Advance to Month 2 -> payout becomes ₹50,300
    clock.setOverrideDateIso('2027-01-06');

    // Attempt disburse directly fails (reservation 50,000 < 50,300 & 0 available)
    await request(app.getHttpServer())
      .post(`/api/v1/payout-requests/${reqId}/disburse`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('disbF_fail'))
      .send({
        disbursementDate: '2027-01-06',
        paymentMethod: PaymentMethod.BANK_TRANSFER,
        confirmedApplicableAmountPaise: 5030000,
      })
      .expect(400);
    await request(app.getHttpServer())
      .post(`/api/v1/payout-requests/${reqId}/adjust-reservation`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('adjF_fail'))
      .send({ expectedTargetAmountPaise: 5030000 })
      .expect(422);

    // Fund ₹300 (30000 paise) into group
    await payEnrollmentObligations(funder.id, groupId, pool, '2027-01-06', 25, 30000);
    const balAfterTopup = await getGroupBalance(groupId);
    expect(balAfterTopup.actualCashBalancePaise).toBe(5030000);
    expect(balAfterTopup.reservedFundsPaise).toBe(5000000);
    expect(balAfterTopup.availableFundsPaise).toBe(30000);

    // Confirm updated amount + Adjust reservation from ₹50,000 -> ₹50,300 cleanly
    await request(app.getHttpServer())
      .post(`/api/v1/payout-requests/${reqId}/confirm-updated-amount`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ confirmedApplicableAmountPaise: 5030000 })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/payout-requests/${reqId}/adjust-reservation`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('adjF_ok'))
      .send({ expectedTargetAmountPaise: 5030000, reason: 'Cover Month 2 increment' })
      .expect(201);

    const balAdjusted = await getGroupBalance(groupId);
    expect(balAdjusted.reservedFundsPaise).toBe(5030000); // NO double deduction!
    expect(balAdjusted.availableFundsPaise).toBe(0);

    // Disburse ₹50,300 succeeds!
    await request(app.getHttpServer())
      .post(`/api/v1/payout-requests/${reqId}/disburse`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('disbF_ok'))
      .send({
        disbursementDate: '2027-01-06',
        paymentMethod: PaymentMethod.BANK_TRANSFER,
        confirmedApplicableAmountPaise: 5030000,
      })
      .expect(201);

    const balDone = await getGroupBalance(groupId);
    expect(balDone.actualCashBalancePaise).toBe(0);
    expect(balDone.reservedFundsPaise).toBe(0);
  });

  it('Scenario G: Concurrency, Idempotency & Transaction Rollback Integrity', async () => {
    clock.setOverrideDateIso('2026-12-09');
    const m1 = await createMember('Conc Member 1');
    const m2 = await createMember('Conc Member 2');
    const funder = await createMember('Funder G');
    const groupId = await createAndActivateFixedGroup('Scenario G Concurrency', '2026-12');

    const e1 = await createEnrollment(m1.id, groupId, 1);
    const e2 = await createEnrollment(m2.id, groupId, 1);
    const f1 = await createEnrollment(funder.id, groupId, 1);
    const f2 = await createEnrollment(funder.id, groupId, 1);
    await activateGroup(groupId);
    await generateObligations(groupId, 25);

    // Total cash = ₹55,000 (5500000 paise -> enough for ONLY ONE ₹50,000 reservation!)
    await payEnrollmentObligations(funder.id, groupId, f1, '2026-12-09'); // 5250000
    await payEnrollmentObligations(funder.id, groupId, f2, '2026-12-09', 2, 250000); // 250000 across M1+M2 -> total 5500000

    // 1. Concurrent payout requests for same enrollment e1 -> 1 succeeds (201), 1 conflicts (409)
    const [cr1, cr2] = await Promise.all([
      request(app.getHttpServer())
        .post('/api/v1/payout-requests')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ enrollmentId: e1 }),
      request(app.getHttpServer())
        .post('/api/v1/payout-requests')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ enrollmentId: e1 }),
    ]);
    const crStatuses = [cr1.status, cr2.status].sort();
    expect(crStatuses).toEqual([201, 409]);

    const req1Id = (
      (cr1.status === 201 ? cr1.body : cr2.body) as ApiEnvelope<{ requestId: string }>
    ).data.requestId;

    // Create 2nd request on e2
    const req2Id = (
      (
        await request(app.getHttpServer())
          .post('/api/v1/payout-requests')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ enrollmentId: e2 })
          .expect(201)
      ).body as ApiEnvelope<{ requestId: string }>
    ).data.requestId;

    await Promise.all([
      request(app.getHttpServer())
        .post(`/api/v1/payout-requests/${req1Id}/approve`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ duesOverrideApproved: true, duesOverrideReason: 'Concurrent test' })
        .expect(201),
      request(app.getHttpServer())
        .post(`/api/v1/payout-requests/${req2Id}/approve`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ duesOverrideApproved: true, duesOverrideReason: 'Concurrent test' })
        .expect(201),
    ]);

    // 2. Concurrent reservations exceeding cash -> ONLY ONE succeeds, availableFunds >= 0!
    const [rr1, rr2] = await Promise.all([
      request(app.getHttpServer())
        .post(`/api/v1/payout-requests/${req1Id}/reserve`)
        .set('Authorization', `Bearer ${adminToken}`)
        .set('Idempotency-Key', nextIdempKey('concRes1'))
        .send({ expectedApplicableAmountPaise: 5000000 }),
      request(app.getHttpServer())
        .post(`/api/v1/payout-requests/${req2Id}/reserve`)
        .set('Authorization', `Bearer ${adminToken}`)
        .set('Idempotency-Key', nextIdempKey('concRes2'))
        .send({ expectedApplicableAmountPaise: 5000000 }),
    ]);
    const rrStatuses = [rr1.status, rr2.status].sort();
    expect(rrStatuses).toEqual([201, 422]);

    const balAfterConcRes = await getGroupBalance(groupId);
    expect(balAfterConcRes.reservedFundsPaise).toBe(5000000);
    expect(balAfterConcRes.availableFundsPaise).toBe(500000);

    const winnerReqId = rr1.status === 201 ? req1Id : req2Id;

    // 3. Transaction rollback test: fail inside receiptsService.issueForPayoutInSession during disburse
    jest
      .spyOn(receiptsService, 'issueForPayoutInSession')
      .mockRejectedValueOnce(new Error('Injected payout receipt failure'));

    await request(app.getHttpServer())
      .post(`/api/v1/payout-requests/${winnerReqId}/disburse`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('rollbackG'))
      .send({
        disbursementDate: '2026-12-09',
        paymentMethod: PaymentMethod.BANK_TRANSFER,
        confirmedApplicableAmountPaise: 5000000,
      })
      .expect(500);

    expect(await payoutModel.countDocuments({ groupId: new Types.ObjectId(groupId) })).toBe(0);
    expect(
      await reservationModel.countDocuments({
        groupId: new Types.ObjectId(groupId),
        status: FundReservationStatus.ACTIVE,
      }),
    ).toBe(1);

    // 4. Duplicate concurrent disburse with SAME Idempotency-Key -> 1 payout, 1 ledger, 1 receipt
    const sameKey = nextIdempKey('idempDisbG');
    const [d1, d2] = await Promise.all([
      request(app.getHttpServer())
        .post(`/api/v1/payout-requests/${winnerReqId}/disburse`)
        .set('Authorization', `Bearer ${adminToken}`)
        .set('Idempotency-Key', sameKey)
        .send({
          disbursementDate: '2026-12-09',
          paymentMethod: PaymentMethod.BANK_TRANSFER,
          confirmedApplicableAmountPaise: 5000000,
        }),
      request(app.getHttpServer())
        .post(`/api/v1/payout-requests/${winnerReqId}/disburse`)
        .set('Authorization', `Bearer ${adminToken}`)
        .set('Idempotency-Key', sameKey)
        .send({
          disbursementDate: '2026-12-09',
          paymentMethod: PaymentMethod.BANK_TRANSFER,
          confirmedApplicableAmountPaise: 5000000,
        }),
    ]);
    expect(d1.status).toBe(201);
    expect([201, 409]).toContain(d2.status);
    expect(await payoutModel.countDocuments({ groupId: new Types.ObjectId(groupId) })).toBe(1);
    expect(
      await receiptModel.countDocuments({
        groupId: new Types.ObjectId(groupId),
        receiptType: ReceiptType.PAYOUT_RECEIPT,
      }),
    ).toBe(1);
  });

  it('Scenario H: Maturity Settlement — final month ₹57,200 entitlement, review dues, no post-maturity inflation', async () => {
    clock.setOverrideDateIso('2026-12-09');
    const mPaid = await createMember('Already Paid Early');
    const mClean = await createMember('Clean Unpaid Maturity');
    const mDues = await createMember('Dues Unpaid Maturity');
    const groupId = await createAndActivateFixedGroup('Scenario H Maturity', '2026-12');

    const ePaid = await createEnrollment(mPaid.id, groupId, 1);
    const eClean = await createEnrollment(mClean.id, groupId, 1);
    const eDues = await createEnrollment(mDues.id, groupId, 1);
    await activateGroup(groupId);

    // Month 1: Fund 25 pool enrollments + ePaid Month 1 so ePaid receives Month 1 payout with zero prepaid future obligations
    const { funderId: fHId, enrollmentIds: fHEnrollments } = await fundGroupMonth1ViaFunder(
      groupId,
      25,
      '2026-12-09',
      'Funder H',
    );
    await payEnrollmentObligations(mPaid.id, groupId, ePaid, '2026-12-09', 1);

    // Disburse Month 1 payout to ePaid
    const prEarly = (
      (
        await request(app.getHttpServer())
          .post('/api/v1/payout-requests')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ enrollmentId: new Types.ObjectId(ePaid) })
          .expect(201)
      ).body as ApiEnvelope<{ requestId: string }>
    ).data.requestId;
    await request(app.getHttpServer())
      .post(`/api/v1/payout-requests/${prEarly}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({})
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/payout-requests/${prEarly}/disburse`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('disbH_early'))
      .send({
        disbursementDate: '2026-12-09',
        paymentMethod: PaymentMethod.BANK_TRANSFER,
        confirmedApplicableAmountPaise: 5000000,
      })
      .expect(201);

    // Advance clock months BEYOND maturity (June 2029 — Month 31 chronologically, MUST cap at Month 25 = ₹57,200!)
    clock.setOverrideDateIso('2029-06-10');
    await generateObligations(groupId, 25);
    // Pay eClean all 25 months + 3 funder enrollments remaining 24 months (~₹2L total cash); leave eDues unpaid (₹52,500 due)
    await payEnrollmentObligations(mClean.id, groupId, eClean, '2029-06-10');
    await payEnrollmentObligations(fHId, groupId, fHEnrollments[0]!, '2029-06-10');
    await payEnrollmentObligations(fHId, groupId, fHEnrollments[1]!, '2029-06-10');
    await payEnrollmentObligations(fHId, groupId, fHEnrollments[2]!, '2029-06-10');

    const genRes = await request(app.getHttpServer())
      .post('/api/v1/maturity-settlements/generate')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('matGenH'))
      .send({ groupId })
      .expect(201);
    const genData = (genRes.body as ApiEnvelope<{ generatedCount: number }>).data;
    // Paid enrollment excluded; 25 funder + eClean + eDues = 27 unpaid enrollments generated!
    expect(genData.generatedCount).toBe(27);

    // Verify ePaid was NOT generated
    expect(
      await settlementModel.findOne({ enrollmentId: new Types.ObjectId(ePaid) }).exec(),
    ).toBeNull();

    const sClean = await settlementModel
      .findOne({ enrollmentId: new Types.ObjectId(eClean) })
      .exec();
    const sDues = await settlementModel.findOne({ enrollmentId: new Types.ObjectId(eDues) }).exec();
    expect(sClean?.applicablePayoutGroupMonth).toBe(25);
    expect(sClean?.grossEntitlementPaise).toBe(5720000); // ₹57,200 NOT inflated!
    expect(sClean?.reviewStatus).toBe(MaturityReviewStatus.PENDING);
    expect(sClean?.disbursementStatus).toBe(MaturityDisbursementStatus.NOT_DISBURSED);

    expect(sDues?.grossEntitlementPaise).toBe(5720000);
    expect(sDues?.outstandingDuesAtReviewPaise).toBe(5250000);
    expect(sDues?.reviewStatus).toBe(MaturityReviewStatus.REVIEW_REQUIRED);
    expect(sDues?.disbursementStatus).toBe(MaturityDisbursementStatus.NOT_DISBURSED);

    // Attempt disburse sDues before admin review MUST fail
    await request(app.getHttpServer())
      .post(`/api/v1/maturity-settlements/${sDues!._id.toString()}/disburse`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('matDisbH_block'))
      .send({
        disbursementDate: '2029-06-10',
        paymentMethod: PaymentMethod.BANK_TRANSFER,
        confirmedApplicableAmountPaise: 5720000,
      })
      .expect(400);

    // Admin reviews & approves sDues without automatic deduction
    await request(app.getHttpServer())
      .post(`/api/v1/maturity-settlements/${sDues!._id.toString()}/review`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        decision: MaturityReviewStatus.APPROVED,
        reviewReason: 'Approved full maturity disbursement after separate dues repayment plan',
      })
      .expect(201);

    // Disburse both sClean and sDues (₹57,200 each)
    for (const sId of [sClean!._id.toString(), sDues!._id.toString()]) {
      await request(app.getHttpServer())
        .post(`/api/v1/maturity-settlements/${sId}/reserve`)
        .set('Authorization', `Bearer ${adminToken}`)
        .set('Idempotency-Key', nextIdempKey('matResH'))
        .send({ expectedApplicableAmountPaise: 5720000 })
        .expect(201);

      const dRes = await request(app.getHttpServer())
        .post(`/api/v1/maturity-settlements/${sId}/disburse`)
        .set('Authorization', `Bearer ${adminToken}`)
        .set('Idempotency-Key', nextIdempKey('matDisbH'))
        .send({
          disbursementDate: '2029-06-10',
          paymentMethod: PaymentMethod.BANK_TRANSFER,
          confirmedApplicableAmountPaise: 5720000,
        })
        .expect(201);
      const payoutResult = (
        dRes.body as ApiEnvelope<{
          payout: { payoutType: PayoutType; payoutAmountPaise: number };
          receipt: { receiptType: ReceiptType };
        }>
      ).data;
      expect(payoutResult.payout.payoutType).toBe(PayoutType.MATURITY);
      expect(payoutResult.payout.payoutAmountPaise).toBe(5720000);
      expect(payoutResult.receipt.receiptType).toBe(ReceiptType.MATURITY_PAYOUT_RECEIPT);
    }

    // Re-running generate creates 0 duplicates
    const genAgain = await request(app.getHttpServer())
      .post('/api/v1/maturity-settlements/generate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ groupId })
      .expect(201);
    expect((genAgain.body as ApiEnvelope<{ generatedCount: number }>).data.generatedCount).toBe(0);
  });

  it('Scenario I: Pending Month 20 Request With ₹55,700 Reservation Transferred Cleanly at Maturity to ₹57,200', async () => {
    clock.setOverrideDateIso('2028-07-05'); // Group started 2026-12 -> Jul 2028 = Month 20! (50,000 + 19*300 = ₹55,700)
    const m1 = await createMember('Month 20 Member');
    const f1Mem = await createMember('Funder I');
    const groupId = await createAndActivateFixedGroup('Scenario I Transfer Chit', '2026-12');

    const e1 = await createEnrollment(m1.id, groupId, 1);
    const pool = await createEnrollment(f1Mem.id, groupId, 1);
    const pool2 = await createEnrollment(f1Mem.id, groupId, 1);
    await activateGroup(groupId);
    await generateObligations(groupId, 25);

    // Fund e1 completely + pool + pool2 partially so total cash = ₹1,05,000
    await payEnrollmentObligations(m1.id, groupId, e1, '2028-07-05');
    await payEnrollmentObligations(f1Mem.id, groupId, pool, '2028-07-05');
    await payEnrollmentObligations(f1Mem.id, groupId, pool2, '2028-07-05');

    // Create & reserve Month 20 request (₹55,700)
    const reqId = (
      (
        await request(app.getHttpServer())
          .post('/api/v1/payout-requests')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ enrollmentId: new Types.ObjectId(e1) })
          .expect(201)
      ).body as ApiEnvelope<{ requestId: string }>
    ).data.requestId;

    await request(app.getHttpServer())
      .post(`/api/v1/payout-requests/${reqId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({})
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/payout-requests/${reqId}/reserve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('resI20'))
      .send({ expectedApplicableAmountPaise: 5570000 })
      .expect(201);

    const balBeforeMat = await getGroupBalance(groupId);
    expect(balBeforeMat.reservedFundsPaise).toBe(5570000);

    // Advance past Month 25 maturity (Jan 2029) and generate maturity settlements!
    clock.setOverrideDateIso('2029-01-10');
    const matRes = await request(app.getHttpServer())
      .post('/api/v1/maturity-settlements/generate')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('matGenI'))
      .send({ groupId: new Types.ObjectId(groupId) })
      .expect(201);
    const matData = (
      matRes.body as ApiEnvelope<{
        transferredRequestsCount: number;
        reconciledReservationsCount: number;
      }>
    ).data;
    expect(matData.transferredRequestsCount).toBe(1);
    expect(matData.reconciledReservationsCount).toBe(1);

    // Original request is TRANSFERRED_TO_MATURITY and regular disburse is BLOCKED
    const oldReq = await payoutRequestModel.findById(reqId).exec();
    expect(oldReq?.status).toBe(PayoutRequestStatus.TRANSFERRED_TO_MATURITY);
    expect(oldReq?.maturitySettlementId).not.toBeNull();

    await request(app.getHttpServer())
      .post(`/api/v1/payout-requests/${reqId}/disburse`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('blockOldI'))
      .send({
        disbursementDate: '2029-01-10',
        paymentMethod: PaymentMethod.BANK_TRANSFER,
        confirmedApplicableAmountPaise: 5720000,
      })
      .expect(400);

    // Reserved funds remain ₹55,700 (no double deduction!)
    const balAfterTransfer = await getGroupBalance(groupId);
    expect(balAfterTransfer.reservedFundsPaise).toBe(5570000);

    // Calling reserve on the maturity settlement increments reservation ₹55,700 -> ₹57,200 cleanly!
    const settlementId = oldReq!.maturitySettlementId!.toString();
    await request(app.getHttpServer())
      .post(`/api/v1/maturity-settlements/${settlementId}/reserve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('matResI'))
      .send({ expectedApplicableAmountPaise: 5720000 })
      .expect(201);

    const balIncremented = await getGroupBalance(groupId);
    expect(balIncremented.reservedFundsPaise).toBe(5720000);

    // Disburse full final-month maturity payout ₹57,200
    const finalDisb = await request(app.getHttpServer())
      .post(`/api/v1/maturity-settlements/${settlementId}/disburse`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', nextIdempKey('matDisbI'))
      .send({
        disbursementDate: '2029-01-10',
        paymentMethod: PaymentMethod.BANK_TRANSFER,
        confirmedApplicableAmountPaise: 5720000,
      })
      .expect(201);
    expect(
      (finalDisb.body as ApiEnvelope<{ payout: { payoutAmountPaise: number } }>).data.payout
        .payoutAmountPaise,
    ).toBe(5720000);
  });

  it('Scenario J: Role-Based Authorization & Member Data Isolation', async () => {
    clock.setOverrideDateIso('2026-12-09');
    const m1 = await createMember('Member One Auth', true);
    const m2 = await createMember('Member Two Auth', true);
    const groupId = await createAndActivateFixedGroup('Scenario J Auth Chit', '2026-12');

    const e1 = await createEnrollment(m1.id, groupId, 1);
    const e2 = await createEnrollment(m2.id, groupId, 1);
    await activateGroup(groupId);

    const m1Token = await loginAsMember(m1.phoneRaw);
    const m2Token = await loginAsMember(m2.phoneRaw);

    // M1 creates own request
    const r1Res = await request(app.getHttpServer())
      .post('/api/v1/payout-requests')
      .set('Authorization', `Bearer ${m1Token}`)
      .send({ enrollmentId: new Types.ObjectId(e1) })
      .expect(201);
    const r1 = (
      r1Res.body as ApiEnvelope<{
        requestId: string;
        actualGroupCashPaise: number | null;
      }>
    ).data;
    // Sensitive group cash redacted from MEMBER view!
    expect(r1.actualGroupCashPaise).toBeNull();

    // M2 creates own request
    const r2Id = (
      (
        await request(app.getHttpServer())
          .post('/api/v1/payout-requests')
          .set('Authorization', `Bearer ${m2Token}`)
          .send({ enrollmentId: e2 })
          .expect(201)
      ).body as ApiEnvelope<{ requestId: string }>
    ).data.requestId;

    // M1 cannot create request for M2's enrollment
    await request(app.getHttpServer())
      .post('/api/v1/payout-requests')
      .set('Authorization', `Bearer ${m1Token}`)
      .send({ enrollmentId: e2 })
      .expect(403);

    // M1 cannot view M2's request
    await request(app.getHttpServer())
      .get(`/api/v1/payout-requests/${r2Id}`)
      .set('Authorization', `Bearer ${m1Token}`)
      .expect(403);

    // M1 sees only M1's own requests in /me
    const myReqs = (
      (
        await request(app.getHttpServer())
          .get('/api/v1/payout-requests/me')
          .set('Authorization', `Bearer ${m1Token}`)
          .expect(200)
      ).body as ApiEnvelope<Array<{ requestId: string }>>
    ).data;
    expect(myReqs.map((x) => x.requestId)).toEqual([r1.requestId]);

    // M1 gets 403 on all Admin-only endpoints
    await request(app.getHttpServer())
      .get('/api/v1/payout-requests')
      .set('Authorization', `Bearer ${m1Token}`)
      .expect(403);

    await request(app.getHttpServer())
      .patch(`/api/v1/payout-requests/${r1.requestId}/priority`)
      .set('Authorization', `Bearer ${m1Token}`)
      .send({ priorityRank: 1, priorityReason: 'Self priority attempt' })
      .expect(403);

    await request(app.getHttpServer())
      .post(`/api/v1/payout-requests/${r1.requestId}/approve`)
      .set('Authorization', `Bearer ${m1Token}`)
      .send({})
      .expect(403);

    await request(app.getHttpServer())
      .post(`/api/v1/payout-requests/${r1.requestId}/reserve`)
      .set('Authorization', `Bearer ${m1Token}`)
      .set('Idempotency-Key', nextIdempKey('memRes'))
      .send({})
      .expect(403);

    await request(app.getHttpServer())
      .post(`/api/v1/payout-requests/${r1.requestId}/disburse`)
      .set('Authorization', `Bearer ${m1Token}`)
      .set('Idempotency-Key', nextIdempKey('memDisb'))
      .send({
        disbursementDate: '2026-12-09',
        paymentMethod: PaymentMethod.CASH,
        confirmedApplicableAmountPaise: 5000000,
      })
      .expect(403);

    await request(app.getHttpServer())
      .post('/api/v1/maturity-settlements/generate')
      .set('Authorization', `Bearer ${m1Token}`)
      .send({ groupId: new Types.ObjectId(groupId) })
      .expect(403);

    await request(app.getHttpServer())
      .get(`/api/v1/groups/${groupId}/fund-reservations`)
      .set('Authorization', `Bearer ${m1Token}`)
      .expect(403);

    // M1 CAN cancel own PENDING request
    const cancelRes = await request(app.getHttpServer())
      .post(`/api/v1/payout-requests/${r1.requestId}/cancel`)
      .set('Authorization', `Bearer ${m1Token}`)
      .send({ reason: 'No longer needed this month' })
      .expect(201);
    expect((cancelRes.body as ApiEnvelope<{ status: PayoutRequestStatus }>).data.status).toBe(
      PayoutRequestStatus.CANCELLED,
    );
    expect(EnrollmentStatus.ACTIVE).toBe('ACTIVE');
  });
});
