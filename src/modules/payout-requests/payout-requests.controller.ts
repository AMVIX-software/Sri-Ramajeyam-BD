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
import { ApprovePayoutRequestDto } from '@/modules/payout-requests/dto/approve-payout-request.dto';
import { ConfirmUpdatedPayoutAmountDto } from '@/modules/payout-requests/dto/confirm-updated-payout-amount.dto';
import { CreateBatchPayoutRequestsDto } from '@/modules/payout-requests/dto/create-batch-payout-requests.dto';
import { CreatePayoutRequestDto } from '@/modules/payout-requests/dto/create-payout-request.dto';
import { MemberGroupedEnrollmentsQueryDto } from '@/modules/payout-requests/dto/member-grouped-enrollments-query.dto';
import {
  AdjustReservationDto,
  CancelPayoutRequestDto,
  RejectPayoutRequestDto,
  ReleaseReservationDto,
  ReservePayoutFundsDto,
} from '@/modules/payout-requests/dto/payout-request-actions.dto';
import { PayoutRequestQueryDto } from '@/modules/payout-requests/dto/payout-request-query.dto';
import { UpdatePayoutPriorityDto } from '@/modules/payout-requests/dto/update-payout-priority.dto';
import { PayoutRequestsService } from '@/modules/payout-requests/payout-requests.service';
import {
  BatchPayoutRequestsResult,
  MemberGroupedEnrollmentSummaryView,
  PayoutRequestFundAvailabilityView,
  PayoutRequestView,
} from '@/modules/payout-requests/types/payout-request.types';
import { DisbursePayoutDto } from '@/modules/payouts/dto/disburse-payout.dto';
import { PayoutDisbursementResult } from '@/modules/payouts/types/payout.types';
import { UserRole } from '@/modules/users/enums/user-role.enum';

@ApiTags('Payout Requests')
@ApiBearerAuth('JWT-auth')
@Controller('payout-requests')
export class PayoutRequestsController {
  constructor(private readonly requestsService: PayoutRequestsService) {}

  @Post()
  @Roles(UserRole.ADMIN, UserRole.MEMBER)
  @ApiOperation({
    summary: 'Create a chit payout request (Admin or owning Member)',
    description:
      'Supports multiple requests in the same group/month and multiple chits belonging to the same member. Derives original quote from current Asia/Kolkata group month.',
  })
  @ApiResponse({ status: 201, description: 'Payout request created successfully' })
  async create(
    @Body() dto: CreatePayoutRequestDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: PayoutRequestView }> {
    const request = await this.requestsService.create(dto, actor);
    return {
      message: 'Payout request created successfully',
      data: request,
    };
  }

