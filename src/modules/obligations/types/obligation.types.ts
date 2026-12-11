import { ObligationPaymentStatus } from '@/modules/obligations/enums/obligation-payment-status.enum';
import { MonthlyObligationDocument } from '@/modules/obligations/schemas/monthly-obligation.schema';
import { isObligationOverdue } from '@/modules/obligations/utils/obligation.util';

export interface SafeObligation {
  id: string;
  obligationCode: string;
  enrollmentId: string;
  memberId: string;
  groupId: string;
  monthNumber: number;
  obligationMonth: string;
  dueDate: string;
  baseContributionPaise: number;
  additionalContributionPaise: number;
  totalDuePaise: number;
  paidAmountPaise: number;
  outstandingAmountPaise: number;
  paymentStatus: ObligationPaymentStatus;
  isOverdue: boolean;
  calculationVersion: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface ObligationGenerationSummary {
  processedGroupsCount: number;
  processedEnrollmentsCount: number;
  createdCount: number;
  skippedExistingCount: number;
  createdObligationIds: string[];
}

export function toSafeObligation(
  doc: MonthlyObligationDocument,
  todayIstIso?: string,
): SafeObligation {
  const outstandingAmountPaise = Math.max(0, doc.totalDuePaise - doc.paidAmountPaise);
  const isOverdue = isObligationOverdue(
    doc.dueDate,
    doc.totalDuePaise,
    doc.paidAmountPaise,
    todayIstIso,
  );

  return {
    id: doc._id.toString(),
    obligationCode: doc.obligationCode,
    enrollmentId: doc.enrollmentId.toString(),
    memberId: doc.memberId.toString(),
    groupId: doc.groupId.toString(),
    monthNumber: doc.monthNumber,
    obligationMonth: doc.obligationMonth,
    dueDate: doc.dueDate,
    baseContributionPaise: doc.baseContributionPaise,
    additionalContributionPaise: doc.additionalContributionPaise,
    totalDuePaise: doc.totalDuePaise,
    paidAmountPaise: doc.paidAmountPaise,
    outstandingAmountPaise,
    paymentStatus: doc.paymentStatus,
    isOverdue,
    calculationVersion: doc.calculationVersion,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}
