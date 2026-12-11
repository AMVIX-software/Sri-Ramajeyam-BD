import { BadRequestException } from '@nestjs/common';
import { assertSafeNonNegativePaise } from '@/common/utils/money.util';
import {
  EarlyExitPenaltyType,
  PendingSavingsSettlementMethod,
} from '@/modules/fund-chit/common/enums/fund-chit.enum';
import { roundToNearestWholeRupee } from '@/modules/fund-chit/common/utils/fund-interest-calculator.util';

export interface MaturityDeductionAllocationResult {
  fundPrincipalDeductionPaise: number;
  fundInterestDeductionPaise: number;
  penaltyDeductionPaise: number;
  totalDeductionsPaise: number;
  netCashPayablePaise: number;
  remainingPrincipalPaise: number;
  remainingInterestPaise: number;
  remainingPenaltyPaise: number;
  remainingRecoveryPaise: number;
}

/**
 * Allocates maturity or early-exit entitlement against actual outstanding liabilities
 * strictly in priority order:
 * 1. Fund principal
 * 2. Fund interest
 * 3. Penalty
 *
 * Guarantees net cash payable is never negative and remaining liabilities are preserved for recovery.
 */
export function allocateMaturityDeductions(params: {
  availableEntitlementPaise: number;
  outstandingFundPrincipalPaise: number;
  outstandingFundInterestPaise: number;
  outstandingPenaltiesPaise: number;
}): MaturityDeductionAllocationResult {
  assertSafeNonNegativePaise(params.availableEntitlementPaise, 'availableEntitlementPaise');
  assertSafeNonNegativePaise(params.outstandingFundPrincipalPaise, 'outstandingFundPrincipalPaise');
  assertSafeNonNegativePaise(params.outstandingFundInterestPaise, 'outstandingFundInterestPaise');
  assertSafeNonNegativePaise(params.outstandingPenaltiesPaise, 'outstandingPenaltiesPaise');

  let remainingEntitlement = params.availableEntitlementPaise;

  const fundPrincipalDeductionPaise = Math.min(
    remainingEntitlement,
    params.outstandingFundPrincipalPaise,
  );
  remainingEntitlement -= fundPrincipalDeductionPaise;

  const fundInterestDeductionPaise = Math.min(
    remainingEntitlement,
    params.outstandingFundInterestPaise,
  );
  remainingEntitlement -= fundInterestDeductionPaise;

  const penaltyDeductionPaise = Math.min(remainingEntitlement, params.outstandingPenaltiesPaise);
  remainingEntitlement -= penaltyDeductionPaise;

  const totalDeductionsPaise =
    fundPrincipalDeductionPaise + fundInterestDeductionPaise + penaltyDeductionPaise;
  const netCashPayablePaise = remainingEntitlement;

  const remainingPrincipalPaise =
    params.outstandingFundPrincipalPaise - fundPrincipalDeductionPaise;
  const remainingInterestPaise = params.outstandingFundInterestPaise - fundInterestDeductionPaise;
  const remainingPenaltyPaise = params.outstandingPenaltiesPaise - penaltyDeductionPaise;
  const remainingRecoveryPaise =
    remainingPrincipalPaise + remainingInterestPaise + remainingPenaltyPaise;

  return {
    fundPrincipalDeductionPaise,
    fundInterestDeductionPaise,
    penaltyDeductionPaise,
    totalDeductionsPaise,
    netCashPayablePaise,
    remainingPrincipalPaise,
    remainingInterestPaise,
    remainingPenaltyPaise,
    remainingRecoveryPaise,
  };
}

export interface MaturityPreviewInput {
  scheduledSavingsPaise: number;
  paidSavingsPaise: number;
  approvedBenefitPaise: number;
  pendingSavingsSettlementMethod: PendingSavingsSettlementMethod;
  outstandingFundPrincipalPaise: number;
  outstandingFundInterestPaise: number;
  outstandingPenaltiesPaise: number;
}

export interface MaturityPreviewResult extends MaturityDeductionAllocationResult {
  scheduledSavingsPaise: number;
  paidSavingsPaise: number;
  outstandingSavingsPaise: number;
  approvedBenefitPaise: number;
  grossScheduledMaturityPaise: number;
  savingsDeductionPaise: number;
  availableEntitlementBeforeFundDeductionsPaise: number;
  canSettleImmediately: boolean;
  blockingReason: string | null;
}

