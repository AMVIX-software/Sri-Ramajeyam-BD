import { BadRequestException } from '@nestjs/common';
import { addCalendarMonthsToYearMonth } from '@/common/utils/date.util';
import { BorrowingInterestType } from '@/modules/borrowings/enums/borrowing.enum';
import {
  calculateFixedInterestPaise,
  calculatePercentageInterestPaise,
  calculatePeriodBorrowingInterest,
  ceilDivBigInt,
  getNextCalendarPeriodFromDate,
  resolveInterestPeriodDates,
} from '@/modules/borrowings/utils/borrowing-interest-calculator.util';

describe('Borrowing Reducing Balance Interest Calculator (Section 83 Unit Tests)', () => {
  it('computes percentage reducing-balance interest accurately (cases 1–4)', () => {
    expect(calculatePercentageInterestPaise(10000000, 100).interestDuePaise).toBe(100000); // ₹1,00,000 @ 1% => ₹1,000
    expect(calculatePercentageInterestPaise(5000000, 100).interestDuePaise).toBe(50000); // ₹50,000 @ 1% => ₹500
    expect(calculatePercentageInterestPaise(6000000, 100).interestDuePaise).toBe(60000); // ₹60,000 @ 1% => ₹600
    expect(calculatePercentageInterestPaise(5000000, 150).interestDuePaise).toBe(75000); // ₹50,000 @ 1.5% => ₹750
  });

  it('computes fixed proportional reducing-balance interest using fixed approved reference principal (cases 5–7)', () => {
    const approvedRef = 10000000; // ₹1,00,000 fixed reference
    const origFixed = 100000; // ₹1,000

    expect(calculateFixedInterestPaise(10000000, origFixed, approvedRef).interestDuePaise).toBe(
      100000,
    );
    expect(calculateFixedInterestPaise(8000000, origFixed, approvedRef).interestDuePaise).toBe(
      80000,
    );
    expect(calculateFixedInterestPaise(7500000, origFixed, approvedRef).interestDuePaise).toBe(
      75000,
    );
    expect(calculateFixedInterestPaise(5000000, origFixed, approvedRef).interestDuePaise).toBe(
      50000,
    );
    expect(calculateFixedInterestPaise(3000000, origFixed, approvedRef).interestDuePaise).toBe(
      30000,
    );
    expect(calculateFixedInterestPaise(2500000, origFixed, approvedRef).interestDuePaise).toBe(
      25000,
    );
    expect(calculateFixedInterestPaise(0, origFixed, approvedRef).interestDuePaise).toBe(0);
  });

  it('enforces next-calendar-month start & same-month 5th due date convention (cases 8–15)', () => {
    // 1st-day, mid-month, and last-day receipts all start next month
    expect(getNextCalendarPeriodFromDate('2026-12-01')).toBe('2027-01');
    expect(getNextCalendarPeriodFromDate('2026-12-15')).toBe('2027-01');
    expect(getNextCalendarPeriodFromDate('2026-12-31')).toBe('2027-01');
    expect(getNextCalendarPeriodFromDate('2027-01-20')).toBe('2027-02');

    // Due date is 5th day of SAME month
    const janDates = resolveInterestPeriodDates('2027-01', 5);
    expect(janDates.periodStart).toBe('2027-01-01');
    expect(janDates.periodEnd).toBe('2027-01-31');
    expect(janDates.dueDate).toBe('2027-01-05');

    // Overdue evaluation
    const isDueTodayOverdue = '2027-01-05' > janDates.dueDate;
    const isNextDayOverdue = '2027-01-06' > janDates.dueDate;
    expect(isDueTodayOverdue).toBe(false);
    expect(isNextDayOverdue).toBe(true);
    expect(addCalendarMonthsToYearMonth('2026-12', 1)).toBe('2027-01');
  });

  it('rounds calculated interest strictly UPWARD to whole rupees without adding extra ₹1 on exact rupees (cases 16–22)', () => {
    // ₹33,333.30 @ 1% => ₹333.333 => ₹334
    const res334 = calculatePercentageInterestPaise(3333330, 100);
    expect(res334.interestDuePaise).toBe(33400);
    expect(res334.rawInterestNumerator).toBe('333333000');

    // ₹33,301 @ 1% => ₹333.01 => ₹334
    expect(calculatePercentageInterestPaise(3330100, 100).interestDuePaise).toBe(33400);

    // ₹33,399 @ 1% => ₹333.99 => ₹334
    expect(calculatePercentageInterestPaise(3339900, 100).interestDuePaise).toBe(33400);

    // Exact ₹33,300 @ 1% => ₹333.00 => ₹333 (must NOT add ₹1)
    expect(calculatePercentageInterestPaise(3330000, 100).interestDuePaise).toBe(33300);

    // ₹50,025 @ 1% => ₹500.25 => ₹501
    expect(calculatePercentageInterestPaise(5002500, 100).interestDuePaise).toBe(50100);

    // ₹0.01 => ₹1 (100 paise) from ₹1 @ 1% (100 paise * 100 bps / 10000 = 1 paisa -> ₹1)
    expect(calculatePercentageInterestPaise(100, 100).interestDuePaise).toBe(100);

    // Zero stays zero
    expect(calculatePercentageInterestPaise(0, 100).interestDuePaise).toBe(0);

    // Multiple receipts aggregated BEFORE rounding avoid over-rounding each tranche:
    // Two ₹16,650 receipts summed = ₹33,300 -> ₹333 (whereas separately ₹166.5 -> ₹167 * 2 = ₹334)
    expect(calculatePercentageInterestPaise(1665000 + 1665000, 100).interestDuePaise).toBe(33300);

    // BigInt precision check
    expect(ceilDivBigInt(1000000000001n, 1000000n)).toBe(1000001n);
  });

  it('rejects invalid interest inputs, negative values, and unsafe integers (cases 30–31)', () => {
    expect(() => calculatePercentageInterestPaise(-100, 100)).toThrow(BadRequestException);
    expect(() => calculatePercentageInterestPaise(100000, 0)).toThrow(BadRequestException);
    expect(() => calculatePercentageInterestPaise(100000, 10001)).toThrow(BadRequestException);
    expect(() => calculatePercentageInterestPaise(1000.5, 100)).toThrow(BadRequestException);
    expect(() => calculatePercentageInterestPaise(Number.MAX_SAFE_INTEGER + 1, 100)).toThrow(
      BadRequestException,
    );

    expect(() => calculateFixedInterestPaise(10000001, 100000, 10000000)).toThrow(
      BadRequestException,
    );
    expect(() => calculateFixedInterestPaise(5000000, 100000, 0)).toThrow(BadRequestException);

    expect(() =>
      calculatePeriodBorrowingInterest({
        openingPrincipalPaise: 5000000,
        interestType: BorrowingInterestType.PERCENTAGE,
        monthlyInterestRateBps: null,
        originalMonthlyInterestPaise: null,
        fixedInterestReferencePrincipalPaise: null,
      }),
    ).toThrow(BadRequestException);
  });
});
