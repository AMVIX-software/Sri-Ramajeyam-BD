import { ObligationPaymentStatus } from '@/modules/obligations/enums/obligation-payment-status.enum';
import { PaymentMethod, PaymentStatus } from '@/modules/payments/enums/payment.enum';
import { PaymentAllocationDocument } from '@/modules/payments/schemas/payment-allocation.schema';
import { PaymentDocument } from '@/modules/payments/schemas/payment.schema';

export interface SafePaymentAllocation {
  id: string;
  paymentId: string;
  obligationId: string;
  enrollmentId: string;
  allocatedAmountPaise: number;
  isReversed: boolean;
  reversedAt: Date | null;
}

export interface UpdatedObligationSnapshot {
  obligationId: string;
  obligationCode: string;
  enrollmentId: string;
  monthNumber: number;
  obligationMonth: string;
  totalDuePaise: number;
  paidAmountPaise: number;
  outstandingAmountPaise: number;
  paymentStatus: ObligationPaymentStatus;
}

export interface SafePayment {
  id: string;
  paymentCode: string;
  memberId: string;
  groupId: string;
  receivedAmountPaise: number;
  allocatedAmountPaise: number;
  paymentDate: string;
  paymentMethod: PaymentMethod;
  referenceNumber: string | null;
  notes: string | null;
  status: PaymentStatus;
  idempotencyKey: string;
  ledgerTransactionId: string;
  reversalLedgerTransactionId: string | null;
  reversalReason: string | null;
  reversedAt: Date | null;
  reversedBy: string | null;
  recordedBy: string;
  recordedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface PaymentTransactionResult {
  payment: SafePayment;
  allocations: SafePaymentAllocation[];
  updatedObligations: UpdatedObligationSnapshot[];
  ledgerTransaction: {
    id: string;
    transactionCode: string;
  };
  receipt: {
    id: string;
    receiptNumber: string;
    status: string;
  };
}

export function toSafePaymentAllocation(doc: PaymentAllocationDocument): SafePaymentAllocation {
  return {
    id: doc._id.toString(),
    paymentId: doc.paymentId.toString(),
    obligationId: doc.obligationId.toString(),
    enrollmentId: doc.enrollmentId.toString(),
    allocatedAmountPaise: doc.allocatedAmountPaise,
    isReversed: doc.isReversed,
    reversedAt: doc.reversedAt ?? null,
  };
}

export function toSafePayment(doc: PaymentDocument): SafePayment {
  return {
    id: doc._id.toString(),
    paymentCode: doc.paymentCode,
    memberId: doc.memberId.toString(),
    groupId: doc.groupId.toString(),
    receivedAmountPaise: doc.receivedAmountPaise,
    allocatedAmountPaise: doc.receivedAmountPaise,
    paymentDate: doc.paymentDate,
    paymentMethod: doc.paymentMethod,
    referenceNumber: doc.referenceNumber ?? null,
    notes: doc.notes ?? null,
    status: doc.status,
    idempotencyKey: doc.idempotencyKey,
    ledgerTransactionId: doc.ledgerTransactionId.toString(),
    reversalLedgerTransactionId: doc.reversalLedgerTransactionId
      ? doc.reversalLedgerTransactionId.toString()
      : null,
    reversalReason: doc.reversalReason ?? null,
    reversedAt: doc.reversedAt ?? null,
    reversedBy: doc.reversedBy ? doc.reversedBy.toString() : null,
    recordedBy: doc.recordedBy.toString(),
    recordedAt: doc.recordedAt,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}