/**
 * Computes exact maturity settlement preview without double-deducting unpaid savings
 * and without inventing imaginary fund principal/interest/penalty deductions.
 */
export function calculateMaturityPreview(input: MaturityPreviewInput): MaturityPreviewResult {
  assertSafeNonNegativePaise(input.scheduledSavingsPaise, 'scheduledSavingsPaise');
  assertSafeNonNegativePaise(input.paidSavingsPaise, 'paidSavingsPaise');
  assertSafeNonNegativePaise(input.approvedBenefitPaise, 'approvedBenefitPaise');

  if (input.paidSavingsPaise > input.scheduledSavingsPaise) {
    throw new BadRequestException('paidSavingsPaise cannot exceed scheduledSavingsPaise.');
  }

  const outstandingSavingsPaise = input.scheduledSavingsPaise - input.paidSavingsPaise;
  const grossScheduledMaturityPaise = input.scheduledSavingsPaise + input.approvedBenefitPaise;

  let savingsDeductionPaise = 0;
  let availableEntitlementBeforeFundDeductionsPaise = 0;
  let canSettleImmediately = true;
  let blockingReason: string | null = null;

  if (
    input.pendingSavingsSettlementMethod === PendingSavingsSettlementMethod.DEDUCT_UNPAID_SAVINGS
  ) {
    savingsDeductionPaise = outstandingSavingsPaise;
    // Equivalent to: paidSavingsPaise + approvedBenefitPaise (never subtracts unpaid savings twice)
    availableEntitlementBeforeFundDeductionsPaise =
      grossScheduledMaturityPaise - savingsDeductionPaise;
  } else {
    savingsDeductionPaise = 0;
    availableEntitlementBeforeFundDeductionsPaise =
      input.paidSavingsPaise + input.approvedBenefitPaise;
    if (outstandingSavingsPaise > 0) {
      canSettleImmediately = false;
      blockingReason =
        'COLLECT_PENDING_SAVINGS_FIRST requires all outstanding savings installments to be collected before settlement.';
    }
  }

  const allocation = allocateMaturityDeductions({
    availableEntitlementPaise: availableEntitlementBeforeFundDeductionsPaise,
    outstandingFundPrincipalPaise: input.outstandingFundPrincipalPaise,
    outstandingFundInterestPaise: input.outstandingFundInterestPaise,
    outstandingPenaltiesPaise: input.outstandingPenaltiesPaise,
  });

  return {
    scheduledSavingsPaise: input.scheduledSavingsPaise,
    paidSavingsPaise: input.paidSavingsPaise,
    outstandingSavingsPaise,
    approvedBenefitPaise: input.approvedBenefitPaise,
    grossScheduledMaturityPaise,
    savingsDeductionPaise,
    availableEntitlementBeforeFundDeductionsPaise,
    canSettleImmediately,
    blockingReason,
    ...allocation,
  };
}

export interface EarlyExitPreviewInput {
  actualPaidSavingsPaise: number;
  approvedEarlyExitInterestPaise: number;
  earlyExitPenaltyType: EarlyExitPenaltyType;
  earlyExitPenaltyValue: number;
  outstandingFundPrincipalPaise: number;
  outstandingFundInterestPaise: number;
  outstandingPenaltiesPaise: number;
}

export interface EarlyExitPreviewResult extends MaturityDeductionAllocationResult {
  actualPaidSavingsPaise: number;
  approvedEarlyExitInterestPaise: number;
  earlyExitPenaltyPaise: number;
  earlyExitPenaltyAppliedPaise: number;
  remainingEarlyExitPenaltyRecoveryPaise: number;
  grossEntitlementBeforePenaltiesPaise: number;
}

/**
 * Calculates early exit refund without deducting unpaid future installments from paid savings:
 * Net = actualPaidSavings + approvedEarlyExitInterest - earlyExitPenalty
 *       - outstandingFundPrincipal - outstandingFundInterest - outstandingPenalties.
 */
