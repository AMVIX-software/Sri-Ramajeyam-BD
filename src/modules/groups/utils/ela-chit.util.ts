import { BadRequestException } from '@nestjs/common';
import { calculateEndMonth, parseIsoDateParts, parseYearMonth } from '@/common/utils/date.util';
import { ElaCollectionFrequency } from '@/modules/groups/enums/group-type.enum';

export const ELA_MIN_DURATION_CYCLES = 1;
export const ELA_MAX_DURATION_CYCLES = 120;
export const ELA_MIN_AMOUNT_PAISE = 100; // ₹1
export const ELA_MAX_AMOUNT_PAISE = 1_000_000_000; // ₹1,00,00,000

export interface ElaCycleInput {
  cycleNumber: number;
  dueDate?: string | null;
  monthLabel?: string | null;
  contributionPaise: number;
  scheduledPayoutPaise: number;
}

export interface NormalizedElaCycle {
  cycleNumber: number;
  dueDate: string | null;
  monthLabel: string | null;
  contributionPaise: number;
  scheduledPayoutPaise: number;
}

export interface ElaSchedulePreviewView {
  durationCycles: number;
  startMonth: string;
  endMonth: string;
  collectionFrequency: ElaCollectionFrequency;
  totalContributionPerMemberPaise: number;
  minContributionPaise: number;
  maxContributionPaise: number;
  minPayoutPaise: number;
  maxPayoutPaise: number;
  cycles: NormalizedElaCycle[];
}

export function validateAndNormalizeElaSchedule(
  cycles: ElaCycleInput[] | null | undefined,
  durationCycles: number,
  startMonth: string,
): NormalizedElaCycle[] {
  if (
    !Number.isInteger(durationCycles) ||
    durationCycles < ELA_MIN_DURATION_CYCLES ||
    durationCycles > ELA_MAX_DURATION_CYCLES
  ) {
    throw new BadRequestException(
      `Ela Chit durationCycles must be an integer between ${ELA_MIN_DURATION_CYCLES} and ${ELA_MAX_DURATION_CYCLES}.`,
    );
  }
  parseYearMonth(startMonth);

  if (!Array.isArray(cycles) || cycles.length === 0) {
    throw new BadRequestException(
      'ELA_CHIT groups require a per-cycle contribution and payout schedule.',
    );
  }
  if (cycles.length !== durationCycles) {
    throw new BadRequestException(
      `Ela Chit schedule row count (${cycles.length}) must match duration (${durationCycles} cycles).`,
    );
  }

  const seen = new Set<number>();
  const normalized: NormalizedElaCycle[] = [];

  for (let idx = 0; idx < cycles.length; idx += 1) {
    const row = cycles[idx];
    if (!row || typeof row !== 'object') {
      throw new BadRequestException(`Cycle row at index ${idx + 1} is invalid.`);
    }
    if (
      !Number.isInteger(row.cycleNumber) ||
      row.cycleNumber < 1 ||
      row.cycleNumber > durationCycles
    ) {
      throw new BadRequestException(
        `Invalid cycleNumber "${row.cycleNumber}" at row ${idx + 1}. Must be an integer between 1 and ${durationCycles}.`,
      );
    }
    if (seen.has(row.cycleNumber)) {
      throw new BadRequestException(
        `Duplicate cycleNumber ${row.cycleNumber} in Ela Chit schedule.`,
      );
    }
    seen.add(row.cycleNumber);

    if (row.cycleNumber !== idx + 1) {
      throw new BadRequestException(
        `Ela Chit schedule rows must be ordered sequentially from Cycle 1 to Cycle ${durationCycles} (expected Cycle ${idx + 1}, got Cycle ${row.cycleNumber}).`,
      );
    }

    if (
      !Number.isInteger(row.contributionPaise) ||
      row.contributionPaise < ELA_MIN_AMOUNT_PAISE ||
      row.contributionPaise > ELA_MAX_AMOUNT_PAISE
    ) {
      throw new BadRequestException(
        `Cycle ${row.cycleNumber} contributionPaise must be an integer between ${ELA_MIN_AMOUNT_PAISE} and ${ELA_MAX_AMOUNT_PAISE}.`,
      );
    }

    if (
      !Number.isInteger(row.scheduledPayoutPaise) ||
      row.scheduledPayoutPaise < ELA_MIN_AMOUNT_PAISE ||
      row.scheduledPayoutPaise > ELA_MAX_AMOUNT_PAISE
    ) {
      throw new BadRequestException(
        `Cycle ${row.cycleNumber} scheduledPayoutPaise must be an integer between ${ELA_MIN_AMOUNT_PAISE} and ${ELA_MAX_AMOUNT_PAISE}.`,
      );
    }

    let dueDate: string | null = null;
    if (row.dueDate !== undefined && row.dueDate !== null && row.dueDate.trim() !== '') {
      dueDate = row.dueDate.trim();
      parseIsoDateParts(dueDate);
    }

    const monthLabel =
      row.monthLabel !== undefined && row.monthLabel !== null && row.monthLabel.trim() !== ''
        ? row.monthLabel.trim().slice(0, 40)
        : null;

    normalized.push({
      cycleNumber: row.cycleNumber,
      dueDate,
      monthLabel,
      contributionPaise: row.contributionPaise,
      scheduledPayoutPaise: row.scheduledPayoutPaise,
    });
  }

  for (let expected = 1; expected <= durationCycles; expected += 1) {
    if (!seen.has(expected)) {
      throw new BadRequestException(`Missing cycle ${expected} in Ela Chit schedule.`);
    }
  }

  return normalized;
}

export function buildElaSchedulePreview(input: {
  cycles: ElaCycleInput[];
  durationCycles: number;
  startMonth: string;
  collectionFrequency?: ElaCollectionFrequency;
}): ElaSchedulePreviewView {
  const normalized = validateAndNormalizeElaSchedule(
    input.cycles,
    input.durationCycles,
    input.startMonth,
  );

  let totalContributionPerMemberPaise = 0;
  let minContributionPaise = normalized[0]!.contributionPaise;
  let maxContributionPaise = normalized[0]!.contributionPaise;
  let minPayoutPaise = normalized[0]!.scheduledPayoutPaise;
  let maxPayoutPaise = normalized[0]!.scheduledPayoutPaise;

  for (const row of normalized) {
    totalContributionPerMemberPaise += row.contributionPaise;
    if (row.contributionPaise < minContributionPaise) minContributionPaise = row.contributionPaise;
    if (row.contributionPaise > maxContributionPaise) maxContributionPaise = row.contributionPaise;
    if (row.scheduledPayoutPaise < minPayoutPaise) minPayoutPaise = row.scheduledPayoutPaise;
    if (row.scheduledPayoutPaise > maxPayoutPaise) maxPayoutPaise = row.scheduledPayoutPaise;
  }

  return {
    durationCycles: input.durationCycles,
    startMonth: input.startMonth.trim(),
    endMonth: calculateEndMonth(input.startMonth.trim(), input.durationCycles),
    collectionFrequency: input.collectionFrequency ?? ElaCollectionFrequency.MONTHLY,
    totalContributionPerMemberPaise,
    minContributionPaise,
    maxContributionPaise,
    minPayoutPaise,
    maxPayoutPaise,
    cycles: normalized,
  };
}
