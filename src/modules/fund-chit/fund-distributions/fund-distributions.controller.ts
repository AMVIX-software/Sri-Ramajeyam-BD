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
  FundDistributionQueryDto,
  PreviewFundDistributionDto,
  RecordFundDistributionDto,
} from '@/modules/fund-chit/fund-distributions/dto/fund-distribution.dto';
import {
  FundDistributionsService,
  SafeFundDisbursement,
} from '@/modules/fund-chit/fund-distributions/fund-distributions.service';
import { UserRole } from '@/modules/users/enums/user-role.enum';

@ApiTags('Fund Chit — Fund Distributions')
@ApiBearerAuth('JWT-auth')
@Controller('fund-chit/fund-agreements')
export class FundDistributionsController {
  constructor(private readonly distributionsService: FundDistributionsService) {}

  @Post(':agreementId/distribution-preview')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Preview fund distribution against available term cash & drawdown limit (Admin only)',
  })
  @ApiParam({ name: 'agreementId', description: 'MongoDB ObjectId of fund agreement' })
  @ApiResponse({ status: 201, description: 'Distribution preview computed successfully' })
  async preview(
    @Param('agreementId') agreementId: string,
    @Body() dto: PreviewFundDistributionDto,
  ): Promise<{ message: string; data: Record<string, unknown> }> {
    const data = await this.distributionsService.preview(agreementId, dto);
    return { message: 'Fund distribution preview computed successfully', data };
  }

  @Post(':agreementId/distributions')
  @Roles(UserRole.ADMIN)
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOperation({
    summary: 'Record actual full or partial fund distribution atomically (Admin only)',
  })
  @ApiParam({ name: 'agreementId', description: 'MongoDB ObjectId of fund agreement' })
  @ApiResponse({ status: 201, description: 'Fund distribution recorded successfully' })
  async distribute(
    @Param('agreementId') agreementId: string,
    @Body() dto: RecordFundDistributionDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: SafeFundDisbursement }> {
    const data = await this.distributionsService.distribute(
      agreementId,
      dto,
      idempotencyKey,
      actor.userId,
    );
    return { message: 'Fund distribution recorded successfully', data };
  }

  @Get(':agreementId/distributions')
  @Roles(UserRole.ADMIN, UserRole.MEMBER)
  @ApiOperation({ summary: 'List actual fund distributions for a fund agreement' })
  @ApiParam({ name: 'agreementId', description: 'MongoDB ObjectId of fund agreement' })
  @ApiResponse({ status: 200, description: 'Fund distributions retrieved successfully' })
  findByAgreement(
    @Param('agreementId') agreementId: string,
    @Query() query: FundDistributionQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<PaginatedResult<SafeFundDisbursement>> {
    return this.distributionsService.findByAgreement(agreementId, query, actor);
  }
}
