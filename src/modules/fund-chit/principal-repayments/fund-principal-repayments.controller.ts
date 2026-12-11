import { Body, Controller, Get, Headers, Param, Post } from '@nestjs/common';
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
import { AuthenticatedUser } from '@/common/types/authenticated-user.types';
import {
  PreviewPrincipalRepaymentDto,
  RecordPrincipalRepaymentDto,
} from '@/modules/fund-chit/principal-repayments/dto/fund-principal-repayment.dto';
import {
  FundPrincipalRepaymentsService,
  SafeFundPrincipalRepayment,
} from '@/modules/fund-chit/principal-repayments/fund-principal-repayments.service';
import { UserRole } from '@/modules/users/enums/user-role.enum';

@ApiTags('Fund Chit — Principal Repayments')
@ApiBearerAuth('JWT-auth')
@Controller('fund-chit')
export class FundPrincipalRepaymentsController {
  constructor(private readonly repaymentsService: FundPrincipalRepaymentsService) {}

  @Post('principal-repayments/preview')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Preview principal repayment allocation without DB writes (Admin only)',
  })
  @ApiResponse({ status: 201, description: 'Principal repayment preview computed successfully' })
  async preview(@Body() dto: PreviewPrincipalRepaymentDto): Promise<{
    message: string;
    data: Record<string, unknown>;
  }> {
    const data = await this.repaymentsService.preview(dto);
    return { message: 'Principal repayment preview computed successfully', data };
  }

  @Post('principal-repayments')
  @Roles(UserRole.ADMIN)
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOperation({
    summary:
      'Record partial or full principal repayment atomically (reduces interest from next cycle)',
  })
  @ApiResponse({ status: 201, description: 'Principal repayment recorded successfully' })
  async repay(
    @Body() dto: RecordPrincipalRepaymentDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{
    message: string;
    data: Awaited<ReturnType<FundPrincipalRepaymentsService['repay']>>;
  }> {
    const data = await this.repaymentsService.repay(dto, idempotencyKey, actor.userId);
    return { message: 'Principal repayment recorded successfully', data };
  }

  @Get('fund-agreements/:agreementId/repayments')
  @Roles(UserRole.ADMIN, UserRole.MEMBER)
  @ApiOperation({ summary: 'List principal repayments for a fund agreement' })
  @ApiParam({ name: 'agreementId', description: 'MongoDB ObjectId of fund agreement' })
  @ApiResponse({ status: 200, description: 'Principal repayments retrieved successfully' })
  async findByAgreement(
    @Param('agreementId') agreementId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: SafeFundPrincipalRepayment[] }> {
    const data = await this.repaymentsService.findByAgreement(agreementId, actor);
    return { message: 'Principal repayments retrieved successfully', data };
  }

  @Get('fund-agreements/:agreementId/statement')
  @Roles(UserRole.ADMIN, UserRole.MEMBER)
  @ApiOperation({
    summary: 'Get complete statement (distributions, repayments & interest) for a fund agreement',
  })
  @ApiParam({ name: 'agreementId', description: 'MongoDB ObjectId of fund agreement' })
  @ApiResponse({ status: 200, description: 'Fund agreement statement retrieved successfully' })
  async getStatement(
    @Param('agreementId') agreementId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: Record<string, unknown> }> {
    const data = await this.repaymentsService.getAgreementStatement(agreementId, actor);
    return { message: 'Fund agreement statement retrieved successfully', data };
  }
}
