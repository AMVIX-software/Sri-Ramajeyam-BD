export enum ReportGroupTypeFilter {
  ALL = 'ALL',
  FIXED_CHIT = 'FIXED_CHIT',
  FUND_CHIT = 'FUND_CHIT',
}

export enum DateRangePreset {
  TODAY = 'TODAY',
  CURRENT_CALENDAR_MONTH = 'CURRENT_CALENDAR_MONTH',
  PREVIOUS_CALENDAR_MONTH = 'PREVIOUS_CALENDAR_MONTH',
  CURRENT_FINANCIAL_YEAR = 'CURRENT_FINANCIAL_YEAR',
  PREVIOUS_FINANCIAL_YEAR = 'PREVIOUS_FINANCIAL_YEAR',
  CUSTOM = 'CUSTOM',
  ALL_TIME = 'ALL_TIME',
}

export enum TrendGranularity {
  DAILY = 'DAILY',
  WEEKLY = 'WEEKLY',
  MONTHLY = 'MONTHLY',
  YEARLY = 'YEARLY',
  CYCLE = 'CYCLE',
}

export enum OverdueAgingBucket {
  NOT_YET_DUE = 'NOT_YET_DUE',
  DAYS_1_30 = 'DAYS_1_30',
  DAYS_31_60 = 'DAYS_31_60',
  DAYS_61_90 = 'DAYS_61_90',
  DAYS_90_PLUS = 'DAYS_90_PLUS',
  NO_CONTRACTUAL_DUE_DATE = 'NO_CONTRACTUAL_DUE_DATE',
}

export enum ReconciliationSeverity {
  INFO = 'INFO',
  WARNING = 'WARNING',
  ERROR = 'ERROR',
  CRITICAL = 'CRITICAL',
}

export enum ReportExportFormat {
  PDF = 'pdf',
  XLSX = 'xlsx',
  CSV = 'csv',
}

export enum ReceiptLanguage {
  EN = 'en',
  TA = 'ta',
}

export enum ReceiptPaperSize {
  A4 = 'A4',
  A5 = 'A5',
}

export enum ReceiptTheme {
  COLOR = 'color',
  MONOCHROME = 'monochrome',
}

export const ALLOWED_EXPORT_REPORT_TYPES = [
  'regular-chit-groups',
  'regular-chit-collections',
  'regular-chit-outstanding',
  'regular-chit-payouts',
  'regular-chit-maturity',
  'fund-chit-groups',
  'fund-chit-terms',
  'fund-chit-collections',
  'fund-chit-outstanding-savings',
  'fund-chit-fund-distributions',
  'fund-chit-fund-interest',
  'fund-chit-principal-repayments',
  'fund-chit-penalties',
  'fund-chit-member-benefits',
  'fund-chit-maturity',
  'fund-chit-early-exits',
  'fund-chit-renewals',
  'borrowings',
  'borrowings-monthly',
  'borrowings-interest',
  'borrowings-principal-repayments',
  'inter-group-funding',
  'cash-book',
  'cash-flow',
  'profit-loss',
  'financial-position',
  'outstanding-dues',
  'trial-balance',
  'ledger',
  'consolidated',
  'reconciliation',
] as const;

export type AllowedExportReportType = (typeof ALLOWED_EXPORT_REPORT_TYPES)[number];
