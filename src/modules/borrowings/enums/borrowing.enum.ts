export enum BorrowingSourceType {
  EXTERNAL = 'EXTERNAL',
  INTERNAL_GROUP = 'INTERNAL_GROUP',
}

export enum BorrowingInterestType {
  PERCENTAGE = 'PERCENTAGE',
  FIXED_AMOUNT = 'FIXED_AMOUNT',
}

export enum BorrowingAgreementStatus {
  PENDING = 'PENDING',
  APPROVED = 'APPROVED',
  ACTIVE = 'ACTIVE',
  PRINCIPAL_REPAID = 'PRINCIPAL_REPAID',
  CLOSED = 'CLOSED',
  CANCELLED = 'CANCELLED',
}

export enum BorrowingReceiptStatus {
  NOT_RECEIVED = 'NOT_RECEIVED',
  PARTIALLY_RECEIVED = 'PARTIALLY_RECEIVED',
  FULLY_RECEIVED = 'FULLY_RECEIVED',
  DRAWDOWN_CLOSED = 'DRAWDOWN_CLOSED',
}

export enum BorrowingRepaymentStatus {
  NOT_APPLICABLE = 'NOT_APPLICABLE',
  NOT_REPAID = 'NOT_REPAID',
  PARTIALLY_REPAID = 'PARTIALLY_REPAID',
  FULLY_REPAID = 'FULLY_REPAID',
}

export enum FinancialTransactionStatus {
  CONFIRMED = 'CONFIRMED',
}

export enum InterestPaymentStatus {
  UNPAID = 'UNPAID',
  PARTIALLY_PAID = 'PARTIALLY_PAID',
  PAID = 'PAID',
}

export const BORROWING_POLICIES = {
  interestCalculationMethod: 'REDUCING_BALANCE',
  firstMonthInterestPolicy: 'NEXT_CALENDAR_MONTH_AFTER_RECEIPT',
  interestPeriodType: 'CALENDAR_MONTH',
  interestDueDay: 5,
  interestDueDateConvention: 'CURRENT_MONTH',
  interestRoundingPolicy: 'CEIL_TO_WHOLE_RUPEE',
  principalRepaymentEffect: 'NEXT_CALENDAR_MONTH',
  interestAllocationPolicy: 'MANUAL',
  partialInterestPaymentAllowed: true,
  multipleBorrowingReceiptsAllowed: true,
  interestCompoundingAllowed: false,
  revolvingCreditAllowed: false,
  calculationVersion: '1.0.0',
} as const;