export function calculateEarlyExitPreview(input: EarlyExitPreviewInput): EarlyExitPreviewResult {
  assertSafeNonNegativePaise(input.actualPaidSavingsPaise, 'actualPaidSavingsPaise');
  assertSafeNonNegativePaise(
    input.approvedEarlyExitInterestPaise,
    'approvedEarlyExitInterestPaise',
  );
  assertSafeNonNegativePaise(input.earlyExitPenaltyValue, 'earlyExitPenaltyValue');

  let earlyExitPenaltyPaise = 0;
  if (input.earlyExitPenaltyType === EarlyExitPenaltyType.FIXED_AMOUNT) {
    earlyExitPenaltyPaise = input.earlyExitPenaltyValue;
  } else {
    if (input.earlyExitPenaltyValue > 10000) {
      throw new BadRequestException('Percentage early exit penalty bps cannot exceed 10000.');
    }
    earlyExitPenaltyPaise = roundToNearestWholeRupee(
      BigInt(input.actualPaidSavingsPaise) * BigInt(input.earlyExitPenaltyValue),
      10000n,
    );
  }

  const grossEntitlementBeforePenaltiesPaise =
    input.actualPaidSavingsPaise + input.approvedEarlyExitInterestPaise;

  const earlyExitPenaltyAppliedPaise = Math.min(
    grossEntitlementBeforePenaltiesPaise,
    earlyExitPenaltyPaise,
  );
  const remainingEarlyExitPenaltyRecoveryPaise =
    earlyExitPenaltyPaise - earlyExitPenaltyAppliedPaise;

  const entitlementAfterExitPenalty =
    grossEntitlementBeforePenaltiesPaise - earlyExitPenaltyAppliedPaise;

  const allocation = allocateMaturityDeductions({
    availableEntitlementPaise: entitlementAfterExitPenalty,
    outstandingFundPrincipalPaise: input.outstandingFundPrincipalPaise,
    outstandingFundInterestPaise: input.outstandingFundInterestPaise,
    outstandingPenaltiesPaise: input.outstandingPenaltiesPaise,
  });

  return {
    actualPaidSavingsPaise: input.actualPaidSavingsPaise,
    approvedEarlyExitInterestPaise: input.approvedEarlyExitInterestPaise,
    earlyExitPenaltyPaise,
    earlyExitPenaltyAppliedPaise,
    remainingEarlyExitPenaltyRecoveryPaise,
    grossEntitlementBeforePenaltiesPaise,
    ...allocation,
    remainingRecoveryPaise:
      allocation.remainingRecoveryPaise + remainingEarlyExitPenaltyRecoveryPaise,
  };
}

/**
 * Available cash = actual posted cash - active reservations - restricted funds.
 */
export function calculateAvailableCash(params: {
  actualPostedCashPaise: number;
  activeReservationsPaise: number;
  restrictedFundsPaise?: number;
}): number {
  assertSafeNonNegativePaise(params.activeReservationsPaise, 'activeReservationsPaise');
  assertSafeNonNegativePaise(params.restrictedFundsPaise ?? 0, 'restrictedFundsPaise');
  return (
    params.actualPostedCashPaise -
    params.activeReservationsPaise -
    (params.restrictedFundsPaise ?? 0)
  );
}

/**
 * Settlement outstanding = netMaturityPayablePaise + additionalSettlementInterestPaise - totalSettlementPaidPaise.
 */
export function calculateSettlementOutstanding(params: {
  netMaturityPayablePaise: number;
  additionalSettlementInterestPaise: number;
  totalSettlementPaidPaise: number;
}): number {
  assertSafeNonNegativePaise(params.netMaturityPayablePaise, 'netMaturityPayablePaise');
  assertSafeNonNegativePaise(
    params.additionalSettlementInterestPaise,
    'additionalSettlementInterestPaise',
  );
  assertSafeNonNegativePaise(params.totalSettlementPaidPaise, 'totalSettlementPaidPaise');

  const totalDue = params.netMaturityPayablePaise + params.additionalSettlementInterestPaise;
  if (params.totalSettlementPaidPaise > totalDue) {
    throw new BadRequestException('totalSettlementPaidPaise cannot exceed total settlement due.');
  }
  return totalDue - params.totalSettlementPaidPaise;
}
