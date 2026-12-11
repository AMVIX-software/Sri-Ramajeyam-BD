import { BadRequestException } from '@nestjs/common';
import { assertSafeNonNegativePaise } from '@/common/utils/money.util';
import { BenefitApprovalMethod } from '@/modules/fund-chit/common/enums/fund-chit.enum';

export interface InstallmentSavingsInterestInput {
  cycleNumber: number;
  scheduledAmountPaise: number;
  paidAmountPaise: number;
  outstandingAmountPaise: number;
  eligibleSavingsPaise: number;
  savingsInterestRateBps: number;
  totalTermCycles: number;
  approvedWeightOverride?: number | null;
  reviewReason?: string | null;
}

export interface InstallmentSavingsInterestBreakdown {
  cycleNumber: number;
  scheduledAmountPaise: number;
  paidAmountPaise: number;
  outstandingAmountPaise: number;
  eligibleSavingsPaise: number;
  originalEligibilityWeight: number;
  approvedEligibilityWeight: number;
  applicableInterestRateBps: number;
  rawInterestNumerator: string;
  rawInterestDenominator: string;
  reviewReason: string | null;
}

export interface TotalSavingsInterestResult {
  totalRawInterestNumerator: string;
  totalRawInterestDenominator: string;
  maximumCalculatedInterestPaise: number;
  breakdown: InstallmentSavingsInterestBreakdown[];
}

/**
 * Ceiling to next whole rupee (* 100 paise) using exact BigInt arithmetic.
 * Examples:
 * - ₹3,250.01 (325001 / 1) -> ₹3,251 (325100 paise)
 * - ₹3,250.00 (325000 / 1) -> ₹3,250 (325000 paise)
 */
export function ceilToWholeRupee(numeratorPaise: bigint, denominator: bigint): number {
  if (numeratorPaise < 0n || denominator <= 0n) {
    throw new BadRequestException('Invalid rational arithmetic inputs for ceiling.');
  }
  if (numeratorPaise === 0n) {
    return 0;
  }

  const rupeeDenominator = denominator * 100n;
  const wholeRupees = (numeratorPaise + rupeeDenominator - 1n) / rupeeDenominator;
  const paiseBig = wholeRupees * 100n;
  if (paiseBig > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new BadRequestException('Calculated savings interest exceeds safe integer bounds.');
  }
  return Number(paiseBig);
}

/**
 * Calculates installment savings interest weight:
 * eligibleCycles = totalTermCycles - originalInstallmentCycle + 1.
 * E.g. 25 cycles: cycle 1 -> 25, cycle 25 -> 1; sum = 325.
 */
export function calculateSavingsInterestWeight(
  totalTermCycles: number,
  originalInstallmentCycle: number,
): number {
  if (!Number.isInteger(totalTermCycles) || totalTermCycles < 1) {
    throw new BadRequestException('totalTermCycles must be a positive integer.');
  }
  if (
    !Number.isInteger(originalInstallmentCycle) ||
    originalInstallmentCycle < 1 ||
    originalInstallmentCycle > totalTermCycles
  ) {
    throw new BadRequestException(
      `originalInstallmentCycle must be between 1 and ${totalTermCycles}.`,
    );
  }
  return totalTermCycles - originalInstallmentCycle + 1;
}

/**
 * Exact rational interest for one installment without intermediate whole-rupee rounding:
 * raw = eligibleSavingsPaise * savingsInterestRateBps * eligibleWeight / 10000
 */
export function calculateInstallmentSavingsInterest(params: {
  eligibleSavingsPaise: number;
  savingsInterestRateBps: number;
  eligibleWeight: number;
}): { numerator: bigint; denominator: bigint } {
  assertSafeNonNegativePaise(params.eligibleSavingsPaise, 'eligibleSavingsPaise');
  if (
    !Number.isSafeInteger(params.savingsInterestRateBps) ||
    params.savingsInterestRateBps < 0 ||
    params.savingsInterestRateBps > 10000
  ) {
    throw new BadRequestException('savingsInterestRateBps must be an integer between 0 and 10000.');
  }
  if (!Number.isSafeInteger(params.eligibleWeight) || params.eligibleWeight < 0) {
    throw new BadRequestException('eligibleWeight must be a non-negative integer.');
  }

  const numerator =
    BigInt(params.eligibleSavingsPaise) *
    BigInt(params.savingsInterestRateBps) *
    BigInt(params.eligibleWeight);

  return {
    numerator,
    denominator: 10000n,
  };
}

