import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { Roles } from '@/common/decorators/roles.decorator';
import { AuthenticatedUser } from '@/common/types/authenticated-user.types';
import {
  FundChitReportQueryDto,
  MemberStatementQueryDto,
} from '@/modules/fund-chit/reports/dto/fund-chit-report.dto';
import { FundChitReportsService } from '@/modules/fund-chit/reports/fund-chit-reports.service';
import { UserRole } from '@/modules/users/enums/user-role.enum';

@ApiTags('Fund Chit — Reports & Member Statements')
@ApiBearerAuth('JWT-auth')
@Controller('fund-chit')
export class FundChitReportsController {
  constructor(private readonly reportsService: FundChitReportsService) {}

  @Get('reports/groups')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Fund Chit groups dashboard and financial summary report (Admin only)' })
  @ApiResponse({ status: 200, description: 'Groups report retrieved successfully' })
  async getGroupsReport(
    @Query() query: FundChitReportQueryDto,
  ): Promise<{ message: string; data: Record<string, unknown> }> {
    const data = await this.reportsService.getGroupsReport(query);
    return { message: 'Fund Chit groups report retrieved successfully', data };
  }

  @Get('reports/terms')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Fund Chit terms report (Admin only)' })
  async getTermsReport(
    @Query() query: FundChitReportQueryDto,
  ): Promise<{ message: string; data: Record<string, unknown> }> {
    const data = await this.reportsService.getTermsReport(query);
    return { message: 'Fund Chit terms report retrieved successfully', data };
  }

  @Get('reports/collections')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Fund Chit savings collections report (Admin only)' })
  async getCollectionsReport(
    @Query() query: FundChitReportQueryDto,
  ): Promise<{ message: string; data: Record<string, unknown> }> {
    const data = await this.reportsService.getCollectionsReport(query);
    return { message: 'Fund Chit collections report retrieved successfully', data };
  }

  @Get('reports/outstanding-savings')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Fund Chit outstanding savings report (Admin only)' })
  async getOutstandingSavingsReport(
    @Query() query: FundChitReportQueryDto,
  ): Promise<{ message: string; data: Record<string, unknown> }> {
    const data = await this.reportsService.getOutstandingSavingsReport(query);
    return { message: 'Fund Chit outstanding savings report retrieved successfully', data };
  }

  @Get('reports/penalties')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Fund Chit penalties assessed, paid & waived report (Admin only)' })
  async getPenaltiesReport(
    @Query() query: FundChitReportQueryDto,
  ): Promise<{ message: string; data: Record<string, unknown> }> {
    const data = await this.reportsService.getPenaltiesReport(query);
    return { message: 'Fund Chit penalties report retrieved successfully', data };
  }

  @Get('reports/fund-distributions')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Fund Chit fund distributions report (Admin only)' })
  async getFundDistributionsReport(
    @Query() query: FundChitReportQueryDto,
  ): Promise<{ message: string; data: Record<string, unknown> }> {
    const data = await this.reportsService.getFundDistributionsReport(query);
    return { message: 'Fund Chit fund distributions report retrieved successfully', data };
  }

  @Get('reports/fund-interest')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Fund Chit accrued & collected fund interest report (Admin only)' })
  async getFundInterestReport(
    @Query() query: FundChitReportQueryDto,
  ): Promise<{ message: string; data: Record<string, unknown> }> {
    const data = await this.reportsService.getFundInterestReport(query);
    return { message: 'Fund Chit fund interest report retrieved successfully', data };
  }

  @Get('reports/principal-repayments')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Fund Chit principal repayments report (Admin only)' })
  async getPrincipalRepaymentsReport(
    @Query() query: FundChitReportQueryDto,
  ): Promise<{ message: string; data: Record<string, unknown> }> {
    const data = await this.reportsService.getPrincipalRepaymentsReport(query);
    return { message: 'Fund Chit principal repayments report retrieved successfully', data };
  }

