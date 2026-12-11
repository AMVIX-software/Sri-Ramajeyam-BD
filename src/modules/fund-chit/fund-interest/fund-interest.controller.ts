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
  FundInterestDueQueryDto,
  GenerateFundInterestDto,
  PreviewFundInterestPaymentDto,
  RecordFundInterestPaymentDto,
} from '@/modules/fund-chit/fund-interest/dto/fund-interest.dto';
import {
  FundInterestService,
  SafeFundInterestDue,
} from '@/modules/fund-chit/fund-interest/fund-interest.service';
import { UserRole } from '@/modules/users/enums/user-role.enum';

@ApiTags('Fund Chit — Fund Interest')
@ApiBearerAuth('JWT-auth')
@Controller('fund-chit')
export class FundInterestController {
  constructor(private readonly interestService: FundInterestService) {}

  @Post('fund-interest/preview')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Preview cycle-based reducing balance fund interest without DB writes (Admin only)',
  })
  @ApiResponse({ status: 201, description: 'Fund interest preview computed successfully' })
  async previewGeneration(@Body() dto: GenerateFundInterestDto): Promise<{
    message: string;
    data: Awaited<ReturnType<FundInterestService['previewGeneration']>>;
  }> {
    const data = await this.interestService.previewGeneration(dto);
    return { message: 'Fund interest preview generated successfully', data };
  }

  @Post('fund-interest/generate')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Idempotently generate cycle-based reducing balance fund interest dues (Admin only)',
  })
  @ApiResponse({ status: 201, description: 'Fund interest dues generated successfully' })
  async generate(
    @Body() dto: GenerateFundInterestDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{
    message: string;
    data: Awaited<ReturnType<FundInterestService['generate']>>;
  }> {
    const data = await this.interestService.generate(dto, actor.userId);
    return { message: 'Fund interest dues generated successfully', data };
  }

  @Get('fund-interest/dues')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'List all fund interest dues (Admin only)' })
  @ApiResponse({ status: 200, description: 'Fund interest dues retrieved successfully' })
  findDues(
    @Query() query: FundInterestDueQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<PaginatedResult<SafeFundInterestDue>> {
    return this.interestService.findDues(query, actor);
  }

  @Get('fund-interest/dues/me')
  @Roles(UserRole.MEMBER, UserRole.ADMIN)
  @ApiOperation({ summary: 'List authenticated member fund interest dues' })
  @ApiResponse({ status: 200, description: 'My fund interest dues retrieved successfully' })
  findMyDues(
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: FundInterestDueQueryDto,
  ): Promise<PaginatedResult<SafeFundInterestDue>> {
    return this.interestService.findMyDues(actor.userId, query);
  }

  @Get('fund-agreements/:agreementId/interest-dues')
  @Roles(UserRole.ADMIN, UserRole.MEMBER)
  @ApiOperation({ summary: 'List fund interest dues for a fund agreement' })
  @ApiParam({ name: 'agreementId', description: 'MongoDB ObjectId of fund agreement' })
  @ApiResponse({ status: 200, description: 'Agreement interest dues retrieved successfully' })
  findByAgreement(
    @Param('agreementId') agreementId: string,
    @Query() query: FundInterestDueQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<PaginatedResult<SafeFundInterestDue>> {
    return this.interestService.findByAgreement(agreementId, query, actor);
  }

  @Get('fund-agreements/:agreementId/interest-payments')
  @Roles(UserRole.ADMIN, UserRole.MEMBER)
  @ApiOperation({ summary: 'List fund interest payments for a fund agreement' })
  @ApiParam({ name: 'agreementId', description: 'MongoDB ObjectId of fund agreement' })
  @ApiResponse({ status: 200, description: 'Agreement interest payments retrieved successfully' })
  async findPaymentsByAgreement(
    @Param('agreementId') agreementId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: Array<Record<string, unknown>> }> {
    const data = await this.interestService.findPaymentsByAgreement(agreementId, actor);
    return { message: 'Agreement interest payments retrieved successfully', data };
  }

  @Post('fund-interest/payments/preview')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Preview fund interest payment allocation (Admin only)' })
  @ApiResponse({ status: 201, description: 'Fund interest payment preview generated' })
  async previewPayment(@Body() dto: PreviewFundInterestPaymentDto): Promise<{
    message: string;
    data: Record<string, unknown>;
  }> {
    const data = await this.interestService.previewInterestPayment(dto);
    return { message: 'Fund interest payment preview computed successfully', data };
  }

  @Post('fund-interest/payments')
  @Roles(UserRole.ADMIN)
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOperation({
    summary: 'Record confirmed fund interest payment atomically (Admin only)',
  })
  @ApiResponse({ status: 201, description: 'Fund interest payment recorded successfully' })
  async recordPayment(
    @Body() dto: RecordFundInterestPaymentDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: Record<string, unknown> }> {
    const data = await this.interestService.recordInterestPayment(
      dto,
      idempotencyKey,
      actor.userId,
    );
    return { message: 'Fund interest payment recorded successfully', data };
  }
}
