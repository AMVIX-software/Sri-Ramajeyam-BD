import { BadRequestException } from '@nestjs/common';
import { parseIsoDateParts } from '@/common/utils/date.util';
import { FUND_CHIT_DEFAULTS } from '@/modules/fund-chit/common/enums/fund-chit.enum';

function addDaysRaw(isoDate: string, days: number): string {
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
 * normalDueDate = collectionDate + 5 calendar days.
 * E.g. Jan 5 -> Jan 10.
 */
export function calculateNormalDueDate(
  collectionDate: string,
  normalWindowDays: number = FUND_CHIT_DEFAULTS.normalPaymentWindowDays,
): string {
  return addDaysRaw(collectionDate, normalWindowDays);
}

/**
 * noPaymentExtendedDueDate = normalDueDate + 10 calendar days.
 * E.g. Jan 10 -> Jan 20.
 */
export function calculateNoPaymentExtendedDeadline(
  normalDueDate: string,
  extendedWindowDays: number = FUND_CHIT_DEFAULTS.extendedPaymentWindowDays,
): string {
  return addDaysRaw(normalDueDate, extendedWindowDays);
}

/**
 * partialPaymentExtendedDueDate = firstPartialPaymentDate + 9 calendar days
 * (first partial payment date counts as day 1).
 * E.g. Jan 8 -> Jan 17.
 */
export function calculatePartialPaymentDeadline(
  firstPartialPaymentDate: string,
  additionalDays: number = FUND_CHIT_DEFAULTS.partialPaymentAdditionalDays,
): string {
  return addDaysRaw(firstPartialPaymentDate, additionalDays);
}

export interface EffectiveDeadlineResult {
  normalDueDate: string;
  noPaymentExtendedDueDate: string;
  partialPaymentExtendedDueDate: string | null;
  effectivePaymentDeadline: string;
  penaltyStartDate: string;
  requiresLatePaymentAdminReview: boolean;
}

/**
 * Deterministic payment window evaluator used identically for both savings installments
 * and fund interest obligations.
 *
 * Rules:
 * - If no partial payment exists: effective deadline = noPaymentExtendedDueDate.
 * - On FIRST partial payment:
 *   - If made on or before existing effective deadline:
 *     effective deadline = max(noPaymentExtendedDueDate, firstPartialPaymentDate + 9 days).
 *   - If made AFTER existing effective deadline:
 *     do NOT automatically extend deadline or erase penalties -> require admin review.
 * - Subsequent partial payments never reset firstPartialPaymentDate or effectivePaymentDeadline.
 */
export function calculateEffectivePaymentDeadline(params: {
  collectionDate: string;
  normalWindowDays?: number;
  extendedWindowDays?: number;
  partialAdditionalDays?: number;
  existingFirstPartialPaymentDate?: string | null;
  existingEffectiveDeadline?: string | null;
  newPartialPaymentDate?: string | null;
}): EffectiveDeadlineResult {
  const normalDueDate = calculateNormalDueDate(
    params.collectionDate,
    params.normalWindowDays ?? FUND_CHIT_DEFAULTS.normalPaymentWindowDays,
  );
  const noPaymentExtendedDueDate = calculateNoPaymentExtendedDeadline(
    normalDueDate,
    params.extendedWindowDays ?? FUND_CHIT_DEFAULTS.extendedPaymentWindowDays,
  );
  const partialDays =
    params.partialAdditionalDays ?? FUND_CHIT_DEFAULTS.partialPaymentAdditionalDays;

  // If first partial payment was already recorded earlier, NEVER reset its deadline on subsequent payments
  if (params.existingFirstPartialPaymentDate) {
    const partialDeadline = calculatePartialPaymentDeadline(
      params.existingFirstPartialPaymentDate,
      partialDays,
    );
    const baselineDeadline = params.existingEffectiveDeadline ?? noPaymentExtendedDueDate;
    const effectivePaymentDeadline =
      baselineDeadline >= partialDeadline ? baselineDeadline : partialDeadline;

    return {
      normalDueDate,
      noPaymentExtendedDueDate,
      partialPaymentExtendedDueDate: partialDeadline,
      effectivePaymentDeadline,
      penaltyStartDate: calculatePenaltyStartDate(effectivePaymentDeadline),
      requiresLatePaymentAdminReview: false,
    };
  }

  // First partial payment arriving now
  if (params.newPartialPaymentDate) {
    parseIsoDateParts(params.newPartialPaymentDate);
    const currentEffective = params.existingEffectiveDeadline ?? noPaymentExtendedDueDate;

    if (params.newPartialPaymentDate > currentEffective) {
      // Made after existing deadline -> enter admin review without extending deadline automatically
      return {
        normalDueDate,
        noPaymentExtendedDueDate,
        partialPaymentExtendedDueDate: null,
        effectivePaymentDeadline: currentEffective,
        penaltyStartDate: calculatePenaltyStartDate(currentEffective),
        requiresLatePaymentAdminReview: true,
      };
    }

    const partialDeadline = calculatePartialPaymentDeadline(
      params.newPartialPaymentDate,
      partialDays,
    );
    const effectivePaymentDeadline =
      noPaymentExtendedDueDate >= partialDeadline ? noPaymentExtendedDueDate : partialDeadline;

    return {
      normalDueDate,
      noPaymentExtendedDueDate,
      partialPaymentExtendedDueDate: partialDeadline,
      effectivePaymentDeadline,
      penaltyStartDate: calculatePenaltyStartDate(effectivePaymentDeadline),
      requiresLatePaymentAdminReview: false,
    };
  }

  // No partial payment yet
  const effectivePaymentDeadline = params.existingEffectiveDeadline ?? noPaymentExtendedDueDate;
  return {
    normalDueDate,
    noPaymentExtendedDueDate,
    partialPaymentExtendedDueDate: null,
    effectivePaymentDeadline,
    penaltyStartDate: calculatePenaltyStartDate(effectivePaymentDeadline),
    requiresLatePaymentAdminReview: false,
  };
}

/**
 * Penalty starts on the calendar day immediately after effectivePaymentDeadline.
 */
export function calculatePenaltyStartDate(effectivePaymentDeadline: string): string {
  return addDaysRaw(effectivePaymentDeadline, 1);
}