  @Post('batch')
  @Roles(UserRole.ADMIN, UserRole.MEMBER)
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    description: 'Unique idempotency key (4–128 chars) preventing duplicate batch payout requests',
  })
  @ApiOperation({
    summary: 'Atomically create payout requests for multiple explicitly selected eligible enrollments',
    description:
      'Validates ownership, group match, eligibility, and active-request conflicts inside a single MongoDB transaction before creating one independent PayoutRequest per enrollment.',
  })
  @ApiResponse({ status: 201, description: 'Batch payout requests created successfully' })
  @ApiResponse({ status: 409, description: 'Idempotency conflict or ineligible/active enrollment' })
  async createBatch(
    @Body() dto: CreateBatchPayoutRequestsDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: BatchPayoutRequestsResult }> {
    const result = await this.requestsService.createBatch(dto, idempotencyKey, actor);
    return {
      message: 'Batch payout requests created successfully',
      data: result,
    };
  }

  @Get('member-grouped-enrollments')
  @Roles(UserRole.ADMIN, UserRole.MEMBER)
  @ApiOperation({
    summary: 'List enrollments grouped strictly by memberId and groupId with payout eligibility counts',
  })
  @ApiResponse({ status: 200, description: 'Member-grouped enrollments retrieved successfully' })
  getMemberGroupedEnrollments(
    @Query() query: MemberGroupedEnrollmentsQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<PaginatedResult<MemberGroupedEnrollmentSummaryView>> {
    return this.requestsService.getMemberGroupedEnrollments(query, actor);
  }

  @Get()
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'List payout requests with priority and live funding analysis (Admin only)',
  })
  @ApiResponse({ status: 200, description: 'Payout requests retrieved successfully' })
  findAll(@Query() query: PayoutRequestQueryDto): Promise<PaginatedResult<PayoutRequestView>> {
    return this.requestsService.findAll(query, UserRole.ADMIN);
  }

  @Get('me')
  @Roles(UserRole.MEMBER)
  @ApiOperation({ summary: 'List authenticated member own payout requests' })
  @ApiResponse({ status: 200, description: 'Member payout requests retrieved successfully' })
  findMine(
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: PayoutRequestQueryDto,
  ): Promise<PaginatedResult<PayoutRequestView>> {
    return this.requestsService.findMine(actor.userId, query);
  }

  @Get(':id')
  @Roles(UserRole.ADMIN, UserRole.MEMBER)
  @ApiOperation({ summary: 'Get payout request details (Admin or owning Member)' })
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId of payout request' })
  @ApiResponse({ status: 200, description: 'Payout request retrieved successfully' })
  async findOne(
    @Param('id') id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: PayoutRequestView }> {
    const request = await this.requestsService.findById(id, actor);
    return {
      message: 'Payout request retrieved successfully',
      data: request,
    };
  }

  @Patch(':id/priority')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Manually set or update payout request priority (Admin only)' })
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId of payout request' })
  @ApiResponse({ status: 200, description: 'Priority updated successfully' })
  async updatePriority(
    @Param('id') id: string,
    @Body() dto: UpdatePayoutPriorityDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: PayoutRequestView }> {
    const request = await this.requestsService.updatePriority(id, dto, actor.userId);
    return {
      message: 'Payout request priority updated successfully',
      data: request,
    };
  }

  @Post(':id/approve')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary:
      'Approve payout request with explicit pending-dues override when applicable (Admin only)',
  })
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId of payout request' })
  @ApiResponse({ status: 201, description: 'Payout request approved' })
  async approve(
    @Param('id') id: string,
    @Body() dto: ApprovePayoutRequestDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: PayoutRequestView }> {
    const request = await this.requestsService.approve(id, dto, actor.userId);
    return {
      message: 'Payout request approval processed successfully',
      data: request,
    };
  }

  @Post(':id/confirm-updated-amount')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary:
      'Confirm cross-month updated applicable payout amount before disbursement (Admin only)',
  })
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId of payout request' })
  @ApiResponse({ status: 201, description: 'Updated payout amount confirmed' })
  async confirmUpdatedAmount(
    @Param('id') id: string,
    @Body() dto: ConfirmUpdatedPayoutAmountDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: PayoutRequestView }> {
    const request = await this.requestsService.confirmUpdatedAmount(id, dto, actor.userId);
    return {
      message: 'Updated applicable payout amount confirmed successfully',
      data: request,
    };
  }

  @Post(':id/reject')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Reject payout request with mandatory reason (Admin only)' })
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId of payout request' })
  @ApiResponse({ status: 201, description: 'Payout request rejected' })
  async reject(
    @Param('id') id: string,
    @Body() dto: RejectPayoutRequestDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: PayoutRequestView }> {
    const request = await this.requestsService.reject(id, dto, actor.userId);
    return {
      message: 'Payout request rejected successfully',
      data: request,
    };
  }

  @Post(':id/cancel')
  @Roles(UserRole.ADMIN, UserRole.MEMBER)
  @ApiOperation({
    summary:
      'Cancel payout request (Member: own PENDING only; Admin: active non-disbursed with reservation release)',
  })
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId of payout request' })
  @ApiResponse({ status: 201, description: 'Payout request cancelled' })
  async cancel(
    @Param('id') id: string,
    @Body() dto: CancelPayoutRequestDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: PayoutRequestView }> {
    const request = await this.requestsService.cancel(id, dto, actor);
    return {
      message: 'Payout request cancelled successfully',
      data: request,
    };
  }

  @Get(':id/fund-availability')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Inspect group fund availability and shortfall for a request (Admin only)',
  })
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId of payout request' })
  @ApiResponse({ status: 200, description: 'Fund availability retrieved' })
  async getFundAvailability(
    @Param('id') id: string,
  ): Promise<{ message: string; data: PayoutRequestFundAvailabilityView }> {
    const availability = await this.requestsService.getFundAvailability(id);
    return {
      message: 'Payout request fund availability retrieved successfully',
      data: availability,
    };
  }

  @Post(':id/reserve')
  @Roles(UserRole.ADMIN)
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOperation({
    summary: 'Reserve full current applicable payout funds for request (Admin only)',
  })
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId of payout request' })
  @ApiResponse({ status: 201, description: 'Funds reserved successfully' })
  async reserve(
    @Param('id') id: string,
    @Body() dto: ReservePayoutFundsDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: PayoutRequestView }> {
    const request = await this.requestsService.reserve(id, dto, idempotencyKey, actor.userId);
    return {
      message: 'Payout funds reserved successfully',
      data: request,
    };
  }

  @Post(':id/adjust-reservation')
  @Roles(UserRole.ADMIN)
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOperation({
    summary: 'Increase active fund reservation to cover cross-month payout increment (Admin only)',
  })
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId of payout request' })
  @ApiResponse({ status: 201, description: 'Reservation adjusted successfully' })
  async adjustReservation(
    @Param('id') id: string,
    @Body() dto: AdjustReservationDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: PayoutRequestView }> {
    const request = await this.requestsService.adjustReservation(
      id,
      dto,
      idempotencyKey,
      actor.userId,
    );
    return {
      message: 'Fund reservation adjusted successfully',
      data: request,
    };
  }

  @Post(':id/release-reservation')
  @Roles(UserRole.ADMIN)
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOperation({ summary: 'Release active fund reservation with audit reason (Admin only)' })
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId of payout request' })
  @ApiResponse({ status: 201, description: 'Reservation released successfully' })
  async releaseReservation(
    @Param('id') id: string,
    @Body() dto: ReleaseReservationDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: PayoutRequestView }> {
    const request = await this.requestsService.releaseReservation(
      id,
      dto,
      idempotencyKey,
      actor.userId,
    );
    return {
      message: 'Fund reservation released successfully',
      data: request,
    };
  }

  @Post(':id/disburse')
  @Roles(UserRole.ADMIN)
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOperation({
    summary:
      'Record full payout disbursement atomically with ledger, receipt, and contribution update (Admin only)',
  })
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId of payout request' })
  @ApiResponse({ status: 201, description: 'Full payout disbursed successfully' })
  async disburse(
    @Param('id') id: string,
    @Body() dto: DisbursePayoutDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: PayoutDisbursementResult }> {
    const result = await this.requestsService.disburse(id, dto, idempotencyKey, actor.userId);
    return {
      message: 'Full payout recorded and disbursed successfully',
      data: result,
    };
  }
}
