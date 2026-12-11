import { BadRequestException } from '@nestjs/common';
import {
  DateRangePreset,
  OverdueAgingBucket,
  TrendGranularity,
} from '@/modules/reports/enums/report.enum';
import {
  amountInWordsInr,
  buildSafeDownloadFilename,
  classifyOverdueBucket,
  enumerateTrendBuckets,
  formatCsvCell,
  parseFinancialYearBounds,
  resolveIndianFinancialYear,
  resolveReportingDateWindow,
  safeDiffPaise,
  sanitizeSpreadsheetCell,
  sumSafePaise,
} from '@/modules/reports/utils/reporting.util';

describe('Reporting Utilities (Phase 8)', () => {
  describe('Indian Financial Year & Date Presets (Asia/Kolkata)', () => {
    it('resolves April 1 to March 31 Indian financial year accurately across boundary dates', () => {
      expect(resolveIndianFinancialYear('2026-03-31')).toEqual({
        label: 'FY 2025-26',
        startYear: 2025,
        startDate: '2025-04-01',
        endDate: '2026-03-31',
      });
      expect(resolveIndianFinancialYear('2026-04-01')).toEqual({
        label: 'FY 2026-27',
        startYear: 2026,
        startDate: '2026-04-01',
        endDate: '2027-03-31',
      });
    });

    it('parses financial year bounds and rejects invalid FY strings', () => {
      expect(parseFinancialYearBounds('2026-27')).toEqual({
        label: 'FY 2026-27',
        startDate: '2026-04-01',
        endDate: '2027-03-31',
      });
      expect(() => parseFinancialYearBounds('2026-29')).toThrow(BadRequestException);
    });

    it('resolves all date presets and rejects reversed custom date ranges', () => {
      const today = '2026-03-15';
      expect(
        resolveReportingDateWindow({
          todayIst: today,
          datePreset: DateRangePreset.CURRENT_CALENDAR_MONTH,
        }),
      ).toMatchObject({
        fromDate: '2026-03-01',
        toDate: '2026-03-31',
        asOfDate: '2026-03-31',
      });

      expect(
        resolveReportingDateWindow({
          todayIst: '2026-01-10',
          datePreset: DateRangePreset.PREVIOUS_CALENDAR_MONTH,
        }),
      ).toMatchObject({
        fromDate: '2025-12-01',
        toDate: '2025-12-31',
      });

      expect(
        resolveReportingDateWindow({
          todayIst: today,
          datePreset: DateRangePreset.PREVIOUS_FINANCIAL_YEAR,
        }),
      ).toMatchObject({
        fromDate: '2024-04-01',
        toDate: '2025-03-31',
      });

      expect(() =>
        resolveReportingDateWindow({
          todayIst: today,
          fromDate: '2026-05-10',
          toDate: '2026-05-01',
        }),
      ).toThrow(BadRequestException);
    });

    it('enumerates chronological trend buckets without 30-day approximations', () => {
      const monthly = enumerateTrendBuckets('2026-01-15', '2026-03-10', TrendGranularity.MONTHLY);
      expect(monthly.map((b) => b.periodKey)).toEqual(['2026-01', '2026-02', '2026-03']);
      expect(monthly[1]).toMatchObject({ startDate: '2026-02-01', endDate: '2026-02-28' });

      const daily = enumerateTrendBuckets('2026-02-27', '2026-03-02', TrendGranularity.DAILY);
      expect(daily.map((b) => b.periodKey)).toEqual([
        '2026-02-27',
        '2026-02-28',
        '2026-03-01',
        '2026-03-02',
      ]);
    });
  });

  describe('Exact Integer Arithmetic & Overdue Aging', () => {
    it('adds and subtracts safe integer paise and rejects floats', () => {
      expect(sumSafePaise([210000, 30000, 10700000])).toBe(10940000);
      expect(safeDiffPaise(10000000, 3000000)).toBe(7000000);
      expect(() => sumSafePaise([100.5])).toThrow(BadRequestException);
    });

    it('classifies overdue aging buckets and excludes principal without contractual due date', () => {
      expect(classifyOverdueBucket(null, '2026-12-10').bucket).toBe(
        OverdueAgingBucket.NO_CONTRACTUAL_DUE_DATE,
      );
      expect(classifyOverdueBucket('2026-12-15', '2026-12-10').bucket).toBe(
        OverdueAgingBucket.NOT_YET_DUE,
      );
      expect(classifyOverdueBucket('2026-11-20', '2026-12-10').bucket).toBe(
        OverdueAgingBucket.DAYS_1_30,
      );
      expect(classifyOverdueBucket('2026-10-20', '2026-12-10').bucket).toBe(
        OverdueAgingBucket.DAYS_31_60,
      );
      expect(classifyOverdueBucket('2026-09-20', '2026-12-10').bucket).toBe(
        OverdueAgingBucket.DAYS_61_90,
      );
      expect(classifyOverdueBucket('2026-08-01', '2026-12-10').bucket).toBe(
        OverdueAgingBucket.DAYS_90_PLUS,
      );
    });
  });

  describe('Amount in Words, Safe Filenames & Formula Injection Guards', () => {
    it('formats Indian currency amount in words accurately', () => {
      expect(amountInWordsInr(10700000)).toBe('Rupees One Lakh Seven Thousand Only');
      expect(amountInWordsInr(5000000)).toBe('Rupees Fifty Thousand Only');
      expect(amountInWordsInr(210050)).toBe('Rupees Two Thousand One Hundred and Fifty Paise Only');
      expect(amountInWordsInr(0)).toBe('Rupees Zero Only');
    });

    it('neutralizes CSV and Excel formula injection payloads', () => {
      expect(sanitizeSpreadsheetCell('=CMD|"/C calc"!A0')).toBe('\'=CMD|"/C calc"!A0');
      expect(sanitizeSpreadsheetCell('+1+1')).toBe("'+1+1");
      expect(sanitizeSpreadsheetCell('-100')).toBe("'-100");
      expect(sanitizeSpreadsheetCell('@SUM(A1:A2)')).toBe("'@SUM(A1:A2)");
      expect(formatCsvCell('=HYPERLINK("http://evil")')).toBe('"\'=HYPERLINK(""http://evil"")"');
    });

    it('sanitizes download filenames against path traversal', () => {
      expect(buildSafeDownloadFilename('../../etc/passwd?a=1', 'pdf')).toBe('etc-passwd-a-1.pdf');
    });
  });
});
