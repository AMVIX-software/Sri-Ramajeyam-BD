import { ForbiddenException } from '@nestjs/common';
import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { Types } from 'mongoose';
import { Counter } from '@/common/schemas/counter.schema';
import { AuditService } from '@/modules/audit/audit.service';
import { EnrollmentStatus } from '@/modules/enrollments/enums/enrollment-status.enum';
import { Enrollment } from '@/modules/enrollments/schemas/enrollment.schema';
import { GroupStatus } from '@/modules/groups/enums/group-status.enum';
import { GroupType } from '@/modules/groups/enums/group-type.enum';
import { Group } from '@/modules/groups/schemas/group.schema';
import { FixedChitConfig } from '@/modules/groups/utils/chit-calculator.util';
import { Member } from '@/modules/members/schemas/member.schema';
import { ObligationPaymentStatus } from '@/modules/obligations/enums/obligation-payment-status.enum';
import { ObligationsService } from '@/modules/obligations/obligations.service';
import { MonthlyObligation } from '@/modules/obligations/schemas/monthly-obligation.schema';
import {
  computeObligationAmounts,
  deriveObligationPaymentStatus,
  isObligationOverdue,
} from '@/modules/obligations/utils/obligation.util';
import { UserRole } from '@/modules/users/enums/user-role.enum';

describe('ObligationsService & Obligation Calculations', () => {
  let service: ObligationsService;
  const actorId = new Types.ObjectId().toString();

  const mockSession = {
    withTransaction: jest.fn(async (cb: () => Promise<unknown>) => cb()),
    endSession: jest.fn().mockResolvedValue(undefined),
  };
  const mockConnection = { startSession: jest.fn().mockResolvedValue(mockSession) };
  const mockObligationModel = {
    find: jest.fn(),
    findById: jest.fn(),
    countDocuments: jest.fn(),
    create: jest.fn(),
  };
  const mockGroupModel = { findById: jest.fn(), find: jest.fn() };
  const mockEnrollmentModel = { find: jest.fn() };
  const mockMemberModel = { findOne: jest.fn() };
  const mockCounterModel = { findOneAndUpdate: jest.fn() };
  const mockAuditService = { record: jest.fn().mockResolvedValue(undefined) };

  const chitConfig: FixedChitConfig = {
    initialPayoutPaise: 5000000,
    baseContributionPaise: 210000,
    monthlyInterestPaise: 30000,
    durationMonths: 25,
    startMonth: '2026-12',
    dueDay: 5,
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        ObligationsService,
        { provide: getConnectionToken(), useValue: mockConnection },
        { provide: getModelToken(MonthlyObligation.name), useValue: mockObligationModel },
        { provide: getModelToken(Group.name), useValue: mockGroupModel },
        { provide: getModelToken(Enrollment.name), useValue: mockEnrollmentModel },
        { provide: getModelToken(Member.name), useValue: mockMemberModel },
        { provide: getModelToken(Counter.name), useValue: mockCounterModel },
        { provide: AuditService, useValue: mockAuditService },
      ],
    }).compile();

    service = moduleRef.get(ObligationsService);
  });

  it('computes base and post-payout installment amounts accurately', () => {
    // 1. Base installment
    expect(computeObligationAmounts(chitConfig, 1, null)).toEqual({
      baseContributionPaise: 210000,
      additionalContributionPaise: 0,
      totalDuePaise: 210000,
    });
    // 2. Post-payout installment (payout in Month 8 -> Month 8 still ₹2,100, Month 9 becomes ₹2,400)
    expect(computeObligationAmounts(chitConfig, 8, 8).totalDuePaise).toBe(210000);
    expect(computeObligationAmounts(chitConfig, 9, 8)).toEqual({
      baseContributionPaise: 210000,
      additionalContributionPaise: 30000,
      totalDuePaise: 240000,
    });
  });

  it('derives UNPAID, PARTIALLY_PAID, PAID and Asia/Kolkata overdue status accurately', () => {
    // 9. Payment status transitions
    expect(deriveObligationPaymentStatus(210000, 0)).toBe(ObligationPaymentStatus.UNPAID);
    expect(deriveObligationPaymentStatus(210000, 100000)).toBe(
      ObligationPaymentStatus.PARTIALLY_PAID,
    );
    expect(deriveObligationPaymentStatus(210000, 210000)).toBe(ObligationPaymentStatus.PAID);

    // 10. Overdue evaluation: due today is NOT overdue; past due with balance IS overdue; PAID is never overdue
    expect(isObligationOverdue('2026-12-09', 210000, 0, '2026-12-09')).toBe(false);
    expect(isObligationOverdue('2026-12-05', 210000, 100000, '2026-12-09')).toBe(true);
    expect(isObligationOverdue('2026-12-05', 210000, 210000, '2026-12-09')).toBe(false);
  });

  it('generates previous month obligations for Month 5 late enrollment and skips duplicates idempotently', async () => {
    const groupDoc = {
      _id: new Types.ObjectId(),
      type: GroupType.FIXED_CHIT,
      status: GroupStatus.ACTIVE,
      initialPayoutPaise: 5000000,
      baseContributionPaise: 210000,
      monthlyInterestPaise: 30000,
      durationMonths: 25,
      startMonth: '2026-12',
      dueDay: 5,
    };
    const enrollmentDoc = {
      _id: new Types.ObjectId(),
      enrollmentCode: 'ENR-0001',
      memberId: new Types.ObjectId(),
      groupId: groupDoc._id,
      joiningMonthNumber: 5,
      confirmedPayoutMonth: null,
      status: EnrollmentStatus.ACTIVE,
    };

    // Months 1 & 2 already exist; Months 3, 4, 5 missing
    mockObligationModel.find.mockReturnValue({
      exec: jest.fn().mockResolvedValue([{ monthNumber: 1 }, { monthNumber: 2 }]),
    });
    let seq = 1;
    mockCounterModel.findOneAndUpdate.mockImplementation(() => ({
      exec: jest.fn().mockResolvedValue({ _id: 'OBLIGATION', seq: seq++ }),
    }));
    mockObligationModel.create.mockImplementation((docs: Array<Record<string, unknown>>) =>
      Promise.resolve([{ _id: new Types.ObjectId(), ...docs[0] }]),
    );

    const summary = await service.generateForEnrollmentInSession(
      groupDoc as never,
      enrollmentDoc as never,
      5,
      actorId,
      mockSession as never,
    );

    // 3, 4, 5. Late enrollment catch-up & duplicate prevention
    expect(summary.skippedExistingCount).toBe(2);
    expect(summary.createdCount).toBe(3);
    expect(mockAuditService.record).toHaveBeenCalledTimes(1);
  });

  it('enforces member ownership on findById (403 for cross-member access)', async () => {
    // 28. Member ownership validation
    const ownerMemberId = new Types.ObjectId();
    const otherMemberId = new Types.ObjectId();
    const oblId = new Types.ObjectId();

    mockObligationModel.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        _id: oblId,
        memberId: { equals: (id: Types.ObjectId) => id.equals(ownerMemberId) },
      }),
    });
    mockMemberModel.findOne.mockReturnValue({
      exec: jest.fn().mockResolvedValue({ _id: otherMemberId }),
    });

    await expect(
      service.findById(oblId.toString(), {
        userId: new Types.ObjectId().toString(),
        name: 'Other',
        phoneNumber: '+919999999999',
        role: UserRole.MEMBER,
        sessionId: 'sess-1',
      }),
    ).rejects.toThrow(ForbiddenException);
  });
});
