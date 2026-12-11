import { BadRequestException } from '@nestjs/common';
import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { Types } from 'mongoose';
import { Counter } from '@/common/schemas/counter.schema';
import { Enrollment } from '@/modules/enrollments/schemas/enrollment.schema';
import { GroupStatus } from '@/modules/groups/enums/group-status.enum';
import { GroupType } from '@/modules/groups/enums/group-type.enum';
import { FundReservationsService } from '@/modules/fund-reservations/fund-reservations.service';
import { GroupsService } from '@/modules/groups/groups.service';
import { Group } from '@/modules/groups/schemas/group.schema';
import { LedgerService } from '@/modules/ledger/ledger.service';
import { Member } from '@/modules/members/schemas/member.schema';

describe('GroupsService', () => {
  let service: GroupsService;
  const actorId = new Types.ObjectId().toString();

  const mockSession = {
    withTransaction: jest.fn(async (cb: () => Promise<unknown>) => cb()),
    endSession: jest.fn().mockResolvedValue(undefined),
  };
  const mockConnection = {
    startSession: jest.fn().mockResolvedValue(mockSession),
  };

  const mockGroupModel = {
    create: jest.fn(),
    findById: jest.fn(),
    find: jest.fn(),
    countDocuments: jest.fn(),
    exists: jest.fn(),
  };

  const mockEnrollmentModel = {
    find: jest.fn(),
    distinct: jest.fn(),
    exists: jest.fn(),
    countDocuments: jest.fn(),
  };

  const mockMemberModel = {
    find: jest.fn(),
    findOne: jest.fn(),
  };

  const mockCounterModel = {
    findOneAndUpdate: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const moduleRef = await Test.createTestingModule({
      providers: [
        GroupsService,
        { provide: getConnectionToken(), useValue: mockConnection },
        { provide: getModelToken(Group.name), useValue: mockGroupModel },
        { provide: getModelToken(Enrollment.name), useValue: mockEnrollmentModel },
        { provide: getModelToken(Member.name), useValue: mockMemberModel },
        { provide: getModelToken(Counter.name), useValue: mockCounterModel },
        { provide: LedgerService, useValue: { getGroupFundBalance: jest.fn() } },
        {
          provide: FundReservationsService,
          useValue: { findByGroup: jest.fn().mockResolvedValue([]) },
        },
        {
          provide: FundReservationsService,
          useValue: { findByGroup: jest.fn().mockResolvedValue([]) },
        },
      ],
    }).compile();

    service = moduleRef.get(GroupsService);
  });

  it('creates configurable duration groups without maxSlots capacity caps', async () => {
    mockCounterModel.findOneAndUpdate.mockReturnValue({
      exec: jest.fn().mockResolvedValue({ _id: 'GROUP', seq: 1 }),
    });
    mockEnrollmentModel.find.mockReturnValue({ exec: jest.fn().mockResolvedValue([]) });

    const createdDoc = {
      _id: new Types.ObjectId(),
      groupCode: 'GRP-0001',
      name: '25-Month Chit',
      description: null,
      type: GroupType.FIXED_CHIT,
      initialPayoutPaise: 5000000,
      baseContributionPaise: 210000,
      monthlyInterestPaise: 30000,
      durationMonths: 25,
      startMonth: '2026-12',
      dueDay: 5,
      currency: 'INR',
      status: GroupStatus.DRAFT,
      calculationVersion: 1,
      activatedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    mockGroupModel.create.mockResolvedValue([createdDoc]);

    const result = await service.create(
      {
        name: '25-Month Chit',
        type: GroupType.FIXED_CHIT,
        initialPayoutPaise: 5000000,
        baseContributionPaise: 210000,
        monthlyInterestPaise: 30000,
        durationMonths: 25,
        startMonth: '2026-12',
        dueDay: 5,
      },
      actorId,
    );

    expect(result.durationMonths).toBe(25);
    expect(result.totalEnrollments).toBe(0);
    expect(result.finalMonthPayoutPaise).toBe(5720000);
    expect(result.payoutSchedule).toHaveLength(25);
  });

  it('blocks financial and duration edits once group is ACTIVE', async () => {
    const groupId = new Types.ObjectId();
    mockGroupModel.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        _id: groupId,
        type: GroupType.FIXED_CHIT,
        status: GroupStatus.ACTIVE,
        durationMonths: 25,
      }),
    });

    await expect(
      service.update(groupId.toString(), { monthlyInterestPaise: 35000 }, actorId),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects empty group activation provisionally and activates DRAFT group with 1+ enrollments', async () => {
    const groupId = new Types.ObjectId();
    const memberA = new Types.ObjectId();
    const draftGroup = {
      _id: groupId,
      groupCode: 'GRP-0001',
      name: 'Open Chit Group',
      description: null,
      type: GroupType.FIXED_CHIT,
      initialPayoutPaise: 5000000,
      baseContributionPaise: 210000,
      monthlyInterestPaise: 30000,
      durationMonths: 25,
      startMonth: '2026-12',
      dueDay: 5,
      currency: 'INR',
      status: GroupStatus.DRAFT,
      calculationVersion: 1,
      activatedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      save: jest.fn().mockImplementation(function (this: { status: GroupStatus }) {
        return Promise.resolve(this);
      }),
    };

    mockGroupModel.findById.mockReturnValue({ exec: jest.fn().mockResolvedValue(draftGroup) });
    mockEnrollmentModel.countDocuments.mockReturnValueOnce({
      session: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue(0) }),
    });
    await expect(service.activate(groupId.toString(), actorId)).rejects.toThrow(
      BadRequestException,
    );

    mockEnrollmentModel.countDocuments.mockReturnValueOnce({
      session: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue(2) }),
    });
    mockEnrollmentModel.find.mockReturnValue({
      exec: jest.fn().mockResolvedValue([{ memberId: memberA }, { memberId: memberA }]),
    });

    const activated = await service.activate(groupId.toString(), actorId);
    expect(activated.status).toBe(GroupStatus.ACTIVE);
    expect(activated.totalEnrollments).toBe(2);
    expect(activated.distinctMemberCount).toBe(1);
  });
});
