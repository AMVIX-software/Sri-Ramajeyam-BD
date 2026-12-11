import { Body, Controller, Get, Headers, Param, Post, Query } from '@nestjs/common';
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
  GenerateMaturitySettlementsDto,
  MaturitySettlementQueryDto,
  ReviewMaturitySettlementDto,
} from '@/modules/maturity-settlements/dto/maturity-settlement.dto';
import {
  GenerateMaturityResult,
  MaturitySettlementsService,
  MaturitySettlementView,
} from '@/modules/maturity-settlements/maturity-settlements.service';
import {
  ReleaseReservationDto,
  ReservePayoutFundsDto,
} from '@/modules/payout-requests/dto/payout-request-actions.dto';
import { DisbursePayoutDto } from '@/modules/payouts/dto/disburse-payout.dto';
import { PayoutDisbursementResult } from '@/modules/payouts/types/payout.types';
import { UserRole } from '@/modules/users/enums/user-role.enum';

@ApiTags('Maturity Settlements')
@ApiBearerAuth('JWT-auth')
@Controller('maturity-settlements')
export class MaturitySettlementsController {
  constructor(private readonly settlementsService: MaturitySettlementsService) {}

  @Post('generate')
  @Roles(UserRole.ADMIN)
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOperation({
    summary: 'Generate final-month maturity entitlements for unpaid enrollments (Admin only)',
    description:
      'Idempotently creates maturity settlements when group term ends, links & transitions pending payout requests to TRANSFERRED_TO_MATURITY, and reconciles active reservations.',
  })
  @ApiResponse({ status: 201, description: 'Maturity settlements generated' })
  async generate(
    @Body() dto: GenerateMaturitySettlementsDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: GenerateMaturityResult }> {
    const result = await this.settlementsService.generateForGroup(
      dto,
      idempotencyKey,
      actor.userId,
    );
    return {
      message: 'Maturity settlements generated successfully',
      data: result,
    };
  }

  @Get()
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'List maturity settlements with filters and pagination (Admin only)' })
  @ApiResponse({ status: 200, description: 'Maturity settlements retrieved' })
  findAll(
    @Query() query: MaturitySettlementQueryDto,
  ): Promise<PaginatedResult<MaturitySettlementView>> {
    return this.settlementsService.findAll(query, UserRole.ADMIN);
  }

  @Get('me')
  @Roles(UserRole.MEMBER)
  @ApiOperation({ summary: 'List authenticated member own maturity settlements' })
  @ApiResponse({ status: 200, description: 'Member maturity settlements retrieved' })
  findMine(
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: MaturitySettlementQueryDto,
  ): Promise<PaginatedResult<MaturitySettlementView>> {
    return this.settlementsService.findMine(actor.userId, query);
  }

  @Get(':id')
  @Roles(UserRole.ADMIN, UserRole.MEMBER)
  @ApiOperation({ summary: 'Get maturity settlement details (Admin or owning Member)' })
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId of maturity settlement' })
  @ApiResponse({ status: 200, description: 'Maturity settlement retrieved' })
  async findOne(
    @Param('id') id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: MaturitySettlementView }> {
    const settlement = await this.settlementsService.findById(id, actor);
    return {
      message: 'Maturity settlement retrieved successfully',
      data: settlement,
    };
  }

  @Post(':id/review')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary:
      'Review maturity settlement with pending installments (APPROVE or ON_HOLD, Admin only)',
  })
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId of maturity settlement' })
  @ApiResponse({ status: 201, description: 'Maturity settlement reviewed' })
  async review(
    @Param('id') id: string,
    @Body() dto: ReviewMaturitySettlementDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: MaturitySettlementView }> {
    const settlement = await this.settlementsService.review(id, dto, actor.userId);
    return {
      message: 'Maturity settlement review recorded successfully',
      data: settlement,
    };
  }

  @Post(':id/reserve')
  @Roles(UserRole.ADMIN)
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOperation({ summary: 'Reserve or reconcile funds for maturity settlement (Admin only)' })
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId of maturity settlement' })
  @ApiResponse({ status: 201, description: 'Maturity funds reserved' })
  async reserve(
    @Param('id') id: string,
    @Body() dto: ReservePayoutFundsDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: MaturitySettlementView }> {
    const settlement = await this.settlementsService.reserve(id, dto, idempotencyKey, actor.userId);
    return {
      message: 'Maturity settlement funds reserved successfully',
      data: settlement,
    };
  }

  @Post(':id/release-reservation')
  @Roles(UserRole.ADMIN)
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOperation({ summary: 'Release active reservation on a maturity settlement (Admin only)' })
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId of maturity settlement' })
  @ApiResponse({ status: 201, description: 'Maturity reservation released' })
  async releaseReservation(
    @Param('id') id: string,
    @Body() dto: ReleaseReservationDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: MaturitySettlementView }> {
    const settlement = await this.settlementsService.releaseReservation(
      id,
      dto,
      idempotencyKey,
      actor.userId,
    );
    return {
      message: 'Maturity reservation released successfully',
      data: settlement,
    };
  }

  @Post(':id/disburse')
  @Roles(UserRole.ADMIN)
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOperation({
    summary: 'Disburse full final-month maturity payout atomically (Admin only)',
  })
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId of maturity settlement' })
  @ApiResponse({ status: 201, description: 'Maturity payout disbursed' })
  async disburse(
    @Param('id') id: string,
    @Body() dto: DisbursePayoutDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: PayoutDisbursementResult }> {
    const result = await this.settlementsService.disburse(id, dto, idempotencyKey, actor.userId);
    return {
      message: 'Maturity payout disbursed successfully',
      data: result,
    };
  }
}
