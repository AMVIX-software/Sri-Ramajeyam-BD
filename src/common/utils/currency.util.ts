const INR_FORMATTER = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

export function assertSafeIntegerPaise(amountPaise: number, fieldName = 'amountPaise'): void {
  if (!Number.isSafeInteger(amountPaise) || amountPaise < 0) {
    throw new Error(`${fieldName} must be a non-negative integer in paise.`);
  }
}

export function formatPaiseToInr(amountPaise: number): string {
  const safe = Number.isFinite(amountPaise) ? Math.round(amountPaise) : 0;
  return INR_FORMATTER.format(safe / 100);
}
