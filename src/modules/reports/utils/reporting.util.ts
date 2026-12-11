import { BadRequestException } from '@nestjs/common';
import {
  addCalendarMonthsToYearMonth,
  getLastDayOfYearMonth,
  parseIsoDateParts,
} from '@/common/utils/date.util';
import {
  DateRangePreset,
  OverdueAgingBucket,
  TrendGranularity,
} from '@/modules/reports/enums/report.enum';
import { ReportEnvelope, ResolvedDateWindow } from '@/modules/reports/types/report-metadata.types';

/**
 * Resolves Indian financial year (April 1 to March 31) for an ISO date (YYYY-MM-DD).
 */
export function resolveIndianFinancialYear(isoDate: string): {
  label: string;
  startYear: number;
  startDate: string;
  endDate: string;
} {
  const { year, month } = parseIsoDateParts(isoDate);
  const fyStartYear = month >= 4 ? year : year - 1;
  const fyEndShort = String((fyStartYear + 1) % 100).padStart(2, '0');
  return {
    label: `FY ${fyStartYear}-${fyEndShort}`,
    startYear: fyStartYear,
    startDate: `${fyStartYear}-04-01`,
    endDate: `${fyStartYear + 1}-03-31`,
  };
}

/**
 * Parses an explicit financialYear string such as "2026-27" or "FY 2026-27".
 */
export function parseFinancialYearBounds(financialYear: string): {
  label: string;
  startDate: string;
  endDate: string;
} {
  const cleaned = financialYear
    .trim()
    .toUpperCase()
    .replace(/^FY\s*/, '');
  const match = /^(\d{4})-(\d{2,4})$/.exec(cleaned);
  if (!match) {
    throw new BadRequestException(
      `Invalid financialYear "${financialYear}". Expected format like "2026-27" or "FY 2026-27".`,
    );
  }
  const startYear = Number(match[1]);
  const endSuffix = match[2];
  const expectedShort = String((startYear + 1) % 100).padStart(2, '0');
  const expectedFull = String(startYear + 1);
  if (endSuffix !== expectedShort && endSuffix !== expectedFull) {
    throw new BadRequestException(
      `Invalid financialYear "${financialYear}". End year must follow ${startYear}.`,
    );
  }
  return {
    label: `FY ${startYear}-${expectedShort}`,
    startDate: `${startYear}-04-01`,
    endDate: `${startYear + 1}-03-31`,
  };
}

/**
 * Resolves reporting period (fromDate, toDate) and cutoff (asOfDate) consistently in Asia/Kolkata.
 * Distinguishes period activity (fromDate..toDate) from cutoff balances (asOfDate).
 */
