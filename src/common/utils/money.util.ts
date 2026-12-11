import { BadRequestException } from '@nestjs/common';

const INR_FORMATTER = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

/**
 * Validates that a monetary value is a safe non-negative integer in paise.
 * Financial records must never rely on floating-point balances.
 */
export function assertSafeNonNegativePaise(amountPaise: number, fieldName = 'amountPaise'): void {
  if (!Number.isSafeInteger(amountPaise) || amountPaise < 0) {
    throw new BadRequestException(`${fieldName} must be a non-negative integer in paise.`);
  }
}

/**
 * Validates that a monetary value is a strictly positive safe integer in paise.
 */
export function assertSafePositivePaise(amountPaise: number, fieldName = 'amountPaise'): void {
  if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0) {
    throw new BadRequestException(`${fieldName} must be a positive integer in paise.`);
  }
}

/**
 * Guards derived arithmetic results against precision overflow beyond MAX_SAFE_INTEGER.
 */
export function assertSafeDerivedPaise(
  amountPaise: number,
  fieldName = 'calculatedAmountPaise',
): number {
  if (!Number.isSafeInteger(amountPaise) || amountPaise < 0) {
    throw new BadRequestException(`${fieldName} exceeds safe integer paise bounds.`);
  }
  return amountPaise;
}

export function rupeesToPaise(rupees: number, fieldName = 'amountRupees'): number {
  if (!Number.isFinite(rupees) || rupees < 0) {
    throw new BadRequestException(`${fieldName} must be a non-negative finite number.`);
  }
  const paise = Math.round(rupees * 100);
  if (!Number.isSafeInteger(paise)) {
    throw new BadRequestException(`${fieldName} exceeds safe integer paise limits.`);
  }
  return paise;
}

export function paiseToRupees(paise: number): number {
  assertSafeNonNegativePaise(paise);
  return paise / 100;
}

export function formatPaiseToInr(amountPaise: number): string {
  const safe = Number.isSafeInteger(amountPaise) ? amountPaise : Math.round(amountPaise);
  return INR_FORMATTER.format(safe / 100);
}
