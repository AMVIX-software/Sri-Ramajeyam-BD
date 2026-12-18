import { Body, Controller, Get, Headers, Param, Patch, Post, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiHeader,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { Roles } from '@/common/decorators/roles.decorator';
import { PaginatedResult } from '@/common/interceptors/response.interceptor';
import { AuthenticatedUser } from '@/common/types/authenticated-user.types';
import {
  BorrowingsService,
  GroupBorrowingSummaryView,
} from '@/modules/borrowings/borrowings.service';
import { BorrowingQueryDto } from '@/modules/borrowings/dto/borrowing.dto';
import { BorrowingDetailsView } from '@/modules/borrowings/types/borrowing.types';
import { BulkCreateEnrollmentDto } from '@/modules/enrollments/dto/bulk-create-enrollment.dto';
import { EnrollmentsService } from '@/modules/enrollments/enrollments.service';
import { BulkEnrollmentResult } from '@/modules/enrollments/types/enrollment.types';
import { CreateGroupDto } from '@/modules/groups/dto/create-group.dto';
import { GroupQueryDto } from '@/modules/groups/dto/group-query.dto';
import { PreviewElaScheduleDto } from '@/modules/groups/dto/preview-ela-schedule.dto';
import { PreviewScheduleDto } from '@/modules/groups/dto/preview-schedule.dto';
import { UpdateGroupDto } from '@/modules/groups/dto/update-group.dto';
import { GroupEnrollmentRow, GroupsService } from '@/modules/groups/groups.service';
import {
  GroupDetailsView,
  SafeGroupSummary,
  SchedulePreviewView,
} from '@/modules/groups/types/group.types';
import { ElaSchedulePreviewView } from '@/modules/groups/utils/ela-chit.util';
import { FundReservationStatus } from '@/modules/fund-reservations/enums/fund-reservation.enum';
import { FundReservationsService } from '@/modules/fund-reservations/fund-reservations.service';
import { SafeFundReservation } from '@/modules/fund-reservations/types/fund-reservation.types';
import { PayoutScheduleItem } from '@/modules/groups/utils/chit-calculator.util';
import { LedgerService } from '@/modules/ledger/ledger.service';
import { GroupFundBalanceView } from '@/modules/ledger/types/ledger.types';
import { UserRole } from '@/modules/users/enums/user-role.enum';

@ApiTags('Groups')
@ApiBearerAuth('JWT-auth')
@Controller('groups')
export class GroupsController {
  constructor(
    private readonly groupsService: GroupsService,
    private readonly ledgerService: LedgerService,
    private readonly reservationsService: FundReservationsService,
    private readonly borrowingsService: BorrowingsService,
    private readonly enrollmentsService: EnrollmentsService,
  ) {}

  @Post('preview-schedule')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Preview fixed chit payout schedule without database writes (Admin only)',
    description:
      'Dynamically calculates applicable monthly payout schedule and post-payout contribution from input parameters.',
  })
  @ApiResponse({ status: 201, description: 'Schedule preview calculated successfully' })
  previewSchedule(@Body() dto: PreviewScheduleDto): {
    message: string;
    data: SchedulePreviewView;
  } {
    const preview = this.groupsService.previewSchedule(dto);
    return {
      message: 'Schedule preview generated successfully',
      data: preview,
    };
  }

  @Post('preview-ela-schedule')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary:
      'Validate and preview ELA_CHIT per-cycle schedule without database writes (Admin only)',
  })
  @ApiResponse({ status: 201, description: 'Ela Chit schedule preview validated successfully' })
  previewElaSchedule(@Body() dto: PreviewElaScheduleDto): {
    message: string;
    data: ElaSchedulePreviewView;
  } {
    const preview = this.groupsService.previewElaSchedule(dto);
    return {
      message: 'Ela Chit schedule preview generated successfully',
      data: preview,
    };
  }

  @Post()
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Create a savings or fixed chit group in DRAFT status (Admin only)',
    description: 'Group duration defines the chit term only; chit enrollments are unlimited.',
  })
  @ApiResponse({ status: 201, description: 'Group created successfully' })
  async create(
    @Body() dto: CreateGroupDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: GroupDetailsView }> {
    const group = await this.groupsService.create(dto, actor.userId);
    return {
      message: 'Group created successfully',
      data: group,
    };
  }

  @Get()
  @Roles(UserRole.ADMIN, UserRole.MEMBER)
  @ApiOperation({
    summary: 'List groups with pagination and distinctMemberCount / totalEnrollments metrics',
    description: 'Admins view all groups; members only see groups they are enrolled in.',
  })
  @ApiResponse({ status: 200, description: 'Groups retrieved successfully' })
  findAll(
    @Query() query: GroupQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<PaginatedResult<SafeGroupSummary>> {
    return this.groupsService.findAll(query, actor);
  }

  @Get(':id')
  @Roles(UserRole.ADMIN, UserRole.MEMBER)
  @ApiOperation({
    summary: 'Get group details, participation summary, and applicable payout schedule',
    description:
      'Members may only retrieve groups in which they hold an active/completed enrollment.',
  })
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId of group' })
  @ApiResponse({ status: 200, description: 'Group details retrieved successfully' })
  async findOne(
    @Param('id') id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: GroupDetailsView }> {
    const group = await this.groupsService.findById(id, actor);
    return {
      message: 'Group retrieved successfully',
      data: group,
    };
  }

  @Patch(':id')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Update group details (Admin only)',
    description:
      'Financial configuration and duration are editable only in DRAFT status and become immutable upon activation.',
  })
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId of group' })
  @ApiResponse({ status: 200, description: 'Group updated successfully' })
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateGroupDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: GroupDetailsView }> {
    const group = await this.groupsService.update(id, dto, actor.userId);
    return {
      message: 'Group updated successfully',
      data: group,
    };
  }

  @Post(':id/activate')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Activate a DRAFT group (Admin only)',
    description:
      'Transitions a valid DRAFT group to ACTIVE; additional chits can be enrolled during the active group term.',
  })
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId of group' })
  @ApiResponse({ status: 201, description: 'Group activated successfully' })
  async activate(
    @Param('id') id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: GroupDetailsView }> {
    const group = await this.groupsService.activate(id, actor.userId);
    return {
      message: 'Group activated successfully',
      data: group,
    };
  }

  @Get(':id/schedule')
  @Roles(UserRole.ADMIN, UserRole.MEMBER)
  @ApiOperation({ summary: 'Get generated fixed-chit monthly applicable payout schedule' })
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId of group' })
  @ApiResponse({ status: 200, description: 'Schedule retrieved successfully' })
  async getSchedule(
    @Param('id') id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: PayoutScheduleItem[] }> {
    const schedule = await this.groupsService.getSchedule(id, actor);
    return {
      message: 'Group payout schedule retrieved successfully',
      data: schedule,
    };
  }

  @Get(':id/fund-balance')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary:
      'Get actual cash balance and available funds for a group from posted ledger transactions (Admin only)',
  })
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId of group' })
  @ApiResponse({ status: 200, description: 'Group fund balance retrieved successfully' })
  async getFundBalance(
    @Param('id') id: string,
  ): Promise<{ message: string; data: GroupFundBalanceView }> {
    const balance = await this.ledgerService.getGroupFundBalance(id);
    return {
      message: 'Group fund balance retrieved successfully',
      data: balance,
    };
  }

  @Get(':id/fund-reservations')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'List active or historical fund reservations for a group (Admin only)' })
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId of group' })
  @ApiResponse({ status: 200, description: 'Group fund reservations retrieved successfully' })
  async getFundReservations(
    @Param('id') id: string,
    @Query('status') status?: FundReservationStatus,
  ): Promise<{ message: string; data: SafeFundReservation[] }> {
    const reservations = await this.reservationsService.findByGroup(id, status);
    return {
      message: 'Group fund reservations retrieved successfully',
      data: reservations,
    };
  }

  @Get(':id/borrowing-summary')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary:
      'Get authoritative group borrowing, liability, interest, and available cash summary (Admin only)',
  })
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId of group' })
  @ApiResponse({ status: 200, description: 'Group borrowing summary retrieved successfully' })
  async getBorrowingSummary(
    @Param('id') id: string,
  ): Promise<{ message: string; data: GroupBorrowingSummaryView }> {
    const summary = await this.borrowingsService.getGroupBorrowingSummary(id);
    return {
      message: 'Group borrowing summary retrieved successfully',
      data: summary,
    };
  }

  @Get(':id/borrowings')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'List borrowing agreements belonging to a group (Admin only)' })
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId of group' })
  @ApiResponse({ status: 200, description: 'Group borrowings retrieved successfully' })
  getGroupBorrowings(
    @Param('id') id: string,
    @Query() query: BorrowingQueryDto,
  ): Promise<PaginatedResult<BorrowingDetailsView>> {
    return this.borrowingsService.findAll({ ...query, borrowingGroupId: id });
  }

  @Get(':id/enrollments')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'List all member chit enrollments in a group (Admin only)' })
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId of group' })
  @ApiResponse({ status: 200, description: 'Group enrollments retrieved successfully' })
  async findEnrollments(
    @Param('id') id: string,
  ): Promise<{ message: string; data: GroupEnrollmentRow[] }> {
    const enrollments = await this.groupsService.findEnrollmentsByGroupId(id);
    return {
      message: 'Group enrollments retrieved successfully',
      data: enrollments,
    };
  }

  @Post(':id/enrollments/bulk')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Atomically enroll multiple members with independent chit counts (Admin only)',
    description:
      'Creates independent enrollment records per chit and generates applicable monthly obligations for ACTIVE FIXED_CHIT groups inside a single MongoDB transaction.',
  })
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId of group' })
  @ApiHeader({ name: 'Idempotency-Key', required: true, description: 'Unique client retry key' })
  @ApiResponse({ status: 201, description: 'Bulk enrollment completed successfully' })
  async bulkEnroll(
    @Param('id') id: string,
    @Body() dto: BulkCreateEnrollmentDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: BulkEnrollmentResult }> {
    const result = await this.enrollmentsService.createBulk(id, dto, idempotencyKey, actor.userId);
    return {
      message: `Enrolled ${result.enrollmentsCreated} chit(s) across ${result.membersProcessed} member(s) successfully`,
      data: result,
    };
  }
}
