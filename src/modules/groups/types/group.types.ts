import { GroupStatus } from '@/modules/groups/enums/group-status.enum';
import {
  ElaCollectionFrequency,
  ElaScheduleMode,
  GroupType,
} from '@/modules/groups/enums/group-type.enum';
import { GroupDocument } from '@/modules/groups/schemas/group.schema';
import { PayoutScheduleItem } from '@/modules/groups/utils/chit-calculator.util';
import { NormalizedElaCycle } from '@/modules/groups/utils/ela-chit.util';

export interface GroupParticipationSummary {
  durationMonths: number;
  distinctMemberCount: number;
  totalEnrollments: number;
}

export interface SafeGroupSummary extends GroupParticipationSummary {
  id: string;
  groupCode: string;
  name: string;
  description: string | null;
  type: GroupType;
  initialPayoutPaise: number | null;
  baseContributionPaise: number | null;
  monthlyInterestPaise: number | null;
  monthlyPayoutIncrementPaise: number | null;
  postPayoutAdditionalPaise: number | null;
  postPayoutContributionPaise: number | null;
  firstMonthPayoutPaise: number | null;
  finalMonthPayoutPaise: number | null;
  startMonth: string;
  endMonth: string;
  dueDay: number;
  currency: string;
  status: GroupStatus;
  calculationVersion: number;
  collectionFrequency: ElaCollectionFrequency | null;
  scheduleMode: ElaScheduleMode | null;
  templateKey: string | null;
  activatedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface GroupDetailsView extends SafeGroupSummary {
  payoutSchedule: PayoutScheduleItem[] | null;
  elaSchedule: NormalizedElaCycle[] | null;
}

export interface SchedulePreviewView {
  durationMonths: number;
  startMonth: string;
  endMonth: string;
  dueDay: number;
  initialPayoutPaise: number;
  baseContributionPaise: number;
  monthlyInterestPaise: number;
  monthlyPayoutIncrementPaise: number;
  postPayoutAdditionalPaise: number;
  postPayoutContributionPaise: number;
  firstMonthPayoutPaise: number;
  finalMonthPayoutPaise: number;
  schedule: PayoutScheduleItem[];
}

export function buildGroupSummaryBase(
  group: GroupDocument,
  participation: GroupParticipationSummary,
  endMonth: string,
  fixedMetrics?: {
    monthlyPayoutIncrementPaise: number;
    postPayoutAdditionalPaise: number;
    postPayoutContributionPaise: number;
    firstMonthPayoutPaise: number;
    finalMonthPayoutPaise: number;
  },
  elaMetrics?: {
    baseContributionPaise: number | null;
    firstMonthPayoutPaise: number | null;
    finalMonthPayoutPaise: number | null;
  },
): SafeGroupSummary {
  return {
    id: group._id.toString(),
    groupCode: group.groupCode,
    name: group.name,
    description: group.description ?? null,
    type: group.type,
    initialPayoutPaise: group.initialPayoutPaise ?? null,
    baseContributionPaise: group.baseContributionPaise ?? elaMetrics?.baseContributionPaise ?? null,
    monthlyInterestPaise: group.monthlyInterestPaise ?? null,
    monthlyPayoutIncrementPaise: fixedMetrics?.monthlyPayoutIncrementPaise ?? null,
    postPayoutAdditionalPaise: fixedMetrics?.postPayoutAdditionalPaise ?? null,
    postPayoutContributionPaise: fixedMetrics?.postPayoutContributionPaise ?? null,
    firstMonthPayoutPaise:
      fixedMetrics?.firstMonthPayoutPaise ?? elaMetrics?.firstMonthPayoutPaise ?? null,
    finalMonthPayoutPaise:
      fixedMetrics?.finalMonthPayoutPaise ?? elaMetrics?.finalMonthPayoutPaise ?? null,
    durationMonths: group.durationMonths,
    distinctMemberCount: participation.distinctMemberCount,
    totalEnrollments: participation.totalEnrollments,
    startMonth: group.startMonth,
    endMonth,
    dueDay: group.dueDay,
    currency: group.currency,
    status: group.status,
    calculationVersion: group.calculationVersion,
    collectionFrequency: group.collectionFrequency ?? null,
    scheduleMode: group.scheduleMode ?? null,
    templateKey: group.templateKey ?? null,
    activatedAt: group.activatedAt ?? null,
    createdAt: group.createdAt,
    updatedAt: group.updatedAt,
  };
}
