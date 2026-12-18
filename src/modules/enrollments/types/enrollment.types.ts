import {
  EnrollmentPayoutStatus,
  EnrollmentStatus,
} from '@/modules/enrollments/enums/enrollment-status.enum';
import { EnrollmentDocument } from '@/modules/enrollments/schemas/enrollment.schema';
import { GroupStatus } from '@/modules/groups/enums/group-status.enum';
import { GroupType } from '@/modules/groups/enums/group-type.enum';
import { LateEnrollmentCalculationResult } from '@/modules/groups/utils/chit-calculator.util';

export interface SafeEnrollment {
  id: string;
  enrollmentCode: string;
  enrollmentNumber: number;
  memberId: string;
  groupId: string;
  enrolledAt: Date;
  joiningMonthNumber: number;
  status: EnrollmentStatus;
  payoutStatus: EnrollmentPayoutStatus;
  confirmedPayoutMonth: number | null;
  confirmedPayoutDate: string | null;
  confirmedPayoutAmountPaise: number | null;
  payoutId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface EnrollmentDetailsView extends SafeEnrollment {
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
    type: GroupType;
    status: GroupStatus;
    durationMonths: number;
    startMonth: string;
    dueDay: number;
    baseContributionPaise: number | null;
    monthlyInterestPaise: number | null;
  } | null;
  currentMonthContributionPaise: number | null;
  lateEnrollmentPreview: LateEnrollmentCalculationResult | null;
}

export interface BulkCreatedEnrollmentRef {
  memberId: string;
  enrollmentId: string;
  enrollmentCode: string;
  enrollmentNumber: number;
  joiningMonthNumber: number;
}

export interface BulkEnrollmentResult {
  groupId: string;
  groupName: string;
  membersProcessed: number;
  enrollmentsCreated: number;
  obligationsCreated: number;
  createdEnrollments: BulkCreatedEnrollmentRef[];
}

export function toSafeEnrollment(enrollment: EnrollmentDocument): SafeEnrollment {
  const payoutMonth = enrollment.confirmedPayoutMonth ?? null;
  return {
    id: enrollment._id.toString(),
    enrollmentCode: enrollment.enrollmentCode,
    enrollmentNumber: enrollment.enrollmentNumber,
    memberId: enrollment.memberId.toString(),
    groupId: enrollment.groupId.toString(),
    enrolledAt: enrollment.enrolledAt,
    joiningMonthNumber: enrollment.joiningMonthNumber,
    status: enrollment.status,
    payoutStatus:
      enrollment.payoutStatus ??
      (payoutMonth !== null
        ? EnrollmentPayoutStatus.RECEIVED
        : EnrollmentPayoutStatus.NOT_RECEIVED),
    confirmedPayoutMonth: payoutMonth,
    confirmedPayoutDate: enrollment.confirmedPayoutDate ?? null,
    confirmedPayoutAmountPaise: enrollment.confirmedPayoutAmountPaise ?? null,
    payoutId: enrollment.payoutId ? enrollment.payoutId.toString() : null,
    createdAt: enrollment.createdAt,
    updatedAt: enrollment.updatedAt,
  };
}
