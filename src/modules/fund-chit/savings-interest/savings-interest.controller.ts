import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { Roles } from '@/common/decorators/roles.decorator';
import { PaginatedResult } from '@/common/interceptors/response.interceptor';
import { AuthenticatedUser } from '@/common/types/authenticated-user.types';
import {
  CalculateSavingsInterestDto,
  ReviewSavingsInterestCalculationDto,
  SavingsInterestQueryDto,
} from '@/modules/fund-chit/savings-interest/dto/savings-interest.dto';
import { SavingsInterestService } from '@/modules/fund-chit/savings-interest/savings-interest.service';
import { UserRole } from '@/modules/users/enums/user-role.enum';

@ApiTags('Fund Chit — Savings Interest')
@ApiBearerAuth('JWT-auth')
@Controller('fund-chit/savings-interest')
export class SavingsInterestController {
  constructor(private readonly savingsInterestService: SavingsInterestService) {}

  @Post('preview')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Preview cycle-weighted savings interest calculation without DB writes (Admin only)',
  })
  @ApiResponse({ status: 201, description: 'Savings interest preview computed successfully' })
  async preview(@Body() dto: CalculateSavingsInterestDto): Promise<{
    message: string;
    data: Record<string, unknown>;
  }> {
    const data = await this.savingsInterestService.preview(dto);
    return { message: 'Savings interest preview computed successfully', data };
  }

  @Post('calculate')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Compute and persist auditable savings interest calculation snapshot (Admin only)',
  })
  @ApiResponse({ status: 201, description: 'Savings interest calculation snapshot created' })
  async calculate(
    @Body() dto: CalculateSavingsInterestDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: Record<string, unknown> }> {
    const data = await this.savingsInterestService.calculateAndSave(dto, actor.userId);
    return { message: 'Savings interest calculated and snapshot saved', data };
  }

  @Get('calculations')
  @Roles(UserRole.ADMIN, UserRole.MEMBER)
  @ApiOperation({ summary: 'List savings interest calculation snapshots' })
  @ApiResponse({ status: 200, description: 'Savings interest calculations retrieved' })
  findAll(
    @Query() query: SavingsInterestQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<PaginatedResult<Record<string, unknown>>> {
    return this.savingsInterestService.findAll(query, actor);
  }

  @Get('calculations/:calculationId')
  @Roles(UserRole.ADMIN, UserRole.MEMBER)
  @ApiOperation({ summary: 'Get savings interest calculation snapshot by ID' })
  @ApiParam({ name: 'calculationId', description: 'MongoDB ObjectId of calculation snapshot' })
  @ApiResponse({ status: 200, description: 'Savings interest calculation retrieved' })
  async findById(
    @Param('calculationId') calculationId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: Record<string, unknown> }> {
    const data = await this.savingsInterestService.findById(calculationId, actor);
    return { message: 'Savings interest calculation retrieved successfully', data };
  }

  @Post('calculations/:calculationId/review')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary:
      'Admin review of late/unpaid installment savings interest eligibility weights (Admin only)',
  })
  @ApiParam({ name: 'calculationId', description: 'MongoDB ObjectId of calculation snapshot' })
  @ApiResponse({ status: 201, description: 'Savings interest eligibility reviewed' })
  async review(
    @Param('calculationId') calculationId: string,
    @Body() dto: ReviewSavingsInterestCalculationDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: Record<string, unknown> }> {
    const data = await this.savingsInterestService.reviewEligibility(
      calculationId,
      dto,
      actor.userId,
    );
    return { message: 'Savings interest eligibility reviewed successfully', data };
  }
}
