import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { Roles } from '@/common/decorators/roles.decorator';
import { AuthenticatedUser } from '@/common/types/authenticated-user.types';
import { DashboardQueryDto } from '@/modules/dashboard/dto/dashboard-query.dto';
import {
  AdminDashboardOverview,
  AdminDashboardService,
} from '@/modules/dashboard/services/admin-dashboard.service';
import {
  MemberDashboardOverview,
  MemberDashboardService,
} from '@/modules/dashboard/services/member-dashboard.service';
import { ReportEnvelope } from '@/modules/reports/types/report-metadata.types';
import { UserRole } from '@/modules/users/enums/user-role.enum';

@ApiBearerAuth('JWT-auth')
@Controller('dashboard')
export class DashboardController {
  constructor(
    private readonly adminDashboardService: AdminDashboardService,
    private readonly memberDashboardService: MemberDashboardService,
  ) {}

  @Get('admin/overview')
  @ApiTags('Admin Dashboard')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary:
      'Consolidated single-request Admin Dashboard overview (operational, financial, trends, actions, recent tx)',
  })
  @ApiResponse({ status: 200, description: 'Admin dashboard overview retrieved successfully' })
  async getAdminOverview(
    @Query() query: DashboardQueryDto,
  ): Promise<{ message: string; data: AdminDashboardOverview }> {
    const data = await this.adminDashboardService.getAdminOverview(query);
    return { message: 'Admin dashboard overview retrieved successfully', data };
  }

  @Get('admin/summary')
  @ApiTags('Admin Dashboard')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Overall operational admin dashboard summary (Admin only)' })
  @ApiResponse({ status: 200, description: 'Admin operational dashboard retrieved successfully' })
  async getAdminSummary(
    @Query() query: DashboardQueryDto,
  ): Promise<{ message: string; data: ReportEnvelope }> {
    const data = await this.adminDashboardService.getOperationalSummary(query);
    return { message: 'Admin operational dashboard retrieved successfully', data };
  }

  @Get('admin/financial-summary')
  @ApiTags('Admin Dashboard')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Admin financial dashboard with cash, inflows, outflows & P&L (Admin only)',
  })
  @ApiResponse({ status: 200, description: 'Admin financial dashboard retrieved successfully' })
  async getAdminFinancialSummary(
    @Query() query: DashboardQueryDto,
  ): Promise<{ message: string; data: ReportEnvelope }> {
    const data = await this.adminDashboardService.getFinancialSummary(query);
    return { message: 'Admin financial dashboard retrieved successfully', data };
  }

  @Get('admin/collection-trends')
  @ApiTags('Admin Dashboard')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Chart-ready collection trends dataset (Admin only)' })
  async getCollectionTrends(
    @Query() query: DashboardQueryDto,
  ): Promise<{ message: string; data: ReportEnvelope }> {
    const data = await this.adminDashboardService.getCollectionTrends(query);
    return { message: 'Collection trends retrieved successfully', data };
  }

  @Get('admin/cash-flow-trends')
  @ApiTags('Admin Dashboard')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Chart-ready cash flow trends dataset (Admin only)' })
  async getCashFlowTrends(
    @Query() query: DashboardQueryDto,
  ): Promise<{ message: string; data: ReportEnvelope }> {
    const data = await this.adminDashboardService.getCashFlowTrends(query);
    return { message: 'Cash flow trends retrieved successfully', data };
  }

  @Get('admin/income-expense-trends')
  @ApiTags('Admin Dashboard')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Chart-ready income and expense trends dataset (Admin only)' })
  async getIncomeExpenseTrends(
    @Query() query: DashboardQueryDto,
  ): Promise<{ message: string; data: ReportEnvelope }> {
    const data = await this.adminDashboardService.getIncomeExpenseTrends(query);
    return { message: 'Income and expense trends retrieved successfully', data };
  }

  @Get('admin/group-performance')
  @ApiTags('Admin Dashboard')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Regular Chit and Fund Chit group performance overview (Admin only)' })
  async getGroupPerformance(
    @Query() query: DashboardQueryDto,
  ): Promise<{ message: string; data: ReportEnvelope }> {
    const data = await this.adminDashboardService.getGroupPerformance(query);
    return { message: 'Group performance overview retrieved successfully', data };
  }

  @Get('admin/borrowing-summary')
  @ApiTags('Admin Dashboard')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'External borrowing dashboard overview (Admin only)' })
  async getBorrowingSummary(
    @Query() query: DashboardQueryDto,
  ): Promise<{ message: string; data: ReportEnvelope }> {
    const data = await this.adminDashboardService.getBorrowingSummary(query);
    return { message: 'Borrowing dashboard summary retrieved successfully', data };
  }

  @Get('admin/action-items')
  @ApiTags('Admin Dashboard')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Read-only actionable counts and priority lists (Admin only)' })
  async getActionItems(
    @Query() query: DashboardQueryDto,
  ): Promise<{ message: string; data: ReportEnvelope }> {
    const data = await this.adminDashboardService.getActionItems(query);
    return { message: 'Admin action items retrieved successfully', data };
  }

  @Get('admin/recent-transactions')
  @ApiTags('Admin Dashboard')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Recent posted ledger transactions (Admin only)' })
  async getAdminRecentTransactions(
    @Query() query: DashboardQueryDto,
  ): Promise<{ message: string; data: ReportEnvelope }> {
    const data = await this.adminDashboardService.getRecentTransactions(query);
    return { message: 'Recent transactions retrieved successfully', data };
  }

  @Get('member/overview')
  @ApiTags('Member Dashboard')
  @Roles(UserRole.MEMBER, UserRole.ADMIN)
  @ApiOperation({
    summary:
      'Consolidated single-request Member Dashboard overview (summary, upcoming dues, recent activity)',
  })
  @ApiResponse({ status: 200, description: 'Member dashboard overview retrieved successfully' })
  async getMemberOverview(
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: DashboardQueryDto,
  ): Promise<{ message: string; data: MemberDashboardOverview }> {
    const data = await this.memberDashboardService.getMemberOverview(actor, query);
    return { message: 'Member dashboard overview retrieved successfully', data };
  }

  @Get('member/summary')
  @ApiTags('Member Dashboard')
  @Roles(UserRole.MEMBER, UserRole.ADMIN)
  @ApiOperation({ summary: 'Authenticated member dashboard summary' })
  async getMemberSummary(
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: DashboardQueryDto,
  ): Promise<{ message: string; data: ReportEnvelope }> {
    const data = await this.memberDashboardService.getSummary(actor, query);
    return { message: 'Member dashboard summary retrieved successfully', data };
  }

  @Get('member/enrollments')
  @ApiTags('Member Dashboard')
  @Roles(UserRole.MEMBER, UserRole.ADMIN)
  @ApiOperation({ summary: 'Authenticated member independent enrollment summaries' })
  async getMemberEnrollments(
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: DashboardQueryDto,
  ): Promise<{ message: string; data: ReportEnvelope }> {
    const data = await this.memberDashboardService.getEnrollments(actor, query);
    return { message: 'Member enrollments retrieved successfully', data };
  }

  @Get('member/upcoming-payments')
  @ApiTags('Member Dashboard')
  @Roles(UserRole.MEMBER, UserRole.ADMIN)
  @ApiOperation({ summary: 'Authenticated member upcoming and overdue payment obligations' })
  async getMemberUpcomingPayments(
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: DashboardQueryDto,
  ): Promise<{ message: string; data: ReportEnvelope }> {
    const data = await this.memberDashboardService.getUpcomingPayments(actor, query);
    return { message: 'Member upcoming payments retrieved successfully', data };
  }

  @Get('member/recent-transactions')
  @ApiTags('Member Dashboard')
  @Roles(UserRole.MEMBER, UserRole.ADMIN)
  @ApiOperation({ summary: 'Authenticated member recent payments and disbursements' })
  async getMemberRecentTransactions(
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: DashboardQueryDto,
  ): Promise<{ message: string; data: ReportEnvelope }> {
    const data = await this.memberDashboardService.getRecentTransactions(actor, query);
    return { message: 'Member recent transactions retrieved successfully', data };
  }

  @Get('member/financial-summary')
  @ApiTags('Member Dashboard')
  @Roles(UserRole.MEMBER, UserRole.ADMIN)
  @ApiOperation({ summary: 'Authenticated member financial summary' })
  async getMemberFinancialSummary(
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: DashboardQueryDto,
  ): Promise<{ message: string; data: ReportEnvelope }> {
    const data = await this.memberDashboardService.getFinancialSummary(actor, query);
    return { message: 'Member financial summary retrieved successfully', data };
  }
}