  @Get('reports/member-benefits')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Fund Chit calculated vs approved member benefits report (Admin only)' })
  async getMemberBenefitsReport(
    @Query() query: FundChitReportQueryDto,
  ): Promise<{ message: string; data: Record<string, unknown> }> {
    const data = await this.reportsService.getMemberBenefitsReport(query);
    return { message: 'Fund Chit member benefits report retrieved successfully', data };
  }

  @Get('reports/maturity')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Fund Chit maturity settlements report (Admin only)' })
  async getMaturityReport(
    @Query() query: FundChitReportQueryDto,
  ): Promise<{ message: string; data: Record<string, unknown> }> {
    const data = await this.reportsService.getMaturityReport(query);
    return { message: 'Fund Chit maturity report retrieved successfully', data };
  }

  @Get('reports/early-exits')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Fund Chit early exits report (Admin only)' })
  async getEarlyExitsReport(
    @Query() query: FundChitReportQueryDto,
  ): Promise<{ message: string; data: Record<string, unknown> }> {
    const data = await this.reportsService.getEarlyExitsReport(query);
    return { message: 'Fund Chit early exits report retrieved successfully', data };
  }

  @Get('reports/renewals')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Fund Chit term renewals and prior pending liabilities report (Admin only)',
  })
  async getRenewalsReport(
    @Query() query: FundChitReportQueryDto,
  ): Promise<{ message: string; data: Record<string, unknown> }> {
    const data = await this.reportsService.getRenewalsReport(query);
    return { message: 'Fund Chit renewals report retrieved successfully', data };
  }

  @Get('reports/cash-flow')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Fund Chit cash flow report (Admin only)' })
  async getCashFlowReport(
    @Query() query: FundChitReportQueryDto,
  ): Promise<{ message: string; data: Record<string, unknown> }> {
    const data = await this.reportsService.getCashFlowReport(query);
    return { message: 'Fund Chit cash flow report retrieved successfully', data };
  }

  @Get('reports/profit-loss')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Fund Chit accrued vs collected income, expenses & net profit report (Admin only)',
  })
  async getProfitLossReport(
    @Query() query: FundChitReportQueryDto,
  ): Promise<{ message: string; data: Record<string, unknown> }> {
    const data = await this.reportsService.getProfitLossReport(query);
    return { message: 'Fund Chit profit & loss report retrieved successfully', data };
  }

  @Get('reports/financial-liabilities')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Fund Chit financial liabilities summary report (Admin only)' })
  async getFinancialLiabilitiesReport(
    @Query() query: FundChitReportQueryDto,
  ): Promise<{ message: string; data: Record<string, unknown> }> {
    const data = await this.reportsService.getFinancialLiabilitiesReport(query);
    return { message: 'Fund Chit financial liabilities report retrieved successfully', data };
  }

  @Get('reports/reconciliation')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary:
      'Read-only Fund Chit financial reconciliation check across all records & ledger (Admin only)',
  })
  async runReconciliation(): Promise<{ message: string; data: Record<string, unknown> }> {
    const data = await this.reportsService.runReconciliation();
    return { message: 'Fund Chit reconciliation completed', data };
  }

  @Get('members/me/summary')
  @Roles(UserRole.MEMBER, UserRole.ADMIN)
  @ApiOperation({ summary: 'Get authenticated member Fund Chit summary' })
  async getMySummary(
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: Record<string, unknown> }> {
    const data = await this.reportsService.getMySummary(actor.userId);
    return { message: 'Member Fund Chit summary retrieved successfully', data };
  }

  @Get('members/me/statement')
  @Roles(UserRole.MEMBER, UserRole.ADMIN)
  @ApiOperation({
    summary: 'Get authenticated member full Fund Chit statement with filters',
  })
  async getMyStatement(
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: MemberStatementQueryDto,
  ): Promise<{ message: string; data: Record<string, unknown> }> {
    const data = await this.reportsService.getMyStatement(actor.userId, query);
    return { message: 'Member Fund Chit statement retrieved successfully', data };
  }
}
