export enum PaymentMethod {
  CASH = 'CASH',
  UPI = 'UPI',
  BANK_TRANSFER = 'BANK_TRANSFER',
  CHEQUE = 'CHEQUE',
}

export enum PaymentStatus {
  CONFIRMED = 'CONFIRMED',
  REVERSED = 'REVERSED',
}

export enum PaymentIdempotencyOperation {
  CREATE_PAYMENT = 'CREATE_PAYMENT',
  REVERSE_PAYMENT = 'REVERSE_PAYMENT',
}
