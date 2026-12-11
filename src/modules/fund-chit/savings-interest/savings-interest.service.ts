import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { Connection, FilterQuery, Model, Types } from 'mongoose';
import { PaginatedResult } from '@/common/interceptors/response.interceptor';
import {
  Counter,
  CounterDocument,
  generateNextFormattedCode,
} from '@/common/schemas/counter.schema';
import { BusinessClockService } from '@/common/services/business-clock.service';
import { AuthenticatedUser } from '@/common/types/authenticated-user.types';
import { assertValidObjectId } from '@/common/utils/mongo-error.util';
import { buildPaginationMeta, normalizePagination } from '@/common/utils/pagination.util';
import { runInTransaction } from '@/common/utils/transaction.util';
import { AuditService } from '@/modules/audit/audit.service';
import { AuditAction, AuditEntityType } from '@/modules/audit/enums/audit-action.enum';
import {
  FundChitCycle,
  FundChitCycleDocument,
} from '@/modules/fund-chit/calendar/schemas/fund-chit-cycle.schema';
import { LateReviewStatus, SettlementType } from '@/modules/fund-chit/common/enums/fund-chit.enum';
import { FundChitCommonService } from '@/modules/fund-chit/common/services/fund-chit-common.service';
import {
  calculateSavingsInterestWeight,
  calculateTotalSavingsInterest,
  ceilToWholeRupee,
} from '@/modules/fund-chit/common/utils/savings-interest-calculator.util';
import {
  FundChitEnrollment,
  FundChitEnrollmentDocument,
} from '@/modules/fund-chit/enrollments/schemas/fund-chit-enrollment.schema';
import {
  FundChitObligation,
  FundChitObligationDocument,
} from '@/modules/fund-chit/obligations/schemas/fund-chit-obligation.schema';
import {
  CalculateSavingsInterestDto,
  ReviewSavingsInterestCalculationDto,
  SavingsInterestQueryDto,
} from '@/modules/fund-chit/savings-interest/dto/savings-interest.dto';
import {
  FundChitMaturityCalculation,
  FundChitMaturityCalculationDocument,
} from '@/modules/fund-chit/savings-interest/schemas/fund-chit-maturity-calculation.schema';
import {
  FundChitTerm,
  FundChitTermDocument,
} from '@/modules/fund-chit/terms/schemas/fund-chit-term.schema';
import { UserRole } from '@/modules/users/enums/user-role.enum';

