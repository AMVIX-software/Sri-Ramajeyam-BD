import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { Types } from 'mongoose';
import { BusinessClockService } from '@/common/services/business-clock.service';
import {
  EnrollmentPayoutStatus,
  EnrollmentStatus,
} from '@/modules/enrollments/enums/enrollment-status.enum';
import { Enrollment } from '@/modules/enrollments/schemas/enrollment.schema';
import { FundChitBenefitApproval } from '@/modules/fund-chit/benefit-approvals/schemas/fund-chit-benefit-approval.schema';
import { FundChitCycle } from '@/modules/fund-chit/calendar/schemas/fund-chit-cycle.schema';
import { FundChitPaymentAllocation } from '@/modules/fund-chit/collections/schemas/fund-chit-payment-allocation.schema';
import { FundChitPayment } from '@/modules/fund-chit/collections/schemas/fund-chit-payment.schema';
import { FundChitEnrollment } from '@/modules/fund-chit/enrollments/schemas/fund-chit-enrollment.schema';
import { FundAgreement } from '@/modules/fund-chit/fund-agreements/schemas/fund-agreement.schema';
import { FundDisbursement } from '@/modules/fund-chit/fund-distributions/schemas/fund-disbursement.schema';
import { FundInterestDue } from '@/modules/fund-chit/fund-interest/schemas/fund-interest-due.schema';
import { FundInterestPayment } from '@/modules/fund-chit/fund-interest/schemas/fund-interest-payment.schema';
import { FundChitGroup } from '@/modules/fund-chit/groups/schemas/fund-chit-group.schema';
import { FundChitObligation } from '@/modules/fund-chit/obligations/schemas/fund-chit-obligation.schema';
import { FundChitPenaltyPayment } from '@/modules/fund-chit/penalties/schemas/fund-chit-penalty-payment.schema';
import { FundChitPenalty } from '@/modules/fund-chit/penalties/schemas/fund-chit-penalty.schema';
import { FundPrincipalRepayment } from '@/modules/fund-chit/principal-repayments/schemas/fund-principal-repayment.schema';
import { FundChitMaturityCalculation } from '@/modules/fund-chit/savings-interest/schemas/fund-chit-maturity-calculation.schema';
import { FundChitSettlementPayment } from '@/modules/fund-chit/settlements/schemas/fund-chit-settlement-payment.schema';
import { FundChitSettlement } from '@/modules/fund-chit/settlements/schemas/fund-chit-settlement.schema';
import { FundChitTerm } from '@/modules/fund-chit/terms/schemas/fund-chit-term.schema';
import { GroupStatus } from '@/modules/groups/enums/group-status.enum';
import { GroupType } from '@/modules/groups/enums/group-type.enum';
import { Group } from '@/modules/groups/schemas/group.schema';
import { MaturitySettlement } from '@/modules/maturity-settlements/schemas/maturity-settlement.schema';
import { ObligationPaymentStatus } from '@/modules/obligations/enums/obligation-payment-status.enum';
import { MonthlyObligation } from '@/modules/obligations/schemas/monthly-obligation.schema';
import { Payment } from '@/modules/payments/schemas/payment.schema';
import { PayoutRequestStatus } from '@/modules/payout-requests/enums/payout-request-status.enum';
import { PayoutRequest } from '@/modules/payout-requests/schemas/payout-request.schema';
import { Payout } from '@/modules/payouts/schemas/payout.schema';
import { Receipt } from '@/modules/receipts/schemas/receipt.schema';
import { ReportingFoundationService } from '@/modules/reports/services/reporting-foundation.service';
import { MemberDashboardService } from '@/modules/dashboard/services/member-dashboard.service';
import { UserRole } from '@/modules/users/enums/user-role.enum';

function mockQueryChain<T>(value: T): {
  sort: jest.Mock;
  limit: jest.Mock;
  lean: jest.Mock;
  exec: jest.Mock<Promise<T>>;
} {
  const chain = {
    sort: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    lean: jest.fn().mockReturnThis(),
    exec: jest.fn().mockResolvedValue(value),
  };
  return chain;
}

