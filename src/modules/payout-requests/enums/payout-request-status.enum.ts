export enum PayoutRequestStatus {
  PENDING = 'PENDING',
  APPROVED = 'APPROVED',
  AWAITING_FUNDS = 'AWAITING_FUNDS',
  RESERVED = 'RESERVED',
  DISBURSED = 'DISBURSED',
  REJECTED = 'REJECTED',
  CANCELLED = 'CANCELLED',
  TRANSFERRED_TO_MATURITY = 'TRANSFERRED_TO_MATURITY',
}

export const ACTIVE_PAYOUT_REQUEST_STATUSES: readonly PayoutRequestStatus[] = [
  PayoutRequestStatus.PENDING,
  PayoutRequestStatus.APPROVED,
  PayoutRequestStatus.AWAITING_FUNDS,
  PayoutRequestStatus.RESERVED,
];

export const APPROVED_PIPELINE_PAYOUT_REQUEST_STATUSES: readonly PayoutRequestStatus[] = [
  PayoutRequestStatus.APPROVED,
  PayoutRequestStatus.AWAITING_FUNDS,
  PayoutRequestStatus.RESERVED,
];
