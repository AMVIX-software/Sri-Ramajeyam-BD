import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, FilterQuery, Model, SortOrder, Types } from 'mongoose';
import { PaginatedResult } from '@/common/interceptors/response.interceptor';
import { buildPaginationMeta, normalizePagination } from '@/common/utils/pagination.util';
import { hashPassword } from '@/common/utils/password.util';
import { normalizeIndianPhoneNumber } from '@/common/utils/phone-number.util';
import { Session, SessionDocument } from '@/modules/auth/schemas/session.schema';
import { CreateUserDto } from '@/modules/users/dto/create-user.dto';
import { UpdateUserDto } from '@/modules/users/dto/update-user.dto';
import { UserQueryDto } from '@/modules/users/dto/user-query.dto';
import { UserRole } from '@/modules/users/enums/user-role.enum';
import { UserStatus } from '@/modules/users/enums/user-status.enum';
import { User, UserDocument } from '@/modules/users/schemas/user.schema';
import { SafeUser, toSafeUser } from '@/modules/users/types/user.types';

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function isMongoDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: number }).code === 11000
  );
}

@Injectable()
export class UsersService {
  constructor(
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    @InjectModel(Session.name) private readonly sessionModel: Model<SessionDocument>,
    private readonly configService: ConfigService,
  ) {}

