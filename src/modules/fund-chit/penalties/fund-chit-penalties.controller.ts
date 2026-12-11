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
  EvaluatePenaltiesDto,
  FundChitPenaltyQueryDto,
  RecordPenaltyPaymentDto,
  ReducePenaltyDto,
  ReviewEnrollmentPenaltyTreatmentDto,
  UpdatePenaltyConfigurationDto,
  WaivePenaltyDto,
} from '@/modules/fund-chit/penalties/dto/fund-chit-penalty.dto';
import {
  FundChitPenaltiesService,
  SafeFundChitPenalty,
} from '@/modules/fund-chit/penalties/fund-chit-penalties.service';
import { UserRole } from '@/modules/users/enums/user-role.enum';

@ApiTags('Fund Chit — Penalties')
@ApiBearerAuth('JWT-auth')
@Controller('fund-chit')
export class FundChitPenaltiesController {
  constructor(private readonly penaltiesService: FundChitPenaltiesService) {}

  @Get('penalties')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'List all Fund Chit penalty assessments (Admin only)' })
  @ApiResponse({ status: 200, description: 'Penalties retrieved successfully' })
  findAll(
    @Query() query: FundChitPenaltyQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<PaginatedResult<SafeFundChitPenalty>> {
    return this.penaltiesService.findAll(query, actor);
  }

  @Get('penalties/me')
  @Roles(UserRole.MEMBER, UserRole.ADMIN)
  @ApiOperation({ summary: 'List authenticated member Fund Chit penalties' })
  @ApiResponse({ status: 200, description: 'My penalties retrieved successfully' })
  findMine(
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: FundChitPenaltyQueryDto,
  ): Promise<PaginatedResult<SafeFundChitPenalty>> {
    return this.penaltiesService.findMine(actor.userId, query);
  }

  @Get('penalties/:penaltyId')
  @Roles(UserRole.ADMIN, UserRole.MEMBER)
  @ApiOperation({ summary: 'Get Fund Chit penalty assessment details by ID' })
  @ApiParam({ name: 'penaltyId', description: 'MongoDB ObjectId of penalty assessment' })
  @ApiResponse({ status: 200, description: 'Penalty retrieved successfully' })
  async findById(
    @Param('penaltyId') penaltyId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: SafeFundChitPenalty }> {
    const data = await this.penaltiesService.findById(penaltyId, actor);
    return { message: 'Fund Chit penalty retrieved successfully', data };
  }

  @Post('penalties/preview')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Preview recurring overdue penalty assessments without DB writes' })
  @ApiResponse({ status: 201, description: 'Penalty assessment preview generated' })
  async previewAssessments(@Body() dto: EvaluatePenaltiesDto): Promise<{
    message: string;
    data: Awaited<ReturnType<FundChitPenaltiesService['previewAssessments']>>;
  }> {
    const data = await this.penaltiesService.previewAssessments(dto);
    return { message: 'Fund Chit penalty preview computed successfully', data };
  }

  @Post('penalties/generate')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Idempotently assess overdue penalties per obligation per cycle (Admin only)',
  })
  @ApiResponse({ status: 201, description: 'Penalties generated successfully' })
  async generateAssessments(
    @Body() dto: EvaluatePenaltiesDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{
    message: string;
    data: Awaited<ReturnType<FundChitPenaltiesService['generateAssessments']>>;
  }> {
    const data = await this.penaltiesService.generateAssessments(dto, actor.userId);
    return { message: 'Fund Chit penalties generated successfully', data };
  }

  @Post('penalties/:penaltyId/reduce')
  @Roles(UserRole.ADMIN)
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOperation({ summary: 'Audited partial reduction of a penalty assessment (Admin only)' })
  @ApiParam({ name: 'penaltyId', description: 'MongoDB ObjectId of penalty' })
  @ApiResponse({ status: 201, description: 'Penalty reduced successfully' })
  async reducePenalty(
    @Param('penaltyId') penaltyId: string,
    @Body() dto: ReducePenaltyDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: SafeFundChitPenalty }> {
    const data = await this.penaltiesService.reducePenalty(
      penaltyId,
      dto,
      idempotencyKey,
      actor.userId,
    );
    return { message: 'Fund Chit penalty reduced successfully', data };
  }

  @Post('penalties/:penaltyId/waive')
  @Roles(UserRole.ADMIN)
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOperation({ summary: 'Audited waiver of remaining penalty balance (Admin only)' })
  @ApiParam({ name: 'penaltyId', description: 'MongoDB ObjectId of penalty' })
  @ApiResponse({ status: 201, description: 'Penalty waived successfully' })
  async waivePenalty(
    @Param('penaltyId') penaltyId: string,
    @Body() dto: WaivePenaltyDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: SafeFundChitPenalty }> {
    const data = await this.penaltiesService.waivePenalty(
      penaltyId,
      dto,
      idempotencyKey,
      actor.userId,
    );
    return { message: 'Fund Chit penalty waived successfully', data };
  }

  @Post('penalty-payments')
  @Roles(UserRole.ADMIN)
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOperation({
    summary: 'Record penalty payment allocated explicitly to specific penalties (Admin only)',
  })
  @ApiResponse({ status: 201, description: 'Penalty payment recorded successfully' })
  async recordPenaltyPayment(
    @Body() dto: RecordPenaltyPaymentDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: Record<string, unknown> }> {
    const data = await this.penaltiesService.recordPenaltyPayment(
      dto,
      idempotencyKey,
      actor.userId,
    );
    return { message: 'Fund Chit penalty payment recorded successfully', data };
  }

  @Get('terms/:termId/penalty-configuration')
  @Roles(UserRole.ADMIN, UserRole.MEMBER)
  @ApiOperation({ summary: 'Get versioned penalty configuration history for a Fund Chit term' })
  @ApiParam({ name: 'termId', description: 'MongoDB ObjectId of Fund Chit term' })
  @ApiResponse({ status: 200, description: 'Penalty configuration retrieved successfully' })
  async getPenaltyConfiguration(
    @Param('termId') termId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{
    message: string;
    data: Awaited<ReturnType<FundChitPenaltiesService['getPenaltyConfigurationHistory']>>;
  }> {
    const data = await this.penaltiesService.getPenaltyConfigurationHistory(termId, actor);
    return { message: 'Penalty configuration history retrieved successfully', data };
  }

  @Post('terms/:termId/penalty-configuration')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Update penalty amount for future cycles without affecting historical penalties',
  })
  @ApiParam({ name: 'termId', description: 'MongoDB ObjectId of Fund Chit term' })
  @ApiResponse({ status: 201, description: 'Penalty configuration updated successfully' })
  async updatePenaltyConfiguration(
    @Param('termId') termId: string,
    @Body() dto: UpdatePenaltyConfigurationDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: Record<string, unknown> }> {
    const data = await this.penaltiesService.updatePenaltyConfiguration(termId, dto, actor.userId);
    return { message: 'Penalty configuration updated for future cycles', data };
  }

  @Post('enrollments/:enrollmentId/review-late-joining-penalty')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Admin review for late-joining penalty treatment on an enrollment',
  })
  @ApiParam({ name: 'enrollmentId', description: 'MongoDB ObjectId of enrollment' })
  @ApiResponse({ status: 201, description: 'Late-joining penalty review recorded' })
  async reviewLateJoiningPenalty(
    @Param('enrollmentId') enrollmentId: string,
    @Body() dto: ReviewEnrollmentPenaltyTreatmentDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: Record<string, unknown> }> {
    const data = await this.penaltiesService.reviewLateJoiningPenalty(
      enrollmentId,
      dto,
      actor.userId,
    );
    return { message: 'Late-joining penalty treatment reviewed successfully', data };
  }

  @Post('enrollments/:enrollmentId/review-post-maturity-penalty')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Admin review for post-maturity savings penalty treatment on an enrollment',
  })
  @ApiParam({ name: 'enrollmentId', description: 'MongoDB ObjectId of enrollment' })
  @ApiResponse({ status: 201, description: 'Post-maturity penalty review recorded' })
  async reviewPostMaturityPenalty(
    @Param('enrollmentId') enrollmentId: string,
    @Body() dto: ReviewEnrollmentPenaltyTreatmentDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: Record<string, unknown> }> {
    const data = await this.penaltiesService.reviewPostMaturityPenalty(
      enrollmentId,
      dto,
      actor.userId,
    );
    return { message: 'Post-maturity penalty treatment reviewed successfully', data };
  }
}
