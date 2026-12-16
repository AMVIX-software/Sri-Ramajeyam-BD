import { BadRequestException } from '@nestjs/common';
import { ElaCollectionFrequency } from '@/modules/groups/enums/group-type.enum';
import {
  buildElaSchedulePreview,
  validateAndNormalizeElaSchedule,
} from '@/modules/groups/utils/ela-chit.util';

describe('Ela Chit Schedule Validation & Preview', () => {
  const planA = [
    {
      cycleNumber: 1,
      monthLabel: 'Sep 2026',
      contributionPaise: 500000,
      scheduledPayoutPaise: 4758000,
    },
    {
      cycleNumber: 2,
      monthLabel: 'Oct 2026',
      contributionPaise: 450000,
      scheduledPayoutPaise: 4816000,
    },
    {
      cycleNumber: 3,
      monthLabel: 'Nov 2026',
      contributionPaise: 455000,
      scheduledPayoutPaise: 4874000,
    },
    {
      cycleNumber: 4,
      monthLabel: 'Dec 2026',
      contributionPaise: 460000,
      scheduledPayoutPaise: 4932000,
    },
    {
      cycleNumber: 5,
      monthLabel: 'Jan 2027',
      contributionPaise: 465000,
      scheduledPayoutPaise: 5040000,
    },
    {
      cycleNumber: 6,
      monthLabel: 'Feb 2027',
      contributionPaise: 470000,
      scheduledPayoutPaise: 5173000,
    },
    {
      cycleNumber: 7,
      monthLabel: 'Mar 2027',
      contributionPaise: 475000,
      scheduledPayoutPaise: 5306000,
    },
    {
      cycleNumber: 8,
      monthLabel: 'Apr 2027',
      contributionPaise: 480000,
      scheduledPayoutPaise: 5439000,
    },
    {
      cycleNumber: 9,
      monthLabel: 'May 2027',
      contributionPaise: 485000,
      scheduledPayoutPaise: 5572000,
    },
    {
      cycleNumber: 10,
      monthLabel: 'Jun 2027',
      contributionPaise: 490000,
      scheduledPayoutPaise: 5730000,
    },
    {
      cycleNumber: 11,
      monthLabel: 'Jul 2027',
      contributionPaise: 495000,
      scheduledPayoutPaise: 5888000,
    },
    {
      cycleNumber: 12,
      monthLabel: 'Aug 2027',
      contributionPaise: 500000,
      scheduledPayoutPaise: 6046000,
    },
  ];

  it('validates and previews exact 12-cycle Plan A amounts in integer paise', () => {
    const preview = buildElaSchedulePreview({
      cycles: planA,
      durationCycles: 12,
      startMonth: '2026-09',
      collectionFrequency: ElaCollectionFrequency.MONTHLY,
    });

    expect(preview.durationCycles).toBe(12);
    expect(preview.endMonth).toBe('2027-08');
    expect(preview.minContributionPaise).toBe(450000);
    expect(preview.maxContributionPaise).toBe(500000);
    expect(preview.minPayoutPaise).toBe(4758000);
    expect(preview.maxPayoutPaise).toBe(6046000);
    expect(preview.cycles[0]!.scheduledPayoutPaise).toBe(4758000);
    expect(preview.cycles[11]!.scheduledPayoutPaise).toBe(6046000);
  });

  it('allows non-monotonic payout schedules (no invented monotonicity constraint)', () => {
    const nonMonotonic = [
      { cycleNumber: 1, contributionPaise: 500000, scheduledPayoutPaise: 5500000 },
      { cycleNumber: 2, contributionPaise: 450000, scheduledPayoutPaise: 4800000 },
    ];
    const normalized = validateAndNormalizeElaSchedule(nonMonotonic, 2, '2026-09');
    expect(normalized).toHaveLength(2);
    expect(normalized[1]!.scheduledPayoutPaise).toBe(4800000);
  });

  it('rejects mismatched row counts, negative amounts, duplicates, and out-of-order cycles', () => {
    expect(() => validateAndNormalizeElaSchedule(planA.slice(0, 11), 12, '2026-09')).toThrow(
      BadRequestException,
    );

    expect(() =>
      validateAndNormalizeElaSchedule(
        [
          { cycleNumber: 1, contributionPaise: -100, scheduledPayoutPaise: 100000 },
          { cycleNumber: 2, contributionPaise: 100000, scheduledPayoutPaise: 100000 },
        ],
        2,
        '2026-09',
      ),
    ).toThrow(BadRequestException);

    expect(() =>
      validateAndNormalizeElaSchedule(
        [
          { cycleNumber: 1, contributionPaise: 100000, scheduledPayoutPaise: 100000 },
          { cycleNumber: 1, contributionPaise: 100000, scheduledPayoutPaise: 100000 },
        ],
        2,
        '2026-09',
      ),
    ).toThrow(BadRequestException);

    expect(() =>
      validateAndNormalizeElaSchedule(
        [
          { cycleNumber: 2, contributionPaise: 100000, scheduledPayoutPaise: 100000 },
          { cycleNumber: 1, contributionPaise: 100000, scheduledPayoutPaise: 100000 },
        ],
        2,
        '2026-09',
      ),
    ).toThrow(BadRequestException);
  });
});
