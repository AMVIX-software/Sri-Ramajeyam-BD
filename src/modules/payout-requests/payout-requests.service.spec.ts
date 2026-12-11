import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { Types } from 'mongoose';
import { Counter } from '@/common/schemas/counter.schema';
import { BusinessClockService } from '@/common/services/business-clock.service';
import { AuditService } from '@/modules/audit/audit.service';
import {
  EnrollmentPayoutStatus,
  EnrollmentStatus,
} from '@/modules/enrollments/enums/enrollment-status.enum';
import { Enrollment } from '@/modules/enrollments/schemas/enrollment.schema';
import { FundReservationsService } from '@/modules/fund-reservations/fund-reservations.service';
import { FundReservation } from '@/modules/fund-reservations/schemas/fund-reservation.schema';
import { GroupStatus } from '@/modules/groups/enums/group-status.enum';
import { GroupType } from '@/modules/groups/enums/group-type.enum';
import { Group } from '@/modules/groups/schemas/group.schema';
import { LedgerService } from '@/modules/ledger/ledger.service';
import { MemberStatus } from '@/modules/members/enums/member-status.enum';
import { Member } from '@/modules/members/schemas/member.schema';
import { ObligationsService } from '@/modules/obligations/obligations.service';
import { PaymentIdempotency } from '@/modules/payments/schemas/payment-idempotency.schema';
import { PayoutRequestStatus } from '@/modules/payout-requests/enums/payout-request-status.enum';
import { PayoutRequestsService } from '@/modules/payout-requests/payout-requests.service';
import { PayoutRequest } from '@/modules/payout-requests/schemas/payout-request.schema';
import { PayoutsService } from '@/modules/payouts/payouts.service';
import { UserRole } from '@/modules/users/enums/user-role.enum';

