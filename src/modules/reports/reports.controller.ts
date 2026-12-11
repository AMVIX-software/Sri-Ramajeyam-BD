import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Roles } from '@/common/decorators/roles.decorator';
import { CommonReportQueryDto } from '@/modules/reports/dto/common-report-query.dto';
import { BorrowingReportQueryDto } from '@/modules/reports/dto/report-query.dto';
import { FinancialReportsService } from '@/modules/reports/financial/financial-reports.service';
import { FundChitReportsFacadeService } from '@/modules/reports/fund-chit/fund-chit-reports-facade.service';
import { ReconciliationService } from '@/modules/reports/reconciliation/reconciliation.service';
import { RegularChitReportsService } from '@/modules/reports/regular-chit/regular-chit-reports.service';
import { ReconciliationCheckResult, ReportsService } from '@/modules/reports/reports.service';
import { ReportEnvelope } from '@/modules/reports/types/report-metadata.types';
import { UserRole } from '@/modules/users/enums/user-role.enum';

@ApiTags('Financial Reports')
@ApiBearerAuth('JWT-auth')
@Roles(UserRole.ADMIN)
@Controller('reports')
export class ReportsController {
  constructor(
    private readonly reportsService: ReportsService,
    private readonly regularChitReports: RegularChitReportsService,
    private readonly fundChitReports: FundChitReportsFacadeService,
    private readonly financialReports: FinancialReportsService,
    private readonly reconciliationService: ReconciliationService,
  ) {}

  // ==========================================
  // Existing Phase 6 Borrowing & Consolidated Endpoints (Preserved)
  // ==========================================

  @Get('borrowings')
  @ApiOperation({
    summary: 'Borrowing portfolio report with status and drawdown summary (Admin only)',
  })
  @ApiResponse({ status: 200, description: 'Borrowings report generated successfully' })
  async getBorrowingsReport(
    @Query() query: BorrowingReportQueryDto,
  ): Promise<{ message: string; data: Record<string, unknown> }> {
    const data = await this.reportsService.getBorrowingsReport(query);
    return { message: 'Borrowings report retrieved successfully', data };
  }

  @Get('borrowings/monthly')
  @ApiOperation({ summary: 'Monthly borrowing report alias (Admin only)' })
  async getBorrowingsMonthlyAlias(
    @Query() query: BorrowingReportQueryDto,
  ): Promise<{ message: string; data: Record<string, unknown> }> {
    const data = await this.reportsService.getMonthlyBorrowingsReport(query);
    return { message: 'Monthly borrowings report retrieved successfully', data };
  }

  @Get('borrowings/interest')
  @ApiOperation({ summary: 'Borrowing interest report alias (Admin only)' })
  async getBorrowingsInterestAlias(
    @Query() query: BorrowingReportQueryDto,
  ): Promise<{ message: string; data: Record<string, unknown> }> {
    const data = await this.reportsService.getInterestReport(query);
    return { message: 'Borrowing interest report retrieved successfully', data };
  }

  @Get('borrowings/principal-repayments')
  @ApiOperation({ summary: 'Borrowing principal repayments report alias (Admin only)' })
  async getBorrowingsPrincipalRepaymentsAlias(
    @Query() query: BorrowingReportQueryDto,
  ): Promise<{ message: string; data: Record<string, unknown> }> {
    const data = await this.reportsService.getPrincipalRepaymentsReport(query);
    return { message: 'Principal repayments report retrieved successfully', data };
  }

  @Get('borrowings/funding-sources')
  @ApiOperation({ summary: 'External funding sources summary report (Admin only)' })
  async getFundingSourcesReport(
    @Query() query: CommonReportQueryDto,
  ): Promise<{ message: string; data: ReportEnvelope }> {
    const data = await this.financialReports.getFundingSourcesReport(query);
    return { message: 'Funding sources report retrieved successfully', data };
  }

  @Get('monthly-borrowings')
  @ApiOperation({
    summary: 'Monthly opening/closing borrowing & interest reconciliation report (Admin only)',
  })
  @ApiResponse({ status: 200, description: 'Monthly borrowings report generated successfully' })
  async getMonthlyBorrowingsReport(
    @Query() query: BorrowingReportQueryDto,
  ): Promise<{ message: string; data: Record<string, unknown> }> {
    const data = await this.reportsService.getMonthlyBorrowingsReport(query);
    return { message: 'Monthly borrowings report retrieved successfully', data };
  }

