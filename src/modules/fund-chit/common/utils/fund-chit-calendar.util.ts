import { BadRequestException } from '@nestjs/common';
import { getLastDayOfYearMonth, parseIsoDateParts } from '@/common/utils/date.util';
import {
  CalendarSource,
  CollectionSchedule,
  FUND_CHIT_DEFAULTS,
  MonthEndPolicy,
} from '@/modules/fund-chit/common/enums/fund-chit.enum';
import {
  calculateNoPaymentExtendedDeadline,
  calculateNormalDueDate,
} from '@/modules/fund-chit/common/utils/payment-window.util';

export interface GeneratedCyclePreview {
  cycleNumber: number;
  collectionDate: string;
  normalDueDate: string;
  noPaymentExtendedDueDate: string;
  calendarSource: CalendarSource;
  calendarVersion: string;
  monthEndPolicy: MonthEndPolicy | null;
  requiresAdminReview: boolean;
  notes: string | null;
}

/**
 * Adds exact calendar days to a YYYY-MM-DD date string using UTC date arithmetic
 * to avoid any server or browser local-timezone drift.
 */
export function addCalendarDaysIso(isoDate: string, days: number): string {
  if (!Number.isInteger(days)) {
    throw new BadRequestException('days must be an integer.');
  }
  const { year, month, day } = parseIsoDateParts(isoDate);
  const dt = new Date(Date.UTC(year, month - 1, day + days));
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Resolves the monthly collection date for a given YYYY-MM using CLAMP_TO_MONTH_END policy.
 */
export function resolveMonthlyDateWithClamp(yearMonth: string, collectionDay: number): string {
  if (!Number.isInteger(collectionDay) || collectionDay < 1 || collectionDay > 31) {
    throw new BadRequestException('monthlyCollectionDay must be an integer between 1 and 31.');
  }
  const lastDayIso = getLastDayOfYearMonth(yearMonth);
  const lastDay = Number(lastDayIso.slice(8, 10));
  const effectiveDay = Math.min(collectionDay, lastDay);
  return `${yearMonth}-${String(effectiveDay).padStart(2, '0')}`;
}

/**
 * Generates monthly collection cycles with deterministic CLAMP_TO_MONTH_END month-end policy
 * (handling 28/29/30/31 day months and leap years accurately).
 */
export function generateMonthlyCollectionCycles(params: {
  startDate: string;
  durationCycles: number;
  monthlyCollectionDay: number;
  normalWindowDays?: number;
  extendedWindowDays?: number;
}): GeneratedCyclePreview[] {
  const { startDate, durationCycles, monthlyCollectionDay } = params;
  const normalWindowDays = params.normalWindowDays ?? FUND_CHIT_DEFAULTS.normalPaymentWindowDays;
  const extendedWindowDays =
    params.extendedWindowDays ?? FUND_CHIT_DEFAULTS.extendedPaymentWindowDays;

  if (!Number.isInteger(durationCycles) || durationCycles < 1 || durationCycles > 120) {
    throw new BadRequestException('durationCycles must be an integer between 1 and 120.');
  }

  const startParts = parseIsoDateParts(startDate);
  const firstMonthCandidate = resolveMonthlyDateWithClamp(
    startParts.yearMonth,
    monthlyCollectionDay,
  );

  // If startDate is after the clamped collection day of startDate's month, start in the next month.
  let baseYear = startParts.year;
  let baseMonth = startParts.month;
  if (firstMonthCandidate < startDate) {
    baseMonth += 1;
    if (baseMonth > 12) {
      baseMonth = 1;
      baseYear += 1;
    }
  }

  const cycles: GeneratedCyclePreview[] = [];
  for (let i = 0; i < durationCycles; i += 1) {
    const totalMonths = baseYear * 12 + (baseMonth - 1) + i;
    const targetYear = Math.floor(totalMonths / 12);
    const targetMonth = (totalMonths % 12) + 1;
    const ym = `${targetYear}-${String(targetMonth).padStart(2, '0')}`;
    const collectionDate = resolveMonthlyDateWithClamp(ym, monthlyCollectionDay);
    const normalDueDate = calculateNormalDueDate(collectionDate, normalWindowDays);
    const noPaymentExtendedDueDate = calculateNoPaymentExtendedDeadline(
      normalDueDate,
      extendedWindowDays,
    );

    cycles.push({
      cycleNumber: i + 1,
      collectionDate,
      normalDueDate,
      noPaymentExtendedDueDate,
      calendarSource: CalendarSource.MONTHLY_RULE_CLAMP_END,
      calendarVersion: FUND_CHIT_DEFAULTS.calendarVersion,
      monthEndPolicy: MonthEndPolicy.CLAMP_TO_MONTH_END,
      requiresAdminReview: false,
      notes: null,
    });
  }

  return cycles;
}

/**
 * Computes astronomical New Moon (phaseOffset = 0) or Full Moon (phaseOffset = 0.5)
 * Julian Ephemeris Day (JDE) using Jean Meeus, Astronomical Algorithms (2nd ed., Ch. 49),
 * then converts JDE -> UTC -> Asia/Kolkata (+05:30) YYYY-MM-DD.
 * Accuracy is within ~1-2 minutes of true syzygy; admins should still review against
 * local Tamil Panchangam sunrise-tithi rules before activating a term.
 */
export function computeLunarSyzygyIstDate(k: number): {
  istDate: string;
  istTimestamp: string;
} {
  const T = k / 1236.85;
  const T2 = T * T;
  const T3 = T2 * T;
  const T4 = T3 * T;

  const deg2rad = Math.PI / 180;
  const E = 1 - 0.002516 * T - 0.0000074 * T2;

  // Sun's mean anomaly
  const M = (2.5534 + 29.1053567 * k - 0.0000014 * T2 - 0.00000011 * T3) * deg2rad;
  // Moon's mean anomaly
  const Mp =
    (201.5643 + 385.81693528 * k + 0.0107582 * T2 + 0.00001238 * T3 - 0.000000058 * T4) * deg2rad;
  // Moon's argument of latitude
  const F =
    (160.7108 + 390.67050284 * k - 0.0016118 * T2 - 0.00000227 * T3 + 0.000000011 * T4) * deg2rad;
  // Longitude of ascending node
  const Omega = (124.7746 - 1.56375588 * k + 0.0020672 * T2 + 0.00000215 * T3) * deg2rad;

  let JDE =
    2451550.09766 + 29.530588861 * k + 0.00015437 * T2 - 0.00000015 * T3 + 0.00000000073 * T4;

  const isNewMoon = Math.abs(k - Math.round(k)) < 0.1;

  if (isNewMoon) {
    JDE +=
      -0.4072 * Math.sin(Mp) +
      0.17241 * E * Math.sin(M) +
      0.01608 * Math.sin(2 * Mp) +
      0.01039 * Math.sin(2 * F) +
      0.00739 * E * Math.sin(Mp - M) -
      0.00514 * E * Math.sin(Mp + M) +
      0.00208 * E * E * Math.sin(2 * M) -
      0.00111 * Math.sin(Mp - 2 * F) -
      0.00057 * Math.sin(Mp + 2 * F) +
      0.00056 * E * Math.sin(2 * Mp + M) -
      0.00042 * Math.sin(3 * Mp) +
      0.00042 * E * Math.sin(M + 2 * F) +
      0.00038 * E * Math.sin(M - 2 * F) -
      0.00024 * E * Math.sin(2 * Mp - M) -
      0.00017 * Math.sin(Omega) -
      0.00007 * Math.sin(Mp + 2 * M) +
      0.00004 * Math.sin(2 * Mp - 2 * F) +
      0.00004 * Math.sin(3 * M) +
      0.00003 * Math.sin(Mp + M - 2 * F) +
      0.00003 * Math.sin(2 * Mp + 2 * F) -
      0.00003 * Math.sin(Mp + M + 2 * F) +
      0.00003 * Math.sin(Mp - M + 2 * F) -
      0.00002 * Math.sin(Mp - M - 2 * F) -
      0.00002 * Math.sin(3 * Mp + M) +
      0.00002 * Math.sin(4 * Mp);
  } else {
    JDE +=
      -0.40614 * Math.sin(Mp) +
      0.17302 * E * Math.sin(M) +
      0.01614 * Math.sin(2 * Mp) +
      0.01043 * Math.sin(2 * F) +
      0.00734 * E * Math.sin(Mp - M) -
      0.00515 * E * Math.sin(Mp + M) +
      0.00209 * E * E * Math.sin(2 * M) -
      0.00111 * Math.sin(Mp - 2 * F) -
      0.00057 * Math.sin(Mp + 2 * F) +
      0.00056 * E * Math.sin(2 * Mp + M) -
      0.00042 * Math.sin(3 * Mp) +
      0.00042 * E * Math.sin(M + 2 * F) +
      0.00038 * E * Math.sin(M - 2 * F) -
      0.00024 * E * Math.sin(2 * Mp - M) -
      0.00017 * Math.sin(Omega) -
      0.00007 * Math.sin(Mp + 2 * M) +
      0.00004 * Math.sin(2 * Mp - 2 * F) +
      0.00004 * Math.sin(3 * M) +
      0.00003 * Math.sin(Mp + M - 2 * F) +
      0.00003 * Math.sin(2 * Mp + 2 * F) -
      0.00003 * Math.sin(Mp + M + 2 * F) +
      0.00003 * Math.sin(Mp - M + 2 * F) -
      0.00002 * Math.sin(Mp - M - 2 * F) -
      0.00002 * Math.sin(3 * Mp + M) +
      0.00002 * Math.sin(4 * Mp);
  }

  // Approximate Delta-T (seconds) around 2000..2100 (~64..100s) -> UT
  const deltaTSeconds = 69.0;
  const jdUtc = JDE - deltaTSeconds / 86400;
  // Unix epoch JD = 2440587.5
  const utcMs = (jdUtc - 2440587.5) * 86400000;
  // Convert to IST (+05:30 = 19800000 ms)
  const istMs = utcMs + 19800000;
  const istDt = new Date(istMs);
  const y = istDt.getUTCFullYear();
  const m = String(istDt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(istDt.getUTCDate()).padStart(2, '0');
  const hh = String(istDt.getUTCHours()).padStart(2, '0');
  const mm = String(istDt.getUTCMinutes()).padStart(2, '0');

  return {
    istDate: `${y}-${m}-${d}`,
    istTimestamp: `${y}-${m}-${d}T${hh}:${mm}:00+05:30`,
  };
}

/**
 * Generates astronomical Amavasai (New Moon) or Pournami (Full Moon) collection cycles
 * starting on or after `startDate` in Asia/Kolkata, naturally supporting variable synodic lengths
 * and multiple lunar events occurring within the same English calendar month.
 */
export function generateLunarCollectionCycles(params: {
  schedule: CollectionSchedule.AMAVASAI | CollectionSchedule.POURNAMI;
  startDate: string;
  durationCycles: number;
  normalWindowDays?: number;
  extendedWindowDays?: number;
}): GeneratedCyclePreview[] {
  const { schedule, startDate, durationCycles } = params;
  const normalWindowDays = params.normalWindowDays ?? FUND_CHIT_DEFAULTS.normalPaymentWindowDays;
  const extendedWindowDays =
    params.extendedWindowDays ?? FUND_CHIT_DEFAULTS.extendedPaymentWindowDays;

  if (!Number.isInteger(durationCycles) || durationCycles < 1 || durationCycles > 120) {
    throw new BadRequestException('durationCycles must be an integer between 1 and 120.');
  }

  const { year, month, day } = parseIsoDateParts(startDate);
  // Approximate decimal year
  const decimalYear = year + (month - 1) / 12 + (day - 1) / 365.25;
  const baseK = Math.floor((decimalYear - 2000) * 12.3685) - 3;
  const phaseOffset = schedule === CollectionSchedule.AMAVASAI ? 0 : 0.5;

  const cycles: GeneratedCyclePreview[] = [];
  let k = baseK + phaseOffset;
  let guard = 0;

  while (cycles.length < durationCycles && guard < 300) {
    guard += 1;
    const { istDate, istTimestamp } = computeLunarSyzygyIstDate(k);
    if (istDate >= startDate) {
      const normalDueDate = calculateNormalDueDate(istDate, normalWindowDays);
      const noPaymentExtendedDueDate = calculateNoPaymentExtendedDeadline(
        normalDueDate,
        extendedWindowDays,
      );
      cycles.push({
        cycleNumber: cycles.length + 1,
        collectionDate: istDate,
        normalDueDate,
        noPaymentExtendedDueDate,
        calendarSource: CalendarSource.ASTRONOMICAL_MEEUS_SYZYGY_IST,
        calendarVersion: FUND_CHIT_DEFAULTS.calendarVersion,
        monthEndPolicy: null,
        requiresAdminReview: true,
        notes: `Astronomical ${schedule} syzygy at ${istTimestamp} (review against local Tamil Panchangam sunrise-tithi before activation)`,
      });
    }
    k += 1;
  }

  if (cycles.length !== durationCycles) {
    throw new BadRequestException('Failed to generate complete lunar collection calendar.');
  }

  return cycles;
}

/**
 * Builds collection cycles from explicit admin-supplied manual dates.
 */
export function buildManualCollectionCycles(params: {
  collectionDates: string[];
  normalWindowDays?: number;
  extendedWindowDays?: number;
}): GeneratedCyclePreview[] {
  const normalWindowDays = params.normalWindowDays ?? FUND_CHIT_DEFAULTS.normalPaymentWindowDays;
  const extendedWindowDays =
    params.extendedWindowDays ?? FUND_CHIT_DEFAULTS.extendedPaymentWindowDays;

  const cycles = params.collectionDates.map((collectionDate, index) => {
    parseIsoDateParts(collectionDate);
    const normalDueDate = calculateNormalDueDate(collectionDate, normalWindowDays);
    const noPaymentExtendedDueDate = calculateNoPaymentExtendedDeadline(
      normalDueDate,
      extendedWindowDays,
    );
    return {
      cycleNumber: index + 1,
      collectionDate,
      normalDueDate,
      noPaymentExtendedDueDate,
      calendarSource: CalendarSource.ADMIN_MANUAL,
      calendarVersion: FUND_CHIT_DEFAULTS.calendarVersion,
      monthEndPolicy: null,
      requiresAdminReview: false,
      notes: null,
    };
  });

  validateCollectionCalendar(cycles);
  return cycles;
}

/**
 * Validates that a collection calendar has contiguous cycle numbers (1..N),
 * valid ISO dates, no duplicate dates, and strictly increasing chronological ordering.
 */
export function validateCollectionCalendar(
  cycles: ReadonlyArray<{ cycleNumber: number; collectionDate: string }>,
): void {
  if (cycles.length === 0) {
    throw new BadRequestException('Collection calendar must contain at least one cycle.');
  }

  const seenDates = new Set<string>();
  let previousDate: string | null = null;

  for (let i = 0; i < cycles.length; i += 1) {
    const cycle = cycles[i]!;
    if (cycle.cycleNumber !== i + 1) {
      throw new BadRequestException(
        `Invalid cycle sequence: expected cycleNumber ${i + 1}, got ${cycle.cycleNumber}.`,
      );
    }
    parseIsoDateParts(cycle.collectionDate);
    if (seenDates.has(cycle.collectionDate)) {
      throw new BadRequestException(
        `Duplicate collectionDate "${cycle.collectionDate}" detected in calendar.`,
      );
    }
    if (previousDate !== null && cycle.collectionDate <= previousDate) {
      throw new BadRequestException(
        `Cycle ${cycle.cycleNumber} date (${cycle.collectionDate}) must be strictly after cycle ${cycle.cycleNumber - 1} date (${previousDate}).`,
      );
    }
    seenDates.add(cycle.collectionDate);
    previousDate = cycle.collectionDate;
  }
}