export function resolveReportingDateWindow(params: {
  todayIst: string;
  datePreset?: DateRangePreset;
  fromDate?: string;
  toDate?: string;
  asOfDate?: string;
  financialYear?: string;
}): ResolvedDateWindow {
  const { todayIst } = params;
  parseIsoDateParts(todayIst);

  const explicitAsOf = params.asOfDate ? params.asOfDate.slice(0, 10) : null;
  if (explicitAsOf) {
    parseIsoDateParts(explicitAsOf);
  }

  let fromDate: string | null = params.fromDate ? params.fromDate.slice(0, 10) : null;
  let toDate: string | null = params.toDate ? params.toDate.slice(0, 10) : null;
  if (fromDate) parseIsoDateParts(fromDate);
  if (toDate) parseIsoDateParts(toDate);

  let preset = params.datePreset;
  if (!preset) {
    if (params.financialYear) {
      const fy = parseFinancialYearBounds(params.financialYear);
      fromDate = fromDate ?? fy.startDate;
      toDate = toDate ?? fy.endDate;
      preset = DateRangePreset.CUSTOM;
    } else if (fromDate || toDate) {
      preset = DateRangePreset.CUSTOM;
    } else {
      preset = DateRangePreset.ALL_TIME;
    }
  } else {
    const currentFy = resolveIndianFinancialYear(todayIst);
    switch (preset) {
      case DateRangePreset.TODAY:
        fromDate = todayIst;
        toDate = todayIst;
        break;
      case DateRangePreset.CURRENT_CALENDAR_MONTH: {
        const ym = todayIst.slice(0, 7);
        fromDate = `${ym}-01`;
        toDate = getLastDayOfYearMonth(ym);
        break;
      }
      case DateRangePreset.PREVIOUS_CALENDAR_MONTH: {
        const { year, month } = parseIsoDateParts(todayIst);
        const prevYm =
          month === 1 ? `${year - 1}-12` : `${year}-${String(month - 1).padStart(2, '0')}`;
        fromDate = `${prevYm}-01`;
        toDate = getLastDayOfYearMonth(prevYm);
        break;
      }
      case DateRangePreset.CURRENT_FINANCIAL_YEAR:
        fromDate = currentFy.startDate;
        toDate = currentFy.endDate;
        break;
      case DateRangePreset.PREVIOUS_FINANCIAL_YEAR: {
        const prevStartYear = currentFy.startYear - 1;
        fromDate = `${prevStartYear}-04-01`;
        toDate = `${prevStartYear + 1}-03-31`;
        break;
      }
      case DateRangePreset.CUSTOM:
        if (params.financialYear && !fromDate && !toDate) {
          const fy = parseFinancialYearBounds(params.financialYear);
          fromDate = fy.startDate;
          toDate = fy.endDate;
        }
        break;
      case DateRangePreset.ALL_TIME:
        fromDate = null;
        toDate = null;
        break;
    }
  }

  if (fromDate && toDate && fromDate > toDate) {
    throw new BadRequestException(
      `fromDate (${fromDate}) cannot be later than toDate (${toDate}).`,
    );
  }

  const asOfDate = explicitAsOf ?? toDate ?? todayIst;
  const fyRef = resolveIndianFinancialYear(asOfDate).label;

  return {
    preset,
    fromDate,
    toDate,
    asOfDate,
    financialYear: fyRef,
  };
}

/**
 * Exact integer addition for paise amounts with safe integer overflow verification.
 */
export function sumSafePaise(values: readonly number[], fieldLabel = 'paiseSum'): number {
  let total = 0;
  for (const val of values) {
    if (!Number.isSafeInteger(val)) {
      throw new BadRequestException(`${fieldLabel} encountered non-integer paise value (${val}).`);
    }
    total += val;
    if (!Number.isSafeInteger(total)) {
      throw new BadRequestException(`${fieldLabel} exceeded MAX_SAFE_INTEGER.`);
    }
  }
  return total;
}

export function safeDiffPaise(a: number, b: number, fieldLabel = 'paiseDiff'): number {
  if (!Number.isSafeInteger(a) || !Number.isSafeInteger(b)) {
    throw new BadRequestException(`${fieldLabel} requires safe integer paise values.`);
  }
  const diff = a - b;
  if (!Number.isSafeInteger(diff)) {
    throw new BadRequestException(`${fieldLabel} exceeded safe integer bounds.`);
  }
  return diff;
}

export function buildReportEnvelope<TSummary, TRow>(params: {
  reportType: string;
  generatedAt: Date;
  asOfDate: string;
  filters: Record<string, unknown>;
  summary: TSummary;
  data: TRow[];
  pagination?: ReportEnvelope<TSummary, TRow>['pagination'];
  warnings?: string[];
}): ReportEnvelope<TSummary, TRow> {
  const envelope: ReportEnvelope<TSummary, TRow> = {
    reportType: params.reportType,
    generatedAt: params.generatedAt.toISOString(),
    asOfDate: params.asOfDate,
    timezone: 'Asia/Kolkata',
    currency: 'INR',
    amountUnit: 'PAISE',
    filters: params.filters,
    summary: params.summary,
    data: params.data,
  };
  if (params.pagination) {
    envelope.pagination = params.pagination;
  }
  if (params.warnings && params.warnings.length > 0) {
    envelope.warnings = params.warnings;
  }
  return envelope;
}

/**
 * Calculates exact calendar day difference (b - a) between two YYYY-MM-DD dates.
 */
