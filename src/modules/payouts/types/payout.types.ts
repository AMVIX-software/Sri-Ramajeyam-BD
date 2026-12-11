import { PaymentMethod } from '@/modules/payments/enums/payment.enum';
import { PayoutRecordStatus, PayoutType } from '@/modules/payouts/enums/payout.enum';
import { PayoutDocument } from '@/modules/payouts/schemas/payout.schema';

export interface SafePayout {
  id: string;
  payoutCode: string;
  payoutRequestId: string | null;
  maturitySettlementId: string | null;
  enrollmentId: string;
  memberId: string;
  groupId: string;
  payoutType: PayoutType;
  requestedGroupMonth: number | null;
  originalQuotedAmountPaise: number;
  actualDisbursementGroupMonth: number;
  applicablePayoutGroupMonth: number;
  payoutAmountPaise: number;
  disbursementDate: string;
  paymentMethod: PaymentMethod;
  referenceNumber: string | null;
  notes: string | null;
  calculationVersion: number;
  status: PayoutRecordStatus;
  fundReservationId: string | null;
  ledgerTransactionId: string;
  receiptId: string;
  recordedBy: string;
  recordedAt: Date;
  createdAt: Date;
}

export interface PayoutDisbursementResult {
  payout: SafePayout;
  ledgerTransaction: {
    id: string;
    transactionCode: string;
  };
  receipt: {
    id: string;
    receiptNumber: string;
    receiptType: string;
  };
  adjustedFutureObligationsCount: number;
  nextMonthInstallmentPaise: number | null;
}

export function toSafePayout(doc: PayoutDocument): SafePayout {
  return {
    id: doc._id.toString(),
    payoutCode: doc.payoutCode,
    payoutRequestId: doc.payoutRequestId ? doc.payoutRequestId.toString() : null,
    maturitySettlementId: doc.maturitySettlementId ? doc.maturitySettlementId.toString() : null,
    enrollmentId: doc.enrollmentId.toString(),
    memberId: doc.memberId.toString(),
    groupId: doc.groupId.toString(),
    payoutType: doc.payoutType,
    requestedGroupMonth: doc.requestedGroupMonth ?? null,
    originalQuotedAmountPaise: doc.originalQuotedAmountPaise,
    actualDisbursementGroupMonth: doc.actualDisbursementGroupMonth,
    applicablePayoutGroupMonth: doc.applicablePayoutGroupMonth,
    payoutAmountPaise: doc.payoutAmountPaise,
    disbursementDate: doc.disbursementDate,
    paymentMethod: doc.paymentMethod,
    referenceNumber: doc.referenceNumber ?? null,
    notes: doc.notes ?? null,
    calculationVersion: doc.calculationVersion,
    status: doc.status,
    fundReservationId: doc.fundReservationId ? doc.fundReservationId.toString() : null,
    ledgerTransactionId: doc.ledgerTransactionId.toString(),
    receiptId: doc.receiptId.toString(),
    recordedBy: doc.recordedBy.toString(),
    recordedAt: doc.recordedAt,
    createdAt: doc.createdAt,
  };
}
