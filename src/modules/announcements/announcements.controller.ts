import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { Roles } from '@/common/decorators/roles.decorator';
import { PaginatedResult } from '@/common/interceptors/response.interceptor';
import { AuthenticatedUser } from '@/common/types/authenticated-user.types';
import {
  AnnouncementTargetGroup,
  AnnouncementView,
  AnnouncementsService,
} from '@/modules/announcements/announcements.service';
import {
  AnnouncementQueryDto,
  CreateAnnouncementDto,
  UpdateAnnouncementDto,
} from '@/modules/announcements/dto/announcement.dto';
import { UserRole } from '@/modules/users/enums/user-role.enum';

/**
 * In-app announcements (plain text). No WhatsApp / SMS / email delivery.
 * There is intentionally no DELETE endpoint: published history is preserved and archived instead.
 */
@ApiTags('Announcements')
@ApiBearerAuth('JWT-auth')
@Controller('announcements')
export class AnnouncementsController {
  constructor(private readonly service: AnnouncementsService) {}

  @Post()
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Create a DRAFT announcement (Admin only)' })
  async create(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: CreateAnnouncementDto,
  ): Promise<{ message: string; data: AnnouncementView }> {
    const data = await this.service.create(dto, actor.userId);
    return { message: 'Announcement created successfully', data };
  }

  @Get()
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'List all announcements (Admin only)' })
  async findAll(@Query() query: AnnouncementQueryDto): Promise<PaginatedResult<AnnouncementView>> {
    return this.service.findAll(query);
  }

  @Get('me')
  @Roles(UserRole.MEMBER, UserRole.ADMIN)
  @ApiOperation({ summary: 'Published announcements addressed to me' })
  async findMine(
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: AnnouncementQueryDto,
  ): Promise<PaginatedResult<AnnouncementView>> {
    return this.service.findForMember(actor, query);
  }

  @Get('target-groups')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Regular and Fund Chit groups selectable as audience (Admin only)' })
  async targetGroups(): Promise<{ message: string; data: AnnouncementTargetGroup[] }> {
    const data = await this.service.listTargetGroups();
    return { message: 'Target groups retrieved successfully', data };
  }

  @Get(':id')
  @Roles(UserRole.MEMBER, UserRole.ADMIN)
  @ApiOperation({ summary: 'Announcement detail (members: only published + addressed to them)' })
  async findOne(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
  ): Promise<{ message: string; data: AnnouncementView }> {
    const data = await this.service.findById(id, actor);
    return { message: 'Announcement retrieved successfully', data };
  }

  @Patch(':id')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Edit a DRAFT announcement (Admin only)' })
  async update(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateAnnouncementDto,
  ): Promise<{ message: string; data: AnnouncementView }> {
    const data = await this.service.update(id, dto, actor.userId);
    return { message: 'Announcement updated successfully', data };
  }

  @Post(':id/publish')
  @HttpCode(200)
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Publish a DRAFT announcement and create in-app notifications' })
  async publish(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
  ): Promise<{ message: string; data: AnnouncementView }> {
    const data = await this.service.publish(id, actor.userId);
    return { message: 'Announcement published successfully', data };
  }

  @Post(':id/archive')
  @HttpCode(200)
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Archive an announcement (Admin only; never deleted)' })
  async archive(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
  ): Promise<{ message: string; data: AnnouncementView }> {
    const data = await this.service.archive(id, actor.userId);
    return { message: 'Announcement archived successfully', data };
  }
}
