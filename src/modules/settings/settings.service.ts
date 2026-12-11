import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { Connection, Model, Types } from 'mongoose';
import { AuthenticatedUser } from '@/common/types/authenticated-user.types';
import { runInTransaction } from '@/common/utils/transaction.util';
import { AuditService } from '@/modules/audit/audit.service';
import { AuditAction, AuditEntityType } from '@/modules/audit/enums/audit-action.enum';
import { Member, MemberDocument } from '@/modules/members/schemas/member.schema';
import {
  UpdateMyPreferencesDto,
  UpdateMyProfileDto,
  UpdateOrganizationSettingsDto,
} from '@/modules/settings/dto/settings.dto';
import {
  ORGANIZATION_SETTINGS_KEY,
  OrganizationSettings,
  OrganizationSettingsDocument,
} from '@/modules/settings/schemas/organization-settings.schema';
import {
  SupportedLanguage,
  UserPreference,
  UserPreferenceDocument,
} from '@/modules/settings/schemas/user-preference.schema';
import { UserRole } from '@/modules/users/enums/user-role.enum';
import { User, UserDocument } from '@/modules/users/schemas/user.schema';

/** Fixed system constants (financial date semantics and money unit). Not configurable. */
export const BUSINESS_TIMEZONE = 'Asia/Kolkata';
export const BUSINESS_CURRENCY = 'INR';

export interface OrganizationSettingsView {
  organizationNameEn: string;
  organizationNameTa: string;
  contactNumber: string | null;
  email: string | null;
  address: string | null;
  defaultLanguage: SupportedLanguage;
  receiptHeader: string | null;
  receiptFooter: string | null;
  logoConfigured: boolean;
  timezone: string;
  currency: string;
  updatedAt: Date | null;
}

export interface PreferencesView {
  language: SupportedLanguage | null;
  notifyAnnouncements: boolean;
  notifyPaymentReminders: boolean;
  financialNotificationsAlwaysOn: true;
}

export interface ProfileView {
  id: string;
  name: string;
  phoneNumber: string;
  email: string | null;
  role: UserRole;
}

