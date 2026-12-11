import { PayoutRequestStatus } from '@/modules/payout-requests/enums/payout-request-status.enum';

export interface PayoutRequestFundAvailabilityView {
  requestId: string;
  requestCode: string;
  currentApplicableGroupMonth: number;
  currentApplicablePayoutPaise: number;
  actualGroupCashPaise: number | null;
  totalReservedFundsPaise: number | null;
  ownReservedAmountPaise: number | null;
  availableFundsPaise: number | null;
  usableFundsForRequestPaise: number | null;
  fundingShortfallPaise: number | null;
  additionalReservationRequiredPaise: number | null;
}

export interface PayoutRequestView {
  requestId: string;
  requestCode: string;
  member: {
    id: string;
    memberCode: string;
    name: string;
    phoneNumber: string;
  } | null;
  group: {
    id: string;
    groupCode: string;
    name: string;
    startMonth: string;
    durationMonths: number;
  } | null;
  enrollment: {
    id: string;
    enrollmentCode: string;
    enrollmentNumber: number;
    payoutStatus: string;
    confirmedPayoutMonth: number | null;
  } | null;
  requestedAt: Date;
  requestedGroupMonth: number;
  originalQuotedAmountPaise: number;
  currentApplicableGroupMonth: number;
  currentApplicablePayoutPaise: number;
  payoutAmountDifferencePaise: number;
  approvedPayoutAmountPaise: number | null;
  approvedGroupMonth: number | null;
  confirmedApplicableAmountPaise: number | null;
  requiresUpdatedAmountConfirmation: boolean;
  outstandingInstallmentsPaise: number;
  outstandingDuesAtApprovalPaise: number | null;
  duesOverrideApproved: boolean;
  duesOverrideReason: string | null;
  actualGroupCashPaise: number | null;
  totalReservedFundsPaise: number | null;
  ownReservedAmountPaise: number | null;
  availableFundsPaise: number | null;
  usableFundsForRequestPaise: number | null;
  fundingShortfallPaise: number | null;
  status: PayoutRequestStatus;
  priorityRank: number | null;
  priorityReason: string | null;
  waitingDays: number;
  isMatured: boolean;
  requestNotes: string | null;
  fundReservationId: string | null;
  maturitySettlementId: string | null;
  payoutId: string | null;
  createdAt: Date;
  updatedAt: Date;
}
