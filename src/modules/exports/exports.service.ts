import { BadRequestException, Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthenticatedUser } from '@/common/types/authenticated-user.types';
import { CsvExportService } from '@/modules/exports/csv/csv-export.service';
import {
  ExcelExportService,
  ExtraWorksheetSpec,
} from '@/modules/exports/excel/excel-export.service';
import { ReportPdfService } from '@/modules/exports/pdf/report-pdf.service';
import { CommonReportQueryDto } from '@/modules/reports/dto/common-report-query.dto';
import {
  ALLOWED_EXPORT_REPORT_TYPES,
  AllowedExportReportType,
  ReceiptLanguage,
  ReceiptPaperSize,
  ReceiptTheme,
  ReportExportFormat,
} from '@/modules/reports/enums/report.enum';
import { FinancialReportsService } from '@/modules/reports/financial/financial-reports.service';
import { FundChitReportsFacadeService } from '@/modules/reports/fund-chit/fund-chit-reports-facade.service';
import { ReconciliationService } from '@/modules/reports/reconciliation/reconciliation.service';
import { RegularChitReportsService } from '@/modules/reports/regular-chit/regular-chit-reports.service';
import { ReportsService } from '@/modules/reports/reports.service';
import { ReportingFoundationService } from '@/modules/reports/services/reporting-foundation.service';
import { ReportEnvelope } from '@/modules/reports/types/report-metadata.types';
import { buildSafeDownloadFilename } from '@/modules/reports/utils/reporting.util';
import { StatementExportQueryDto } from '@/modules/statements/dto/statement-query.dto';
import { StatementsService } from '@/modules/statements/statements.service';

const LANDSCAPE_REPORTS = new Set<string>([
  'regular-chit-groups',
  'regular-chit-payouts',
  'fund-chit-groups',
  'fund-chit-collections',
  'fund-chit-fund-distributions',
  'fund-chit-fund-interest',
  'fund-chit-maturity',
  'cash-book',
  'ledger',
  'reconciliation',
]);

export interface ExportResult {
  buffer: Buffer;
  contentType: string;
  filename: string;
}

@Injectable()
export class ExportsService {
  constructor(
    private readonly foundation: ReportingFoundationService,
    private readonly regularReports: RegularChitReportsService,
    private readonly fundChitReports: FundChitReportsFacadeService,
    private readonly financialReports: FinancialReportsService,
    private readonly legacyReports: ReportsService,
    private readonly reconciliationService: ReconciliationService,
    private readonly statementsService: StatementsService,
    private readonly excelExport: ExcelExportService,
    private readonly csvExport: CsvExportService,
    private readonly reportPdf: ReportPdfService,
    @Optional() private readonly configService?: ConfigService,
  ) {}

  async exportReport(
    reportType: string,
    query: CommonReportQueryDto & {
      format?: ReportExportFormat;
      language?: ReceiptLanguage;
      paperSize?: ReceiptPaperSize;
      theme?: ReceiptTheme;
    },
  ): Promise<ExportResult> {
    if (!ALLOWED_EXPORT_REPORT_TYPES.includes(reportType as AllowedExportReportType)) {
      throw new BadRequestException(
        `Unsupported reportType "${reportType}". Allowed: ${ALLOWED_EXPORT_REPORT_TYPES.join(', ')}.`,
      );
    }

    const maxRows = this.configService?.get<number>('app.reportExportMaxRows') ?? 5000;
    const unboundedQuery: CommonReportQueryDto = {
      ...query,
      page: 1,
      limit: maxRows + 1,
    };

    const envelope = await this.resolveReportEnvelope(
      reportType as AllowedExportReportType,
      unboundedQuery,
    );

    if (envelope.data.length > maxRows) {
      throw new BadRequestException(
        `Export contains more than ${maxRows} rows. Please narrow your date range or group/term filters.`,
      );
    }

    const extraSheets: ExtraWorksheetSpec[] = [];
    if (reportType === 'fund-chit-distributions') {
      const agSummaries = (
        envelope.summary as { agreementSummaries?: Array<Record<string, unknown>> }
      )?.agreementSummaries;
      if (Array.isArray(agSummaries) && agSummaries.length > 0) {
        extraSheets.push({ sheetName: 'Agreement Summaries', rows: agSummaries });
      }
    }

    return this.renderExport({
      envelope,
      title: `Report: ${reportType.replace(/-/g, ' ').toUpperCase()}`,
      filenameBase: reportType,
      format: query.format ?? ReportExportFormat.PDF,
      landscape: LANDSCAPE_REPORTS.has(reportType),
      language: query.language,
      paperSize: query.paperSize,
      theme: query.theme,
      extraSheets,
    });
  }

  async exportMemberStatement(
    memberId: string,
    query: StatementExportQueryDto,
  ): Promise<ExportResult> {
    const envelope = await this.statementsService.getMemberStatement(memberId, query);
    return this.renderStatementExport(envelope, `member-statement-${memberId}`, query);
  }