  private assertValidObjectId(id: string): Types.ObjectId {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid user ID format.');
    }
    return new Types.ObjectId(id);
  }

  async createMember(
    dto: CreateUserDto,
    actorUserId?: string,
    session?: ClientSession,
  ): Promise<SafeUser> {
    const normalizedPhone = normalizeIndianPhoneNumber(dto.phoneNumber);
    const saltRounds = this.configService.get<number>('app.bcryptSaltRounds', 12);
    const passwordHash = dto.password ? await hashPassword(dto.password, saltRounds) : null;

    try {
      const userData = {
        name: dto.name.trim(),
        phoneNumber: normalizedPhone,
        email: dto.email ? dto.email.trim().toLowerCase() : null,
        passwordHash,
        role: UserRole.MEMBER,
        status: dto.status ?? UserStatus.ACTIVE,
        createdBy: actorUserId ? new Types.ObjectId(actorUserId) : null,
        updatedBy: actorUserId ? new Types.ObjectId(actorUserId) : null,
      };
      let created: UserDocument;
      if (session) {
        const docs = await this.userModel.create([userData], { session });
        if (!docs[0]) {
          throw new Error('Failed to create user document.');
        }
        created = docs[0];
      } else {
        created = await this.userModel.create(userData);
      }
      return toSafeUser(created);
    } catch (error: unknown) {
      if (isMongoDuplicateKeyError(error)) {
        throw new ConflictException('A user with this phone number already exists.');
      }
      throw error;
    }
  }

  async findAll(query: UserQueryDto): Promise<PaginatedResult<SafeUser>> {
    const { page, limit, skip } = normalizePagination(query.page, query.limit);
    const filter: FilterQuery<UserDocument> = {};

    if (query.role) {
      filter.role = query.role;
    }
    if (query.status) {
      filter.status = query.status;
    }
    if (query.search && query.search.trim().length > 0) {
      const pattern = new RegExp(escapeRegex(query.search.trim()), 'i');
      filter.$or = [{ name: pattern }, { phoneNumber: pattern }];
    }

    const sortField = query.sortBy === 'name' ? 'name' : 'createdAt';
    const sortDir: SortOrder = query.sortOrder === 'asc' ? 1 : -1;

    const [docs, total] = await Promise.all([
      this.userModel
        .find(filter)
        .sort({ [sortField]: sortDir })
        .skip(skip)
        .limit(limit)
        .exec(),
      this.userModel.countDocuments(filter).exec(),
    ]);

    return {
      items: docs.map(toSafeUser),
      meta: buildPaginationMeta(page, limit, total),
      message: 'Users retrieved successfully',
    };
  }

  async findById(id: string): Promise<SafeUser> {
    const objectId = this.assertValidObjectId(id);
    const user = await this.userModel.findById(objectId).exec();
    if (!user) {
      throw new NotFoundException('User not found.');
    }
    return toSafeUser(user);
  }

  async updateProfile(id: string, dto: UpdateUserDto, actorUserId: string): Promise<SafeUser> {
    const objectId = this.assertValidObjectId(id);
    const updateData: Partial<User> = {
      updatedBy: new Types.ObjectId(actorUserId),
    };

    if (dto.name !== undefined) {
      updateData.name = dto.name.trim();
    }
    if (dto.email !== undefined) {
      updateData.email = dto.email ? dto.email.trim().toLowerCase() : null;
    }

    const updated = await this.userModel
      .findByIdAndUpdate(objectId, { $set: updateData }, { new: true })
      .exec();

    if (!updated) {
      throw new NotFoundException('User not found.');
    }
    return toSafeUser(updated);
  }

  async updateStatus(
    id: string,
    status: UserStatus,
    actorUserId: string,
    session?: ClientSession,
  ): Promise<SafeUser> {
    const objectId = this.assertValidObjectId(id);

    if (id === actorUserId && status === UserStatus.INACTIVE) {
      throw new BadRequestException('Administrators cannot deactivate their own account.');
    }

    const target = await this.userModel.findById(objectId, null, { session }).exec();
    if (!target) {
      throw new NotFoundException('User not found.');
    }

    if (target.role === UserRole.ADMIN && status === UserStatus.INACTIVE) {
      const remainingActiveAdmins = await this.userModel.countDocuments(
        {
          _id: { $ne: objectId },
          role: UserRole.ADMIN,
          status: UserStatus.ACTIVE,
        },
        { session },
      );
      if (remainingActiveAdmins === 0) {
        throw new BadRequestException('Cannot deactivate the last active administrator.');
      }
    }

    target.status = status;
    target.updatedBy = new Types.ObjectId(actorUserId);
    const saved = await target.save({ session });

    // Revoke all active sessions immediately when an account is deactivated
    if (status === UserStatus.INACTIVE) {
      await this.sessionModel
        .updateMany(
          { userId: objectId, revokedAt: null },
          { $set: { revokedAt: new Date() } },
          { session },
        )
        .exec();
    }

    return toSafeUser(saved);
  }

  // Internal helpers for AuthModule (never expose passwordHash over HTTP)
  async findByPhoneWithPassword(normalizedPhone: string): Promise<UserDocument | null> {
    return this.userModel.findOne({ phoneNumber: normalizedPhone }).select('+passwordHash').exec();
  }

  async findByIdWithPassword(userId: string): Promise<UserDocument | null> {
    if (!Types.ObjectId.isValid(userId)) {
      return null;
    }
    return this.userModel.findById(userId).select('+passwordHash').exec();
  }

  async findByPhoneRaw(
    normalizedPhone: string,
    session?: ClientSession,
  ): Promise<UserDocument | null> {
    return this.userModel.findOne({ phoneNumber: normalizedPhone }, null, { session }).exec();
  }

  async findStatusesByIds(userIds: string[]): Promise<Map<string, UserStatus>> {
    const objectIds = userIds
      .filter((id) => Types.ObjectId.isValid(id))
      .map((id) => new Types.ObjectId(id));
    if (objectIds.length === 0) {
      return new Map();
    }
    const users = await this.userModel
      .find({ _id: { $in: objectIds } })
      .select({ _id: 1, status: 1 })
      .exec();
    return new Map(users.map((u) => [u._id.toString(), u.status]));
  }

  async findUserByIdRaw(userId: string, session?: ClientSession): Promise<UserDocument | null> {
    if (!Types.ObjectId.isValid(userId)) {
      return null;
    }
    return this.userModel.findById(userId, null, { session }).exec();
  }

  async syncLinkedMemberUser(
    userId: string,
    updates: { name?: string; phoneNumber?: string; email?: string | null },
    actorUserId: string,
    session?: ClientSession,
  ): Promise<void> {
    const objectId = this.assertValidObjectId(userId);
    const updatePayload: Partial<User> = {
      updatedBy: new Types.ObjectId(actorUserId),
    };
    if (updates.name !== undefined) {
      updatePayload.name = updates.name.trim();
    }
    if (updates.phoneNumber !== undefined) {
      updatePayload.phoneNumber = normalizeIndianPhoneNumber(updates.phoneNumber);
    }
    if (updates.email !== undefined) {
      updatePayload.email = updates.email ? updates.email.trim().toLowerCase() : null;
    }

    try {
      await this.userModel
        .updateOne({ _id: objectId }, { $set: updatePayload }, { session })
        .exec();
    } catch (error: unknown) {
      if (isMongoDuplicateKeyError(error)) {
        throw new ConflictException('A user with this phone number already exists.');
      }
      throw error;
    }
  }

  async updateLastLogin(userId: Types.ObjectId): Promise<void> {
    await this.userModel.updateOne({ _id: userId }, { $set: { lastLoginAt: new Date() } }).exec();
  }

  async updatePasswordHash(userId: Types.ObjectId, passwordHash: string): Promise<void> {
    await this.userModel
      .updateOne(
        { _id: userId },
        {
          $set: {
            passwordHash,
            passwordChangedAt: new Date(),
            updatedBy: userId,
          },
        },
      )
      .exec();
  }
}