describe('PayoutRequestsService (Cross-Month, Priority & Pending Dues Override)', () => {
  let service: PayoutRequestsService;
  let clock: BusinessClockService;
  const adminId = new Types.ObjectId().toString();
  const groupId = new Types.ObjectId();
  const memberId = new Types.ObjectId();
  const enrollmentId = new Types.ObjectId();

  const mockSession = {
    withTransaction: jest.fn(async (cb: () => Promise<unknown>) => cb()),
    endSession: jest.fn().mockResolvedValue(undefined),
  };
  const mockConnection = { startSession: jest.fn().mockResolvedValue(mockSession) };
  const mockRequestModel = {
    findOne: jest.fn(),
    findById: jest.fn(),
    find: jest.fn(),
    countDocuments: jest.fn(),
    create: jest.fn(),
  };
  const mockEnrollmentModel = { findById: jest.fn() };
  const mockMemberModel = { findById: jest.fn(), findOne: jest.fn() };
  const mockGroupModel = { findById: jest.fn() };
  const mockReservationModel = { findById: jest.fn() };
  const mockIdempotencyModel = { findOne: jest.fn(), create: jest.fn() };
  const mockCounterModel = { findOneAndUpdate: jest.fn() };
  const mockLedgerService = { getGroupFundBalance: jest.fn() };
  const mockReservationsService = {
    reserveFundsInSession: jest.fn(),
    adjustReservationInSession: jest.fn(),
    releaseReservationInSession: jest.fn(),
  };
  const mockObligationsService = { getEnrollmentOutstandingSummary: jest.fn() };
  const mockPayoutsService = { executeDisbursementInSession: jest.fn() };
  const mockAuditService = { record: jest.fn().mockResolvedValue(undefined) };

  beforeEach(async () => {
    jest.clearAllMocks();
    clock = new BusinessClockService();
    clock.setOverrideDateIso('2026-12-09'); // Month 1 for 2026-12 start

    const moduleRef = await Test.createTestingModule({
      providers: [
        PayoutRequestsService,
        { provide: getConnectionToken(), useValue: mockConnection },
        { provide: getModelToken(PayoutRequest.name), useValue: mockRequestModel },
        { provide: getModelToken(Enrollment.name), useValue: mockEnrollmentModel },
        { provide: getModelToken(Member.name), useValue: mockMemberModel },
        { provide: getModelToken(Group.name), useValue: mockGroupModel },
        { provide: getModelToken(FundReservation.name), useValue: mockReservationModel },
        { provide: getModelToken(PaymentIdempotency.name), useValue: mockIdempotencyModel },
        { provide: getModelToken(Counter.name), useValue: mockCounterModel },
        { provide: LedgerService, useValue: mockLedgerService },
        { provide: FundReservationsService, useValue: mockReservationsService },
        { provide: ObligationsService, useValue: mockObligationsService },
        { provide: PayoutsService, useValue: mockPayoutsService },
        { provide: AuditService, useValue: mockAuditService },
        { provide: BusinessClockService, useValue: clock },
      ],
    }).compile();

    service = moduleRef.get(PayoutRequestsService);
  });

  const groupDoc = {
    _id: groupId,
    groupCode: 'GRP-0001',
    name: 'Chit Group A',
    type: GroupType.FIXED_CHIT,
    status: GroupStatus.ACTIVE,
    initialPayoutPaise: 5000000,
    baseContributionPaise: 210000,
    monthlyInterestPaise: 30000,
    durationMonths: 25,
    startMonth: '2026-12',
    dueDay: 5,
    calculationVersion: 1,
  };

  it('requires explicit duesOverrideApproved & reason when pending dues exist during approval', async () => {
    const reqId = new Types.ObjectId();
    const reqDoc = {
      _id: reqId,
      requestCode: 'PRQ-0001',
      enrollmentId,
      memberId,
      groupId,
      requestedGroupMonth: 1,
      quotedPayoutAmountPaise: 5000000,
      requestedAt: new Date('2026-12-09T10:00:00Z'),
      status: PayoutRequestStatus.PENDING,
      save: jest.fn().mockImplementation(function (this: unknown) {
        return Promise.resolve(this);
      }),
    };

    mockRequestModel.findById.mockReturnValue({ exec: jest.fn().mockResolvedValue(reqDoc) });
    mockGroupModel.findById.mockReturnValue({ exec: jest.fn().mockResolvedValue(groupDoc) });
    mockEnrollmentModel.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        _id: enrollmentId,
        enrollmentCode: 'ENR-0001',
        enrollmentNumber: 1,
        status: EnrollmentStatus.ACTIVE,
        payoutStatus: EnrollmentPayoutStatus.NOT_RECEIVED,
        confirmedPayoutMonth: null,
      }),
    });
    mockObligationsService.getEnrollmentOutstandingSummary.mockResolvedValue({
      totalOutstandingPaise: 210000, // ₹2,100 unpaid!
    });

    await expect(
      service.approve(reqId.toString(), { duesOverrideApproved: false }, adminId),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.approve(reqId.toString(), { duesOverrideApproved: true }, adminId),
    ).rejects.toThrow(BadRequestException);

    // With override + insufficient funds -> preserves approval & marks AWAITING_FUNDS
    mockLedgerService.getGroupFundBalance.mockResolvedValueOnce({
      actualCashBalancePaise: 1000000,
      reservedFundsPaise: 0,
      availableFundsPaise: 1000000,
    });
    mockMemberModel.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        _id: memberId,
        memberCode: 'MEM-0001',
        name: 'Kumar',
        phoneNumber: '+919876543210',
        status: MemberStatus.ACTIVE,
      }),
    });
    mockLedgerService.getGroupFundBalance.mockResolvedValueOnce({
      actualCashBalancePaise: 1000000,
      reservedFundsPaise: 0,
      availableFundsPaise: 1000000,
    });

    const approved = await service.approve(
      reqId.toString(),
      { duesOverrideApproved: true, duesOverrideReason: 'Admin approved despite ₹2,100 due' },
      adminId,
    );
    expect(approved.status).toBe(PayoutRequestStatus.AWAITING_FUNDS);
    expect(approved.duesOverrideApproved).toBe(true);
    expect(approved.outstandingDuesAtApprovalPaise).toBe(210000);
  });

  it('recalculates cross-month applicable amount cleanly while keeping original quote immutable', async () => {
    // Created in Month 1 (₹50,000), now clock moves to Month 4 (2027-03-09 -> ₹50,900)
    clock.setOverrideDateIso('2027-03-09');
    const reqId = new Types.ObjectId();
    const reqDoc = {
      _id: reqId,
      requestCode: 'PRQ-0001',
      enrollmentId,
      memberId,
      groupId,
      requestedGroupMonth: 1,
      quotedPayoutAmountPaise: 5000000,
      approvedGroupMonth: 1,
      approvedPayoutAmountPaise: 5000000,
      confirmedApplicableAmountPaise: 5000000,
      requestedAt: new Date('2026-12-09T10:00:00Z'),
      status: PayoutRequestStatus.AWAITING_FUNDS,
      duesOverrideApproved: false,
      duesOverrideReason: null,
      fundReservationId: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    mockRequestModel.findById.mockReturnValue({ exec: jest.fn().mockResolvedValue(reqDoc) });
    mockMemberModel.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        _id: memberId,
        memberCode: 'MEM-0001',
        name: 'Kumar',
        phoneNumber: '+919876543210',
      }),
    });
    mockGroupModel.findById.mockReturnValue({ exec: jest.fn().mockResolvedValue(groupDoc) });
    mockEnrollmentModel.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        _id: enrollmentId,
        enrollmentCode: 'ENR-0001',
        enrollmentNumber: 1,
        payoutStatus: EnrollmentPayoutStatus.NOT_RECEIVED,
        confirmedPayoutMonth: null,
      }),
    });
    mockObligationsService.getEnrollmentOutstandingSummary.mockResolvedValue({
      totalOutstandingPaise: 0,
    });
    mockLedgerService.getGroupFundBalance.mockResolvedValue({
      actualCashBalancePaise: 5050000, // ₹50,500 available -> ₹400 short of ₹50,900!
      reservedFundsPaise: 0,
      availableFundsPaise: 5050000,
    });

    const view = await service.findById(reqId.toString(), {
      userId: adminId,
      role: UserRole.ADMIN,
    });
    expect(view.originalQuotedAmountPaise).toBe(5000000);
    expect(view.currentApplicableGroupMonth).toBe(4);
    expect(view.currentApplicablePayoutPaise).toBe(5090000);
    expect(view.payoutAmountDifferencePaise).toBe(90000);
    expect(view.requiresUpdatedAmountConfirmation).toBe(true);
    expect(view.fundingShortfallPaise).toBe(40000); // ₹400 exact shortfall

    // MEMBER viewer sees request details but NOT group fund balances (restricted!)
    mockMemberModel.findOne.mockReturnValueOnce({
      exec: jest.fn().mockResolvedValue({ _id: memberId }),
    });
    const memberView = await service.findById(reqId.toString(), {
      userId: new Types.ObjectId().toString(),
      role: UserRole.MEMBER,
    });
    expect(memberView.actualGroupCashPaise).toBeNull();
    expect(memberView.availableFundsPaise).toBeNull();
    expect(memberView.fundingShortfallPaise).toBeNull();
  });

  it('rejects member cancellation after request is APPROVED/RESERVED and prevents cross-member access', async () => {
    const reqId = new Types.ObjectId();
    const ownerMemberId = new Types.ObjectId();
    const otherMemberId = new Types.ObjectId();

    mockRequestModel.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        _id: reqId,
        memberId: { equals: (id: Types.ObjectId) => id.equals(ownerMemberId) },
        status: PayoutRequestStatus.APPROVED,
      }),
    });

    // Cross-member access denied
    mockMemberModel.findOne.mockReturnValueOnce({
      exec: jest.fn().mockResolvedValue({ _id: otherMemberId }),
    });
    await expect(
      service.cancel(
        reqId.toString(),
        { reason: 'Trying another member cancel' },
        { userId: new Types.ObjectId().toString(), role: UserRole.MEMBER },
      ),
    ).rejects.toThrow(ForbiddenException);

    // Owner member cannot cancel after APPROVED
    mockMemberModel.findOne.mockReturnValueOnce({
      exec: jest.fn().mockResolvedValue({ _id: ownerMemberId }),
    });
    await expect(
      service.cancel(
        reqId.toString(),
        { reason: 'Cancel after approval' },
        { userId: new Types.ObjectId().toString(), role: UserRole.MEMBER },
      ),
    ).rejects.toThrow(ForbiddenException);

    // Duplicate active request rejected
    mockEnrollmentModel.findById.mockReturnValueOnce({
      exec: jest.fn().mockResolvedValue({
        _id: enrollmentId,
        enrollmentCode: 'ENR-0001',
        memberId: ownerMemberId,
        groupId,
        status: EnrollmentStatus.ACTIVE,
        payoutStatus: EnrollmentPayoutStatus.NOT_RECEIVED,
        confirmedPayoutMonth: null,
      }),
    });
    mockMemberModel.findById.mockReturnValueOnce({
      exec: jest.fn().mockResolvedValue({ _id: ownerMemberId, status: MemberStatus.ACTIVE }),
    });
    mockGroupModel.findById.mockReturnValueOnce({ exec: jest.fn().mockResolvedValue(groupDoc) });
    mockRequestModel.findOne.mockReturnValueOnce({
      exec: jest.fn().mockResolvedValue({ requestCode: 'PRQ-0001' }),
    });
    await expect(
      service.create(
        { enrollmentId: enrollmentId.toString() },
        { userId: adminId, role: UserRole.ADMIN },
      ),
    ).rejects.toThrow(ConflictException);
  });
});
