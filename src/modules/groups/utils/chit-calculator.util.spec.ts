import { BadRequestException } from '@nestjs/common';
import {
  calculateGroupSummary,
  calculateLateEnrollmentDues,
  calculateLifetimeContribution,
  calculateMonthlyContribution,
  calculatePayoutAmount,
  FixedChitConfig,
  generateMonthlyDueDates,
  generatePayoutSchedule,
} from '@/modules/groups/utils/chit-calculator.util';

describe('Chit Calculation Engine (chit-calculator.util)', () => {
  const defaultConfig: FixedChitConfig = {
    initialPayoutPaise: 5000000, // ₹50,000
    baseContributionPaise: 210000, // ₹2,100
    monthlyInterestPaise: 30000, // ₹300
    durationMonths: 25,
    startMonth: '2026-12',
    dueDay: 5,
  };

  const interest350Config: FixedChitConfig = {
    ...defaultConfig,
    monthlyInterestPaise: 35000, // ₹350
  };

  it('calculates exact ₹300 interest payouts for Month 1, 2, 3, 4, 5, 8, and 25', () => {
    expect(calculatePayoutAmount(defaultConfig, 1)).toBe(5000000); // ₹50,000
    expect(calculatePayoutAmount(defaultConfig, 2)).toBe(5030000); // ₹50,300
    expect(calculatePayoutAmount(defaultConfig, 3)).toBe(5060000); // ₹50,600
    expect(calculatePayoutAmount(defaultConfig, 4)).toBe(5090000); // ₹50,900
    expect(calculatePayoutAmount(defaultConfig, 5)).toBe(5120000); // ₹51,200
    expect(calculatePayoutAmount(defaultConfig, 8)).toBe(5210000); // ₹52,100
    expect(calculatePayoutAmount(defaultConfig, 25)).toBe(5720000); // ₹57,200
  });

  it('calculates exact ₹350 interest payouts for Month 2 and Month 25', () => {
    expect(calculatePayoutAmount(interest350Config, 2)).toBe(5035000); // ₹50,350
    expect(calculatePayoutAmount(interest350Config, 25)).toBe(5840000); // ₹58,400
  });

  it('calculates post-payout contribution from the month FOLLOWING confirmed payout', () => {
    expect(calculateMonthlyContribution(defaultConfig, 1, 8)).toBe(210000);
    expect(calculateMonthlyContribution(defaultConfig, 8, 8)).toBe(210000);
    expect(calculateMonthlyContribution(defaultConfig, 9, 8)).toBe(240000);
    expect(calculateMonthlyContribution(defaultConfig, 25, 8)).toBe(240000);

    expect(calculateMonthlyContribution(interest350Config, 9, 8)).toBe(245000);
    expect(calculateMonthlyContribution(defaultConfig, 15, null)).toBe(210000);
    expect(calculateMonthlyContribution(defaultConfig, 25, 25)).toBe(210000);
  });

  it('computes lifetime contribution accurately (Month 4 => ₹58,800, Month 8 => ₹57,600)', () => {
    expect(calculateLifetimeContribution(defaultConfig, 4)).toBe(5880000);
    expect(calculateLifetimeContribution(defaultConfig, 8)).toBe(5760000);
    expect(calculateLifetimeContribution(defaultConfig, null)).toBe(5250000);
  });

  it('computes Month 5 late enrollment payable accurately (₹10,500 per chit, ₹31,500 for 3 chits)', () => {
    const singleLate = calculateLateEnrollmentDues(defaultConfig, 5, 1);
    expect(singleLate.previousInstallmentCount).toBe(4);
    expect(singleLate.previousMonthDuesPaise).toBe(840000); // ₹8,400
    expect(singleLate.currentMonthDuePaise).toBe(210000); // ₹2,100
    expect(singleLate.totalJoiningMonthPayablePaise).toBe(1050000); // ₹10,500
    expect(singleLate.totalPayableAllChitsPaise).toBe(1050000);
    expect(singleLate.perChitSchedule).toHaveLength(5);
    expect(singleLate.perChitSchedule[0]?.installmentType).toBe('PREVIOUS_INSTALLMENT');
    expect(singleLate.perChitSchedule[4]?.installmentType).toBe('JOINING_MONTH_INSTALLMENT');

    const threeChitsLate = calculateLateEnrollmentDues(defaultConfig, 5, 3);
    expect(threeChitsLate.totalJoiningMonthPayablePaise).toBe(1050000);
    expect(threeChitsLate.totalPayableAllChitsPaise).toBe(3150000); // ₹31,500
  });

  it('generates 25-month schedule with exact calendar dates across year & leap-year transitions', () => {
    const schedule = generatePayoutSchedule(defaultConfig);
    expect(schedule).toHaveLength(25);
    expect(schedule[0]?.dueDate).toBe('2026-12-05');
    expect(schedule[1]?.dueDate).toBe('2027-01-05');
    expect(schedule[14]?.dueDate).toBe('2028-02-05');
    expect(schedule[24]?.payoutAmountPaise).toBe(5720000);
    expect(schedule[24]?.dueDate).toBe('2028-12-05');
  });

  it('supports dueDay=28 cleanly across February including leap years', () => {
    const dates = generateMonthlyDueDates('2027-01', 15, 28);
    expect(dates[1]?.dueDate).toBe('2027-02-28');
    expect(dates[13]?.dueDate).toBe('2028-02-28');
  });

  it('supports >25 unlimited enrollments and tracks distinctMemberCount & totalEnrollments separately', () => {
    const summary = calculateGroupSummary(defaultConfig, 35, 18);
    expect(summary).toEqual({
      durationMonths: 25,
      distinctMemberCount: 18,
      totalEnrollments: 35,
      monthlyPayoutIncrementPaise: 30000,
      postPayoutAdditionalPaise: 30000,
      postPayoutContributionPaise: 240000,
      firstMonthPayoutPaise: 5000000,
      finalMonthPayoutPaise: 5720000,
      endMonth: '2028-12',
    });
  });

  it('rejects invalid month boundaries, due days, and non-integer paise', () => {
    expect(() => calculatePayoutAmount(defaultConfig, 0)).toThrow(BadRequestException);
    expect(() => calculatePayoutAmount(defaultConfig, 26)).toThrow(BadRequestException);
    expect(() => calculateLateEnrollmentDues(defaultConfig, 26)).toThrow(BadRequestException);
    expect(() => calculatePayoutAmount({ ...defaultConfig, dueDay: 29 }, 1)).toThrow(
      BadRequestException,
    );
    expect(() =>
      calculatePayoutAmount({ ...defaultConfig, initialPayoutPaise: 5000.5 }, 1),
    ).toThrow(BadRequestException);
  });
});
