import { PaginationMeta } from '@/common/types/api-response.types';
import { DateRangePreset } from '@/modules/reports/enums/report.enum';

export interface ResolvedDateWindow {
  preset: DateRangePreset;
  fromDate: string | null;
  toDate: string | null;
  asOfDate: string;
  financialYear: string;
}

export interface ReportEnvelope<
  TSummary = Record<string, unknown>,
  TRow = Record<string, unknown>,
> {
  reportType: string;
  generatedAt: string;
  asOfDate: string;
  timezone: 'Asia/Kolkata';
  currency: 'INR';
  amountUnit: 'PAISE';
  filters: Record<string, unknown>;
  summary: TSummary;
  data: TRow[];
  pagination?: PaginationMeta;
  warnings?: string[];
}