@Injectable()
export class SettingsService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(OrganizationSettings.name)
    private readonly orgModel: Model<OrganizationSettingsDocument>,
    @InjectModel(UserPreference.name)
    private readonly preferenceModel: Model<UserPreferenceDocument>,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    @InjectModel(Member.name) private readonly memberModel: Model<MemberDocument>,
    private readonly auditService: AuditService,
    private readonly configService: ConfigService,
  ) {}

  /** Stored values override environment defaults; env values remain the fallback. */
  async getOrganization(): Promise<OrganizationSettingsView> {
    const doc = await this.orgModel
      .findOne({ settingsKey: ORGANIZATION_SETTINGS_KEY })
      .lean()
      .exec();
    return {
      organizationNameEn:
        doc?.organizationNameEn ??
        this.configService.get<string>('app.businessDisplayName') ??
        'Sri Ramajeyam Chit & Savings Management System',
      organizationNameTa:
        doc?.organizationNameTa ??
        this.configService.get<string>('app.businessTamilName') ??
        'ஶ்ரீ ராமஜெயம் சிறுசேமிப்பு சீட்டு',
      contactNumber: doc?.contactNumber ?? null,
      email: doc?.email ?? null,
      address: doc?.address ?? null,
      defaultLanguage: doc?.defaultLanguage ?? 'en',
      receiptHeader: doc?.receiptHeader ?? null,
      receiptFooter: doc?.receiptFooter ?? null,
      logoConfigured: !!this.configService.get<string | null>('app.businessLogoPath'),
      timezone: BUSINESS_TIMEZONE,
      currency: BUSINESS_CURRENCY,
      updatedAt: doc?.updatedAt ?? null,
    };
  }

  async updateOrganization(
    dto: UpdateOrganizationSettingsDto,
    actorUserId: string,
  ): Promise<OrganizationSettingsView> {
    const allowed: (keyof UpdateOrganizationSettingsDto)[] = [
      'organizationNameEn',
      'organizationNameTa',
      'contactNumber',
      'email',
      'address',
      'defaultLanguage',
      'receiptHeader',
      'receiptFooter',
    ];
    const set: Record<string, unknown> = {};
    for (const key of allowed) {
      if (dto[key] !== undefined) set[key] = dto[key];
    }
    if (Object.keys(set).length === 0) {
      throw new BadRequestException('No settings fields supplied.');
    }

    await runInTransaction(this.connection, async (session) => {
      const before = await this.orgModel
        .findOne({ settingsKey: ORGANIZATION_SETTINGS_KEY }, null, { session })
        .lean()
        .exec();
      const saved = await this.orgModel
        .findOneAndUpdate(
          { settingsKey: ORGANIZATION_SETTINGS_KEY },
          {
            $set: { ...set, updatedBy: new Types.ObjectId(actorUserId) },
            $setOnInsert: { settingsKey: ORGANIZATION_SETTINGS_KEY },
          },
          { upsert: true, new: true, session },
        )
        .exec();
      const beforeState: Record<string, unknown> = {};
      for (const key of Object.keys(set)) {
        beforeState[key] = before ? ((before as Record<string, unknown>)[key] ?? null) : null;
      }
      await this.auditService.record(
        {
          action: AuditAction.ORGANIZATION_SETTINGS_UPDATED,
          entityType: AuditEntityType.ORGANIZATION_SETTINGS,
          entityId: saved._id.toString(),
          actorUserId,
          actorRole: UserRole.ADMIN,
          beforeState,
          afterState: set,
        },
        session,
      );
    });

    return this.getOrganization();
  }

  async getMyPreferences(userId: string): Promise<PreferencesView> {
    const doc = await this.preferenceModel
      .findOne({ userId: new Types.ObjectId(userId) })
      .lean()
      .exec();
    return {
      language: doc?.language ?? null,
      notifyAnnouncements: doc?.notifyAnnouncements ?? true,
      notifyPaymentReminders: doc?.notifyPaymentReminders ?? true,
      financialNotificationsAlwaysOn: true,
    };
  }

  async updateMyPreferences(userId: string, dto: UpdateMyPreferencesDto): Promise<PreferencesView> {
    const set: Record<string, unknown> = {};
    if (dto.language !== undefined) set.language = dto.language;
    if (dto.notifyAnnouncements !== undefined) set.notifyAnnouncements = dto.notifyAnnouncements;
    if (dto.notifyPaymentReminders !== undefined) {
      set.notifyPaymentReminders = dto.notifyPaymentReminders;
    }
    if (Object.keys(set).length > 0) {
      await this.preferenceModel
        .updateOne(
          { userId: new Types.ObjectId(userId) },
          { $set: set, $setOnInsert: { userId: new Types.ObjectId(userId) } },
          { upsert: true },
        )
        .exec();
    }
    return this.getMyPreferences(userId);
  }

  async getMyProfile(userId: string): Promise<ProfileView> {
    const user = await this.userModel
      .findById(userId, { name: 1, phoneNumber: 1, email: 1, role: 1 })
      .lean()
      .exec();
    if (!user) throw new NotFoundException('User not found.');
    return {
      id: user._id.toString(),
      name: user.name,
      phoneNumber: user.phoneNumber,
      email: user.email ?? null,
      role: user.role,
    };
  }

  async updateMyProfile(actor: AuthenticatedUser, dto: UpdateMyProfileDto): Promise<ProfileView> {
    const set: Record<string, unknown> = {};
    if (dto.name !== undefined) {
      if (actor.role !== UserRole.ADMIN) {
        throw new BadRequestException(
          'Members cannot change their registered name. Please contact the administrator.',
        );
      }
      set.name = dto.name;
    }
    if (dto.email !== undefined) set.email = dto.email;
    if (Object.keys(set).length === 0) {
      throw new BadRequestException('No profile fields supplied.');
    }

    await runInTransaction(this.connection, async (session) => {
      const userOid = new Types.ObjectId(actor.userId);
      const before = await this.userModel
        .findById(userOid, { name: 1, email: 1 }, { session })
        .lean()
        .exec();
      if (!before) throw new NotFoundException('User not found.');
      await this.userModel
        .updateOne({ _id: userOid }, { $set: { ...set, updatedBy: userOid } }, { session })
        .exec();
      if (actor.role === UserRole.MEMBER && set.email !== undefined) {
        await this.memberModel
          .updateOne({ userId: userOid }, { $set: { email: set.email } }, { session })
          .exec();
      }
      await this.auditService.record(
        {
          action: AuditAction.USER_PROFILE_UPDATED,
          entityType: AuditEntityType.USER,
          entityId: actor.userId,
          actorUserId: actor.userId,
          actorRole: actor.role,
          beforeState: { name: before.name, email: before.email ?? null },
          afterState: set,
        },
        session,
      );
    });

    return this.getMyProfile(actor.userId);
  }
}
