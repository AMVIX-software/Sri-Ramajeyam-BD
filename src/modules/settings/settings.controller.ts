import { Body, Controller, Get, Patch } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { Roles } from '@/common/decorators/roles.decorator';
import { AuthenticatedUser } from '@/common/types/authenticated-user.types';
import {
  UpdateMyPreferencesDto,
  UpdateMyProfileDto,
  UpdateOrganizationSettingsDto,
} from '@/modules/settings/dto/settings.dto';
import {
  OrganizationSettingsView,
  PreferencesView,
  ProfileView,
  SettingsService,
} from '@/modules/settings/settings.service';
import { UserRole } from '@/modules/users/enums/user-role.enum';

/**
 * Organisation display settings and self-service account preferences.
 * No financial configuration and no environment variables are exposed or editable here.
 */
@ApiTags('Settings')
@ApiBearerAuth('JWT-auth')
@Controller('settings')
export class SettingsController {
  constructor(private readonly settingsService: SettingsService) {}

  @Get('organization')
  @Roles(UserRole.ADMIN, UserRole.MEMBER)
  @ApiOperation({ summary: 'Organisation display profile (name, contact, receipt text)' })
  async getOrganization(): Promise<{ message: string; data: OrganizationSettingsView }> {
    const data = await this.settingsService.getOrganization();
    return { message: 'Organization settings retrieved successfully', data };
  }

  @Patch('organization')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Update organisation display profile (Admin only, audited)' })
  async updateOrganization(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: UpdateOrganizationSettingsDto,
  ): Promise<{ message: string; data: OrganizationSettingsView }> {
    const data = await this.settingsService.updateOrganization(dto, actor.userId);
    return { message: 'Organization settings updated successfully', data };
  }

  @Get('me/preferences')
  @Roles(UserRole.ADMIN, UserRole.MEMBER)
  @ApiOperation({ summary: 'My language and notification preferences' })
  async getMyPreferences(
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: PreferencesView }> {
    const data = await this.settingsService.getMyPreferences(actor.userId);
    return { message: 'Preferences retrieved successfully', data };
  }

  @Patch('me/preferences')
  @Roles(UserRole.ADMIN, UserRole.MEMBER)
  @ApiOperation({ summary: 'Update my language and notification preferences' })
  async updateMyPreferences(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: UpdateMyPreferencesDto,
  ): Promise<{ message: string; data: PreferencesView }> {
    const data = await this.settingsService.updateMyPreferences(actor.userId, dto);
    return { message: 'Preferences updated successfully', data };
  }

  @Get('me/profile')
  @Roles(UserRole.ADMIN, UserRole.MEMBER)
  @ApiOperation({ summary: 'My account profile' })
  async getMyProfile(
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: ProfileView }> {
    const data = await this.settingsService.getMyProfile(actor.userId);
    return { message: 'Profile retrieved successfully', data };
  }

  @Patch('me/profile')
  @Roles(UserRole.ADMIN, UserRole.MEMBER)
  @ApiOperation({ summary: 'Update my permitted profile fields (email; name for admins)' })
  async updateMyProfile(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: UpdateMyProfileDto,
  ): Promise<{ message: string; data: ProfileView }> {
    const data = await this.settingsService.updateMyProfile(actor, dto);
    return { message: 'Profile updated successfully', data };
  }
}