  @Get('interest')
  @ApiOperation({
    summary: 'Borrowing interest accrued, paid, overdue & allocation report (Admin only)',
  })
  @ApiResponse({ status: 200, description: 'Interest report generated successfully' })
  async getInterestReport(
    @Query() query: BorrowingReportQueryDto,
  ): Promise<{ message: string; data: Record<string, unknown> }> {
    const data = await this.reportsService.getInterestReport(query);
    return { message: 'Borrowing interest report retrieved successfully', data };
  }

  @Get('principal-repayments')
  @ApiOperation({ summary: 'Principal repayments & remaining balance report (Admin only)' })
  @ApiResponse({ status: 200, description: 'Principal repayments report generated successfully' })
  async getPrincipalRepaymentsReport(
    @Query() query: BorrowingReportQueryDto,
  ): Promise<{ message: string; data: Record<string, unknown> }> {
    const data = await this.reportsService.getPrincipalRepaymentsReport(query);
    return { message: 'Principal repayments report retrieved successfully', data };
  }

  @Get('inter-group-funding')
  @ApiOperation({
    summary: 'Inter-group funding agreements & reciprocal transfer report (Admin only)',
  })
  @ApiResponse({ status: 200, description: 'Inter-group funding report generated successfully' })
  async getInterGroupFundingReport(
    @Query() query: BorrowingReportQueryDto,
  ): Promise<{ message: string; data: Record<string, unknown> }> {
    const data = await this.reportsService.getInterGroupFundingReport(query);
    return { message: 'Inter-group funding report retrieved successfully', data };
  }

  @Get('financial-liabilities')
  @ApiOperation({
    summary: 'Group-wise cash, external liability, inter-group & interest summary (Admin only)',
  })
  @ApiResponse({ status: 200, description: 'Financial liabilities report generated successfully' })
  async getFinancialLiabilitiesReport(
    @Query() query: BorrowingReportQueryDto,
  ): Promise<{ message: string; data: Record<string, unknown> }> {
    const data = await this.reportsService.getFinancialLiabilitiesReport(query);
    return { message: 'Financial liabilities report retrieved successfully', data };
  }

  @Get('consolidated')
  @ApiOperation({
    summary:
      'Consolidated financial report across all groups with reciprocal inter-group eliminations (Admin only)',
  })
  @ApiResponse({ status: 200, description: 'Consolidated financial report generated successfully' })
  async getConsolidatedReport(): Promise<{ message: string; data: Record<string, unknown> }> {
    const data = await this.reportsService.getConsolidatedReport();
    return { message: 'Consolidated financial report retrieved successfully', data };
  }

  @Get('reconciliation')
  @ApiOperation({
    summary:
      'Dry-run financial reconciliation diagnostics across borrowings, interest, ledger & vouchers (Admin only)',
  })
  @ApiResponse({ status: 200, description: 'Reconciliation report completed' })
  async getReconciliationReport(): Promise<{ message: string; data: ReconciliationCheckResult }> {
    const data = await this.reportsService.runDryRunReconciliation();
    return { message: 'Read-only financial reconciliation check completed', data };
  }

  // ==========================================
  // Phase 8 Regular Chit Reports
  // ==========================================

  @Get('regular-chit/groups')
  @ApiOperation({ summary: 'Regular Chit groups & enrollment breakdown report (Admin only)' })
  async getRegularChitGroups(
    @Query() query: CommonReportQueryDto,
  ): Promise<{ message: string; data: ReportEnvelope }> {
    const data = await this.regularChitReports.getGroupsReport(query);
    return { message: 'Regular Chit groups report retrieved successfully', data };
  }

  @Get('regular-chit/collections')
  @ApiOperation({ summary: 'Regular Chit monthly collection report (Admin only)' })
  async getRegularChitCollections(
    @Query() query: CommonReportQueryDto,
  ): Promise<{ message: string; data: ReportEnvelope }> {
    const data = await this.regularChitReports.getCollectionsReport(query);
    return { message: 'Regular Chit collections report retrieved successfully', data };
  }

  @Get('regular-chit/outstanding')
  @ApiOperation({ summary: 'Regular Chit outstanding obligations with aging (Admin only)' })
  async getRegularChitOutstanding(
    @Query() query: CommonReportQueryDto,
  ): Promise<{ message: string; data: ReportEnvelope }> {
    const data = await this.regularChitReports.getOutstandingReport(query);
    return { message: 'Regular Chit outstanding report retrieved successfully', data };
  }

