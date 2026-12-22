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

export type PayoutEligibilityIneligibleReason =
  | 'DISBURSED'
  | 'ACTIVE_REQUEST'
  | 'INACTIVE_ENROLLMENT'
  | 'GROUP_NOT_ACTIVE'
  | 'BEFORE_START'
  | 'TERM_ENDED';

export interface MemberGroupedEnrollmentItem {
  enrollmentId: string;
  enrollmentCode: string;
  enrollmentNumber: number;
  status: string;
  payoutStatus: string;
  confirmedPayoutMonth: number | null;
  confirmedPayoutAmountPaise: number | null;
  eligible: boolean;
  ineligibleReason: PayoutEligibilityIneligibleReason | null;
  activeRequest: {
    requestId: string;
    requestCode: string;
    status: PayoutRequestStatus;
    currentApplicableGroupMonth: number | null;
    currentApplicablePayoutPaise: number | null;
  } | null;
  currentApplicableGroupMonth: number | null;
  currentApplicablePayoutPaise: number | null;
}

export interface MemberGroupedEnrollmentSummaryView {
  member: {
    id: string;
    memberCode: string;
    name: string;
    phoneNumber: string;
  };
  group: {
    id: string;
    groupCode: string;
    name: string;
    startMonth: string;
    durationMonths: number;
    status: string;
    type: string;
    currentMonthIndex: number | null;
    isBeforeStart: boolean;
    isTermEnded: boolean;
  };
  totalEnrollments: number;
  eligibleCount: number;
  activeRequestCount: number;
  disbursedCount: number;
  pendingCount: number;
  approvedCount: number;
  awaitingFundsCount: number;
  reservedCount: number;
  enrollments: MemberGroupedEnrollmentItem[];
}

export interface BatchPayoutRequestsResult {
  groupId: string;
  memberId: string;
  createdCount: number;
  totalQuotedAmountPaise: number;
  requests: PayoutRequestView[];
}

