import { BadRequestException } from '@nestjs/common';
import {
  BenefitApprovalMethod,
  CollectionSchedule,
  EarlyExitPenaltyType,
  FundInterestType,
  PendingSavingsSettlementMethod,
} from '@/modules/fund-chit/common/enums/fund-chit.enum';
import {
  buildManualCollectionCycles,
  generateLunarCollectionCycles,
  generateMonthlyCollectionCycles,
  validateCollectionCalendar,
} from '@/modules/fund-chit/common/utils/fund-chit-calendar.util';
import {
  calculateCycleFundInterest,
  calculateFixedFundInterest,
  calculateFundOpeningPrincipal,
  calculatePercentageFundInterest,
  roundToNearestWholeRupee,
} from '@/modules/fund-chit/common/utils/fund-interest-calculator.util';
import {
  calculateEffectivePaymentDeadline,
  calculateNoPaymentExtendedDeadline,
  calculateNormalDueDate,
  calculatePartialPaymentDeadline,
  calculatePenaltyStartDate,
} from '@/modules/fund-chit/common/utils/payment-window.util';
import { calculateRecurringPenalty } from '@/modules/fund-chit/common/utils/penalty-calculator.util';
import {
  calculateApprovedBenefit,
  calculateSavingsInterestWeight,
  calculateTotalSavingsInterest,
  ceilToWholeRupee,
} from '@/modules/fund-chit/common/utils/savings-interest-calculator.util';
import {
  allocateMaturityDeductions,
  calculateAvailableCash,
  calculateEarlyExitPreview,
  calculateMaturityPreview,
  calculateSettlementOutstanding,
} from '@/modules/fund-chit/common/utils/settlement-calculator.util';