describe('MemberDashboardService — Multi-Enrollment Grouping & Independent Calculations', () => {
  let service: MemberDashboardService;
  let clock: BusinessClockService;

  const memberId = new Types.ObjectId();
  const userId = new Types.ObjectId().toString();
  const groupId = new Types.ObjectId();
  const enr1Id = new Types.ObjectId();
  const enr2Id = new Types.ObjectId();

  const mockEnrollmentModel = { find: jest.fn() };
  const mockGroupModel = { find: jest.fn() };
  const mockObligationModel = { find: jest.fn() };
  const mockPayoutRequestModel = { find: jest.fn() };
  const mockPayoutModel = { find: jest.fn() };
  const mockMaturityModel = { find: jest.fn() };

  const emptyModel = (): { find: jest.Mock; aggregate: jest.Mock } => ({
    find: jest.fn().mockReturnValue(mockQueryChain([])),
    aggregate: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue([]) }),
  });

  beforeEach(async () => {
    jest.clearAllMocks();
    clock = new BusinessClockService();
    clock.setOverrideDateIso('2026-08-10'); // Month 8 for 2026-01 start

    const foundationMock = {
      clock,
      resolveMemberForActor: jest.fn().mockResolvedValue({ _id: memberId, memberCode: 'MEM-0001' }),
      resolveWindow: jest.fn().mockReturnValue({ asOfDate: '2026-08-10', fromDate: null }),
      envelope: jest.fn((payload: unknown) => payload),
    };

    const moduleRef = await Test.createTestingModule({
      providers: [
        MemberDashboardService,
        { provide: ReportingFoundationService, useValue: foundationMock },
        { provide: getModelToken(Group.name), useValue: mockGroupModel },
        { provide: getModelToken(Enrollment.name), useValue: mockEnrollmentModel },
        { provide: getModelToken(MonthlyObligation.name), useValue: mockObligationModel },
        { provide: getModelToken(Payment.name), useValue: emptyModel() },
        { provide: getModelToken(PayoutRequest.name), useValue: mockPayoutRequestModel },
        { provide: getModelToken(Payout.name), useValue: mockPayoutModel },
        { provide: getModelToken(MaturitySettlement.name), useValue: mockMaturityModel },
        { provide: getModelToken(Receipt.name), useValue: emptyModel() },
        { provide: getModelToken(FundChitGroup.name), useValue: emptyModel() },
        { provide: getModelToken(FundChitTerm.name), useValue: emptyModel() },
        { provide: getModelToken(FundChitCycle.name), useValue: emptyModel() },
        { provide: getModelToken(FundChitEnrollment.name), useValue: emptyModel() },
        { provide: getModelToken(FundChitObligation.name), useValue: emptyModel() },
        { provide: getModelToken(FundChitPayment.name), useValue: emptyModel() },
        { provide: getModelToken(FundChitPaymentAllocation.name), useValue: emptyModel() },
        { provide: getModelToken(FundChitPenalty.name), useValue: emptyModel() },
        { provide: getModelToken(FundChitPenaltyPayment.name), useValue: emptyModel() },
        { provide: getModelToken(FundAgreement.name), useValue: emptyModel() },
        { provide: getModelToken(FundDisbursement.name), useValue: emptyModel() },
        { provide: getModelToken(FundInterestDue.name), useValue: emptyModel() },
        { provide: getModelToken(FundInterestPayment.name), useValue: emptyModel() },
        { provide: getModelToken(FundPrincipalRepayment.name), useValue: emptyModel() },
        { provide: getModelToken(FundChitMaturityCalculation.name), useValue: emptyModel() },
        { provide: getModelToken(FundChitBenefitApproval.name), useValue: emptyModel() },
        { provide: getModelToken(FundChitSettlement.name), useValue: emptyModel() },
        { provide: getModelToken(FundChitSettlementPayment.name), useValue: emptyModel() },
      ],
    }).compile();

    service = moduleRef.get(MemberDashboardService);
  });

  const actor = {
    userId,
    name: 'Mangal',
    phoneNumber: '+919888800001',
    role: UserRole.MEMBER,
    sessionId: 'sess-1',
  };

  const groupDoc = {
    _id: groupId,
    groupCode: 'GRP-0001',
    name: '₹2,100 Regular Chit',
    status: GroupStatus.ACTIVE,
    type: GroupType.FIXED_CHIT,
    startMonth: '2026-01',
    durationMonths: 25,
    dueDay: 5,
    initialPayoutPaise: 5000000,
    baseContributionPaise: 210000,
    monthlyInterestPaise: 30000,
  };

  it('aggregates 2 enrollments in 1 group into a single group card with exact ₹4,200 base and independent payout request state', async () => {
    mockEnrollmentModel.find.mockReturnValue(
      mockQueryChain([
        {
          _id: enr1Id,
          enrollmentCode: 'ENR-0001',
          enrollmentNumber: 1,
          joiningMonthNumber: 1,
          groupId,
          status: EnrollmentStatus.ACTIVE,
          payoutStatus: EnrollmentPayoutStatus.NOT_RECEIVED,
          confirmedPayoutMonth: null,
        },
        {
          _id: enr2Id,
          enrollmentCode: 'ENR-0002',
          enrollmentNumber: 2,
          joiningMonthNumber: 1,
          groupId,
          status: EnrollmentStatus.ACTIVE,
          payoutStatus: EnrollmentPayoutStatus.NOT_RECEIVED,
          confirmedPayoutMonth: null,
        },
      ]),
    );
    mockGroupModel.find.mockReturnValue(mockQueryChain([groupDoc]));
    mockObligationModel.find.mockReturnValue(
      mockQueryChain([
        {
          enrollmentId: enr1Id,
          monthNumber: 8,
          obligationMonth: '2026-08',
          dueDate: '2026-08-05',
          baseContributionPaise: 210000,
          additionalContributionPaise: 0,
          totalDuePaise: 210000,
          paidAmountPaise: 100000, // partial payment ₹1,000 posted
          paymentStatus: ObligationPaymentStatus.PARTIALLY_PAID,
        },
        {
          enrollmentId: enr2Id,
          monthNumber: 8,
          obligationMonth: '2026-08',
          dueDate: '2026-08-05',
          baseContributionPaise: 210000,
          additionalContributionPaise: 0,
          totalDuePaise: 210000,
          paidAmountPaise: 0,
          paymentStatus: ObligationPaymentStatus.UNPAID,
        },
      ]),
    );
    // Older cancelled request + active PENDING request on ENR-0001; nothing on ENR-0002
    mockPayoutRequestModel.find.mockReturnValue(
      mockQueryChain([
        {
          _id: new Types.ObjectId(),
          enrollmentId: enr1Id,
          requestCode: 'PRQ-0002',
          status: PayoutRequestStatus.PENDING,
          requestedGroupMonth: 8,
          quotedPayoutAmountPaise: 5210000,
          requestedAt: new Date('2026-08-10T10:00:00Z'),
        },
        {
          _id: new Types.ObjectId(),
          enrollmentId: enr1Id,
          requestCode: 'PRQ-0001',
          status: PayoutRequestStatus.CANCELLED,
          requestedGroupMonth: 7,
          quotedPayoutAmountPaise: 5180000,
          requestedAt: new Date('2026-07-10T10:00:00Z'),
        },
      ]),
    );
    mockPayoutModel.find.mockReturnValue(mockQueryChain([]));
    mockMaturityModel.find.mockReturnValue(mockQueryChain([]));

    const res = await service.getEnrollments(actor, {});
    const summary = res.summary as {
      totalEnrollments: number;
      distinctGroupCount: number;
      groups: Array<{
        groupId: string;
        totalEnrollments: number;
        activeEnrollments: number;
        monthlyBaseContributionPaise: number;
        currentMonthContributionPaise: number;
        currentMonthDuePaise: number;
        currentMonthPaidPaise: number;
        currentMonthOutstandingPaise: number;
        payoutSummary: {
          receivedCount: number;
          notReceivedCount: number;
          activeRequestCount: number;
        };
      }>;
    };

    expect(res.data).toHaveLength(2);
    expect(summary.distinctGroupCount).toBe(1);
    expect(summary.groups).toHaveLength(1);
    const grp = summary.groups[0]!;
    expect(grp.totalEnrollments).toBe(2);
    expect(grp.monthlyBaseContributionPaise).toBe(420000);
    expect(grp.currentMonthContributionPaise).toBe(420000);
    expect(grp.currentMonthDuePaise).toBe(420000);
    expect(grp.currentMonthPaidPaise).toBe(100000);
    expect(grp.currentMonthOutstandingPaise).toBe(320000);
    expect(grp.payoutSummary).toEqual({
      receivedCount: 0,
      notReceivedCount: 2,
      activeRequestCount: 1,
    });

    const rows = res.data as Array<{
      enrollmentCode: string;
      canRequestPayout: boolean;
      activePayoutRequest: { requestCode: string } | null;
    }>;
    const r1 = rows.find((r) => r.enrollmentCode === 'ENR-0001')!;
    const r2 = rows.find((r) => r.enrollmentCode === 'ENR-0002')!;
    expect(r1.activePayoutRequest?.requestCode).toBe('PRQ-0002');
    expect(r1.canRequestPayout).toBe(false);
    expect(r2.activePayoutRequest).toBeNull();
    expect(r2.canRequestPayout).toBe(true);
  });

  it('keeps Month 8 contribution at ₹4,200 when Chit #1 is disbursed in Month 8, and raises Month 9 to ₹4,500 (₹2,400 + ₹2,100)', async () => {
    const setupMocksForDisbursedChit1 = (): void => {
      mockEnrollmentModel.find.mockReturnValue(
        mockQueryChain([
          {
            _id: enr1Id,
            enrollmentCode: 'ENR-0001',
            enrollmentNumber: 1,
            joiningMonthNumber: 1,
            groupId,
            status: EnrollmentStatus.ACTIVE,
            payoutStatus: EnrollmentPayoutStatus.RECEIVED,
            confirmedPayoutMonth: 8,
            confirmedPayoutDate: '2026-08-10',
            confirmedPayoutAmountPaise: 5210000,
          },
          {
            _id: enr2Id,
            enrollmentCode: 'ENR-0002',
            enrollmentNumber: 2,
            joiningMonthNumber: 1,
            groupId,
            status: EnrollmentStatus.ACTIVE,
            payoutStatus: EnrollmentPayoutStatus.NOT_RECEIVED,
            confirmedPayoutMonth: null,
          },
        ]),
      );
      mockGroupModel.find.mockReturnValue(mockQueryChain([groupDoc]));
      mockObligationModel.find.mockReturnValue(mockQueryChain([]));
      mockPayoutRequestModel.find.mockReturnValue(mockQueryChain([]));
      mockPayoutModel.find.mockReturnValue(
        mockQueryChain([
          {
            _id: new Types.ObjectId(),
            enrollmentId: enr1Id,
            payoutCode: 'PO-0001',
            payoutAmountPaise: 5210000,
            applicablePayoutGroupMonth: 8,
            disbursementDate: '2026-08-10',
            receiptId: new Types.ObjectId(),
          },
        ]),
      );
      mockMaturityModel.find.mockReturnValue(mockQueryChain([]));
    };

    // Month 8: payout month still ₹2,100 + ₹2,100 = ₹4,200
    clock.setOverrideDateIso('2026-08-15');
    setupMocksForDisbursedChit1();
    const m8 = await service.getEnrollments(actor, {});
    const m8Group = (m8.summary as { groups: Array<{ currentMonthContributionPaise: number }> })
      .groups[0]!;
    expect(m8Group.currentMonthContributionPaise).toBe(420000);

    // Month 9: Chit #1 becomes ₹2,400, Chit #2 remains ₹2,100 => ₹4,500
    clock.setOverrideDateIso('2026-09-05');
    setupMocksForDisbursedChit1();
    const m9 = await service.getEnrollments(actor, {});
    const m9Group = (
      m9.summary as {
        groups: Array<{
          monthlyBaseContributionPaise: number;
          currentMonthContributionPaise: number;
          payoutSummary: { receivedCount: number; notReceivedCount: number };
        }>;
      }
    ).groups[0]!;
    expect(m9Group.monthlyBaseContributionPaise).toBe(420000);
    expect(m9Group.currentMonthContributionPaise).toBe(450000);
    expect(m9Group.payoutSummary.receivedCount).toBe(1);
    expect(m9Group.payoutSummary.notReceivedCount).toBe(1);
  });
});
