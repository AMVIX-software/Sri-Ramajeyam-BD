import {
  BorrowingAgreementStatus,
  BorrowingInterestType,
  BorrowingReceiptStatus,
  BorrowingRepaymentStatus,
  BorrowingSourceType,
} from '@/modules/borrowings/enums/borrowing.enum';
import { PaymentMethod } from '@/modules/payments/enums/payment.enum';

export interface BorrowingDetailsView {
  id: string;
  borrowingCode: string;
  borrowingGroupId: string;
  termId: string | null;
  sourceType: BorrowingSourceType;
  fundingSourceId: string | null;
  lendingGroupId: string | null;
  approvedPrincipalPaise: number;
  totalReceivedPrincipalPaise: number;
  undrawnApprovedPrincipalPaise: number;
  availableDrawdownPaise: number;
  totalPrincipalRepaidPaise: number;
  outstandingPrincipalPaise: number;
  interestType: BorrowingInterestType;
  interestCalculationMethod: string;
  monthlyInterestRateBps: number | null;
  originalMonthlyInterestPaise: number | null;
  fixedInterestReferencePrincipalPaise: number | null;
  firstMonthInterestPolicy: string;
  interestPeriodType: string;
  interestDueDay: number;
  interestDueDateConvention: string;
  interestRoundingPolicy: string;
  principalRepaymentEffect: string;
  purpose: string | null;
  relatedPayoutRequestIds: string[];
  receiptStatus: BorrowingReceiptStatus;
  repaymentStatus: BorrowingRepaymentStatus;
  agreementStatus: BorrowingAgreementStatus;
  drawdownClosed: boolean;
  drawdownClosedAt: Date | null;
  drawdownClosureReason: string | null;
  receiptCount: number;
  repaymentCount: number;
  interestPaymentCount: number;
  currentMonthOpeningPrincipalPaise: number;
  currentMonthInterestDuePaise: number;
  currentMonthInterestDueDate: string;
  totalInterestAccruedPaise: number;
  totalInterestPaidPaise: number;
  totalInterestOutstandingPaise: number;
  totalOverdueInterestPaise: number;
  fundingSourceSummary: {
    id: string;
    fundingSourceCode: string;
    name: string;
    sourceType: string;
    status: string;
  } | null;
  borrowingGroupSummary: {
    id: string;
    groupCode: string;
    name: string;
  } | null;
  lendingGroupSummary: {
    id: string;
    groupCode: string;
    name: string;
  } | null;
  agreedAt: Date;
  approvedAt: Date | null;
  firstReceivedAt: Date | null;
  lastReceivedAt: Date | null;
  cancelledAt: Date | null;
  cancellationReason: string | null;
  closedAt: Date | null;
  closureReason: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface SafeBorrowingReceipt {
  id: string;
  borrowingReceiptCode: string;
  borrowingId: string;
  borrowingGroupId: string;
  sourceType: BorrowingSourceType;
  fundingSourceId: string | null;
  lendingGroupId: string | null;
  receivedAmountPaise: number;
  receivedDate: string;
  receivedPeriod: string;
  interestEffectiveFromPeriod: string;
  totalReceivedBeforePaise: number;
  totalReceivedAfterPaise: number;
  outstandingPrincipalBeforePaise: number;
  outstandingPrincipalAfterPaise: number;
  paymentMethod: PaymentMethod;
  referenceNumber: string | null;
  notes: string | null;
  ledgerTransactionId: string;
  voucherId: string;
  lendingVoucherId: string | null;
  recordedBy: string;
  recordedAt: Date;
  createdAt: Date;
}

export interface BorrowingPreviewPeriodRow {
  period: string;
  dueDate: string;
  openingPrincipalPaise: number;
  projectedReceiptsPaise: number;
  projectedRepaymentsPaise: number;
  rawInterestNumerator: string;
  rawInterestDenominator: string;
  roundedInterestDuePaise: number;
  closingPrincipalPaise: number;
}

export interface BorrowingPreviewResult {
  isProjectedOnly: true;
  approvedPrincipalPaise: number;
  interestType: BorrowingInterestType;
  monthlyInterestRateBps: number | null;
  originalMonthlyInterestPaise: number | null;
  fixedInterestReferencePrincipalPaise: number | null;
  interestRoundingPolicy: string;
  interestDueDateConvention: string;
  firstMonthInterestPolicy: string;
  startPeriod: string;
  endPeriod: string;
  projectedPeriods: BorrowingPreviewPeriodRow[];
  totalProjectedReceiptsPaise: number;
  totalProjectedRepaymentsPaise: number;
  totalProjectedInterestPaise: number;
  finalPrincipalBalancePaise: number;
  remainingApprovedAvailabilityPaise: number;
}

export interface BorrowingStatementEntry {
  eventType:
    | 'AGREEMENT_CREATED'
    | 'AGREEMENT_APPROVED'
    | 'AGREEMENT_CANCELLED'
    | 'BORROWING_RECEIPT'
    | 'INTEREST_ACCRUAL'
    | 'INTEREST_PAYMENT'
    | 'PRINCIPAL_REPAYMENT'
    | 'DRAWDOWN_CLOSED'
    | 'AGREEMENT_CLOSED';
  isFinancialTransaction: boolean;
  effectiveDate: string;
  recordedAt: Date;
  referenceCode: string;
  description: string;
  amountPaise: number;
  interestEffectiveFromPeriod: string | null;
  outstandingPrincipalAfterPaise: number;
  interestOutstandingAfterPaise: number;
  paymentMethod: PaymentMethod | null;
  ledgerTransactionId: string | null;
  voucherId: string | null;
  allocations: Array<{
    interestObligationId: string;
    interestPeriod: string;
    allocatedAmountPaise: number;
  }>;
  actorUserId: string | null;
}

export interface BorrowingDrawdownSummaryView {
  borrowingId: string;
  borrowingCode: string;
  approvedPrincipalPaise: number;
  totalReceivedPrincipalPaise: number;
  historicalUndrawnPaise: number;
  availableDrawdownPaise: number;
  drawdownClosed: boolean;
  receiptStatus: BorrowingReceiptStatus;
  receiptCount: number;
  receipts: SafeBorrowingReceipt[];
}