/**
 * Aggregates raw installment interest across all installments without intermediate rounding,
 * then applies ceiling rounding to the next whole rupee once on the total.
 */
export function calculateTotalSavingsInterest(
  installments: ReadonlyArray<InstallmentSavingsInterestInput>,
): TotalSavingsInterestResult {
  let totalNumerator = 0n;
  const commonDenominator = 10000n;
  const breakdown: InstallmentSavingsInterestBreakdown[] = [];

  for (const item of installments) {
    const originalWeight = calculateSavingsInterestWeight(item.totalTermCycles, item.cycleNumber);
    const approvedWeight =
      item.approvedWeightOverride !== undefined && item.approvedWeightOverride !== null
        ? item.approvedWeightOverride
        : originalWeight;

    if (
      !Number.isInteger(approvedWeight) ||
      approvedWeight < 0 ||
      approvedWeight > originalWeight
    ) {
      throw new BadRequestException(
        `Approved eligibility weight (${approvedWeight}) for cycle ${item.cycleNumber} must be between 0 and ${originalWeight}.`,
      );
    }

    const raw = calculateInstallmentSavingsInterest({
      eligibleSavingsPaise: item.eligibleSavingsPaise,
      savingsInterestRateBps: item.savingsInterestRateBps,
      eligibleWeight: approvedWeight,
    });

    totalNumerator += raw.numerator;

    breakdown.push({
      cycleNumber: item.cycleNumber,
      scheduledAmountPaise: item.scheduledAmountPaise,
      paidAmountPaise: item.paidAmountPaise,
      outstandingAmountPaise: item.outstandingAmountPaise,
      eligibleSavingsPaise: item.eligibleSavingsPaise,
      originalEligibilityWeight: originalWeight,
      approvedEligibilityWeight: approvedWeight,
      applicableInterestRateBps: item.savingsInterestRateBps,
      rawInterestNumerator: raw.numerator.toString(),
      rawInterestDenominator: raw.denominator.toString(),
      reviewReason: item.reviewReason ?? null,
    });
  }

  const maximumCalculatedInterestPaise = ceilToWholeRupee(totalNumerator, commonDenominator);

  return {
    totalRawInterestNumerator: totalNumerator.toString(),
    totalRawInterestDenominator: commonDenominator.toString(),
    maximumCalculatedInterestPaise,
    breakdown,
  };
}

/**
 * Computes final approved member benefit with whole-rupee ceiling rounding
 * and strict enforcement of [0, maximumCalculatedInterestPaise].
 */
export function calculateApprovedBenefit(params: {
  maximumCalculatedInterestPaise: number;
  method: BenefitApprovalMethod;
  approvedAmountPaise?: number;
  distributionPercentageBps?: number;
}): number {
  assertSafeNonNegativePaise(
    params.maximumCalculatedInterestPaise,
    'maximumCalculatedInterestPaise',
  );

  if (params.method === BenefitApprovalMethod.INDIVIDUAL) {
    if (params.approvedAmountPaise === undefined) {
      throw new BadRequestException('approvedAmountPaise is required for INDIVIDUAL approval.');
    }
    assertSafeNonNegativePaise(params.approvedAmountPaise, 'approvedAmountPaise');
    const rounded = ceilToWholeRupee(BigInt(params.approvedAmountPaise), 1n);
    const capped = Math.min(rounded, params.maximumCalculatedInterestPaise);
    if (params.approvedAmountPaise > params.maximumCalculatedInterestPaise) {
      throw new BadRequestException(
        `Approved benefit (${params.approvedAmountPaise} paise) cannot exceed maximum calculated interest (${params.maximumCalculatedInterestPaise} paise).`,
      );
    }
    return capped;
  }

  if (params.distributionPercentageBps === undefined) {
    throw new BadRequestException(
      'distributionPercentageBps is required for GROUP_PERCENTAGE approval.',
    );
  }
  if (
    !Number.isInteger(params.distributionPercentageBps) ||
    params.distributionPercentageBps < 0 ||
    params.distributionPercentageBps > 10000
  ) {
    throw new BadRequestException(
      'distributionPercentageBps must be an integer between 0 and 10000 (0%..100%).',
    );
  }

  const numerator =
    BigInt(params.maximumCalculatedInterestPaise) * BigInt(params.distributionPercentageBps);
  const rounded = ceilToWholeRupee(numerator, 10000n);
  return Math.min(rounded, params.maximumCalculatedInterestPaise);
}
