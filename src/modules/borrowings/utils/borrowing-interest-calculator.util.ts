import { BadRequestException } from '@nestjs/common';
import { addCalendarMonthsToYearMonth, getLastDayOfYearMonth } from '@/common/utils/date.util';
import { assertSafeNonNegativePaise, assertSafePositivePaise } from '@/common/utils/money.util';
import { BorrowingInterestType } from '@/modules/borrowings/enums/borrowing.enum';

export interface BorrowingInterestCalculationResult {
  openingPrincipalPaise: number;
  interestDuePaise: number;
  rawInterestNumerator: string;
  rawInterestDenominator: string;
}

/**
 * Exact BigInt ceiling division: ceil(numerator / denominator) without floating-point errors.
 */
export function ceilDivBigInt(numerator: bigint, denominator: bigint): bigint {
  if (numerator < 0n || denominator <= 0n) {
    throw new BadRequestException('Invalid financial division parameters.');
  }
  if (numerator === 0n) {
    return 0n;
  }
  return (numerator + denominator - 1n) / denominator;
}

/**
 * Percentage reducing balance interest rounded upward to nearest whole rupee:
 * rawInterestPaise = openingPrincipalPaise * monthlyInterestRateBps / 10000
 * roundedWholeRupees = ceil(openingPrincipalPaise * monthlyInterestRateBps / (10000 * 100))
 * return roundedWholeRupees * 100 paise
 */
export function calculatePercentageInterestPaise(
  openingPrincipalPaise: number,
  monthlyInterestRateBps: number,
): BorrowingInterestCalculationResult {
  assertSafeNonNegativePaise(openingPrincipalPaise, 'openingPrincipalPaise');
  if (
    !Number.isSafeInteger(monthlyInterestRateBps) ||
    monthlyInterestRateBps <= 0 ||
    monthlyInterestRateBps > 10000
  ) {
    throw new BadRequestException(
      'monthlyInterestRateBps must be a positive integer between 1 and 10000 basis points.',
    );
  }

  const openingBig = BigInt(openingPrincipalPaise);
  const bpsBig = BigInt(monthlyInterestRateBps);
  const numerator = openingBig * bpsBig;
  const rupeeDenominator = 10000n * 100n;
  const roundedPaiseBig = ceilDivBigInt(numerator, rupeeDenominator) * 100n;

  if (roundedPaiseBig > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new BadRequestException('Calculated percentage interest exceeds safe integer bounds.');
  }

  return {
    openingPrincipalPaise,
    interestDuePaise: Number(roundedPaiseBig),
    rawInterestNumerator: numerator.toString(),
    rawInterestDenominator: '10000',
  };
}

/**
 * Fixed-amount proportional reducing balance interest rounded upward to nearest whole rupee:
 * rawInterestPaise = originalMonthlyInterestPaise * openingPrincipalPaise / referencePrincipalPaise
 * roundedWholeRupees = ceil(originalMonthlyInterestPaise * openingPrincipalPaise / (referencePrincipalPaise * 100))
 * return roundedWholeRupees * 100 paise
 */
export function calculateFixedInterestPaise(
  openingPrincipalPaise: number,
  originalMonthlyInterestPaise: number,
  referencePrincipalPaise: number,
): BorrowingInterestCalculationResult {
  assertSafeNonNegativePaise(openingPrincipalPaise, 'openingPrincipalPaise');
  assertSafeNonNegativePaise(originalMonthlyInterestPaise, 'originalMonthlyInterestPaise');
  assertSafePositivePaise(referencePrincipalPaise, 'referencePrincipalPaise');

  if (openingPrincipalPaise > referencePrincipalPaise) {
    throw new BadRequestException(
      'openingPrincipalPaise cannot exceed fixedInterestReferencePrincipalPaise.',
    );
  }

  const openingBig = BigInt(openingPrincipalPaise);
  const fixedBig = BigInt(originalMonthlyInterestPaise);
  const refBig = BigInt(referencePrincipalPaise);
  const numerator = openingBig * fixedBig;
  const rupeeDenominator = refBig * 100n;
  const roundedPaiseBig = ceilDivBigInt(numerator, rupeeDenominator) * 100n;

  if (roundedPaiseBig > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new BadRequestException('Calculated fixed interest exceeds safe integer bounds.');
  }

  return {
    openingPrincipalPaise,
    interestDuePaise: Number(roundedPaiseBig),
    rawInterestNumerator: numerator.toString(),
    rawInterestDenominator: refBig.toString(),
  };
}

/**
 * Computes interest for one borrowing period given the opening principal of that calendar month.
 */
export function calculatePeriodBorrowingInterest(params: {
  openingPrincipalPaise: number;
  interestType: BorrowingInterestType;
  monthlyInterestRateBps: number | null;
  originalMonthlyInterestPaise: number | null;
  fixedInterestReferencePrincipalPaise: number | null;
}): BorrowingInterestCalculationResult {
  assertSafeNonNegativePaise(params.openingPrincipalPaise, 'openingPrincipalPaise');

  if (params.interestType === BorrowingInterestType.PERCENTAGE) {
    if (params.monthlyInterestRateBps === null) {
      throw new BadRequestException('monthlyInterestRateBps is required for PERCENTAGE interest.');
    }
    return calculatePercentageInterestPaise(
      params.openingPrincipalPaise,
      params.monthlyInterestRateBps,
    );
  }

  if (
    params.originalMonthlyInterestPaise === null ||
    params.fixedInterestReferencePrincipalPaise === null
  ) {
    throw new BadRequestException(
      'originalMonthlyInterestPaise and fixedInterestReferencePrincipalPaise are required for FIXED_AMOUNT interest.',
    );
  }

  return calculateFixedInterestPaise(
    params.openingPrincipalPaise,
    params.originalMonthlyInterestPaise,
    params.fixedInterestReferencePrincipalPaise,
  );
}

/**
 * Resolves exact IST calendar period metadata:
 * Current month interest is due on the 5th day of the SAME month (`YYYY-MM-05`).
 */
export function resolveInterestPeriodDates(
  interestPeriod: string,
  dueDay = 5,
): {
  interestPeriod: string;
  periodStart: string;
  periodEnd: string;
  dueDate: string;
} {
  return {
    interestPeriod,
    periodStart: `${interestPeriod}-01`,
    periodEnd: getLastDayOfYearMonth(interestPeriod),
    dueDate: `${interestPeriod}-${String(dueDay).padStart(2, '0')}`,
  };
}

/**
 * First applicable interest period for a receipt or repayment effective from the FOLLOWING calendar month.
 */
export function getNextCalendarPeriodFromDate(isoDate: string): string {
  const yearMonth = isoDate.slice(0, 7);
  return addCalendarMonthsToYearMonth(yearMonth, 1);
}
