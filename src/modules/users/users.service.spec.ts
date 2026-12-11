import {
  BadRequestException,
  ConflictException,
  ExecutionContext,
  ForbiddenException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { Types } from 'mongoose';
import { RolesGuard } from '@/common/guards/roles.guard';
import { Session } from '@/modules/auth/schemas/session.schema';
import { UserRole } from '@/modules/users/enums/user-role.enum';
import { UserStatus } from '@/modules/users/enums/user-status.enum';
import { User } from '@/modules/users/schemas/user.schema';
import { UsersService } from '@/modules/users/users.service';

describe('UsersService & RolesGuard', () => {
  const mockUserModel = {
    create: jest.fn(),
    find: jest.fn(),
    countDocuments: jest.fn(),
    findById: jest.fn(),
    findByIdAndUpdate: jest.fn(),
  };

  const mockSessionModel = {
    updateMany: jest
      .fn()
      .mockReturnValue({ exec: jest.fn().mockResolvedValue({ modifiedCount: 1 }) }),
  };

  let service: UsersService;

  beforeEach(async () => {
    jest.clearAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        UsersService,
        { provide: getModelToken(User.name), useValue: mockUserModel },
        { provide: getModelToken(Session.name), useValue: mockSessionModel },
        {
          provide: ConfigService,
          useValue: { get: (_key: string, fallback: unknown) => fallback },
        },
      ],
    }).compile();

    service = moduleRef.get(UsersService);
  });

  it('creates MEMBER safely and strips passwordHash from response', async () => {
    const now = new Date();
    const id = new Types.ObjectId();
    mockUserModel.create.mockResolvedValue({
      _id: id,
      name: 'Aravindhan',
      phoneNumber: '+919876543210',
      email: null,
      passwordHash: '$2b$12$hiddenhash',
      role: UserRole.MEMBER,
      status: UserStatus.ACTIVE,
      lastLoginAt: null,
      passwordChangedAt: null,
      createdAt: now,
      updatedAt: now,
    });

    const result = await service.createMember({
      name: 'Aravindhan',
      phoneNumber: '9876543210',
    });

    expect(result.id).toBe(id.toString());
    expect(result.phoneNumber).toBe('+919876543210');
    expect(result.role).toBe(UserRole.MEMBER);
    expect('passwordHash' in result).toBe(false);
  });

  it('throws 409 Conflict on duplicate phone number (MongoDB 11000)', async () => {
    mockUserModel.create.mockRejectedValue({ code: 11000 });

    await expect(
      service.createMember({ name: 'Duplicate', phoneNumber: '+919876543210' }),
    ).rejects.toThrow(ConflictException);
  });

  it('revokes sessions when deactivating a member and prevents self-deactivation', async () => {
    const adminId = new Types.ObjectId();
    await expect(
      service.updateStatus(adminId.toString(), UserStatus.INACTIVE, adminId.toString()),
    ).rejects.toThrow(BadRequestException);

    const memberId = new Types.ObjectId();
    const saveMock = jest.fn().mockResolvedValue({
      _id: memberId,
      name: 'Member 1',
      phoneNumber: '+919876543211',
      role: UserRole.MEMBER,
      status: UserStatus.INACTIVE,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    mockUserModel.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        _id: memberId,
        role: UserRole.MEMBER,
        status: UserStatus.ACTIVE,
        save: saveMock,
      }),
    });

    const updated = await service.updateStatus(
      memberId.toString(),
      UserStatus.INACTIVE,
      adminId.toString(),
    );
    expect(updated.status).toBe(UserStatus.INACTIVE);
    expect(mockSessionModel.updateMany).toHaveBeenCalledTimes(1);
  });

  it('RolesGuard enforces ADMIN role and rejects MEMBER with 403', () => {
    const reflector = new Reflector();
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue([UserRole.ADMIN]);
    const guard = new RolesGuard(reflector);

    const memberContext = {
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({
        getRequest: () => ({ user: { role: UserRole.MEMBER } }),
      }),
    } as unknown as ExecutionContext;

    expect(() => guard.canActivate(memberContext)).toThrow(ForbiddenException);

    const adminContext = {
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({
        getRequest: () => ({ user: { role: UserRole.ADMIN } }),
      }),
    } as unknown as ExecutionContext;

    expect(guard.canActivate(adminContext)).toBe(true);
  });
});
