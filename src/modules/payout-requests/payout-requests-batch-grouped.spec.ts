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

describe('PayoutRequestsService (Member-Grouped Enrollments & Atomic Batch Requests)', () => {
  let service: PayoutRequestsService;
  let clock: BusinessClockService;

  const adminId = new Types.ObjectId().toString();
  const groupId = new Types.ObjectId();
  const otherGroupId = new Types.ObjectId();
  const memberAId = new Types.ObjectId();
  const memberBId = new Types.ObjectId();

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
  const mockEnrollmentModel = {
    findById: jest.fn(),
    find: jest.fn(),
    aggregate: jest.fn(),
  };
  const mockMemberModel = { findById: jest.fn(), findOne: jest.fn(), find: jest.fn() };
  const mockGroupModel = { findById: jest.fn(), find: jest.fn() };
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

  const groupDoc = {
    _id: groupId,
    groupCode: 'SRJ-CHIT-DEC-2026',
    name: 'Regular Chit Dec 2026',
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

  const memberADoc = {
    _id: memberAId,
    memberCode: 'MEM-0001',
    name: 'Suthan Ji',
    phoneNumber: '9876543210',
    status: MemberStatus.ACTIVE,
  };

  const memberBDoc = {
    _id: memberBId,
    memberCode: 'MEM-0002',
    name: 'Suthan Ji', // Same name, DIFFERENT memberId!
    phoneNumber: '9876543211',
    status: MemberStatus.ACTIVE,
  };

  const execVal = <T>(val: T) => ({ exec: jest.fn().mockResolvedValue(val) });
  const sortExecVal = <T>(val: T) => ({
    sort: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue(val) }),
  });

  beforeEach(async () => {
    jest.clearAllMocks();
    clock = new BusinessClockService();
    clock.setOverrideDateIso('2026-12-15');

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
    mockObligationsService.getEnrollmentOutstandingSummary.mockResolvedValue({
      totalOutstandingPaise: 0,
    });
    mockLedgerService.getGroupFundBalance.mockResolvedValue({
      actualCashBalancePaise: 50000000,
      reservedFundsPaise: 0,
      availableFundsPaise: 50000000,
    });
  });

  it('groups 9 enrollments for one member under one summary row and keeps identical-name members separate by memberId', async () => {
    const nineEnrollments = Array.from({ length: 9 }, (_, i) => ({
      _id: new Types.ObjectId(),
      enrollmentCode: `ENR-A-${String(i + 1).padStart(2, '0')}`,
      enrollmentNumber: i + 1,
      memberId: memberAId,
      groupId,
      status: EnrollmentStatus.ACTIVE,
      payoutStatus: i === 0 ? EnrollmentPayoutStatus.RECEIVED : EnrollmentPayoutStatus.NOT_RECEIVED,
      confirmedPayoutMonth: i === 0 ? 1 : null,
      confirmedPayoutAmountPaise: i === 0 ? 5000000 : null,
    }));
    const otherEnrollment = {
      _id: new Types.ObjectId(),
      enrollmentCode: 'ENR-B-01',
      enrollmentNumber: 10,
      memberId: memberBId,
      groupId,
      status: EnrollmentStatus.ACTIVE,
      payoutStatus: EnrollmentPayoutStatus.NOT_RECEIVED,
      confirmedPayoutMonth: null,
      confirmedPayoutAmountPaise: null,
    };

    const activeReq = {
      _id: new Types.ObjectId(),
      requestCode: 'PRQ-0001',
      enrollmentId: nineEnrollments[1]!._id,
      status: PayoutRequestStatus.PENDING,
    };

    mockGroupModel.find.mockReturnValue(execVal([groupDoc]));
    mockEnrollmentModel.aggregate.mockReturnValue(
      execVal([
        {
          rows: [
            {
              _id: { memberId: memberAId, groupId },
              enrollmentIds: nineEnrollments.map((e) => e._id),
              totalEnrollments: 9,
              memberDoc: memberADoc,
              groupDoc,
            },
            {
              _id: { memberId: memberBId, groupId },
              enrollmentIds: [otherEnrollment._id],
              totalEnrollments: 1,
              memberDoc: memberBDoc,
              groupDoc,
            },
          ],
          totalCount: [{ count: 2 }],
        },
      ]),
    );
    mockEnrollmentModel.find.mockReturnValue(sortExecVal([...nineEnrollments, otherEnrollment]));
    mockRequestModel.find.mockReturnValue(execVal([activeReq]));

    const result = await service.getMemberGroupedEnrollments(
      { page: 1, limit: 20 },
      { userId: adminId, role: UserRole.ADMIN },
    );

    expect(result.items).toHaveLength(2);
    expect(result.items[0]!.member.id).toBe(memberAId.toString());
    expect(result.items[0]!.totalEnrollments).toBe(9);
    expect(result.items[0]!.disbursedCount).toBe(1);
    expect(result.items[0]!.activeRequestCount).toBe(1);
    expect(result.items[0]!.eligibleCount).toBe(7);
    expect(result.items[0]!.pendingCount).toBe(1);

    expect(result.items[1]!.member.id).toBe(memberBId.toString());
    expect(result.items[1]!.member.memberCode).toBe('MEM-0002');
    expect(result.items[1]!.totalEnrollments).toBe(1);
    expect(result.items[1]!.eligibleCount).toBe(1);
  });

  it('atomically creates separate payout requests and audit records for each explicitly selected eligible enrollment', async () => {
    const enr1 = {
      _id: new Types.ObjectId(),
      enrollmentCode: 'ENR-01',
      enrollmentNumber: 1,
      memberId: memberAId,
      groupId,
      status: EnrollmentStatus.ACTIVE,
      payoutStatus: EnrollmentPayoutStatus.NOT_RECEIVED,
      confirmedPayoutMonth: null,
    };
    const enr2 = {
      _id: new Types.ObjectId(),
      enrollmentCode: 'ENR-02',
      enrollmentNumber: 2,
      memberId: memberAId,
      groupId,
      status: EnrollmentStatus.ACTIVE,
      payoutStatus: EnrollmentPayoutStatus.NOT_RECEIVED,
      confirmedPayoutMonth: null,
    };

    const req1Id = new Types.ObjectId();
    const req2Id = new Types.ObjectId();
    const createdReq1 = {
      _id: req1Id,
      requestCode: 'PRQ-0001',
      enrollmentId: enr1._id,
      memberId: memberAId,
      groupId,
      requestedGroupMonth: 1,
      quotedPayoutAmountPaise: 5000000,
      requestedAt: new Date('2026-12-15T10:00:00Z'),
      status: PayoutRequestStatus.PENDING,
      duesOverrideApproved: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    const createdReq2 = {
      ...createdReq1,
      _id: req2Id,
      requestCode: 'PRQ-0002',
      enrollmentId: enr2._id,
    };

    mockIdempotencyModel.findOne.mockReturnValue(execVal(null));
    mockMemberModel.findById.mockReturnValue(execVal(memberADoc));
    mockGroupModel.findById.mockReturnValue(execVal(groupDoc));
    mockEnrollmentModel.find.mockReturnValue(sortExecVal([enr1, enr2]));
    mockRequestModel.find
      .mockReturnValueOnce(execVal([])) // No existing active requests
      .mockReturnValueOnce(sortExecVal([createdReq1, createdReq2])); // Load batch result
    mockEnrollmentModel.findById
      .mockReturnValueOnce(execVal(enr1))
      .mockReturnValueOnce(execVal(enr2));

    let seq = 0;
    mockCounterModel.findOneAndUpdate.mockImplementation(() => {
      seq += 1;
      return execVal({ seq });
    });

    mockRequestModel.create
      .mockResolvedValueOnce([createdReq1])
      .mockResolvedValueOnce([createdReq2]);
    mockIdempotencyModel.create.mockResolvedValue([{}]);

    const res = await service.createBatch(
      {
        groupId: groupId.toString(),
        memberId: memberAId.toString(),
        enrollmentIds: [enr1._id.toString(), enr2._id.toString()],
        requestNotes: 'Two explicit chits',
      },
      'idem-batch-001',
      { userId: adminId, role: UserRole.ADMIN },
    );

    expect(res.createdCount).toBe(2);
    expect(res.totalQuotedAmountPaise).toBe(10000000);
    expect(mockRequestModel.create).toHaveBeenCalledTimes(2);
    expect(mockAuditService.record).toHaveBeenCalledTimes(2);
    expect(mockIdempotencyModel.create).toHaveBeenCalledTimes(1);
  });

  it('rejects duplicate enrollment IDs in a batch request', async () => {
    const dupId = new Types.ObjectId().toString();
    await expect(
      service.createBatch(
        {
          groupId: groupId.toString(),
          memberId: memberAId.toString(),
          enrollmentIds: [dupId, dupId],
        },
        'idem-dup-001',
        { userId: adminId, role: UserRole.ADMIN },
      ),
    ).rejects.toThrow(BadRequestException);
    expect(mockRequestModel.create).not.toHaveBeenCalled();
  });

  it('rolls back entire batch if any enrollment belongs to another member', async () => {
    const enrOk = {
      _id: new Types.ObjectId(),
      enrollmentCode: 'ENR-01',
      enrollmentNumber: 1,
      memberId: memberAId,
      groupId,
      status: EnrollmentStatus.ACTIVE,
      payoutStatus: EnrollmentPayoutStatus.NOT_RECEIVED,
      confirmedPayoutMonth: null,
    };
    const enrWrongMember = {
      ...enrOk,
      _id: new Types.ObjectId(),
      enrollmentCode: 'ENR-99',
      memberId: memberBId,
    };

    mockIdempotencyModel.findOne.mockReturnValue(execVal(null));
    mockMemberModel.findById.mockReturnValue(execVal(memberADoc));
    mockGroupModel.findById.mockReturnValue(execVal(groupDoc));
    mockEnrollmentModel.find.mockReturnValue(sortExecVal([enrOk, enrWrongMember]));

    await expect(
      service.createBatch(
        {
          groupId: groupId.toString(),
          memberId: memberAId.toString(),
          enrollmentIds: [enrOk._id.toString(), enrWrongMember._id.toString()],
        },
        'idem-unauth-001',
        { userId: adminId, role: UserRole.ADMIN },
      ),
    ).rejects.toThrow(ForbiddenException);
    expect(mockRequestModel.create).not.toHaveBeenCalled();
  });

  it('rolls back entire batch if any enrollment belongs to another group', async () => {
    const enrWrongGroup = {
      _id: new Types.ObjectId(),
      enrollmentCode: 'ENR-OTHER-GRP',
      enrollmentNumber: 1,
      memberId: memberAId,
      groupId: otherGroupId,
      status: EnrollmentStatus.ACTIVE,
      payoutStatus: EnrollmentPayoutStatus.NOT_RECEIVED,
      confirmedPayoutMonth: null,
    };

    mockIdempotencyModel.findOne.mockReturnValue(execVal(null));
    mockMemberModel.findById.mockReturnValue(execVal(memberADoc));
    mockGroupModel.findById.mockReturnValue(execVal(groupDoc));
    mockEnrollmentModel.find.mockReturnValue(sortExecVal([enrWrongGroup]));

    await expect(
      service.createBatch(
        {
          groupId: groupId.toString(),
          memberId: memberAId.toString(),
          enrollmentIds: [enrWrongGroup._id.toString()],
        },
        'idem-wrong-grp',
        { userId: adminId, role: UserRole.ADMIN },
      ),
    ).rejects.toThrow(BadRequestException);
    expect(mockRequestModel.create).not.toHaveBeenCalled();
  });

  it('rolls back entire batch if any enrollment is already disbursed', async () => {
    const enrDisbursed = {
      _id: new Types.ObjectId(),
      enrollmentCode: 'ENR-DISB',
      enrollmentNumber: 1,
      memberId: memberAId,
      groupId,
      status: EnrollmentStatus.ACTIVE,
      payoutStatus: EnrollmentPayoutStatus.RECEIVED,
      confirmedPayoutMonth: 1,
    };

    mockIdempotencyModel.findOne.mockReturnValue(execVal(null));
    mockMemberModel.findById.mockReturnValue(execVal(memberADoc));
    mockGroupModel.findById.mockReturnValue(execVal(groupDoc));
    mockEnrollmentModel.find.mockReturnValue(sortExecVal([enrDisbursed]));

    await expect(
      service.createBatch(
        {
          groupId: groupId.toString(),
          memberId: memberAId.toString(),
          enrollmentIds: [enrDisbursed._id.toString()],
        },
        'idem-disb-001',
        { userId: adminId, role: UserRole.ADMIN },
      ),
    ).rejects.toThrow(ConflictException);
    expect(mockRequestModel.create).not.toHaveBeenCalled();
  });

  it('rejects conflicting payload reusing an existing Idempotency-Key', async () => {
    mockIdempotencyModel.findOne.mockReturnValue(
      execVal({
        operationKey: 'PAYOUT_REQUEST_BATCH:idem-conflict',
        requestHash: 'different-hash',
        responseSnapshot: { requestIds: [] },
      }),
    );

    await expect(
      service.createBatch(
        {
          groupId: groupId.toString(),
          memberId: memberAId.toString(),
          enrollmentIds: [new Types.ObjectId().toString()],
        },
        'idem-conflict',
        { userId: adminId, role: UserRole.ADMIN },
      ),
    ).rejects.toThrow(ConflictException);
  });
});
