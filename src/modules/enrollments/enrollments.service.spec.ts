import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { Types } from 'mongoose';
import { Counter } from '@/common/schemas/counter.schema';
import { EnrollmentsService } from '@/modules/enrollments/enrollments.service';
import { EnrollmentStatus } from '@/modules/enrollments/enums/enrollment-status.enum';
import { Enrollment } from '@/modules/enrollments/schemas/enrollment.schema';
import { GroupStatus } from '@/modules/groups/enums/group-status.enum';
import { GroupType } from '@/modules/groups/enums/group-type.enum';
import { Group } from '@/modules/groups/schemas/group.schema';
import { calculateMonthlyContribution } from '@/modules/groups/utils/chit-calculator.util';
import { MemberStatus } from '@/modules/members/enums/member-status.enum';
import { Member } from '@/modules/members/schemas/member.schema';
import { ObligationsService } from '@/modules/obligations/obligations.service';
import { UserRole } from '@/modules/users/enums/user-role.enum';

describe('EnrollmentsService', () => {
  let service: EnrollmentsService;
  const actorId = new Types.ObjectId().toString();

  const mockSession = {
    withTransaction: jest.fn(async (cb: () => Promise<unknown>) => cb()),
    endSession: jest.fn().mockResolvedValue(undefined),
  };
  const mockConnection = {
    startSession: jest.fn().mockResolvedValue(mockSession),
  };

  const mockEnrollmentModel = {
    create: jest.fn(),
    findOne: jest.fn(),
    findById: jest.fn(),
    find: jest.fn(),
    countDocuments: jest.fn(),
  };

  const mockMemberModel = {
    findById: jest.fn(),
    findOne: jest.fn(),
    find: jest.fn(),
  };

  const mockGroupModel = {
    findById: jest.fn(),
    find: jest.fn(),
  };

  const mockCounterModel = {
    findOneAndUpdate: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const moduleRef = await Test.createTestingModule({
      providers: [
        EnrollmentsService,
        { provide: getConnectionToken(), useValue: mockConnection },
        { provide: getModelToken(Enrollment.name), useValue: mockEnrollmentModel },
        { provide: getModelToken(Member.name), useValue: mockMemberModel },
        { provide: getModelToken(Group.name), useValue: mockGroupModel },
        { provide: getModelToken(Counter.name), useValue: mockCounterModel },
        {
          provide: ObligationsService,
          useValue: {
            generateForEnrollmentInSession: jest.fn().mockResolvedValue({
              createdCount: 0,
              skippedExistingCount: 0,
              createdObligationIds: [],
            }),
          },
        },
      ],
    }).compile();

    service = moduleRef.get(EnrollmentsService);
  });

  const makeMemberDoc = (
    id = new Types.ObjectId(),
  ): {
    _id: Types.ObjectId;
    memberCode: string;
    name: string;
    phoneNumber: string;
    status: MemberStatus;
  } => ({
    _id: id,
    memberCode: 'MEM-0001',
    name: 'Kumar',
    phoneNumber: '+919876543210',
    status: MemberStatus.ACTIVE,
  });

  const makeGroupDoc = (
    status = GroupStatus.ACTIVE,
    id = new Types.ObjectId(),
  ): {
    _id: Types.ObjectId;
    groupCode: string;
    name: string;
    type: GroupType;
    status: GroupStatus;
    durationMonths: number;
    startMonth: string;
    dueDay: number;
    initialPayoutPaise: number;
    baseContributionPaise: number;
    monthlyInterestPaise: number;
  } => ({
    _id: id,
    groupCode: 'GRP-0001',
    name: 'Chit Group A',
    type: GroupType.FIXED_CHIT,
    status,
    durationMonths: 25,
    startMonth: '2026-12',
    dueDay: 5,
    initialPayoutPaise: 5000000,
    baseContributionPaise: 210000,
    monthlyInterestPaise: 30000,
  });

  it('allows enrollment #26 in a 25-month ACTIVE group with Month 5 late-enrollment preview (₹10,500)', async () => {
    const member = makeMemberDoc();
    const group = makeGroupDoc(GroupStatus.ACTIVE);

    mockMemberModel.findById.mockReturnValue({ exec: jest.fn().mockResolvedValue(member) });
    mockGroupModel.findById.mockReturnValue({ exec: jest.fn().mockResolvedValue(group) });
    mockCounterModel.findOneAndUpdate
      .mockReturnValueOnce({ exec: jest.fn().mockResolvedValue({ _id: 'ENROLLMENT', seq: 26 }) })
      .mockReturnValueOnce({
        exec: jest
          .fn()
          .mockResolvedValue({ _id: `GROUP_ENROLLMENT_${group._id.toString()}`, seq: 26 }),
      });

    mockEnrollmentModel.create.mockResolvedValue([
      {
        _id: new Types.ObjectId(),
        enrollmentCode: 'ENR-0026',
        enrollmentNumber: 26,
        memberId: member._id,
        groupId: group._id,
        enrolledAt: new Date(),
        joiningMonthNumber: 5,
        status: EnrollmentStatus.ACTIVE,
        confirmedPayoutMonth: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ]);

    const result = await service.create(
      { memberId: member._id.toString(), groupId: group._id.toString(), joiningMonthNumber: 5 },
      actorId,
    );

    expect(result.enrollmentNumber).toBe(26);
    expect(result.joiningMonthNumber).toBe(5);
    expect(result.confirmedPayoutMonth).toBeNull();
    expect(result.lateEnrollmentPreview?.previousMonthDuesPaise).toBe(840000);
    expect(result.lateEnrollmentPreview?.currentMonthDuePaise).toBe(210000);
    expect(result.lateEnrollmentPreview?.totalJoiningMonthPayablePaise).toBe(1050000);
  });

  it('rejects enrollment after group term ends (joiningMonthNumber > durationMonths)', async () => {
    const member = makeMemberDoc();
    const group = makeGroupDoc(GroupStatus.ACTIVE);

    mockMemberModel.findById.mockReturnValue({ exec: jest.fn().mockResolvedValue(member) });
    mockGroupModel.findById.mockReturnValue({ exec: jest.fn().mockResolvedValue(group) });

    await expect(
      service.create(
        { memberId: member._id.toString(), groupId: group._id.toString(), joiningMonthNumber: 26 },
        actorId,
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('calculates independent per-enrollment contributions across multiple chits for one member', () => {
    const config = {
      initialPayoutPaise: 5000000,
      baseContributionPaise: 210000,
      monthlyInterestPaise: 30000,
      durationMonths: 25,
      startMonth: '2026-12',
      dueDay: 5,
    };

    const chit1 = calculateMonthlyContribution(config, 6, 5); // ₹2,400
    const chit2 = calculateMonthlyContribution(config, 6, null); // ₹2,100
    const chit3 = calculateMonthlyContribution(config, 6, null); // ₹2,100

    expect(chit1).toBe(240000);
    expect(chit2).toBe(210000);
    expect(chit3).toBe(210000);
    expect(chit1 + chit2 + chit3).toBe(660000); // ₹6,600
  });

  it('previews late joining for 3 chits in Month 5 as ₹31,500', async () => {
    const group = makeGroupDoc(GroupStatus.ACTIVE);
    mockGroupModel.findById.mockReturnValue({ exec: jest.fn().mockResolvedValue(group) });

    const preview = await service.previewLateJoining({
      groupId: group._id.toString(),
      joiningMonthNumber: 5,
      chitCount: 3,
    });

    expect(preview.previousMonthDuesPaise).toBe(840000);
    expect(preview.currentMonthDuePaise).toBe(210000);
    expect(preview.totalJoiningMonthPayablePaise).toBe(1050000);
    expect(preview.totalPayableAllChitsPaise).toBe(3150000);
  });

  it('enforces member ownership checks on findById', async () => {
    const ownerMemberId = new Types.ObjectId();
    const otherMemberId = new Types.ObjectId();
    const otherUserId = new Types.ObjectId().toString();
    const enrollmentId = new Types.ObjectId();

    mockEnrollmentModel.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        _id: enrollmentId,
        memberId: { equals: (id: Types.ObjectId) => id.equals(ownerMemberId) },
        groupId: new Types.ObjectId(),
      }),
    });
    mockMemberModel.findOne.mockReturnValue({
      exec: jest.fn().mockResolvedValue({ _id: otherMemberId }),
    });

    await expect(
      service.findById(enrollmentId.toString(), {
        userId: otherUserId,
        name: 'Other',
        phoneNumber: '+919999999999',
        role: UserRole.MEMBER,
        sessionId: 'sess-1',
      }),
    ).rejects.toThrow(ForbiddenException);
  });
});