describe('Fund Chit Pure Financial & Calendar Utilities', () => {
  describe('Calendar generation & validation', () => {
    it('generates monthly 25-cycle schedule accurately', () => {
      const cycles = generateMonthlyCollectionCycles({
        startDate: '2026-11-05',
        durationCycles: 25,
        monthlyCollectionDay: 5,
      });
      expect(cycles).toHaveLength(25);
      expect(cycles[0]?.collectionDate).toBe('2026-11-05');
      expect(cycles[0]?.normalDueDate).toBe('2026-11-10');
      expect(cycles[0]?.noPaymentExtendedDueDate).toBe('2026-11-20');
      expect(cycles[24]?.collectionDate).toBe('2028-11-05');
    });

    it('supports configurable duration and month-end clamping including leap years', () => {
      const cycles = generateMonthlyCollectionCycles({
        startDate: '2028-01-31',
        durationCycles: 14,
        monthlyCollectionDay: 31,
      });
      expect(cycles).toHaveLength(14);
      expect(cycles[0]?.collectionDate).toBe('2028-01-31');
      expect(cycles[1]?.collectionDate).toBe('2028-02-29'); // leap year 2028
      expect(cycles[2]?.collectionDate).toBe('2028-03-31');
      expect(cycles[3]?.collectionDate).toBe('2028-04-30');
      expect(cycles[13]?.collectionDate).toBe('2029-02-28'); // non-leap year 2029
    });

    it('generates Amavasai and Pournami cycles with variable synodic periods & handles 2 lunar events in one English month', () => {
      const pournamiCycles = generateLunarCollectionCycles({
        schedule: CollectionSchedule.POURNAMI,
        startDate: '2026-05-01',
        durationCycles: 4,
      });
      expect(pournamiCycles).toHaveLength(4);
      // May 2026 has two Full Moons (May 1 & May 31 in IST)
      const mayCycles = pournamiCycles.filter((c) => c.collectionDate.startsWith('2026-05'));
      expect(mayCycles).toHaveLength(2);
      expect(mayCycles[0]?.cycleNumber).toBe(1);
      expect(mayCycles[1]?.cycleNumber).toBe(2);

      const amavasaiCycles = generateLunarCollectionCycles({
        schedule: CollectionSchedule.AMAVASAI,
        startDate: '2026-11-01',
        durationCycles: 25,
      });
      expect(amavasaiCycles).toHaveLength(25);
      validateCollectionCalendar(amavasaiCycles);
    });

    it('rejects duplicate or out-of-order cycle dates', () => {
      expect(() =>
        validateCollectionCalendar([
          { cycleNumber: 1, collectionDate: '2026-11-05' },
          { cycleNumber: 2, collectionDate: '2026-11-05' },
        ]),
      ).toThrow(BadRequestException);

      expect(() =>
        buildManualCollectionCycles({
          collectionDates: ['2026-12-05', '2026-11-05'],
        }),
      ).toThrow(BadRequestException);
    });
  });

  describe('Payment deadline rules', () => {
    it('computes Jan 5 collection -> Jan 10 normal -> Jan 20 extended -> Jan 21 penalty start', () => {
      expect(calculateNormalDueDate('2027-01-05')).toBe('2027-01-10');
      expect(calculateNoPaymentExtendedDeadline('2027-01-10')).toBe('2027-01-20');
      const res = calculateEffectivePaymentDeadline({ collectionDate: '2027-01-05' });
      expect(res.effectivePaymentDeadline).toBe('2027-01-20');
      expect(calculatePenaltyStartDate(res.effectivePaymentDeadline)).toBe('2027-01-21');
    });

    it('uses later deadline for early partial payment (Jan 8 -> Jan 17 vs Jan 20 -> Jan 20)', () => {
      expect(calculatePartialPaymentDeadline('2027-01-08')).toBe('2027-01-17');
      const res = calculateEffectivePaymentDeadline({
        collectionDate: '2027-01-05',
        newPartialPaymentDate: '2027-01-08',
      });
      expect(res.partialPaymentExtendedDueDate).toBe('2027-01-17');
      expect(res.effectivePaymentDeadline).toBe('2027-01-20');
      expect(res.penaltyStartDate).toBe('2027-01-21');
      expect(res.requiresLatePaymentAdminReview).toBe(false);
    });

    it('extends deadline when partial payment is near end of window (Jan 18 + 9 -> Jan 27)', () => {
      const res = calculateEffectivePaymentDeadline({
        collectionDate: '2027-01-05',
        newPartialPaymentDate: '2027-01-18',
      });
      expect(res.partialPaymentExtendedDueDate).toBe('2027-01-27');
      expect(res.effectivePaymentDeadline).toBe('2027-01-27');
      expect(res.penaltyStartDate).toBe('2027-01-28');
    });

    it('does NOT reset deadline on subsequent partial payment', () => {
      const first = calculateEffectivePaymentDeadline({
        collectionDate: '2027-01-05',
        newPartialPaymentDate: '2027-01-08',
      });
      const second = calculateEffectivePaymentDeadline({
        collectionDate: '2027-01-05',
        existingFirstPartialPaymentDate: '2027-01-08',
        existingEffectiveDeadline: first.effectivePaymentDeadline,
        newPartialPaymentDate: '2027-01-12',
      });
      expect(second.partialPaymentExtendedDueDate).toBe('2027-01-17');
      expect(second.effectivePaymentDeadline).toBe('2027-01-20');
    });

    it('flags first partial payment made after existing deadline for admin review without auto-extending', () => {
      const res = calculateEffectivePaymentDeadline({
        collectionDate: '2027-01-05',
        newPartialPaymentDate: '2027-01-25', // 20 days after Jan 5 (> Jan 20)
      });
      expect(res.requiresLatePaymentAdminReview).toBe(true);
      expect(res.effectivePaymentDeadline).toBe('2027-01-20');
    });
  });

  describe('Recurring penalty evaluation', () => {
    it('does not charge penalty before penaltyStartDate or when settled, and charges full fixed penalty on partial outstanding', () => {
      const before = calculateRecurringPenalty({
        outstandingSourceAmountPaise: 400000,
        penaltyStartDate: '2027-01-21',
        businessDate: '2027-01-20',
        configuredPenaltyAmountPaise: 20000,
        requiresAdminReview: false,
      });
      expect(before.isEligibleForAssessment).toBe(false);

      const partialUnpaid = calculateRecurringPenalty({
        outstandingSourceAmountPaise: 50000, // ₹500 of ₹4,000 remaining
        penaltyStartDate: '2027-01-21',
        businessDate: '2027-01-21',
        configuredPenaltyAmountPaise: 20000, // ₹200 fixed penalty
        requiresAdminReview: false,
      });
      expect(partialUnpaid.isEligibleForAssessment).toBe(true);
      expect(partialUnpaid.assessedPenaltyAmountPaise).toBe(20000);

      const settled = calculateRecurringPenalty({
        outstandingSourceAmountPaise: 0,
        penaltyStartDate: '2027-01-21',
        businessDate: '2027-02-05',
        configuredPenaltyAmountPaise: 20000,
        requiresAdminReview: false,
      });
      expect(settled.isEligibleForAssessment).toBe(false);

      const advance = calculateRecurringPenalty({
        outstandingSourceAmountPaise: 400000,
        penaltyStartDate: '2027-01-21',
        businessDate: '2027-02-05',
        configuredPenaltyAmountPaise: 20000,
        requiresAdminReview: false,
        isAdvancePaymentCycle: true,
      });
      expect(advance.isEligibleForAssessment).toBe(false);
    });
  });

  describe('Fund interest reducing-balance & rounding', () => {
    it('rounds to nearest whole rupee half-up (₹333.33 -> ₹333, ₹333.50 -> ₹334, ₹333.75 -> ₹334)', () => {
      expect(roundToNearestWholeRupee(33333n, 1n)).toBe(33300);
      expect(roundToNearestWholeRupee(33350n, 1n)).toBe(33400);
      expect(roundToNearestWholeRupee(33375n, 1n)).toBe(33400);
      expect(roundToNearestWholeRupee(0n, 1n)).toBe(0);
    });

    it('reproduces complete ₹1,00,000 reducing balance interest schedule (total ₹3,850)', () => {
      const distributions = [
        { cycle: 1, amount: 5000000 },
        { cycle: 2, amount: 3000000 },
        { cycle: 3, amount: 2000000 },
      ];
      const repayments = [
        { cycle: 4, amount: 2500000 },
        { cycle: 5, amount: 2500000 },
        { cycle: 6, amount: 2000000 },
        { cycle: 7, amount: 3000000 },
      ];

      let totalInterest = 0;
      const expectedPerCycle = [0, 50000, 80000, 100000, 75000, 50000, 30000, 0];

      for (let cycle = 1; cycle <= 8; cycle += 1) {
        const eligibleDist = distributions
          .filter((d) => d.cycle < cycle)
          .reduce((s, d) => s + d.amount, 0);
        const eligibleRepay = repayments
          .filter((r) => r.cycle < cycle)
          .reduce((s, r) => s + r.amount, 0);
        const opening = calculateFundOpeningPrincipal({
          eligibleDistributedPrincipalPaise: eligibleDist,
          eligibleRepaidPrincipalPaise: eligibleRepay,
        });
        const res = calculatePercentageFundInterest(opening, 100);
        expect(res.roundedInterestPaise).toBe(expectedPerCycle[cycle - 1]);
        totalInterest += res.roundedInterestPaise;
      }

      expect(totalInterest).toBe(385000); // ₹3,850
    });

    it('calculates proportional fixed interest accurately', () => {
      const c2 = calculateFixedFundInterest(5000000, 100000, 10000000);
      expect(c2.roundedInterestPaise).toBe(50000); // ₹500
      const c3 = calculateCycleFundInterest({
        openingPrincipalPaise: 2500000,
        interestType: FundInterestType.FIXED_AMOUNT,
        rateBps: null,
        fixedInterestPaise: 100000,
        referencePrincipalPaise: 10000000,
      });
      expect(c3.roundedInterestPaise).toBe(25000); // ₹250
    });

    it('treats multiple same-cycle distributions as eligible from the next cycle and returns 0 when principal is 0', () => {
      // Example A: Cycle 1 day 1 ₹50,000 + Cycle 1 day 4 ₹50,000 -> both eligible in Cycle 2
      const cycle2Opening = calculateFundOpeningPrincipal({
        eligibleDistributedPrincipalPaise: 5000000 + 5000000,
        eligibleRepaidPrincipalPaise: 0,
      });
      expect(calculatePercentageFundInterest(cycle2Opening, 100).roundedInterestPaise).toBe(
        100000, // ₹1,000
      );

      // Zero opening principal -> ₹0 interest
      expect(calculatePercentageFundInterest(0, 100).roundedInterestPaise).toBe(0);
      expect(calculateFixedFundInterest(0, 100000, 10000000).roundedInterestPaise).toBe(0);
    });
  });

  describe('Savings interest benefit & ceiling rounding', () => {
    it('computes weight sum 325 for 25 cycles and passes all 7 documented examples at 1%', () => {
      let weightSum = 0;
      for (let c = 1; c <= 25; c += 1) {
        weightSum += calculateSavingsInterestWeight(25, c);
      }
      expect(weightSum).toBe(325);

      const examples: Array<[number, number, number]> = [
        [50000, 1250000, 162500], // ₹500 -> ₹12,500 -> ₹1,625
        [100000, 2500000, 325000], // ₹1,000 -> ₹25,000 -> ₹3,250
        [200000, 5000000, 650000], // ₹2,000 -> ₹50,000 -> ₹6,500
        [300000, 7500000, 975000], // ₹3,000 -> ₹75,000 -> ₹9,750
        [400000, 10000000, 1300000], // ₹4,000 -> ₹1,00,000 -> ₹13,000
        [500000, 12500000, 1625000], // ₹5,000 -> ₹1,25,000 -> ₹16,250
        [1000000, 25000000, 3250000], // ₹10,000 -> ₹2,50,000 -> ₹32,500
      ];

      for (const [perCycle, expectedTotalSavings, expectedMaxInterest] of examples) {
        const installments = Array.from({ length: 25 }, (_, i) => ({
          cycleNumber: i + 1,
          scheduledAmountPaise: perCycle,
          paidAmountPaise: perCycle,
          outstandingAmountPaise: 0,
          eligibleSavingsPaise: perCycle,
          savingsInterestRateBps: 100,
          totalTermCycles: 25,
        }));
        const totalSavings = installments.reduce((s, x) => s + x.paidAmountPaise, 0);
        expect(totalSavings).toBe(expectedTotalSavings);
        const calc = calculateTotalSavingsInterest(installments);
        expect(calc.maximumCalculatedInterestPaise).toBe(expectedMaxInterest);
      }
    });

    it('applies ceiling rounding to next whole rupee after aggregation (₹3,250.01 -> ₹3,251)', () => {
      expect(ceilToWholeRupee(325001n, 1n)).toBe(325100);
      expect(ceilToWholeRupee(325000n, 1n)).toBe(325000);
    });

    it('supports group percentage approval (85% of ₹13,000 = ₹11,050) and caps individual approval', () => {
      const pct = calculateApprovedBenefit({
        maximumCalculatedInterestPaise: 1300000,
        method: BenefitApprovalMethod.GROUP_PERCENTAGE,
        distributionPercentageBps: 8500,
      });
      expect(pct).toBe(1105000);

      expect(() =>
        calculateApprovedBenefit({
          maximumCalculatedInterestPaise: 1300000,
          method: BenefitApprovalMethod.INDIVIDUAL,
          approvedAmountPaise: 1300100,
        }),
      ).toThrow(BadRequestException);

      // Negative approved benefit rejected
      expect(() =>
        calculateApprovedBenefit({
          maximumCalculatedInterestPaise: 1300000,
          method: BenefitApprovalMethod.INDIVIDUAL,
          approvedAmountPaise: -100,
        }),
      ).toThrow(BadRequestException);

      // Zero benefit allowed
      expect(
        calculateApprovedBenefit({
          maximumCalculatedInterestPaise: 1300000,
          method: BenefitApprovalMethod.INDIVIDUAL,
          approvedAmountPaise: 0,
        }),
      ).toBe(0);
    });

    it('preserves original cycle eligibility weight for partial payments and advance payments (does not inflate early payment)', () => {
      // Partial payment of cycle 1 (₹2,000 in cycle 1 + ₹2,000 in cycle 3 = ₹4,000 eligible for cycle 1 weight 25)
      // Advance payment of cycle 5 paid in cycle 1 still gets cycle 5 weight 21 (not weight 25)
      const calc = calculateTotalSavingsInterest([
        {
          cycleNumber: 1,
          scheduledAmountPaise: 400000,
          paidAmountPaise: 400000,
          outstandingAmountPaise: 0,
          eligibleSavingsPaise: 400000,
          savingsInterestRateBps: 100,
          totalTermCycles: 25,
        },
        {
          cycleNumber: 5,
          scheduledAmountPaise: 400000,
          paidAmountPaise: 400000,
          outstandingAmountPaise: 0,
          eligibleSavingsPaise: 400000,
          savingsInterestRateBps: 100,
          totalTermCycles: 25,
        },
      ]);
      // Cycle 1: 4000 * 1% * 25 = ₹1,000; Cycle 5: 4000 * 1% * 21 = ₹840; Total = ₹1,840
      expect(calc.breakdown[0]?.originalEligibilityWeight).toBe(25);
      expect(calc.breakdown[1]?.originalEligibilityWeight).toBe(21);
      expect(calc.maximumCalculatedInterestPaise).toBe(184000);
    });
  });

  describe('Maturity, early exit & cash utilities', () => {
    it('passes the primary ₹1,07,000 pending-installment maturity example with zero fund deductions', () => {
      const res = calculateMaturityPreview({
        scheduledSavingsPaise: 10000000,
        paidSavingsPaise: 9600000,
        approvedBenefitPaise: 1100000,
        pendingSavingsSettlementMethod: PendingSavingsSettlementMethod.DEDUCT_UNPAID_SAVINGS,
        outstandingFundPrincipalPaise: 0,
        outstandingFundInterestPaise: 0,
        outstandingPenaltiesPaise: 0,
      });
      expect(res.grossScheduledMaturityPaise).toBe(11100000);
      expect(res.savingsDeductionPaise).toBe(400000);
      expect(res.netCashPayablePaise).toBe(10700000); // ₹1,07,000
      expect(res.fundPrincipalDeductionPaise).toBe(0);
    });

    it('passes COLLECT_PENDING_SAVINGS_FIRST and blocks before collection', () => {
      const blocked = calculateMaturityPreview({
        scheduledSavingsPaise: 10000000,
        paidSavingsPaise: 9600000,
        approvedBenefitPaise: 1100000,
        pendingSavingsSettlementMethod:
          PendingSavingsSettlementMethod.COLLECT_PENDING_SAVINGS_FIRST,
        outstandingFundPrincipalPaise: 0,
        outstandingFundInterestPaise: 0,
        outstandingPenaltiesPaise: 0,
      });
      expect(blocked.canSettleImmediately).toBe(false);

      const ready = calculateMaturityPreview({
        scheduledSavingsPaise: 10000000,
        paidSavingsPaise: 10000000,
        approvedBenefitPaise: 1100000,
        pendingSavingsSettlementMethod:
          PendingSavingsSettlementMethod.COLLECT_PENDING_SAVINGS_FIRST,
        outstandingFundPrincipalPaise: 0,
        outstandingFundInterestPaise: 0,
        outstandingPenaltiesPaise: 0,
      });
      expect(ready.canSettleImmediately).toBe(true);
      expect(ready.netCashPayablePaise).toBe(11100000); // ₹1,11,000
    });

    it('deducts actual fund principal, interest & penalties in priority order (₹85,000 example & negative recovery)', () => {
      const actual = calculateMaturityPreview({
        scheduledSavingsPaise: 10000000,
        paidSavingsPaise: 9600000,
        approvedBenefitPaise: 1100000,
        pendingSavingsSettlementMethod: PendingSavingsSettlementMethod.DEDUCT_UNPAID_SAVINGS,
        outstandingFundPrincipalPaise: 2000000,
        outstandingFundInterestPaise: 150000,
        outstandingPenaltiesPaise: 50000,
      });
      expect(actual.netCashPayablePaise).toBe(8500000); // ₹85,000

      const recovery = allocateMaturityDeductions({
        availableEntitlementPaise: 3000000, // ₹30,000
        outstandingFundPrincipalPaise: 4000000, // ₹40,000
        outstandingFundInterestPaise: 200000, // ₹2,000
        outstandingPenaltiesPaise: 0,
      });
      expect(recovery.netCashPayablePaise).toBe(0);
      expect(recovery.fundPrincipalDeductionPaise).toBe(3000000);
      expect(recovery.remainingPrincipalPaise).toBe(1000000);
      expect(recovery.remainingInterestPaise).toBe(200000);
      expect(recovery.remainingRecoveryPaise).toBe(1200000); // ₹12,000

      // Full priority test: Principal -> Interest -> Penalty
      const partialInt = allocateMaturityDeductions({
        availableEntitlementPaise: 2500000, // ₹25,000
        outstandingFundPrincipalPaise: 2000000, // ₹20,000
        outstandingFundInterestPaise: 800000, // ₹8,000
        outstandingPenaltiesPaise: 200000, // ₹2,000
      });
      expect(partialInt.fundPrincipalDeductionPaise).toBe(2000000);
      expect(partialInt.fundInterestDeductionPaise).toBe(500000);
      expect(partialInt.penaltyDeductionPaise).toBe(0);
      expect(partialInt.remainingInterestPaise).toBe(300000);
      expect(partialInt.remainingPenaltyPaise).toBe(200000);
      expect(partialInt.remainingRecoveryPaise).toBe(500000);
    });

    it('calculates early exit refund accurately for fixed and percentage penalty', () => {
      const fixed = calculateEarlyExitPreview({
        actualPaidSavingsPaise: 4000000,
        approvedEarlyExitInterestPaise: 200000,
        earlyExitPenaltyType: EarlyExitPenaltyType.FIXED_AMOUNT,
        earlyExitPenaltyValue: 100000,
        outstandingFundPrincipalPaise: 1000000,
        outstandingFundInterestPaise: 50000,
        outstandingPenaltiesPaise: 20000,
      });
      expect(fixed.netCashPayablePaise).toBe(3030000); // ₹30,300

      const pct = calculateEarlyExitPreview({
        actualPaidSavingsPaise: 4000000,
        approvedEarlyExitInterestPaise: 0,
        earlyExitPenaltyType: EarlyExitPenaltyType.PERCENTAGE_OF_PAID_SAVINGS,
        earlyExitPenaltyValue: 250, // 2.5% of 40,000 = 1,000
        outstandingFundPrincipalPaise: 0,
        outstandingFundInterestPaise: 0,
        outstandingPenaltiesPaise: 0,
      });
      expect(pct.earlyExitPenaltyPaise).toBe(100000);
      expect(pct.netCashPayablePaise).toBe(3900000);
    });

    it('computes available cash and settlement outstanding safely', () => {
      expect(
        calculateAvailableCash({
          actualPostedCashPaise: 10000000,
          activeReservationsPaise: 2500000,
          restrictedFundsPaise: 500000,
        }),
      ).toBe(7000000);

      expect(
        calculateSettlementOutstanding({
          netMaturityPayablePaise: 10000000,
          additionalSettlementInterestPaise: 100000,
          totalSettlementPaidPaise: 6000000,
        }),
      ).toBe(4100000);
    });
  });
});