  async exportMyStatement(
    actor: AuthenticatedUser,
    query: StatementExportQueryDto,
  ): Promise<ExportResult> {
    const envelope = await this.statementsService.getMyStatement(actor, query);
    return this.renderStatementExport(envelope, 'my-statement', query);
  }

  async exportEnrollmentStatement(
    enrollmentId: string,
    actor: AuthenticatedUser,
    query: StatementExportQueryDto,
  ): Promise<ExportResult> {
    const envelope = await this.statementsService.getEnrollmentStatement(
      enrollmentId,
      actor,
      query,
    );
    return this.renderStatementExport(envelope, `enrollment-statement-${enrollmentId}`, query);
  }

  async exportGroupStatement(
    groupId: string,
    query: StatementExportQueryDto,
  ): Promise<ExportResult> {
    const envelope = await this.statementsService.getGroupStatement(groupId, query);
    return this.renderStatementExport(envelope, `group-statement-${groupId}`, query);
  }

  async exportTermStatement(termId: string, query: StatementExportQueryDto): Promise<ExportResult> {
    const envelope = await this.statementsService.getTermStatement(termId, query);
    return this.renderStatementExport(envelope, `term-statement-${termId}`, query);
  }

  private async renderStatementExport(
    envelope: ReportEnvelope,
    filenameBase: string,
    query: StatementExportQueryDto,
  ): Promise<ExportResult> {
    const doc = envelope.data[0] ?? {};
    const extraSheets: ExtraWorksheetSpec[] = [];
    if (Array.isArray(doc.enrollmentSummary)) {
      extraSheets.push({
        sheetName: 'Enrollments',
        rows: doc.enrollmentSummary as Array<Record<string, unknown>>,
      });
    }
    if (Array.isArray(doc.chronologicalTransactions)) {
      extraSheets.push({
        sheetName: 'Transactions',
        rows: doc.chronologicalTransactions as Array<Record<string, unknown>>,
      });
    }
    if (Array.isArray(doc.transactions)) {
      extraSheets.push({
        sheetName: 'Transactions',
        rows: doc.transactions as Array<Record<string, unknown>>,
      });
    }
    if (Array.isArray(doc.scheduledObligations)) {
      extraSheets.push({
        sheetName: 'Obligations',
        rows: doc.scheduledObligations as Array<Record<string, unknown>>,
      });
    }

    // Flatten chronologicalTransactions or transactions into primary data table for CSV/PDF
    const flatRows = Array.isArray(doc.chronologicalTransactions)
      ? (doc.chronologicalTransactions as Array<Record<string, unknown>>)
      : Array.isArray(doc.transactions)
        ? (doc.transactions as Array<Record<string, unknown>>)
        : Array.isArray(doc.enrollmentSummary)
          ? (doc.enrollmentSummary as Array<Record<string, unknown>>)
          : envelope.data;

    const exportEnvelope: ReportEnvelope = {
      ...envelope,
      data: flatRows,
    };

    return this.renderExport({
      envelope: exportEnvelope,
      title: envelope.reportType.replace(/_/g, ' '),
      filenameBase,
      format: query.format ?? ReportExportFormat.PDF,
      landscape: false,
      language: query.language,
      paperSize: query.paperSize,
      theme: query.theme,
      extraSheets,
    });
  }

  private async renderExport(params: {
    envelope: ReportEnvelope;
    title: string;
    filenameBase: string;
    format: ReportExportFormat;
    landscape: boolean;
    language?: ReceiptLanguage;
    paperSize?: ReceiptPaperSize;
    theme?: ReceiptTheme;
    extraSheets?: ExtraWorksheetSpec[];
  }): Promise<ExportResult> {
    const { envelope, title, filenameBase, format } = params;

    if (format === ReportExportFormat.CSV) {
      return {
        buffer: this.csvExport.generateCsvBuffer(envelope),
        contentType: 'text/csv; charset=utf-8',
        filename: buildSafeDownloadFilename(filenameBase, 'csv'),
      };
    }

    if (format === ReportExportFormat.XLSX) {
      return {
        buffer: await this.excelExport.generateWorkbookBuffer(
          envelope,
          title,
          params.extraSheets ?? [],
        ),
        contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        filename: buildSafeDownloadFilename(filenameBase, 'xlsx'),
      };
    }

    return {
      buffer: await this.reportPdf.generateReportPdf({
        envelope,
        title,
        landscape: params.landscape,
        paperSize: params.paperSize,
        language: params.language,
        theme: params.theme,
      }),
      contentType: 'application/pdf',
      filename: buildSafeDownloadFilename(filenameBase, 'pdf'),
    };
  }

