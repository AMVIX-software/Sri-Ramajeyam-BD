import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { Types } from 'mongoose';
import { Counter } from '@/common/schemas/counter.schema';
import { Enrollment } from '@/modules/enrollments/schemas/enrollment.schema';
import { Group } from '@/modules/groups/schemas/group.schema';
import { MemberStatus } from '@/modules/members/enums/member-status.enum';
import { MembersService } from '@/modules/members/members.service';
import { Member } from '@/modules/members/schemas/member.schema';
import { UserRole } from '@/modules/users/enums/user-role.enum';
import { UserStatus } from '@/modules/users/enums/user-status.enum';
import { UsersService } from '@/modules/users/users.service';

describe('MembersService', () => {
  let service: MembersService;
  const actorId = new Types.ObjectId().toString();

  const mockSession = {
    withTransaction: jest.fn(async (cb: () => Promise<unknown>) => cb()),
    endSession: jest.fn().mockResolvedValue(undefined),
  };

  const mockConnection = {
    startSession: jest.fn().mockResolvedValue(mockSession),
  };

  const mockMemberModel = {
    findOne: jest.fn(),
    findById: jest.fn(),
    find: jest.fn(),
    countDocuments: jest.fn(),
    exists: jest.fn(),
    create: jest.fn(),
  };

  const mockEnrollmentModel = {
    countDocuments: jest.fn(),
    find: jest.fn(),
    distinct: jest.fn(),
  };

  const mockGroupModel = {
    find: jest.fn(),
  };

  const mockCounterModel = {
    findOneAndUpdate: jest.fn(),
  };

  const mockUsersService = {
    createMember: jest.fn(),
    findByPhoneRaw: jest.fn(),
    findUserByIdRaw: jest.fn(),
    findStatusesByIds: jest.fn(),
    updateStatus: jest.fn(),
    syncLinkedMemberUser: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const moduleRef = await Test.createTestingModule({
      providers: [
        MembersService,
        { provide: getConnectionToken(), useValue: mockConnection },
        { provide: getModelToken(Member.name), useValue: mockMemberModel },
        { provide: getModelToken(Enrollment.name), useValue: mockEnrollmentModel },
        { provide: getModelToken(Group.name), useValue: mockGroupModel },
        { provide: getModelToken(Counter.name), useValue: mockCounterModel },
        { provide: UsersService, useValue: mockUsersService },
      ],
    }).compile();

    service = moduleRef.get(MembersService);
  });

  it('creates a member profile without login when enableLogin is false', async () => {
    mockMemberModel.findOne.mockReturnValue({ exec: jest.fn().mockResolvedValue(null) });
    mockCounterModel.findOneAndUpdate.mockReturnValue({
      exec: jest.fn().mockResolvedValue({ _id: 'MEMBER', seq: 1 }),
    });

    const createdId = new Types.ObjectId();
    mockMemberModel.create.mockResolvedValue([
      {
        _id: createdId,
        memberCode: 'MEM-0001',
        userId: null,
        name: 'Kumar',
        phoneNumber: '+919876543210',
        email: null,
        address: null,
        nomineeName: null,
        nomineeRelationship: null,
        nomineePhoneNumber: null,
        joinedAt: new Date(),
        status: MemberStatus.ACTIVE,
        notes: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ]);

    const result = await service.create(
      { name: 'Kumar', phoneNumber: '9876543210', enableLogin: false },
      actorId,
    );

    expect(result.memberCode).toBe('MEM-0001');
    expect(result.phoneNumber).toBe('+919876543210');
    expect(result.loginEnabled).toBe(false);
    expect(mockUsersService.createMember).not.toHaveBeenCalled();
  });

  it('provisions a linked MEMBER user inside the transaction when enableLogin is true', async () => {
    mockMemberModel.findOne.mockReturnValue({ exec: jest.fn().mockResolvedValue(null) });
    mockUsersService.findByPhoneRaw.mockResolvedValue(null);
    const linkedUserId = new Types.ObjectId().toString();
    mockUsersService.createMember.mockResolvedValue({
      id: linkedUserId,
      name: 'Priya',
      phoneNumber: '+919876500001',
      email: null,
      role: UserRole.MEMBER,
      status: UserStatus.ACTIVE,
      lastLoginAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    mockCounterModel.findOneAndUpdate.mockReturnValue({
      exec: jest.fn().mockResolvedValue({ _id: 'MEMBER', seq: 2 }),
    });

    mockMemberModel.create.mockResolvedValue([
      {
        _id: new Types.ObjectId(),
        memberCode: 'MEM-0002',
        userId: new Types.ObjectId(linkedUserId),
        name: 'Priya',
        phoneNumber: '+919876500001',
        email: null,
        address: null,
        nomineeName: null,
        nomineeRelationship: null,
        nomineePhoneNumber: null,
        joinedAt: new Date(),
        status: MemberStatus.ACTIVE,
        notes: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ]);

    const result = await service.create(
      { name: 'Priya', phoneNumber: '9876500001', enableLogin: true },
      actorId,
    );

    expect(result.userId).toBe(linkedUserId);
    expect(result.loginEnabled).toBe(true);
    expect(mockUsersService.createMember).toHaveBeenCalledTimes(1);
  });

  it('rejects duplicate mobile numbers on member creation', async () => {
    mockMemberModel.findOne.mockReturnValue({
      exec: jest.fn().mockResolvedValue({ _id: new Types.ObjectId() }),
    });

    await expect(
      service.create({ name: 'Duplicate', phoneNumber: '9876543210' }, actorId),
    ).rejects.toThrow(ConflictException);
  });

  it('prevents deactivating a member who still has active enrollments', async () => {
    const memberId = new Types.ObjectId();
    mockMemberModel.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        _id: memberId,
        status: MemberStatus.ACTIVE,
        userId: null,
      }),
    });
    mockEnrollmentModel.countDocuments.mockReturnValue({
      session: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue(2),
      }),
    });

    await expect(
      service.updateStatus(memberId.toString(), MemberStatus.INACTIVE, actorId),
    ).rejects.toThrow(BadRequestException);
  });

  it('throws NotFoundException when member ID does not exist', async () => {
    mockMemberModel.findById.mockReturnValue({ exec: jest.fn().mockResolvedValue(null) });
    await expect(service.findById(new Types.ObjectId().toString())).rejects.toThrow(
      NotFoundException,
    );
  });
});
