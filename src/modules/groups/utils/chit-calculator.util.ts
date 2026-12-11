import { BadRequestException } from '@nestjs/common';
import {
  addCalendarMonthsToYearMonth,
  calculateEndMonth,
  formatYearMonthLabel,
  generateScheduleDueDate,
  MAX_DUE_DAY,
  MIN_DUE_DAY,
  parseYearMonth,
} from '@/common/utils/date.util';
import {
  assertSafeDerivedPaise,
  assertSafeNonNegativePaise,
  assertSafePositivePaise,
} from '@/common/utils/money.util';

export const MIN_CHIT_DURATION_MONTHS = 1;
export const MAX_CHIT_DURATION_MONTHS = 120;

export interface FixedChitConfig {
  initialPayoutPaise: number;
  baseContributionPaise: number;
  monthlyInterestPaise: number;
  durationMonths: number;
  startMonth: string;
  dueDay: number;
}

export interface PayoutScheduleItem {
  monthNumber: number;
  monthCode: string;
  monthLabel: string;
  dueDate: string;
  baseContributionPaise: number;
  payoutAmountPaise: number;
}

export interface MonthlyDueDateItem {
  monthNumber: number;
  monthCode: string;
  dueDate: string;
}

export interface FixedChitGroupMetrics {
  durationMonths: number;
  distinctMemberCount: number;
  totalEnrollments: number;
  monthlyPayoutIncrementPaise: number;
  postPayoutAdditionalPaise: number;
  postPayoutContributionPaise: number;
  firstMonthPayoutPaise: number;
  finalMonthPayoutPaise: number;
  endMonth: string;
}

export interface LateEnrollmentInstallmentItem {
  monthNumber: number;
  monthCode: string;
  monthLabel: string;
  dueDate: string;
  amountPaise: number;
  installmentType: 'PREVIOUS_INSTALLMENT' | 'JOINING_MONTH_INSTALLMENT';
}

export interface LateEnrollmentCalculationResult {
  joiningMonthNumber: number;
  previousInstallmentCount: number;
  chitCount: number;
  baseContributionPaise: number;
  previousMonthDuesPaise: number;
  currentMonthDuePaise: number;
  totalJoiningMonthPayablePaise: number;
  totalPayableAllChitsPaise: number;
  perChitSchedule: LateEnrollmentInstallmentItem[];
}

export function validateDurationMonths(durationMonths: number): void {
  if (
    !Number.isInteger(durationMonths) ||
    durationMonths < MIN_CHIT_DURATION_MONTHS ||
    durationMonths > MAX_CHIT_DURATION_MONTHS
  ) {
    throw new BadRequestException(
      `durationMonths must be an integer between ${MIN_CHIT_DURATION_MONTHS} and ${MAX_CHIT_DURATION_MONTHS}.`,
    );
  }
}

export function validateFixedChitConfig(config: FixedChitConfig): void {
  assertSafePositivePaise(config.initialPayoutPaise, 'initialPayoutPaise');
  assertSafePositivePaise(config.baseContributionPaise, 'baseContributionPaise');
  assertSafeNonNegativePaise(config.monthlyInterestPaise, 'monthlyInterestPaise');
  validateDurationMonths(config.durationMonths);
  parseYearMonth(config.startMonth);

  if (
    !Number.isInteger(config.dueDay) ||
    config.dueDay < MIN_DUE_DAY ||
    config.dueDay > MAX_DUE_DAY
  ) {
    throw new BadRequestException(
      `dueDay must be an integer between ${MIN_DUE_DAY} and ${MAX_DUE_DAY}.`,
    );
  }
}

export function validateMonthNumber(
  monthNumber: number,
  durationMonths: number,
  fieldName = 'monthNumber',
): void {
  if (!Number.isInteger(monthNumber) || monthNumber < 1 || monthNumber > durationMonths) {
    throw new BadRequestException(
      `${fieldName} (${monthNumber}) must be an integer between 1 and ${durationMonths}.`,
    );
  }
}