  private async resolveReportEnvelope(
    reportType: AllowedExportReportType,
    query: CommonReportQueryDto,
  ): Promise<ReportEnvelope> {
    const window = this.foundation.resolveWindow(query);
    switch (reportType) {
      case 'regular-chit-groups':
        return this.regularReports.getGroupsReport(query);
      case 'regular-chit-collections':
        return this.regularReports.getCollectionsReport(query);
      case 'regular-chit-outstanding':
        return this.regularReports.getOutstandingReport(query);
      case 'regular-chit-payouts':
        return this.regularReports.getPayoutsReport(query);
      case 'regular-chit-maturity':
        return this.regularReports.getMaturityReport(query);
      case 'fund-chit-groups':
        return this.fundChitReports.getGroupsReport(query);
      case 'fund-chit-terms':
        return this.fundChitReports.getTermsReport(query);
      case 'fund-chit-collections':
        return this.fundChitReports.getCollectionsReport(query);
      case 'fund-chit-outstanding-savings':
        return this.fundChitReports.getOutstandingSavingsReport(query);
      case 'fund-chit-fund-distributions':
        return this.fundChitReports.getFundDistributionsReport(query);
      case 'fund-chit-fund-interest':
        return this.fundChitReports.getFundInterestReport(query);
      case 'fund-chit-principal-repayments':
        return this.fundChitReports.getPrincipalRepaymentsReport(query);
      case 'fund-chit-penalties':
        return this.fundChitReports.getPenaltiesReport(query);
      case 'fund-chit-member-benefits':
        return this.fundChitReports.getMemberBenefitsReport(query);
      case 'fund-chit-maturity':
        return this.fundChitReports.getMaturityReport(query);
      case 'fund-chit-early-exits':
        return this.fundChitReports.getEarlyExitsReport(query);
      case 'fund-chit-renewals':
        return this.fundChitReports.getRenewalsReport(query);
      case 'borrowings': {
        const raw = await this.legacyReports.getBorrowingsReport(query);
        return this.foundation.envelope({
          reportType: 'BORROWINGS_REPORT',
          asOfDate: window.asOfDate,
          filters: { groupId: query.groupId ?? null },
          summary: (raw.totals as Record<string, unknown>) ?? {},
          data: (raw.items as Array<Record<string, unknown>>) ?? [],
        });
      }
      case 'borrowings-monthly': {
        const raw = await this.legacyReports.getMonthlyBorrowingsReport(query);
        return this.foundation.envelope({
          reportType: 'BORROWINGS_MONTHLY_REPORT',
          asOfDate: window.asOfDate,
          filters: { groupId: query.groupId ?? null, month: query.month ?? null },
          summary: raw,
          data: (raw.fundingSourceBreakdown as Array<Record<string, unknown>>) ?? [],
        });
      }
      case 'borrowings-interest': {
        const raw = await this.legacyReports.getInterestReport(query);
        return this.foundation.envelope({
          reportType: 'BORROWINGS_INTEREST_REPORT',
          asOfDate: window.asOfDate,
          filters: { groupId: query.groupId ?? null, month: query.month ?? null },
          summary: (raw.summary as Record<string, unknown>) ?? {},
          data: (raw.obligations as Array<Record<string, unknown>>) ?? [],
        });
      }
      case 'borrowings-principal-repayments': {
        const raw = await this.legacyReports.getPrincipalRepaymentsReport(query);
        return this.foundation.envelope({
          reportType: 'BORROWINGS_PRINCIPAL_REPAYMENTS_REPORT',
          asOfDate: window.asOfDate,
          filters: { groupId: query.groupId ?? null },
          summary: (raw.summary as Record<string, unknown>) ?? {},
          data: (raw.repayments as Array<Record<string, unknown>>) ?? [],
        });
      }
      case 'inter-group-funding': {
        const raw = await this.legacyReports.getInterGroupFundingReport(query);
        return this.foundation.envelope({
          reportType: 'INTER_GROUP_FUNDING_REPORT',
          asOfDate: window.asOfDate,
          filters: { groupId: query.groupId ?? null },
          summary: {
            agreementCount: raw.agreementCount,
            totalTransferredPrincipalPaise: raw.totalTransferredPrincipalPaise,
            totalRepaidPrincipalPaise: raw.totalRepaidPrincipalPaise,
            totalOutstandingPrincipalPaise: raw.totalOutstandingPrincipalPaise,
          },
          data: (raw.agreements as Array<Record<string, unknown>>) ?? [],
        });
      }
      case 'cash-book':
        return this.financialReports.getCashBookReport(query);
      case 'cash-flow':
        return this.financialReports.getCashFlowReport(query);
      case 'profit-loss':
        return this.financialReports.getProfitLossReport(query);
      case 'financial-position':
        return this.financialReports.getFinancialPositionReport(query);
      case 'outstanding-dues':
        return this.financialReports.getOutstandingDuesReport(query);
      case 'trial-balance':
        return this.financialReports.getTrialBalanceReport(query);
      case 'ledger':
        return this.financialReports.getLedgerReport(query);
      case 'consolidated':
        return this.financialReports.getConsolidatedReport(query);
      case 'reconciliation':
        return this.reconciliationService.runReconciliation(query);
    }
  }
}
