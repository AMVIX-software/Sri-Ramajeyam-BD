import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { Roles } from '@/common/decorators/roles.decorator';
import { PaginatedResult } from '@/common/interceptors/response.interceptor';
import { AuthenticatedUser } from '@/common/types/authenticated-user.types';
import {
  AcceptCloseDrawdownDto,
  ChangeFundInterestRateDto,
  CloseFundAgreementDto,
  FundAgreementQueryDto,
  RequestCloseDrawdownDto,
} from '@/modules/fund-chit/fund-agreements/dto/fund-agreement.dto';
import {
  FundAgreementsService,
  SafeFundAgreement,
} from '@/modules/fund-chit/fund-agreements/fund-agreements.service';
import { UserRole } from '@/modules/users/enums/user-role.enum';

@ApiTags('Fund Chit — Fund Agreements')
@ApiBearerAuth('JWT-auth')
@Controller('fund-chit/fund-agreements')
export class FundAgreementsController {
  constructor(private readonly agreementsService: FundAgreementsService) {}

  @Get()
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'List all fund agreements (Admin only)' })
  @ApiResponse({ status: 200, description: 'Fund agreements retrieved successfully' })
  findAll(@Query() query: FundAgreementQueryDto): Promise<PaginatedResult<SafeFundAgreement>> {
    return this.agreementsService.findAll(query);
  }

  @Get('me')
  @Roles(UserRole.MEMBER, UserRole.ADMIN)
  @ApiOperation({ summary: 'List authenticated member fund agreements' })
  @ApiResponse({ status: 200, description: 'My fund agreements retrieved successfully' })
  findMine(
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: FundAgreementQueryDto,
  ): Promise<PaginatedResult<SafeFundAgreement>> {
    return this.agreementsService.findMine(actor.userId, query);
  }

  @Get(':agreementId')
  @Roles(UserRole.ADMIN, UserRole.MEMBER)
  @ApiOperation({ summary: 'Get fund agreement details by ID' })
  @ApiParam({ name: 'agreementId', description: 'MongoDB ObjectId of fund agreement' })
  @ApiResponse({ status: 200, description: 'Fund agreement retrieved successfully' })
  async findById(
    @Param('agreementId') agreementId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: SafeFundAgreement }> {
    const data = await this.agreementsService.findById(agreementId, actor);
    return { message: 'Fund agreement retrieved successfully', data };
  }

  @Post(':agreementId/change-interest')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Modify fund agreement interest rate for future cycles only (Admin only)',
  })
  @ApiParam({ name: 'agreementId', description: 'MongoDB ObjectId of fund agreement' })
  @ApiResponse({ status: 201, description: 'Fund agreement interest terms updated' })
  async changeInterestRate(
    @Param('agreementId') agreementId: string,
    @Body() dto: ChangeFundInterestRateDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: SafeFundAgreement }> {
    const data = await this.agreementsService.changeInterestRate(agreementId, dto, actor.userId);
    return { message: 'Fund agreement interest rate modified for future cycles', data };
  }

  @Get(':agreementId/terms-history')
  @Roles(UserRole.ADMIN, UserRole.MEMBER)
  @ApiOperation({ summary: 'Get versioned interest terms history for a fund agreement' })
  @ApiParam({ name: 'agreementId', description: 'MongoDB ObjectId of fund agreement' })
  @ApiResponse({ status: 200, description: 'Agreement terms history retrieved successfully' })
  async getTermsHistory(
    @Param('agreementId') agreementId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: Array<Record<string, unknown>> }> {
    const data = await this.agreementsService.getTermsHistory(agreementId, actor);
    return { message: 'Agreement terms history retrieved successfully', data };
  }

  @Post(':agreementId/request-close-drawdown')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Request member acceptance to cancel remaining undistributed principal (Admin only)',
  })
  @ApiParam({ name: 'agreementId', description: 'MongoDB ObjectId of fund agreement' })
  @ApiResponse({ status: 201, description: 'Drawdown closure requested' })
  async requestCloseDrawdown(
    @Param('agreementId') agreementId: string,
    @Body() dto: RequestCloseDrawdownDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: SafeFundAgreement }> {
    const data = await this.agreementsService.requestCloseDrawdown(agreementId, dto, actor.userId);
    return { message: 'Drawdown closure requested; awaiting member acceptance', data };
  }

  @Post(':agreementId/accept-close-drawdown')
  @Roles(UserRole.MEMBER, UserRole.ADMIN)
  @ApiOperation({ summary: 'Member accepts cancellation of remaining undistributed principal' })
  @ApiParam({ name: 'agreementId', description: 'MongoDB ObjectId of fund agreement' })
  @ApiResponse({ status: 201, description: 'Drawdown closure accepted and finalized' })
  async acceptCloseDrawdown(
    @Param('agreementId') agreementId: string,
    @Body() dto: AcceptCloseDrawdownDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: SafeFundAgreement }> {
    const data = await this.agreementsService.acceptCloseDrawdown(agreementId, dto, actor);
    return { message: 'Drawdown closed with member acceptance', data };
  }

  @Post(':agreementId/close')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Financially close a fund agreement after principal, interest & penalties are zero',
  })
  @ApiParam({ name: 'agreementId', description: 'MongoDB ObjectId of fund agreement' })
  @ApiResponse({ status: 201, description: 'Fund agreement closed successfully' })
  async closeAgreement(
    @Param('agreementId') agreementId: string,
    @Body() dto: CloseFundAgreementDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: SafeFundAgreement }> {
    const data = await this.agreementsService.closeAgreement(agreementId, dto, actor.userId);
    return { message: 'Fund agreement closed successfully', data };
  }
}
