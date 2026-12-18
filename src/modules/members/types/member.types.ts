import { EnrollmentStatus } from '@/modules/enrollments/enums/enrollment-status.enum';
import { GroupStatus } from '@/modules/groups/enums/group-status.enum';
import { GroupType } from '@/modules/groups/enums/group-type.enum';
import { MemberStatus } from '@/modules/members/enums/member-status.enum';
import { MemberDocument } from '@/modules/members/schemas/member.schema';

export interface SafeMember {
  id: string;
  memberCode: string;
  userId: string | null;
  loginEnabled: boolean;
  name: string;
  phoneNumber: string;
  email: string | null;
  address: string | null;
  nomineeName: string | null;
  nomineeRelationship: string | null;
  nomineePhoneNumber: string | null;
  joinedAt: Date;
  status: MemberStatus;
  notes: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface MemberGroupEnrollmentItem {
  enrollmentId: string;
  enrollmentCode: string;
  enrollmentNumber: number;
  joiningMonthNumber: number;
  status: EnrollmentStatus;
  confirmedPayoutMonth: number | null;
  enrolledAt: Date;
}

export interface MemberGroupSummaryItem {
  groupId: string;
  groupCode: string;
  groupName: string;
  groupType: GroupType;
  groupStatus: GroupStatus;
  durationMonths: number;
  baseContributionPaise: number | null;
  monthlyInterestPaise: number | null;
  chitCount: number;
  enrollments: MemberGroupEnrollmentItem[];
}

export interface MemberSearchItem {
  id: string;
  memberCode: string;
  name: string;
  phoneNumber: string;
  status: MemberStatus;
  existingGroupEnrollmentCount: number;
}

export interface MemberSearchPage {
  items: MemberSearchItem[];
  nextCursor: string | null;
  hasMore: boolean;
  limit: number;
}

export interface MemberDetailsView extends SafeMember {
  distinctGroupCount: number;
  totalEnrollments: number;
  groups: MemberGroupSummaryItem[];
}

export function toSafeMember(member: MemberDocument, userActiveStatus?: boolean): SafeMember {
  return {
    id: member._id.toString(),
    memberCode: member.memberCode,
    userId: member.userId ? member.userId.toString() : null,
    loginEnabled: userActiveStatus ?? member.userId !== null,
    name: member.name,
    phoneNumber: member.phoneNumber,
    email: member.email ?? null,
    address: member.address ?? null,
    nomineeName: member.nomineeName ?? null,
    nomineeRelationship: member.nomineeRelationship ?? null,
    nomineePhoneNumber: member.nomineePhoneNumber ?? null,
    joinedAt: member.joinedAt,
    status: member.status,
    notes: member.notes ?? null,
    createdAt: member.createdAt,
    updatedAt: member.updatedAt,
  };
}
