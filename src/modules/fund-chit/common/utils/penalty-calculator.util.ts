import { assertSafeNonNegativePaise } from '@/common/utils/money.util';

export interface RecurringPenaltyInput {
  outstandingSourceAmountPaise: number;
  penaltyStartDate: string;
  businessDate: string;
  configuredPenaltyAmountPaise: number;
  requiresAdminReview: boolean;
  isAdvancePaymentCycle?: boolean;
}

export interface RecurringPenaltyResult {
  isEligibleForAssessment: boolean;
  assessedPenaltyAmountPaise: number;
  skipReason: string | null;
}

/**
 * Evaluates whether a single overdue obligation (savings installment or fund interest)
 * incurs a fixed penalty for a given assessment cycle/date.
 *
 * Confirmed rules:
 * - Full configured fixed penalty applies even when only a small partial balance remains.
 * - Never assess before penaltyStartDate (effectivePaymentDeadline + 1 day).
 * - Never assess when underlying source obligation is fully settled (outstanding <= 0).
 * - Never charge penalty on penalty.
 * - Late joining and post-maturity assessments require explicit admin review.
 */
export function calculateRecurringPenalty(input: RecurringPenaltyInput): RecurringPenaltyResult {
  assertSafeNonNegativePaise(input.outstandingSourceAmountPaise, 'outstandingSourceAmountPaise');
  assertSafeNonNegativePaise(input.configuredPenaltyAmountPaise, 'configuredPenaltyAmountPaise');

  if (input.isAdvancePaymentCycle) {
    return {
      isEligibleForAssessment: false,
      assessedPenaltyAmountPaise: 0,
      skipReason: 'ADVANCE_PAYMENT_NO_PENALTY',
    };
  }

  if (input.outstandingSourceAmountPaise <= 0) {
    return {
      isEligibleForAssessment: false,
      assessedPenaltyAmountPaise: 0,
      skipReason: 'OBLIGATION_FULLY_SETTLED',
    };
  }

  if (input.businessDate < input.penaltyStartDate) {
    return {
      isEligibleForAssessment: false,
      assessedPenaltyAmountPaise: 0,
      skipReason: 'BEFORE_PENALTY_START_DATE',
    };
  }

  if (input.requiresAdminReview) {
    return {
      isEligibleForAssessment: false,
      assessedPenaltyAmountPaise: 0,
      skipReason: 'ADMIN_REVIEW_REQUIRED',
    };
  }

  if (input.configuredPenaltyAmountPaise === 0) {
    return {
      isEligibleForAssessment: false,
      assessedPenaltyAmountPaise: 0,
      skipReason: 'ZERO_CONFIGURED_PENALTY',
    };
  }

  return {
    isEligibleForAssessment: true,
    assessedPenaltyAmountPaise: input.configuredPenaltyAmountPaise,
    skipReason: null,
  };
}