  @Get('regular-chit/payouts')
  @ApiOperation({ summary: 'Regular Chit payout requests & disbursements report (Admin only)' })
  async getRegularChitPayouts(
    @Query() query: CommonReportQueryDto,
  ): Promise<{ message: string; data: ReportEnvelope }> {
    const data = await this.regularChitReports.getPayoutsReport(query);
    return { message: 'Regular Chit payouts report retrieved successfully', data };
  }

  @Get('regular-chit/maturity')
  @ApiOperation({ summary: 'Regular Chit maturity settlements report (Admin only)' })
  async getRegularChitMaturity(
    @Query() query: CommonReportQueryDto,
  ): Promise<{ message: string; data: ReportEnvelope }> {
    const data = await this.regularChitReports.getMaturityReport(query);
    return { message: 'Regular Chit maturity report retrieved successfully', data };
  }

  @Get('regular-chit/group-performance')
  @ApiOperation({ summary: 'Regular Chit group performance report (Admin only)' })
  async getRegularChitGroupPerformance(
    @Query() query: CommonReportQueryDto,
  ): Promise<{ message: string; data: ReportEnvelope }> {
    const data = await this.regularChitReports.getGroupPerformanceReport(query);
    return { message: 'Regular Chit group performance retrieved successfully', data };
  }

  // ==========================================
  // Phase 8 Fund Chit Reports
  // ==========================================

  @Get('fund-chit/groups')
  @ApiOperation({ summary: 'Fund Chit groups report (Admin only)' })
  async getFundChitGroups(
    @Query() query: CommonReportQueryDto,
  ): Promise<{ message: string; data: ReportEnvelope }> {
    const data = await this.fundChitReports.getGroupsReport(query);
    return { message: 'Fund Chit groups report retrieved successfully', data };
  }

  @Get('fund-chit/terms')
  @ApiOperation({ summary: 'Fund Chit terms report (Admin only)' })
  async getFundChitTerms(
    @Query() query: CommonReportQueryDto,
  ): Promise<{ message: string; data: ReportEnvelope }> {
    const data = await this.fundChitReports.getTermsReport(query);
    return { message: 'Fund Chit terms report retrieved successfully', data };
  }

  @Get('fund-chit/collections')
  @ApiOperation({ summary: 'Fund Chit cycle-wise collection report (Admin only)' })
  async getFundChitCollections(
    @Query() query: CommonReportQueryDto,
  ): Promise<{ message: string; data: ReportEnvelope }> {
    const data = await this.fundChitReports.getCollectionsReport(query);
    return { message: 'Fund Chit cycle collections report retrieved successfully', data };
  }

  @Get('fund-chit/outstanding-savings')
  @ApiOperation({ summary: 'Fund Chit outstanding savings report with aging (Admin only)' })
  async getFundChitOutstandingSavings(
    @Query() query: CommonReportQueryDto,
  ): Promise<{ message: string; data: ReportEnvelope }> {
    const data = await this.fundChitReports.getOutstandingSavingsReport(query);
    return { message: 'Fund Chit outstanding savings report retrieved successfully', data };
  }

  @Get('fund-chit/fund-distributions')
  @ApiOperation({ summary: 'Fund Chit distributions & agreement summaries (Admin only)' })
  async getFundChitDistributions(
    @Query() query: CommonReportQueryDto,
  ): Promise<{ message: string; data: ReportEnvelope }> {
    const data = await this.fundChitReports.getFundDistributionsReport(query);
    return { message: 'Fund Chit distributions report retrieved successfully', data };
  }

  @Get('fund-chit/fund-interest')
  @ApiOperation({ summary: 'Fund Chit interest accruals & dues report (Admin only)' })
  async getFundChitInterest(
    @Query() query: CommonReportQueryDto,
  ): Promise<{ message: string; data: ReportEnvelope }> {
    const data = await this.fundChitReports.getFundInterestReport(query);
    return { message: 'Fund Chit interest report retrieved successfully', data };
  }

  @Get('fund-chit/principal-repayments')
  @ApiOperation({ summary: 'Fund Chit principal repayments report (Admin only)' })
  async getFundChitPrincipalRepayments(
    @Query() query: CommonReportQueryDto,
  ): Promise<{ message: string; data: ReportEnvelope }> {
    const data = await this.fundChitReports.getPrincipalRepaymentsReport(query);
    return { message: 'Fund Chit principal repayments report retrieved successfully', data };
  }