/**
 * Approved Fixed Chit Payout Formula:
 * payoutAmountPaise = initialPayoutPaise + (monthNumber - 1) * monthlyInterestPaise
 * Note: Schedule indicates applicable payout amount per month; zero or multiple payouts may occur per month.
 */
export function calculatePayoutAmount(config: FixedChitConfig, monthNumber: number): number {
  validateFixedChitConfig(config);
  validateMonthNumber(monthNumber, config.durationMonths);
  const amount = config.initialPayoutPaise + (monthNumber - 1) * config.monthlyInterestPaise;
  return assertSafeDerivedPaise(amount, 'payoutAmountPaise');
}

/**
 * Approved Enrollment Monthly Contribution Formula:
 * - Before payout and during payout month: baseContributionPaise
 * - Strictly from the month AFTER confirmedPayoutMonth onward:
 *   baseContributionPaise + monthlyInterestPaise
 */
export function calculateMonthlyContribution(
  config: FixedChitConfig,
  contributionMonth: number,
  confirmedPayoutMonth: number | null,
): number {
  validateFixedChitConfig(config);
  validateMonthNumber(contributionMonth, config.durationMonths, 'contributionMonth');

  if (confirmedPayoutMonth !== null) {
    validateMonthNumber(confirmedPayoutMonth, config.durationMonths, 'confirmedPayoutMonth');
  }

  const hasReceivedPriorPayout =
    confirmedPayoutMonth !== null && contributionMonth > confirmedPayoutMonth;

  const amount =
    config.baseContributionPaise + (hasReceivedPriorPayout ? config.monthlyInterestPaise : 0);

  return assertSafeDerivedPaise(amount, 'monthlyContributionPaise');
}

export function calculateLifetimeContribution(
  config: FixedChitConfig,
  confirmedPayoutMonth: number | null,
): number {
  validateFixedChitConfig(config);
  if (confirmedPayoutMonth !== null) {
    validateMonthNumber(confirmedPayoutMonth, config.durationMonths, 'confirmedPayoutMonth');
  }

  let total = 0;
  for (let month = 1; month <= config.durationMonths; month += 1) {
    total += calculateMonthlyContribution(config, month, confirmedPayoutMonth);
  }
  return assertSafeDerivedPaise(total, 'lifetimeContributionPaise');
}

/**
 * Confirmed Late Enrollment Calculation Preview (Section 7):
 * - previousMonthDuesPaise = (joiningMonthNumber - 1) * baseContributionPaise
 * - currentMonthDuePaise = baseContributionPaise
 * - totalJoiningMonthPayablePaise = previousMonthDuesPaise + currentMonthDuePaise
 * Persistent monthly obligations are generated in Phase 4.
 */
export function calculateLateEnrollmentDues(
  config: Pick<
    FixedChitConfig,
    'baseContributionPaise' | 'durationMonths' | 'startMonth' | 'dueDay'
  >,
  joiningMonthNumber: number,
  chitCount = 1,
): LateEnrollmentCalculationResult {
  assertSafePositivePaise(config.baseContributionPaise, 'baseContributionPaise');
  validateDurationMonths(config.durationMonths);
  validateMonthNumber(joiningMonthNumber, config.durationMonths, 'joiningMonthNumber');
  parseYearMonth(config.startMonth);

  if (!Number.isInteger(chitCount) || chitCount < 1 || chitCount > 100) {
    throw new BadRequestException('chitCount must be an integer between 1 and 100.');
  }

  const previousInstallmentCount = joiningMonthNumber - 1;
  const previousMonthDuesPaise = assertSafeDerivedPaise(
    previousInstallmentCount * config.baseContributionPaise,
    'previousMonthDuesPaise',
  );
  const currentMonthDuePaise = config.baseContributionPaise;
  const totalJoiningMonthPayablePaise = assertSafeDerivedPaise(
    previousMonthDuesPaise + currentMonthDuePaise,
    'totalJoiningMonthPayablePaise',
  );
  const totalPayableAllChitsPaise = assertSafeDerivedPaise(
    totalJoiningMonthPayablePaise * chitCount,
    'totalPayableAllChitsPaise',
  );

  const perChitSchedule: LateEnrollmentInstallmentItem[] = [];
  for (let monthNumber = 1; monthNumber <= joiningMonthNumber; monthNumber += 1) {
    const monthCode = addCalendarMonthsToYearMonth(config.startMonth, monthNumber - 1);
    const dueDate = generateScheduleDueDate(config.startMonth, monthNumber, config.dueDay);
    perChitSchedule.push({
      monthNumber,
      monthCode,
      monthLabel: formatYearMonthLabel(monthCode),
      dueDate,
      amountPaise: config.baseContributionPaise,
      installmentType:
        monthNumber < joiningMonthNumber ? 'PREVIOUS_INSTALLMENT' : 'JOINING_MONTH_INSTALLMENT',
    });
  }

  return {
    joiningMonthNumber,
    previousInstallmentCount,
    chitCount,
    baseContributionPaise: config.baseContributionPaise,
    previousMonthDuesPaise,
    currentMonthDuePaise,
    totalJoiningMonthPayablePaise,
    totalPayableAllChitsPaise,
    perChitSchedule,
  };
}

