import { BadRequestException } from '@nestjs/common';
import { assertSafeNonNegativePaise, assertSafePositivePaise } from '@/common/utils/money.util';
import { FundInterestType } from '@/modules/fund-chit/common/enums/fund-chit.enum';

export interface FundInterestCalculationResult {
  openingPrincipalPaise: number;
  roundedInterestPaise: number;
  rawInterestNumerator: string;
  rawInterestDenominator: string;
}

/**
 * Rounds an exact rational amount in paise (numerator / denominator) to the nearest whole rupee
 * (* 100 paise) using exact BigInt half-up rounding (0.50 rupee rounds upward).
 *
 * Examples:
 * - ₹333.33 -> ₹333 (33300 paise)
 * - ₹333.50 -> ₹334 (33400 paise)
 * - ₹333.75 -> ₹334 (33400 paise)
 */
export function roundToNearestWholeRupee(numeratorPaise: bigint, denominator: bigint): number {
  if (numeratorPaise < 0n || denominator <= 0n) {
    throw new BadRequestException('Invalid rational arithmetic inputs for rounding.');
  }
  if (numeratorPaise === 0n) {
    return 0;
  }

  const rupeeDenominator = denominator * 100n;
  let wholeRupees = numeratorPaise / rupeeDenominator;
  const remainder = numeratorPaise % rupeeDenominator;

  if (remainder * 2n >= rupeeDenominator) {
    wholeRupees += 1n;
  }

  const paiseBig = wholeRupees * 100n;
  if (paiseBig > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new BadRequestException('Rounded interest exceeds safe integer bounds.');
  }
  return Number(paiseBig);
}

/**
 * Computes opening principal for fund interest cycle N:
 * sum of actual distributions whose interestEffectiveFromCycleNumber <= N
 * minus sum of actual principal repayments whose interestEffectFromCycleNumber <= N.
 */
export function calculateFundOpeningPrincipal(params: {
  eligibleDistributedPrincipalPaise: number;
  eligibleRepaidPrincipalPaise: number;
}): number {
  assertSafeNonNegativePaise(
    params.eligibleDistributedPrincipalPaise,
    'eligibleDistributedPrincipalPaise',
  );
  assertSafeNonNegativePaise(params.eligibleRepaidPrincipalPaise, 'eligibleRepaidPrincipalPaise');

  if (params.eligibleRepaidPrincipalPaise > params.eligibleDistributedPrincipalPaise) {
    throw new BadRequestException(
      'Eligible repaid principal cannot exceed eligible distributed principal.',
    );
  }

  return params.eligibleDistributedPrincipalPaise - params.eligibleRepaidPrincipalPaise;
}

/**
 * Percentage reducing-balance fund interest rounded to nearest whole rupee:
 * rawInterestPaise = openingPrincipalPaise * rateBps / 10000
 */
export function calculatePercentageFundInterest(
  openingPrincipalPaise: number,
  rateBps: number,
): FundInterestCalculationResult {
  assertSafeNonNegativePaise(openingPrincipalPaise, 'openingPrincipalPaise');
  if (!Number.isSafeInteger(rateBps) || rateBps < 0 || rateBps > 10000) {
    throw new BadRequestException('rateBps must be an integer between 0 and 10000.');
  }

  const numerator = BigInt(openingPrincipalPaise) * BigInt(rateBps);
  const denominator = 10000n;
  const roundedInterestPaise = roundToNearestWholeRupee(numerator, denominator);

  return {
    openingPrincipalPaise,
    roundedInterestPaise,
    rawInterestNumerator: numerator.toString(),
    rawInterestDenominator: denominator.toString(),
  };
}

/**
 * Fixed-amount proportional reducing-balance fund interest rounded to nearest whole rupee:
 * rawInterestPaise = openingPrincipalPaise * agreedFixedInterestPaise / referencePrincipalPaise
 */
export function calculateFixedFundInterest(
  openingPrincipalPaise: number,
  agreedFixedInterestPaise: number,
  referencePrincipalPaise: number,
): FundInterestCalculationResult {
  assertSafeNonNegativePaise(openingPrincipalPaise, 'openingPrincipalPaise');
  assertSafeNonNegativePaise(agreedFixedInterestPaise, 'agreedFixedInterestPaise');
  assertSafePositivePaise(referencePrincipalPaise, 'referencePrincipalPaise');

  if (openingPrincipalPaise > referencePrincipalPaise) {
    throw new BadRequestException(
      'openingPrincipalPaise cannot exceed approved referencePrincipalPaise.',
    );
  }

  const numerator = BigInt(openingPrincipalPaise) * BigInt(agreedFixedInterestPaise);
  const denominator = BigInt(referencePrincipalPaise);
  const roundedInterestPaise = roundToNearestWholeRupee(numerator, denominator);

  return {
    openingPrincipalPaise,
    roundedInterestPaise,
    rawInterestNumerator: numerator.toString(),
    rawInterestDenominator: denominator.toString(),
  };
}

export function calculateCycleFundInterest(params: {
  openingPrincipalPaise: number;
  interestType: FundInterestType;
  rateBps: number | null;
  fixedInterestPaise: number | null;
  referencePrincipalPaise: number | null;
}): FundInterestCalculationResult {
  if (params.interestType === FundInterestType.PERCENTAGE) {
    if (params.rateBps === null) {
      throw new BadRequestException('rateBps is required for PERCENTAGE fund interest.');
    }
    return calculatePercentageFundInterest(params.openingPrincipalPaise, params.rateBps);
  }

  if (params.fixedInterestPaise === null || params.referencePrincipalPaise === null) {
    throw new BadRequestException(
      'fixedInterestPaise and referencePrincipalPaise are required for FIXED_AMOUNT fund interest.',
    );
  }
  return calculateFixedFundInterest(
    params.openingPrincipalPaise,
    params.fixedInterestPaise,
    params.referencePrincipalPaise,
  );
}