export function diffIsoDays(earlierIso: string, laterIso: string): number {
  const a = parseIsoDateParts(earlierIso);
  const b = parseIsoDateParts(laterIso);
  const utcA = Date.UTC(a.year, a.month - 1, a.day);
  const utcB = Date.UTC(b.year, b.month - 1, b.day);
  return Math.round((utcB - utcA) / 86_400_000);
}

export function addIsoDays(isoDate: string, days: number): string {
  const { year, month, day } = parseIsoDateParts(isoDate);
  const d = new Date(Date.UTC(year, month - 1, day + days));
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dayStr = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${dayStr}`;
}

export function classifyOverdueBucket(
  dueDate: string | null | undefined,
  asOfDate: string,
): { bucket: OverdueAgingBucket; daysOverdue: number } {
  if (!dueDate) {
    return { bucket: OverdueAgingBucket.NO_CONTRACTUAL_DUE_DATE, daysOverdue: 0 };
  }
  const days = diffIsoDays(dueDate, asOfDate);
  if (days <= 0) {
    return { bucket: OverdueAgingBucket.NOT_YET_DUE, daysOverdue: 0 };
  }
  if (days <= 30) {
    return { bucket: OverdueAgingBucket.DAYS_1_30, daysOverdue: days };
  }
  if (days <= 60) {
    return { bucket: OverdueAgingBucket.DAYS_31_60, daysOverdue: days };
  }
  if (days <= 90) {
    return { bucket: OverdueAgingBucket.DAYS_61_90, daysOverdue: days };
  }
  return { bucket: OverdueAgingBucket.DAYS_90_PLUS, daysOverdue: days };
}

export interface PeriodBucket {
  periodKey: string;
  label: string;
  startDate: string;
  endDate: string;
}

/**
 * Enumerates chronological buckets (DAILY, WEEKLY, MONTHLY, YEARLY) without 30-day approximations.
 */
export function enumerateTrendBuckets(
  fromDate: string,
  toDate: string,
  granularity: TrendGranularity,
  maxBuckets = 366,
): PeriodBucket[] {
  parseIsoDateParts(fromDate);
  parseIsoDateParts(toDate);
  if (fromDate > toDate) {
    throw new BadRequestException('fromDate cannot be after toDate.');
  }

  const buckets: PeriodBucket[] = [];

  if (granularity === TrendGranularity.DAILY) {
    let cursor = fromDate;
    while (cursor <= toDate) {
      buckets.push({ periodKey: cursor, label: cursor, startDate: cursor, endDate: cursor });
      if (buckets.length > maxBuckets) {
        throw new BadRequestException(
          `Daily trend range exceeds maximum ${maxBuckets} days. Narrow your date range.`,
        );
      }
      cursor = addIsoDays(cursor, 1);
    }
    return buckets;
  }

  if (granularity === TrendGranularity.WEEKLY) {
    let cursor = fromDate;
    while (cursor <= toDate) {
      const candidateEnd = addIsoDays(cursor, 6);
      const endDate = candidateEnd <= toDate ? candidateEnd : toDate;
      buckets.push({
        periodKey: `${cursor}_to_${endDate}`,
        label: `${cursor} .. ${endDate}`,
        startDate: cursor,
        endDate,
      });
      if (buckets.length > maxBuckets) {
        throw new BadRequestException(`Weekly trend range exceeds ${maxBuckets} buckets.`);
      }
      cursor = addIsoDays(endDate, 1);
    }
    return buckets;
  }

  if (granularity === TrendGranularity.YEARLY) {
    const startYear = Number(fromDate.slice(0, 4));
    const endYear = Number(toDate.slice(0, 4));
    for (let y = startYear; y <= endYear; y += 1) {
      const startDate = `${y}-01-01` < fromDate ? fromDate : `${y}-01-01`;
      const endDate = `${y}-12-31` > toDate ? toDate : `${y}-12-31`;
      buckets.push({
        periodKey: String(y),
        label: String(y),
        startDate,
        endDate,
      });
    }
    return buckets;
  }

  // Default MONTHLY
  let ym = fromDate.slice(0, 7);
  const endYm = toDate.slice(0, 7);
  while (ym <= endYm) {
    const monthStart = `${ym}-01`;
    const monthEnd = getLastDayOfYearMonth(ym);
    buckets.push({
      periodKey: ym,
      label: ym,
      startDate: monthStart < fromDate ? fromDate : monthStart,
      endDate: monthEnd > toDate ? toDate : monthEnd,
    });
    if (buckets.length > 240) {
      throw new BadRequestException('Monthly trend range exceeds 240 months.');
    }
    ym = addCalendarMonthsToYearMonth(ym, 1);
  }
  return buckets;
}

const ONES = [
  '',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
];

const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function twoDigitsToWords(n: number): string {
  if (n < 20) return ONES[n] ?? '';
  const ten = Math.floor(n / 10);
  const one = n % 10;
  return one > 0 ? `${TENS[ten]} ${ONES[one]}` : (TENS[ten] ?? '');
}

function integerToIndianWords(num: number): string {
  if (num === 0) return 'Zero';
  const parts: string[] = [];

  const crore = Math.floor(num / 10_000_000);
  if (crore > 0) {
    parts.push(`${integerToIndianWords(crore)} Crore`);
    num %= 10_000_000;
  }
  const lakh = Math.floor(num / 100_000);
  if (lakh > 0) {
    parts.push(`${twoDigitsToWords(lakh)} Lakh`);
    num %= 100_000;
  }
  const thousand = Math.floor(num / 1000);
  if (thousand > 0) {
    parts.push(`${twoDigitsToWords(thousand)} Thousand`);
    num %= 1000;
  }
  const hundred = Math.floor(num / 100);
  if (hundred > 0) {
    parts.push(`${ONES[hundred]} Hundred`);
    num %= 100;
  }
  if (num > 0) {
    if (parts.length > 0) parts.push('and');
    parts.push(twoDigitsToWords(num));
  }
  return parts.join(' ').trim();
}

/**
 * Formats integer paise into Indian numbering words (Crore / Lakh / Thousand / Rupees & Paise).
 */
export function amountInWordsInr(amountPaise: number): string {
  if (!Number.isSafeInteger(amountPaise) || amountPaise < 0) {
    throw new BadRequestException('amountPaise must be a non-negative safe integer.');
  }
  const rupees = Math.floor(amountPaise / 100);
  const paise = amountPaise % 100;
  if (rupees === 0 && paise === 0) {
    return 'Rupees Zero Only';
  }
  const rupeePart = `Rupees ${integerToIndianWords(rupees)}`;
  if (paise === 0) {
    return `${rupeePart} Only`;
  }
  return `${rupeePart} and ${twoDigitsToWords(paise)} Paise Only`;
}

/**
 * Neutralizes spreadsheet formula injection (CSV/Excel) on string cell values.
 * Any string beginning with =, +, -, @, tab, or carriage return is prefixed with a single quote.
 */
export function sanitizeSpreadsheetCell(value: unknown): string | number | boolean {
  if (value === null || value === undefined) {
    return '';
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }
  if (value instanceof Date) {
    return formatDateToIstTimestamp(value);
  }
  const str =
    typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'
      ? String(value)
      : JSON.stringify(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

export function formatCsvCell(value: unknown): string {
  const sanitized = sanitizeSpreadsheetCell(value);
  const raw = String(sanitized);
  if (/[",\n\r]/.test(raw)) {
    return `"${raw.replace(/"/g, '""')}"`;
  }
  return raw;
}

export function buildSafeDownloadFilename(prefix: string, extension: string): string {
  const safePrefix =
    prefix
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 80) || 'report';
  const safeExt = extension.toLowerCase().replace(/[^a-z0-9]/g, '') || 'dat';
  return `${safePrefix}.${safeExt}`;
}

export function formatPaiseAsInrNumber(paise: number): number {
  if (!Number.isSafeInteger(paise)) {
    return Number((Math.round(paise) / 100).toFixed(2));
  }
  return Number((paise / 100).toFixed(2));
}

export function formatDateToIstTimestamp(date: Date): string {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  }).format(date);
}

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
