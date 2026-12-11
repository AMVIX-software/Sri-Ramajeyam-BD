import { getTodayIstIsoDate } from '@/common/utils/date.util';
import {
  calculateMonthlyContribution,
  FixedChitConfig,
} from '@/modules/groups/utils/chit-calculator.util';
import { ObligationPaymentStatus } from '@/modules/obligations/enums/obligation-payment-status.enum';

export interface ComputedObligationAmounts {
  baseContributionPaise: number;
  additionalContributionPaise: number;
  totalDuePaise: number;
}

export function computeObligationAmounts(
  config: FixedChitConfig,
  monthNumber: number,
  confirmedPayoutMonth: number | null,
): ComputedObligationAmounts {
  const totalDuePaise = calculateMonthlyContribution(config, monthNumber, confirmedPayoutMonth);
  const additionalContributionPaise = totalDuePaise - config.baseContributionPaise;

  return {
    baseContributionPaise: config.baseContributionPaise,
    additionalContributionPaise,
    totalDuePaise,
  };
}

export function deriveObligationPaymentStatus(
  totalDuePaise: number,
  paidAmountPaise: number,
): ObligationPaymentStatus {
  if (paidAmountPaise <= 0) {
    return ObligationPaymentStatus.UNPAID;
  }
  if (paidAmountPaise >= totalDuePaise) {
    return ObligationPaymentStatus.PAID;
  }
  return ObligationPaymentStatus.PARTIALLY_PAID;
}

/**
 * Overdue evaluation follows Asia/Kolkata business date rules:
 * An obligation due today is NOT overdue until the calendar day after dueDate.
 */
export function isObligationOverdue(
  dueDateIso: string,
  totalDuePaise: number,
  paidAmountPaise: number,
  todayIstIso = getTodayIstIsoDate(),
): boolean {
  const outstandingAmountPaise = Math.max(0, totalDuePaise - paidAmountPaise);
  return outstandingAmountPaise > 0 && todayIstIso > dueDateIso;
}