  @Get('fund-chit/penalties')
  @ApiOperation({ summary: 'Fund Chit penalties & adjustment history report (Admin only)' })
  async getFundChitPenalties(
    @Query() query: CommonReportQueryDto,
  ): Promise<{ message: string; data: ReportEnvelope }> {
    const data = await this.fundChitReports.getPenaltiesReport(query);
    return { message: 'Fund Chit penalties report retrieved successfully', data };
  }

  @Get('fund-chit/member-benefits')
  @ApiOperation({ summary: 'Fund Chit calculated vs approved member benefits report (Admin only)' })
  async getFundChitMemberBenefits(
    @Query() query: CommonReportQueryDto,
  ): Promise<{ message: string; data: ReportEnvelope }> {
    const data = await this.fundChitReports.getMemberBenefitsReport(query);
    return { message: 'Fund Chit member benefits report retrieved successfully', data };
  }

  @Get('fund-chit/maturity')
  @ApiOperation({ summary: 'Fund Chit maturity settlements report (Admin only)' })
  async getFundChitMaturity(
    @Query() query: CommonReportQueryDto,
  ): Promise<{ message: string; data: ReportEnvelope }> {
    const data = await this.fundChitReports.getMaturityReport(query);
    return { message: 'Fund Chit maturity report retrieved successfully', data };
  }

  @Get('fund-chit/early-exits')
  @ApiOperation({ summary: 'Fund Chit early exits & refunds report (Admin only)' })
  async getFundChitEarlyExits(
    @Query() query: CommonReportQueryDto,
  ): Promise<{ message: string; data: ReportEnvelope }> {
    const data = await this.fundChitReports.getEarlyExitsReport(query);
    return { message: 'Fund Chit early exits report retrieved successfully', data };
  }

  @Get('fund-chit/renewals')
  @ApiOperation({ summary: 'Fund Chit term renewals & prior liabilities report (Admin only)' })
  async getFundChitRenewals(
    @Query() query: CommonReportQueryDto,
  ): Promise<{ message: string; data: ReportEnvelope }> {
    const data = await this.fundChitReports.getRenewalsReport(query);
    return { message: 'Fund Chit renewals report retrieved successfully', data };
  }

  // ==========================================
  // Phase 8 Financial Reports
  // ==========================================

  @Get('financial/cash-book')
  @ApiOperation({ summary: 'Chronological cash book report (Admin only)' })
  async getCashBook(
    @Query() query: CommonReportQueryDto,
  ): Promise<{ message: string; data: ReportEnvelope }> {
    const data = await this.financialReports.getCashBookReport(query);
    return { message: 'Cash book report retrieved successfully', data };
  }

  @Get('financial/cash-flow')
  @ApiOperation({
    summary: 'Classified cash flow report with consolidated elimination (Admin only)',
  })
  async getCashFlow(
    @Query() query: CommonReportQueryDto,
  ): Promise<{ message: string; data: ReportEnvelope }> {
    const data = await this.financialReports.getCashFlowReport(query);
    return { message: 'Cash flow report retrieved successfully', data };
  }

  @Get('financial/income-expenses')
  @ApiOperation({ summary: 'Income & expenses management report (Admin only)' })
  async getIncomeExpenses(
    @Query() query: CommonReportQueryDto,
  ): Promise<{ message: string; data: ReportEnvelope }> {
    const data = await this.financialReports.getIncomeExpensesReport(query);
    return { message: 'Income and expenses report retrieved successfully', data };
  }

  @Get('financial/profit-loss')
  @ApiOperation({ summary: 'Accrual Profit & Loss management report (Admin only)' })
  async getProfitLoss(
    @Query() query: CommonReportQueryDto,
  ): Promise<{ message: string; data: ReportEnvelope }> {
    const data = await this.financialReports.getProfitLossReport(query);
    return { message: 'Profit and loss report retrieved successfully', data };
  }

  @Get('financial/financial-position')
  @ApiOperation({ summary: 'Provisional financial position report as of cutoff (Admin only)' })
  async getFinancialPosition(
    @Query() query: CommonReportQueryDto,
  ): Promise<{ message: string; data: ReportEnvelope }> {
    const data = await this.financialReports.getFinancialPositionReport(query);
    return { message: 'Financial position report retrieved successfully', data };
  }

  @Get('financial/receivables')
  @ApiOperation({ summary: 'Business receivables report with aging (Admin only)' })
  async getReceivables(
    @Query() query: CommonReportQueryDto,
  ): Promise<{ message: string; data: ReportEnvelope }> {
    const data = await this.financialReports.getReceivablesReport(query);
    return { message: 'Receivables report retrieved successfully', data };
  }

