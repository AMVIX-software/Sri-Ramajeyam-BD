import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { Roles } from '@/common/decorators/roles.decorator';
import { PaginatedResult } from '@/common/interceptors/response.interceptor';
import { AuthenticatedUser } from '@/common/types/authenticated-user.types';
import {
  GenerateRemindersDto,
  NotificationQueryDto,
} from '@/modules/notifications/dto/notification-query.dto';
import {
  NotificationsService,
  SafeNotification,
} from '@/modules/notifications/notifications.service';
import { UserRole } from '@/modules/users/enums/user-role.enum';

/**
 * In-app notifications. Every read/update is scoped to the authenticated user's own
 * notifications (recipientUserId); there is no endpoint to read another user's notifications.
 */
@ApiTags('Notifications')
@ApiBearerAuth('JWT-auth')
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Get('me')
  @Roles(UserRole.ADMIN, UserRole.MEMBER)
  @ApiOperation({ summary: 'List my in-app notifications (paginated, newest first)' })
  async listMine(
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: NotificationQueryDto,
  ): Promise<PaginatedResult<SafeNotification>> {
    return this.notificationsService.listMine(actor.userId, query);
  }

  @Get('me/unread-count')
  @Roles(UserRole.ADMIN, UserRole.MEMBER)
  @ApiOperation({ summary: 'Count my unread notifications' })
  async unreadCount(
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: { unreadCount: number } }> {
    const data = await this.notificationsService.unreadCount(actor.userId);
    return { message: 'Unread notification count retrieved successfully', data };
  }

  @Patch('me/read-all')
  @Roles(UserRole.ADMIN, UserRole.MEMBER)
  @ApiOperation({ summary: 'Mark all my notifications as read' })
  async markAllRead(
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: { updatedCount: number } }> {
    const data = await this.notificationsService.markAllRead(actor.userId);
    return { message: 'All notifications marked as read', data };
  }

  @Patch(':id/read')
  @Roles(UserRole.ADMIN, UserRole.MEMBER)
  @ApiOperation({ summary: 'Mark one of my notifications as read' })
  async markRead(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
  ): Promise<{ message: string; data: SafeNotification }> {
    const data = await this.notificationsService.markRead(actor.userId, id);
    return { message: 'Notification marked as read', data };
  }

  @Post('reminders/generate')
  @HttpCode(200)
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary:
      'Generate in-app payment reminders for upcoming/overdue dues (Admin only; idempotent per member per IST day; no SMS/WhatsApp)',
  })
  async generateReminders(@Body() dto: GenerateRemindersDto): Promise<{
    message: string;
    data: { reminderDate: string; membersWithDues: number; notificationsCreated: number };
  }> {
    const data = await this.notificationsService.generatePaymentReminders(dto.daysAhead ?? 3);
    return { message: 'Payment reminders generated', data };
  }
}
