import { BadRequestException } from '@nestjs/common';

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

export const MIN_DUE_DAY = 1;
export const MAX_DUE_DAY = 28;

/**
 * Parses a YYYY-MM calendar month string strictly without timezone drift.
 */
export function parseYearMonth(yearMonth: string): { year: number; month: number } {
  if (typeof yearMonth !== 'string') {
    throw new BadRequestException('Month must be a string in YYYY-MM format.');
  }
  const match = /^(\d{4})-(\d{2})$/.exec(yearMonth.trim());
  if (!match) {
    throw new BadRequestException(`Invalid month "${yearMonth}". Expected YYYY-MM format.`);
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  if (month < 1 || month > 12 || year < 2000 || year > 2100) {
    throw new BadRequestException(`Invalid month "${yearMonth}". Month must be between 01 and 12.`);
  }

  return { year, month };
}

/**
 * Adds whole calendar months to a YYYY-MM string (avoids 30-day approximations).
 */
export function addCalendarMonthsToYearMonth(yearMonth: string, monthsToAdd: number): string {
  if (!Number.isInteger(monthsToAdd) || monthsToAdd < 0) {
    throw new BadRequestException('monthsToAdd must be a non-negative integer.');
  }
  const { year, month } = parseYearMonth(yearMonth);
  const totalMonths = year * 12 + (month - 1) + monthsToAdd;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = (totalMonths % 12) + 1;
  return `${targetYear}-${String(targetMonth).padStart(2, '0')}`;
}

/**
 * Computes inclusive final month for a group:
 * e.g. startMonth = "2026-12", durationMonths = 25 => endMonth = "2028-12".
 */
export function calculateEndMonth(startMonth: string, durationMonths: number): string {
  if (!Number.isInteger(durationMonths) || durationMonths < 1) {
    throw new BadRequestException('durationMonths must be an integer >= 1.');
  }
  return addCalendarMonthsToYearMonth(startMonth, durationMonths - 1);
}

/**
 * Generates an exact YYYY-MM-DD due date for monthNumber (1-based).
 * Restricting dueDay to 1..28 guarantees validity across February and leap years.
 */
export function generateScheduleDueDate(
  startMonth: string,
  monthNumber: number,
  dueDay: number,
): string {
  if (!Number.isInteger(monthNumber) || monthNumber < 1) {
    throw new BadRequestException('monthNumber must be a positive integer starting from 1.');
  }
  if (!Number.isInteger(dueDay) || dueDay < MIN_DUE_DAY || dueDay > MAX_DUE_DAY) {
    throw new BadRequestException(
      `dueDay must be an integer between ${MIN_DUE_DAY} and ${MAX_DUE_DAY}.`,
    );
  }

  const targetMonth = addCalendarMonthsToYearMonth(startMonth, monthNumber - 1);
  return `${targetMonth}-${String(dueDay).padStart(2, '0')}`;
}

/**
 * Formats YYYY-MM as "December 2026".
 */
export function formatYearMonthLabel(yearMonth: string): string {
  const { year, month } = parseYearMonth(yearMonth);
  return `${MONTH_NAMES[month - 1]} ${year}`;
}

/**
 * Calendar month date utilities using Asia/Kolkata conventions.
 * Avoids fixed 30-day approximations so monthly due dates remain exact across all months.
 */
export function addCalendarMonthsToIsoDate(
  startDateIso: string,
  monthsToAdd: number,
  dueDay: number,
): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(startDateIso.trim());
  if (!match) {
    throw new Error(`Invalid ISO date "${startDateIso}". Expected YYYY-MM-DD.`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const totalMonths = year * 12 + (month - 1) + monthsToAdd;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = (totalMonths % 12) + 1;
  return `${targetYear}-${String(targetMonth).padStart(2, '0')}-${String(dueDay).padStart(2, '0')}`;
}

export function getTodayIstIsoDate(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/**
 * Returns the current YYYY-MM calendar month string in Asia/Kolkata timezone.
 */
export function getCurrentIstYearMonth(now = new Date()): string {
  return getTodayIstIsoDate(now).slice(0, 7);
}

/**
 * Resolves 1-based month difference between startMonth (YYYY-MM) and referenceYearMonth (YYYY-MM).
 */
export function getCalendarMonthDifference(startMonth: string, referenceMonth: string): number {
  const start = parseYearMonth(startMonth);
  const ref = parseYearMonth(referenceMonth);
  return (ref.year - start.year) * 12 + (ref.month - start.month) + 1;
}

/**
 * Validates and splits a strict YYYY-MM-DD calendar date into year, month, day, and yearMonth.
 * Rejects impossible calendar dates such as 2027-02-30 or 2027-04-31.
 */
export function parseIsoDateParts(isoDate: string): {
  year: number;
  month: number;
  day: number;
  yearMonth: string;
} {
  if (typeof isoDate !== 'string') {
    throw new BadRequestException('Date must be a string in YYYY-MM-DD format.');
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) {
    throw new BadRequestException(`Invalid date "${isoDate}". Expected YYYY-MM-DD format.`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utcCheck = new Date(Date.UTC(year, month - 1, day));
  if (
    utcCheck.getUTCFullYear() !== year ||
    utcCheck.getUTCMonth() + 1 !== month ||
    utcCheck.getUTCDate() !== day
  ) {
    throw new BadRequestException(`Invalid calendar date "${isoDate}".`);
  }
  return {
    year,
    month,
    day,
    yearMonth: `${match[1]}-${match[2]}`,
  };
}

/**
 * Returns the exact last day (YYYY-MM-DD) of a given YYYY-MM calendar month, accounting for leap years.
 */
export function getLastDayOfYearMonth(yearMonth: string): string {
  const { year, month } = parseYearMonth(yearMonth);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${yearMonth}-${String(lastDay).padStart(2, '0')}`;
}

/**
 * Enumerates YYYY-MM calendar months inclusively within a safe bounded range (max 240 months).
 */
export function enumerateYearMonthsInclusive(
  startYearMonth: string,
  endYearMonth: string,
  maxMonths = 240,
): string[] {
  const start = parseYearMonth(startYearMonth);
  const end = parseYearMonth(endYearMonth);
  const count = (end.year - start.year) * 12 + (end.month - start.month) + 1;
  if (count < 1) {
    throw new BadRequestException(
      `endPeriod (${endYearMonth}) cannot be earlier than startPeriod (${startYearMonth}).`,
    );
  }
  if (count > maxMonths) {
    throw new BadRequestException(
      `Period range (${count} months) exceeds maximum allowed bound (${maxMonths} months).`,
    );
  }
  const periods: string[] = [];
  for (let i = 0; i < count; i += 1) {
    periods.push(addCalendarMonthsToYearMonth(startYearMonth, i));
  }
  return periods;
}

export function formatUtcDateToIstIsoDate(date: Date): string {
  return getTodayIstIsoDate(date);
}