  @Get('financial/payables')
  @ApiOperation({ summary: 'Business payables report with aging (Admin only)' })
  async getPayables(
    @Query() query: CommonReportQueryDto,
  ): Promise<{ message: string; data: ReportEnvelope }> {
    const data = await this.financialReports.getPayablesReport(query);
    return { message: 'Payables report retrieved successfully', data };
  }

  @Get('financial/outstanding-dues')
  @ApiOperation({
    summary: 'Categorized receivables & payables outstanding dues report (Admin only)',
  })
  async getOutstandingDues(
    @Query() query: CommonReportQueryDto,
  ): Promise<{ message: string; data: ReportEnvelope }> {
    const data = await this.financialReports.getOutstandingDuesReport(query);
    return { message: 'Outstanding dues report retrieved successfully', data };
  }

  @Get('financial/trial-balance')
  @ApiOperation({ summary: 'Double-entry ledger trial balance report (Admin only)' })
  async getTrialBalance(
    @Query() query: CommonReportQueryDto,
  ): Promise<{ message: string; data: ReportEnvelope }> {
    const data = await this.financialReports.getTrialBalanceReport(query);
    return { message: 'Trial balance report retrieved successfully', data };
  }

  @Get('financial/ledger')
  @ApiOperation({ summary: 'Detailed journal / account / group / term ledger report (Admin only)' })
  async getFinancialLedger(
    @Query() query: CommonReportQueryDto,
  ): Promise<{ message: string; data: ReportEnvelope }> {
    const data = await this.financialReports.getLedgerReport(query);
    return { message: 'Financial ledger report retrieved successfully', data };
  }

  @Get('financial/consolidated')
  @ApiOperation({ summary: 'Consolidated financial report envelope (Admin only)' })
  async getConsolidatedFinancial(
    @Query() query: CommonReportQueryDto,
  ): Promise<{ message: string; data: ReportEnvelope }> {
    const data = await this.financialReports.getConsolidatedReport(query);
    return { message: 'Consolidated financial report retrieved successfully', data };
  }

  // ==========================================
  // Phase 8 Read-Only Reconciliation APIs
  // ==========================================

  @Get('reconciliation/summary')
  @ApiTags('Reconciliation')
  @ApiOperation({ summary: 'Read-only cross-module reconciliation summary (Admin only)' })
  async getReconciliationSummary(
    @Query() query: CommonReportQueryDto,
  ): Promise<{ message: string; data: ReportEnvelope }> {
    const full = await this.reconciliationService.runReconciliation(query);
    return {
      message: 'Financial reconciliation summary retrieved successfully',
      data: { ...full, data: [] },
    };
  }

  @Get('reconciliation/details')
  @ApiTags('Reconciliation')
  @ApiOperation({
    summary: 'Read-only cross-module reconciliation discrepancy details (Admin only)',
  })
  async getReconciliationDetails(
    @Query() query: CommonReportQueryDto,
  ): Promise<{ message: string; data: ReportEnvelope }> {
    const data = await this.reconciliationService.runReconciliation(query);
    return { message: 'Financial reconciliation details retrieved successfully', data };
  }

  @Get('reconciliation/groups/:groupId')
  @ApiTags('Reconciliation')
  @ApiOperation({ summary: 'Read-only group financial reconciliation check (Admin only)' })
  @ApiParam({ name: 'groupId', description: 'Group ObjectId' })
  async getGroupReconciliation(
    @Param('groupId') groupId: string,
    @Query() query: CommonReportQueryDto,
  ): Promise<{ message: string; data: ReportEnvelope }> {
    const data = await this.reconciliationService.runReconciliation({ ...query, groupId });
    return { message: 'Group reconciliation completed successfully', data };
  }

  @Get('reconciliation/terms/:termId')
  @ApiTags('Reconciliation')
  @ApiOperation({ summary: 'Read-only Fund Chit term reconciliation check (Admin only)' })
  @ApiParam({ name: 'termId', description: 'Fund Chit Term ObjectId' })
  async getTermReconciliation(
    @Param('termId') termId: string,
    @Query() query: CommonReportQueryDto,
  ): Promise<{ message: string; data: ReportEnvelope }> {
    const data = await this.reconciliationService.runReconciliation({ ...query, termId });
    return { message: 'Term reconciliation completed successfully', data };
  }
}
