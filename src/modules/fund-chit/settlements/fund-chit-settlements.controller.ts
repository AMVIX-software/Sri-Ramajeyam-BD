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
  ApproveAdditionalSettlementInterestDto,
  ApproveSettlementDto,
  FundChitSettlementQueryDto,
  GenerateMaturitySettlementDto,
  MaturityPreviewDto,
  RecordSettlementPaymentDto,
  ReviewSettlementDto,
  SettlementPaymentPreviewDto,
} from '@/modules/fund-chit/settlements/dto/fund-chit-settlement.dto';
import { FundChitSettlementsService } from '@/modules/fund-chit/settlements/fund-chit-settlements.service';
import { UserRole } from '@/modules/users/enums/user-role.enum';

@ApiTags('Fund Chit — Maturity & Settlements')
@ApiBearerAuth('JWT-auth')
@Controller('fund-chit')
export class FundChitSettlementsController {
  constructor(private readonly settlementsService: FundChitSettlementsService) {}

  @Post('maturity/preview')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary:
      'Preview maturity settlement using actual paid savings, approved benefit, and actual fund liabilities (Admin only)',
  })
  @ApiResponse({ status: 201, description: 'Maturity preview computed successfully' })
  async previewMaturity(@Body() dto: MaturityPreviewDto): Promise<{
    message: string;
    data: Record<string, unknown>;
  }> {
    const data = await this.settlementsService.previewMaturity(dto);
    return { message: 'Maturity settlement preview computed successfully', data };
  }

  @Post('maturity/generate')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Generate maturity settlement records for matured Fund Chit enrollments (Admin only)',
  })
  @ApiResponse({ status: 201, description: 'Maturity settlement generated successfully' })
  async generateMaturity(
    @Body() dto: GenerateMaturitySettlementDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{
    message: string;
    data: Awaited<ReturnType<FundChitSettlementsService['generateMaturity']>>;
  }> {
    const data = await this.settlementsService.generateMaturity(dto, actor.userId);
    return { message: 'Maturity settlement generated successfully', data };
  }

  @Get('settlements')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'List all Fund Chit settlements (Admin only)' })
  @ApiResponse({ status: 200, description: 'Settlements retrieved successfully' })
  findAll(
    @Query() query: FundChitSettlementQueryDto,
  ): Promise<PaginatedResult<Record<string, unknown>>> {
    return this.settlementsService.findAll(query);
  }

  @Get('settlements/me')
  @Roles(UserRole.MEMBER, UserRole.ADMIN)
  @ApiOperation({ summary: 'List authenticated member Fund Chit settlements' })
  @ApiResponse({ status: 200, description: 'My settlements retrieved successfully' })
  findMine(
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: FundChitSettlementQueryDto,
  ): Promise<PaginatedResult<Record<string, unknown>>> {
    return this.settlementsService.findMine(actor.userId, query);
  }

  @Get('settlements/:settlementId')
  @Roles(UserRole.ADMIN, UserRole.MEMBER)
  @ApiOperation({ summary: 'Get Fund Chit settlement details by ID' })
  @ApiParam({ name: 'settlementId', description: 'MongoDB ObjectId of settlement' })
  @ApiResponse({ status: 200, description: 'Settlement retrieved successfully' })
  async findById(
    @Param('settlementId') settlementId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: Record<string, unknown> }> {
    const data = await this.settlementsService.findById(settlementId, actor);
    return { message: 'Fund Chit settlement retrieved successfully', data };
  }

  @Post('settlements/:settlementId/review')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Review and select pending savings settlement method (Method A or B) (Admin only)',
  })
  @ApiParam({ name: 'settlementId', description: 'MongoDB ObjectId of settlement' })
  @ApiResponse({ status: 201, description: 'Settlement reviewed successfully' })
  async review(
    @Param('settlementId') settlementId: string,
    @Body() dto: ReviewSettlementDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: Record<string, unknown> }> {
    const data = await this.settlementsService.review(settlementId, dto, actor.userId);
    return { message: 'Fund Chit settlement reviewed successfully', data };
  }

  @Post('settlements/:settlementId/approve')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary:
      'Approve settlement and post non-cash savings adjustment / recognition journal (Admin only)',
  })
  @ApiParam({ name: 'settlementId', description: 'MongoDB ObjectId of settlement' })
  @ApiResponse({ status: 201, description: 'Settlement approved successfully' })
  async approve(
    @Param('settlementId') settlementId: string,
    @Body() dto: ApproveSettlementDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: Record<string, unknown> }> {
    const data = await this.settlementsService.approve(settlementId, dto, actor.userId);
    return { message: 'Fund Chit settlement approved successfully', data };
  }

  @Post('settlements/:settlementId/apply-offsets')
  @Roles(UserRole.ADMIN)
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOperation({
    summary:
      'Post non-cash offset journals reducing actual fund principal, interest & penalty receivables (Admin only)',
  })
  @ApiParam({ name: 'settlementId', description: 'MongoDB ObjectId of settlement' })
  @ApiResponse({ status: 201, description: 'Settlement offsets applied successfully' })
  async applyOffsets(
    @Param('settlementId') settlementId: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: Record<string, unknown> }> {
    const data = await this.settlementsService.applyOffsets(
      settlementId,
      idempotencyKey,
      actor.userId,
    );
    return { message: 'Settlement non-cash offsets posted successfully', data };
  }

  @Post('settlements/:settlementId/payment-preview')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Preview settlement disbursement against available term cash (Admin only)',
  })
  @ApiParam({ name: 'settlementId', description: 'MongoDB ObjectId of settlement' })
  @ApiResponse({ status: 201, description: 'Settlement payment preview computed' })
  async previewPayment(
    @Param('settlementId') settlementId: string,
    @Body() dto: SettlementPaymentPreviewDto,
  ): Promise<{ message: string; data: Record<string, unknown> }> {
    const data = await this.settlementsService.previewPayment(settlementId, dto);
    return { message: 'Settlement payment preview computed successfully', data };
  }

  @Post('settlements/:settlementId/payments')
  @Roles(UserRole.ADMIN)
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOperation({
    summary: 'Record full or partial settlement cash disbursement atomically (Admin only)',
  })
  @ApiParam({ name: 'settlementId', description: 'MongoDB ObjectId of settlement' })
  @ApiResponse({ status: 201, description: 'Settlement payment recorded successfully' })
  async recordPayment(
    @Param('settlementId') settlementId: string,
    @Body() dto: RecordSettlementPaymentDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: Record<string, unknown> }> {
    const data = await this.settlementsService.recordPayment(
      settlementId,
      dto,
      idempotencyKey,
      actor.userId,
    );
    return { message: 'Fund Chit settlement payment recorded successfully', data };
  }

  @Post('settlements/:settlementId/approve-additional-interest')
  @Roles(UserRole.ADMIN)
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOperation({
    summary:
      'Admin approves explicit additional settlement interest on pending maturity balance (Admin only)',
  })
  @ApiParam({ name: 'settlementId', description: 'MongoDB ObjectId of settlement' })
  @ApiResponse({ status: 201, description: 'Additional settlement interest approved' })
  async approveAdditionalInterest(
    @Param('settlementId') settlementId: string,
    @Body() dto: ApproveAdditionalSettlementInterestDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: Record<string, unknown> }> {
    const data = await this.settlementsService.approveAdditionalInterest(
      settlementId,
      dto,
      idempotencyKey,
      actor.userId,
    );
    return { message: 'Additional settlement interest approved successfully', data };
  }

  @Get('settlements/:settlementId/statement')
  @Roles(UserRole.ADMIN, UserRole.MEMBER)
  @ApiOperation({ summary: 'Get settlement statement and payment history' })
  @ApiParam({ name: 'settlementId', description: 'MongoDB ObjectId of settlement' })
  @ApiResponse({ status: 200, description: 'Settlement statement retrieved' })
  async getStatement(
    @Param('settlementId') settlementId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: Record<string, unknown> }> {
    const data = await this.settlementsService.getStatement(settlementId, actor);
    return { message: 'Settlement statement retrieved successfully', data };
  }
}
