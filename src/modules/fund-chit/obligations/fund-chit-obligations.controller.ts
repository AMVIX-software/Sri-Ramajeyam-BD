import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { Roles } from '@/common/decorators/roles.decorator';
import { PaginatedResult } from '@/common/interceptors/response.interceptor';
import { AuthenticatedUser } from '@/common/types/authenticated-user.types';
import {
  FundChitObligationQueryDto,
  GenerateFundChitObligationsDto,
  ReviewLatePaymentDto,
} from '@/modules/fund-chit/obligations/dto/fund-chit-obligation.dto';
import {
  FundChitObligationsService,
  SafeFundChitObligation,
} from '@/modules/fund-chit/obligations/fund-chit-obligations.service';
import { UserRole } from '@/modules/users/enums/user-role.enum';

@ApiTags('Fund Chit — Savings Obligations')
@ApiBearerAuth('JWT-auth')
@Controller('fund-chit/obligations')
export class FundChitObligationsController {
  constructor(private readonly obligationsService: FundChitObligationsService) {}

  @Post('generate')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary:
      'Idempotently generate savings installment obligations for an ACTIVE term (Admin only)',
  })
  @ApiResponse({ status: 201, description: 'Savings obligations generated successfully' })
  async generate(
    @Body() dto: GenerateFundChitObligationsDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{
    message: string;
    data: Awaited<ReturnType<FundChitObligationsService['generate']>>;
  }> {
    const data = await this.obligationsService.generate(dto, actor.userId);
    return { message: 'Savings obligations generated successfully', data };
  }

  @Get()
  @Roles(UserRole.ADMIN, UserRole.MEMBER)
  @ApiOperation({ summary: 'List savings installment obligations (Member sees own only)' })
  @ApiResponse({ status: 200, description: 'Savings obligations retrieved successfully' })
  findAll(
    @Query() query: FundChitObligationQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<PaginatedResult<SafeFundChitObligation>> {
    return this.obligationsService.findAll(query, actor);
  }

  @Get(':obligationId')
  @Roles(UserRole.ADMIN, UserRole.MEMBER)
  @ApiOperation({ summary: 'Get a savings obligation by ID' })
  @ApiParam({ name: 'obligationId', description: 'MongoDB ObjectId of savings obligation' })
  @ApiResponse({ status: 200, description: 'Savings obligation retrieved successfully' })
  async findById(
    @Param('obligationId') obligationId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: SafeFundChitObligation }> {
    const data = await this.obligationsService.findById(obligationId, actor);
    return { message: 'Savings obligation retrieved successfully', data };
  }

  @Post(':obligationId/review-late-payment')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Admin review for late first partial payment made after existing effective deadline',
  })
  @ApiParam({ name: 'obligationId', description: 'MongoDB ObjectId of savings obligation' })
  @ApiResponse({ status: 201, description: 'Late payment review recorded successfully' })
  async reviewLatePayment(
    @Param('obligationId') obligationId: string,
    @Body() dto: ReviewLatePaymentDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: SafeFundChitObligation }> {
    const data = await this.obligationsService.reviewLatePayment(obligationId, dto, actor.userId);
    return { message: 'Late payment review recorded successfully', data };
  }
}