@Injectable()
export class SavingsInterestService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(FundChitMaturityCalculation.name)
    private readonly calcModel: Model<FundChitMaturityCalculationDocument>,
    @InjectModel(FundChitEnrollment.name)
    private readonly enrollmentModel: Model<FundChitEnrollmentDocument>,
    @InjectModel(FundChitTerm.name)
    private readonly termModel: Model<FundChitTermDocument>,
    @InjectModel(FundChitCycle.name)
    private readonly cycleModel: Model<FundChitCycleDocument>,
    @InjectModel(FundChitObligation.name)
    private readonly obligationModel: Model<FundChitObligationDocument>,
    @InjectModel(Counter.name) private readonly counterModel: Model<CounterDocument>,
    private readonly commonService: FundChitCommonService,
    private readonly auditService: AuditService,
    private readonly clock: BusinessClockService,
  ) {}

  async preview(dto: CalculateSavingsInterestDto): Promise<Record<string, unknown>> {
    const enrollObjId = assertValidObjectId(dto.enrollmentId, 'enrollmentId');
    const evaluation = await this.evaluateEnrollmentSavingsInterest(enrollObjId);
    return {
      isPreviewOnly: true,
      ...evaluation,
    };
  }

  async calculateAndSave(
    dto: CalculateSavingsInterestDto,
    actorUserId: string,
  ): Promise<Record<string, unknown>> {
    this.commonService.assertFundChitOperationsEnabled();
    const enrollObjId = assertValidObjectId(dto.enrollmentId, 'enrollmentId');

    return runInTransaction(this.connection, async (session) => {
      const evaluation = await this.evaluateEnrollmentSavingsInterest(enrollObjId);
      const calculationCode = await generateNextFormattedCode(
        this.counterModel,
        'FUND_CHIT_SAVINGS_CALC',
        'FSC',
        session,
      );

      const previousCount = await this.calcModel
        .countDocuments({ enrollmentId: enrollObjId })
        .session(session)
        .exec();

      const [created] = await this.calcModel.create(
        [
          {
            calculationCode,
            groupId: new Types.ObjectId(evaluation.groupId),
            termId: new Types.ObjectId(evaluation.termId),
            enrollmentId: new Types.ObjectId(evaluation.enrollmentId),
            memberId: new Types.ObjectId(evaluation.memberId),
            calculationType: SettlementType.MATURITY,
            calculationDate: this.clock.getTodayIstIsoDate(),
            totalTermCycles: evaluation.totalTermCycles,
            completedCycles: evaluation.completedCycles,
            savingsAmountPaise: evaluation.savingsAmountPaise,
            totalScheduledSavingsPaise: evaluation.totalScheduledSavingsPaise,
            totalPaidSavingsPaise: evaluation.totalPaidSavingsPaise,
            outstandingSavingsPaise: evaluation.outstandingSavingsPaise,
            savingsInterestRateBps: evaluation.savingsInterestRateBps,
            installmentBreakdown: evaluation.installmentBreakdown,
            rawCalculatedInterestNumerator: evaluation.rawCalculatedInterestNumerator,
            rawCalculatedInterestDenominator: evaluation.rawCalculatedInterestDenominator,
            paidPortionCalculatedInterestPaise: evaluation.paidPortionCalculatedInterestPaise,
            unpaidPortionProposedInterestPaise: evaluation.unpaidPortionProposedInterestPaise,
            maximumCalculatedInterestPaise: evaluation.maximumCalculatedInterestPaise,
            pendingEligibilityReviews: evaluation.pendingEligibilityReviews,
            sourceDataVersion: previousCount + 1,
            status:
              evaluation.pendingEligibilityReviews > 0
                ? LateReviewStatus.REVIEW_REQUIRED
                : LateReviewStatus.APPROVED,
            calculatedBy: new Types.ObjectId(actorUserId),
          },
        ],
        { session },
      );

      if (!created) {
        throw new Error('Failed to create savings interest calculation snapshot.');
      }

      await this.auditService.record(
        {
          action: AuditAction.SAVINGS_INTEREST_CALCULATED,
          entityType: AuditEntityType.FUND_CHIT_SAVINGS_CALCULATION,
          entityId: created._id.toString(),
          actorUserId,
          actorRole: UserRole.ADMIN,
          groupId: evaluation.groupId,
          termId: evaluation.termId,
          enrollmentId: evaluation.enrollmentId,
          afterState: {
            calculationCode,
            totalPaidSavingsPaise: evaluation.totalPaidSavingsPaise,
            paidPortionCalculatedInterestPaise: evaluation.paidPortionCalculatedInterestPaise,
            maximumCalculatedInterestPaise: evaluation.maximumCalculatedInterestPaise,
            pendingEligibilityReviews: evaluation.pendingEligibilityReviews,
          },
        },
        session,
      );

      return this.toSafeCalculation(created);
    });
  }

  async findAll(
    query: SavingsInterestQueryDto,
    actor: AuthenticatedUser,
  ): Promise<PaginatedResult<Record<string, unknown>>> {
    const { page, limit, skip } = normalizePagination(query.page, query.limit);
    const filter: FilterQuery<FundChitMaturityCalculationDocument> = {};
    if (query.termId) {
      filter.termId = assertValidObjectId(query.termId, 'term ID');
    }
    if (query.enrollmentId) {
      filter.enrollmentId = assertValidObjectId(query.enrollmentId, 'enrollment ID');
    }
    if (actor.role === UserRole.MEMBER) {
      const member = await this.commonService.resolveMemberForActorOrThrow(actor.userId);
      filter.memberId = member._id;
    }

    const [docs, total] = await Promise.all([
      this.calcModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).exec(),
      this.calcModel.countDocuments(filter).exec(),
    ]);

    return {
      items: docs.map((d) => this.toSafeCalculation(d)),
      meta: buildPaginationMeta(page, limit, total),
      message: 'Savings interest calculations retrieved successfully',
    };
  }

  async findById(
    calculationId: string,
    actor: AuthenticatedUser,
  ): Promise<Record<string, unknown>> {
    const objId = assertValidObjectId(calculationId, 'calculation ID');
    const doc = await this.calcModel.findById(objId).exec();
    if (!doc) {
      throw new NotFoundException('Savings interest calculation not found.');
    }
    await this.commonService.assertMemberOwnership(
      actor,
      doc.memberId,
      'savings interest calculations',
    );
    return this.toSafeCalculation(doc);
  }

  async reviewEligibility(
    calculationId: string,
    dto: ReviewSavingsInterestCalculationDto,
    actorUserId: string,
  ): Promise<Record<string, unknown>> {
    const objId = assertValidObjectId(calculationId, 'calculation ID');

    return runInTransaction(this.connection, async (session) => {
      const calc = await this.calcModel.findById(objId, null, { session }).exec();
      if (!calc) {
        throw new NotFoundException('Savings interest calculation not found.');
      }

      const itemByCycle = new Map(dto.items.map((i) => [i.cycleNumber, i]));
      const updatedInputs = calc.installmentBreakdown.map((b) => {
        const review = itemByCycle.get(b.cycleNumber);
        if (!review) {
          return {
            cycleNumber: b.cycleNumber,
            scheduledAmountPaise: b.scheduledAmountPaise,
            paidAmountPaise: b.paidAmountPaise,
            outstandingAmountPaise: b.outstandingAmountPaise,
            eligibleSavingsPaise: b.eligibleSavingsPaise,
            savingsInterestRateBps: b.applicableInterestRateBps,
            totalTermCycles: calc.totalTermCycles,
            approvedWeightOverride: b.approvedEligibilityWeight,
            reviewReason: b.reviewReason,
            requiresEligibilityReview: b.requiresEligibilityReview,
          };
        }

        if (
          review.approvedEligibilityWeight < 0 ||
          review.approvedEligibilityWeight > b.originalEligibilityWeight
        ) {
          throw new BadRequestException(
            `approvedEligibilityWeight (${review.approvedEligibilityWeight}) for cycle ${b.cycleNumber} must be between 0 and ${b.originalEligibilityWeight}.`,
          );
        }

        const eligibleSavings =
          review.approvedEligibleSavingsPaise !== undefined
            ? Math.min(review.approvedEligibleSavingsPaise, b.scheduledAmountPaise)
            : b.paidAmountPaise;

        return {
          cycleNumber: b.cycleNumber,
          scheduledAmountPaise: b.scheduledAmountPaise,
          paidAmountPaise: b.paidAmountPaise,
          outstandingAmountPaise: b.outstandingAmountPaise,
          eligibleSavingsPaise: eligibleSavings,
          savingsInterestRateBps: b.applicableInterestRateBps,
          totalTermCycles: calc.totalTermCycles,
          approvedWeightOverride: review.approvedEligibilityWeight,
          reviewReason: review.reason.trim(),
          requiresEligibilityReview: false,
        };
      });

      const recalc = calculateTotalSavingsInterest(updatedInputs);
      const paidCalc = calculateTotalSavingsInterest(
        updatedInputs.map((i) => ({ ...i, eligibleSavingsPaise: i.paidAmountPaise })),
      );

      let unpaidNumerator = 0n;
      const mergedBreakdown = recalc.breakdown.map((b, idx) => {
        const src = updatedInputs[idx]!;
        const unpaidEligible = Math.max(0, src.eligibleSavingsPaise - b.paidAmountPaise);
        if (unpaidEligible > 0) {
          unpaidNumerator +=
            BigInt(unpaidEligible) *
            BigInt(b.applicableInterestRateBps) *
            BigInt(b.approvedEligibilityWeight);
        }
        return {
          ...b,
          requiresEligibilityReview: src.requiresEligibilityReview,
        };
      });

      calc.installmentBreakdown = mergedBreakdown;
      calc.rawCalculatedInterestNumerator = recalc.totalRawInterestNumerator;
      calc.rawCalculatedInterestDenominator = recalc.totalRawInterestDenominator;
      calc.paidPortionCalculatedInterestPaise = paidCalc.maximumCalculatedInterestPaise;
      calc.unpaidPortionProposedInterestPaise = ceilToWholeRupee(unpaidNumerator, 10000n);
      calc.maximumCalculatedInterestPaise = recalc.maximumCalculatedInterestPaise;
      calc.pendingEligibilityReviews = mergedBreakdown.filter(
        (b) => b.requiresEligibilityReview,
      ).length;
      calc.status =
        calc.pendingEligibilityReviews === 0
          ? LateReviewStatus.APPROVED
          : LateReviewStatus.REVIEW_REQUIRED;
      calc.sourceDataVersion += 1;
      const saved = await calc.save({ session });

      await this.auditService.record(
        {
          action: AuditAction.SAVINGS_INTEREST_ELIGIBILITY_REVIEWED,
          entityType: AuditEntityType.FUND_CHIT_SAVINGS_CALCULATION,
          entityId: saved._id.toString(),
          actorUserId,
          actorRole: UserRole.ADMIN,
          groupId: saved.groupId.toString(),
          termId: saved.termId.toString(),
          enrollmentId: saved.enrollmentId.toString(),
          reason: dto.items.map((i) => `C${i.cycleNumber}: ${i.reason}`).join('; '),
          afterState: {
            maximumCalculatedInterestPaise: saved.maximumCalculatedInterestPaise,
            paidPortionCalculatedInterestPaise: saved.paidPortionCalculatedInterestPaise,
            unpaidPortionProposedInterestPaise: saved.unpaidPortionProposedInterestPaise,
            pendingEligibilityReviews: saved.pendingEligibilityReviews,
          },
        },
        session,
      );

      return this.toSafeCalculation(saved);
    });
  }

  private async evaluateEnrollmentSavingsInterest(enrollObjId: Types.ObjectId): Promise<{
    groupId: string;
    termId: string;
    enrollmentId: string;
    memberId: string;
    totalTermCycles: number;
    completedCycles: number;
    savingsAmountPaise: number;
    totalScheduledSavingsPaise: number;
    totalPaidSavingsPaise: number;
    outstandingSavingsPaise: number;
    savingsInterestRateBps: number;
    rawCalculatedInterestNumerator: string;
    rawCalculatedInterestDenominator: string;
    paidPortionCalculatedInterestPaise: number;
    unpaidPortionProposedInterestPaise: number;
    maximumCalculatedInterestPaise: number;
    pendingEligibilityReviews: number;
    installmentBreakdown: Array<Record<string, unknown>>;
  }> {
    const enrollment = await this.enrollmentModel.findById(enrollObjId).exec();
    if (!enrollment) {
      throw new NotFoundException('Fund Chit enrollment not found.');
    }
    const [term, cycles, obligations] = await Promise.all([
      this.termModel.findById(enrollment.termId).exec(),
      this.cycleModel
        .find({ termId: enrollment.termId, isContinuationCycle: false })
        .sort({ cycleNumber: 1 })
        .exec(),
      this.obligationModel.find({ enrollmentId: enrollment._id }).sort({ cycleNumber: 1 }).exec(),
    ]);
    if (!term) {
      throw new NotFoundException('Fund Chit term not found.');
    }

    const todayIst = this.clock.getTodayIstIsoDate();
    const completedCycles = cycles.filter((c) => c.collectionDate <= todayIst).length;
    const oblByCycle = new Map(obligations.map((o) => [o.cycleNumber, o]));

    const inputs: Array<{
      cycleNumber: number;
      scheduledAmountPaise: number;
      paidAmountPaise: number;
      outstandingAmountPaise: number;
      eligibleSavingsPaise: number;
      savingsInterestRateBps: number;
      totalTermCycles: number;
      approvedWeightOverride: number;
      reviewReason: string | null;
      requiresEligibilityReview: boolean;
    }> = [];
    for (let c = 1; c <= term.durationCycles; c += 1) {
      const obl = oblByCycle.get(c);
      const scheduled = obl ? obl.scheduledAmountPaise : enrollment.savingsAmountPaise;
      const paid = obl ? obl.paidAmountPaise : 0;
      const outstanding = obl ? obl.outstandingAmountPaise : scheduled;
      const originalWeight = calculateSavingsInterestWeight(term.durationCycles, c);

      // Late-payment / unpaid installment review flag
      const needsReview =
        outstanding > 0 ||
        (obl?.latePaymentReviewStatus === LateReviewStatus.REVIEW_REQUIRED &&
          obl.approvedSavingsInterestWeight === null);

      const approvedWeight =
        obl && obl.approvedSavingsInterestWeight !== null
          ? obl.approvedSavingsInterestWeight
          : originalWeight;

      inputs.push({
        cycleNumber: c,
        scheduledAmountPaise: scheduled,
        paidAmountPaise: paid,
        outstandingAmountPaise: outstanding,
        eligibleSavingsPaise: paid,
        savingsInterestRateBps: enrollment.savingsInterestRateBps,
        totalTermCycles: term.durationCycles,
        approvedWeightOverride: approvedWeight,
        reviewReason: obl?.latePaymentReviewReason ?? null,
        requiresEligibilityReview: needsReview,
      });
    }

    const paidCalc = calculateTotalSavingsInterest(inputs);
    const totalPaidSavingsPaise = inputs.reduce((s, i) => s + i.paidAmountPaise, 0);
    const totalScheduledSavingsPaise = inputs.reduce((s, i) => s + i.scheduledAmountPaise, 0);
    const outstandingSavingsPaise = totalScheduledSavingsPaise - totalPaidSavingsPaise;

    // Proposed interest on unpaid portion (shown separately, never silently added!)
    const unpaidProposedCalc = calculateTotalSavingsInterest(
      inputs.map((i) => ({ ...i, eligibleSavingsPaise: i.outstandingAmountPaise })),
    );

    const pendingEligibilityReviews = inputs.filter((i) => i.requiresEligibilityReview).length;

    return {
      groupId: enrollment.groupId.toString(),
      termId: enrollment.termId.toString(),
      enrollmentId: enrollment._id.toString(),
      memberId: enrollment.memberId.toString(),
      totalTermCycles: term.durationCycles,
      completedCycles,
      savingsAmountPaise: enrollment.savingsAmountPaise,
      totalScheduledSavingsPaise,
      totalPaidSavingsPaise,
      outstandingSavingsPaise,
      savingsInterestRateBps: enrollment.savingsInterestRateBps,
      rawCalculatedInterestNumerator: paidCalc.totalRawInterestNumerator,
      rawCalculatedInterestDenominator: paidCalc.totalRawInterestDenominator,
      paidPortionCalculatedInterestPaise: paidCalc.maximumCalculatedInterestPaise,
      unpaidPortionProposedInterestPaise: unpaidProposedCalc.maximumCalculatedInterestPaise,
      maximumCalculatedInterestPaise: paidCalc.maximumCalculatedInterestPaise,
      pendingEligibilityReviews,
      installmentBreakdown: paidCalc.breakdown.map((b, idx) => ({
        ...b,
        requiresEligibilityReview: inputs[idx]!.requiresEligibilityReview,
      })),
    };
  }

  toSafeCalculation(doc: FundChitMaturityCalculationDocument): Record<string, unknown> {
    return {
      id: doc._id.toString(),
      calculationCode: doc.calculationCode,
      groupId: doc.groupId.toString(),
      termId: doc.termId.toString(),
      enrollmentId: doc.enrollmentId.toString(),
      memberId: doc.memberId.toString(),
      calculationType: doc.calculationType,
      calculationDate: doc.calculationDate,
      totalTermCycles: doc.totalTermCycles,
      completedCycles: doc.completedCycles,
      savingsAmountPaise: doc.savingsAmountPaise,
      totalScheduledSavingsPaise: doc.totalScheduledSavingsPaise,
      totalPaidSavingsPaise: doc.totalPaidSavingsPaise,
      outstandingSavingsPaise: doc.outstandingSavingsPaise,
      savingsInterestRateBps: doc.savingsInterestRateBps,
      rawCalculatedInterestNumerator: doc.rawCalculatedInterestNumerator,
      rawCalculatedInterestDenominator: doc.rawCalculatedInterestDenominator,
      paidPortionCalculatedInterestPaise: doc.paidPortionCalculatedInterestPaise,
      unpaidPortionProposedInterestPaise: doc.unpaidPortionProposedInterestPaise,
      maximumCalculatedInterestPaise: doc.maximumCalculatedInterestPaise,
      pendingEligibilityReviews: doc.pendingEligibilityReviews,
      installmentBreakdown: doc.installmentBreakdown,
      sourceDataVersion: doc.sourceDataVersion,
      status: doc.status,
      calculatedBy: doc.calculatedBy.toString(),
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
    };
  }
}