export function generateMonthlyDueDates(
  startMonth: string,
  durationMonths: number,
  dueDay: number,
): MonthlyDueDateItem[] {
  validateDurationMonths(durationMonths);
  parseYearMonth(startMonth);

  const dates: MonthlyDueDateItem[] = [];
  for (let monthNumber = 1; monthNumber <= durationMonths; monthNumber += 1) {
    const monthCode = addCalendarMonthsToYearMonth(startMonth, monthNumber - 1);
    const dueDate = generateScheduleDueDate(startMonth, monthNumber, dueDay);
    dates.push({ monthNumber, monthCode, dueDate });
  }
  return dates;
}

export function generatePayoutSchedule(config: FixedChitConfig): PayoutScheduleItem[] {
  validateFixedChitConfig(config);

  const schedule: PayoutScheduleItem[] = [];
  for (let monthNumber = 1; monthNumber <= config.durationMonths; monthNumber += 1) {
    const monthCode = addCalendarMonthsToYearMonth(config.startMonth, monthNumber - 1);
    const dueDate = generateScheduleDueDate(config.startMonth, monthNumber, config.dueDay);
    const payoutAmountPaise = calculatePayoutAmount(config, monthNumber);

    schedule.push({
      monthNumber,
      monthCode,
      monthLabel: formatYearMonthLabel(monthCode),
      dueDate,
      baseContributionPaise: config.baseContributionPaise,
      payoutAmountPaise,
    });
  }
  return schedule;
}

export function calculateGroupSummary(
  config: FixedChitConfig,
  totalEnrollments: number,
  distinctMemberCount: number,
): FixedChitGroupMetrics {
  validateFixedChitConfig(config);

  if (!Number.isInteger(totalEnrollments) || totalEnrollments < 0) {
    throw new BadRequestException('totalEnrollments must be a non-negative integer.');
  }
  if (
    !Number.isInteger(distinctMemberCount) ||
    distinctMemberCount < 0 ||
    distinctMemberCount > totalEnrollments
  ) {
    throw new BadRequestException(
      `distinctMemberCount (${distinctMemberCount}) must be between 0 and totalEnrollments (${totalEnrollments}).`,
    );
  }

  const postPayoutContributionPaise = assertSafeDerivedPaise(
    config.baseContributionPaise + config.monthlyInterestPaise,
    'postPayoutContributionPaise',
  );
  const firstMonthPayoutPaise = calculatePayoutAmount(config, 1);
  const finalMonthPayoutPaise = calculatePayoutAmount(config, config.durationMonths);
  const endMonth = calculateEndMonth(config.startMonth, config.durationMonths);

  return {
    durationMonths: config.durationMonths,
    distinctMemberCount,
    totalEnrollments,
    monthlyPayoutIncrementPaise: config.monthlyInterestPaise,
    postPayoutAdditionalPaise: config.monthlyInterestPaise,
    postPayoutContributionPaise,
    firstMonthPayoutPaise,
    finalMonthPayoutPaise,
    endMonth,
  };
}
