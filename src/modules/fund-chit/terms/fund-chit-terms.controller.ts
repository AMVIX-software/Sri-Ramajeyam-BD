import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { Roles } from '@/common/decorators/roles.decorator';
import { PaginatedResult } from '@/common/interceptors/response.interceptor';
import { AuthenticatedUser } from '@/common/types/authenticated-user.types';
import {
  ActivateFundChitTermDto,
  CreateFundChitTermDto,
  FundChitTermQueryDto,
  RenewFundChitTermDto,
  TermActionReasonDto,
  UpdateFundChitTermDto,
} from '@/modules/fund-chit/terms/dto/fund-chit-term.dto';
import {
  FundChitTermsService,
  SafeFundChitTerm,
} from '@/modules/fund-chit/terms/fund-chit-terms.service';
import { TermFundBalanceView } from '@/modules/ledger/types/ledger.types';
import { UserRole } from '@/modules/users/enums/user-role.enum';

@ApiTags('Fund Chit — Terms & Renewal')
@ApiBearerAuth('JWT-auth')
@Controller('fund-chit')
export class FundChitTermsController {
  constructor(private readonly termsService: FundChitTermsService) {}

  @Post('groups/:groupId/terms')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Create a new DRAFT financial term for a Fund Chit group (Admin only)' })
  @ApiParam({ name: 'groupId', description: 'MongoDB ObjectId of Fund Chit group' })
  @ApiResponse({ status: 201, description: 'Fund Chit term created successfully' })
  async createForGroup(
    @Param('groupId') groupId: string,
    @Body() dto: CreateFundChitTermDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: SafeFundChitTerm }> {
    const data = await this.termsService.createForGroup(groupId, dto, actor.userId);
    return { message: 'Fund Chit term created successfully', data };
  }

  @Get('groups/:groupId/terms')
  @Roles(UserRole.ADMIN, UserRole.MEMBER)
  @ApiOperation({ summary: 'List terms for a Fund Chit group' })
  @ApiParam({ name: 'groupId', description: 'MongoDB ObjectId of Fund Chit group' })
  @ApiResponse({ status: 200, description: 'Fund Chit terms retrieved successfully' })
  findByGroup(
    @Param('groupId') groupId: string,
    @Query() query: FundChitTermQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<PaginatedResult<SafeFundChitTerm>> {
    return this.termsService.findByGroup(groupId, query, actor);
  }

  @Get('terms/:termId')
  @Roles(UserRole.ADMIN, UserRole.MEMBER)
  @ApiOperation({ summary: 'Get Fund Chit term configuration and lifecycle status' })
  @ApiParam({ name: 'termId', description: 'MongoDB ObjectId of Fund Chit term' })
  @ApiResponse({ status: 200, description: 'Fund Chit term retrieved successfully' })
  async findById(
    @Param('termId') termId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: SafeFundChitTerm }> {
    const data = await this.termsService.findById(termId, actor);
    return { message: 'Fund Chit term retrieved successfully', data };
  }

  @Patch('terms/:termId')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Update a DRAFT Fund Chit term configuration (Admin only)' })
  @ApiParam({ name: 'termId', description: 'MongoDB ObjectId of Fund Chit term' })
  @ApiResponse({ status: 200, description: 'Fund Chit term updated successfully' })
  async update(
    @Param('termId') termId: string,
    @Body() dto: UpdateFundChitTermDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: SafeFundChitTerm }> {
    const data = await this.termsService.update(termId, dto, actor.userId);
    return { message: 'Fund Chit term updated successfully', data };
  }

  @Post('terms/:termId/activate')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Activate a DRAFT Fund Chit term and lock savings rate & duration' })
  @ApiParam({ name: 'termId', description: 'MongoDB ObjectId of Fund Chit term' })
  @ApiResponse({ status: 201, description: 'Fund Chit term activated successfully' })
  async activate(
    @Param('termId') termId: string,
    @Body() dto: ActivateFundChitTermDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: SafeFundChitTerm }> {
    const data = await this.termsService.activate(termId, actor.userId, dto.activationNotes);
    return { message: 'Fund Chit term activated successfully', data };
  }

  @Post('terms/:termId/mature')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Mark an ACTIVE Fund Chit term as MATURED (Admin only)' })
  @ApiParam({ name: 'termId', description: 'MongoDB ObjectId of Fund Chit term' })
  @ApiResponse({ status: 201, description: 'Fund Chit term matured successfully' })
  async mature(
    @Param('termId') termId: string,
    @Body() dto: TermActionReasonDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: SafeFundChitTerm }> {
    const data = await this.termsService.mature(termId, dto, actor.userId);
    return { message: 'Fund Chit term marked as MATURED', data };
  }

  @Post('terms/:termId/close')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Financially close a MATURED term after all settlements and agreements are settled',
  })
  @ApiParam({ name: 'termId', description: 'MongoDB ObjectId of Fund Chit term' })
  @ApiResponse({ status: 201, description: 'Fund Chit term closed successfully' })
  async close(
    @Param('termId') termId: string,
    @Body() dto: TermActionReasonDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: SafeFundChitTerm }> {
    const data = await this.termsService.close(termId, dto, actor.userId);
    return { message: 'Fund Chit term financially closed', data };
  }

  @Post('terms/:termId/renew')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary:
      'Renew group into a new consecutive term while preserving previous term settlements and liabilities intact',
  })
  @ApiParam({ name: 'termId', description: 'MongoDB ObjectId of previous matured Fund Chit term' })
  @ApiResponse({ status: 201, description: 'New Fund Chit term created via renewal' })
  async renew(
    @Param('termId') termId: string,
    @Body() dto: RenewFundChitTermDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: SafeFundChitTerm }> {
    const data = await this.termsService.renew(termId, dto, actor.userId);
    return { message: 'Fund Chit term renewed into a new term successfully', data };
  }

  @Get('terms/:termId/summary')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Get comprehensive financial and participation summary for a term' })
  @ApiParam({ name: 'termId', description: 'MongoDB ObjectId of Fund Chit term' })
  @ApiResponse({ status: 200, description: 'Term summary retrieved successfully' })
  async getSummary(
    @Param('termId') termId: string,
  ): Promise<{ message: string; data: Record<string, unknown> }> {
    const data = await this.termsService.getSummary(termId);
    return { message: 'Fund Chit term summary retrieved successfully', data };
  }

  @Get('terms/:termId/fund-balance')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Get strict term-level cash balance and available funds for a Fund Chit term',
  })
  @ApiParam({ name: 'termId', description: 'MongoDB ObjectId of Fund Chit term' })
  @ApiResponse({ status: 200, description: 'Term fund balance retrieved successfully' })
  async getFundBalance(
    @Param('termId') termId: string,
  ): Promise<{ message: string; data: TermFundBalanceView }> {
    const data = await this.termsService.getFundBalance(termId);
    return { message: 'Fund Chit term fund balance retrieved successfully', data };
  }
}
