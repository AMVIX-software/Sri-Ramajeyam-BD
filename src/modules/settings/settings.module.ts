import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuditModule } from '@/modules/audit/audit.module';
import { Member, MemberSchema } from '@/modules/members/schemas/member.schema';
import {
  OrganizationSettings,
  OrganizationSettingsSchema,
} from '@/modules/settings/schemas/organization-settings.schema';
import {
  UserPreference,
  UserPreferenceSchema,
} from '@/modules/settings/schemas/user-preference.schema';
import { SettingsController } from '@/modules/settings/settings.controller';
import { SettingsService } from '@/modules/settings/settings.service';
import { User, UserSchema } from '@/modules/users/schemas/user.schema';

@Module({
  imports: [
    AuditModule,
    MongooseModule.forFeature([
      { name: OrganizationSettings.name, schema: OrganizationSettingsSchema },
      { name: UserPreference.name, schema: UserPreferenceSchema },
      { name: User.name, schema: UserSchema },
      { name: Member.name, schema: MemberSchema },
    ]),
  ],
  controllers: [SettingsController],
  providers: [SettingsService],
  exports: [SettingsService],
})
export class SettingsModule {}
