import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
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
import { assertSafeNonNegativePaise } from '@/common/utils/money.util';
import { assertValidObjectId } from '@/common/utils/mongo-error.util';
import { buildPaginationMeta, normalizePagination } from '@/common/utils/pagination.util';
import { runInTransaction } from '@/common/utils/transaction.util';
import { AuditService } from '@/modules/audit/audit.service';
import { AuditAction, AuditEntityType } from '@/modules/audit/enums/audit-action.enum';
import {
  FundChitCycle,
  FundChitCycleDocument,
} from '@/modules/fund-chit/calendar/schemas/fund-chit-cycle.schema';
import {
  EarlyExitRequestStatus,
  FundChitEnrollmentStatus,
  FundChitSettlementStatus,
  FundChitTermStatus,
  LateReviewStatus,
  PenaltyStatus,
  SavingsObligationPaymentStatus,
  SettlementType,
} from '@/modules/fund-chit/common/enums/fund-chit.enum';
import { FundChitCommonService } from '@/modules/fund-chit/common/services/fund-chit-common.service';
import { calculateTotalSavingsInterest } from '@/modules/fund-chit/common/utils/savings-interest-calculator.util';
import { calculateEarlyExitPreview } from '@/modules/fund-chit/common/utils/settlement-calculator.util';
import {
  ApproveEarlyExitDto,
  CreateEarlyExitRequestDto,
  EarlyExitQueryDto,
  PreviewEarlyExitDto,
  RejectEarlyExitDto,
} from '@/modules/fund-chit/early-exit/dto/early-exit.dto';
import {
  FundChitEarlyExitRequest,
  FundChitEarlyExitRequestDocument,
} from '@/modules/fund-chit/early-exit/schemas/fund-chit-early-exit-request.schema';
import {
  FundChitEnrollment,
  FundChitEnrollmentDocument,
} from '@/modules/fund-chit/enrollments/schemas/fund-chit-enrollment.schema';
import {
  FundAgreement,
  FundAgreementDocument,
} from '@/modules/fund-chit/fund-agreements/schemas/fund-agreement.schema';
import {
  FundInterestDue,
  FundInterestDueDocument,
} from '@/modules/fund-chit/fund-interest/schemas/fund-interest-due.schema';
import {
  FundChitObligation,
  FundChitObligationDocument,
} from '@/modules/fund-chit/obligations/schemas/fund-chit-obligation.schema';
import {
  FundChitPenalty,
  FundChitPenaltyDocument,
} from '@/modules/fund-chit/penalties/schemas/fund-chit-penalty.schema';
import {
  FundChitSettlement,
  FundChitSettlementDocument,
} from '@/modules/fund-chit/settlements/schemas/fund-chit-settlement.schema';
import {
  FundChitTerm,
  FundChitTermDocument,
} from '@/modules/fund-chit/terms/schemas/fund-chit-term.schema';
import { UserRole } from '@/modules/users/enums/user-role.enum';

@Injectable()
export class EarlyExitService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(FundChitEarlyExitRequest.name)
    private readonly earlyExitModel: Model<FundChitEarlyExitRequestDocument>,
    @InjectModel(FundChitEnrollment.name)
    private readonly enrollmentModel: Model<FundChitEnrollmentDocument>,
    @InjectModel(FundChitTerm.name) private readonly termModel: Model<FundChitTermDocument>,
    @InjectModel(FundChitCycle.name) private readonly cycleModel: Model<FundChitCycleDocument>,
    @InjectModel(FundChitObligation.name)
    private readonly obligationModel: Model<FundChitObligationDocument>,
    @InjectModel(FundAgreement.name)
    private readonly agreementModel: Model<FundAgreementDocument>,
    @InjectModel(FundInterestDue.name)
    private readonly interestDueModel: Model<FundInterestDueDocument>,
    @InjectModel(FundChitPenalty.name)
    private readonly penaltyModel: Model<FundChitPenaltyDocument>,
    @InjectModel(FundChitSettlement.name)
    private readonly settlementModel: Model<FundChitSettlementDocument>,
    @InjectModel(Counter.name) private readonly counterModel: Model<CounterDocument>,
    private readonly commonService: FundChitCommonService,
    private readonly auditService: AuditService,
    private readonly clock: BusinessClockService,
  ) {}

  async requestEarlyExit(
    dto: CreateEarlyExitRequestDto,
    actor: AuthenticatedUser,
  ): Promise<Record<string, unknown>> {
    this.commonService.assertFundChitOperationsEnabled();
    this.commonService.assertNotFutureBusinessDate(dto.requestDate, 'requestDate');
    const enrollObjId = assertValidObjectId(dto.enrollmentId, 'enrollmentId');

    return runInTransaction(this.connection, async (session) => {
      const enrollment = await this.enrollmentModel.findById(enrollObjId, null, { session }).exec();
      if (!enrollment) {
        throw new NotFoundException('Fund Chit enrollment not found.');
      }

      await this.commonService.assertMemberOwnership(actor, enrollment.memberId, 'enrollments');

      if (enrollment.status !== FundChitEnrollmentStatus.ACTIVE) {
        throw new BadRequestException(
          `Early exit can only be requested for ACTIVE enrollments (current status: ${enrollment.status}).`,
        );
      }

      const term = await this.termModel.findById(enrollment.termId, null, { session }).exec();
      if (!term || term.status !== FundChitTermStatus.ACTIVE) {
        throw new BadRequestException(
          'Early exit applies only before term maturity (ACTIVE term).',
        );
      }

      const existingPending = await this.earlyExitModel
        .findOne(
          {
            enrollmentId: enrollment._id,
            status: { $in: [EarlyExitRequestStatus.PENDING, EarlyExitRequestStatus.APPROVED] },
          },
          null,
          { session },
        )
        .exec();
      if (existingPending) {
        throw new ConflictException(
          `Early exit request ${existingPending.requestCode} already exists for this enrollment.`,
        );
      }

      const [cycles, obligations] = await Promise.all([
        this.cycleModel
          .find({ termId: term._id, isContinuationCycle: false }, null, { session })
          .sort({ cycleNumber: 1 })
          .exec(),
        this.obligationModel
          .find({ enrollmentId: enrollment._id }, null, { session })
          .sort({ cycleNumber: 1 })
          .exec(),
      ]);

      const completedCycles = Math.max(
        1,
        cycles.filter((c) => c.collectionDate <= dto.requestDate).length,
      );
      const paidSavingsPaise = obligations.reduce((s, o) => s + o.paidAmountPaise, 0);

      // Conservative completed-period interest cap (uses completedCycles as horizon, NOT full durationCycles)
      const capInputs = obligations
        .filter((o) => o.cycleNumber <= completedCycles && o.paidAmountPaise > 0)
        .map((o) => ({
          cycleNumber: o.cycleNumber,
          scheduledAmountPaise: o.scheduledAmountPaise,
          paidAmountPaise: o.paidAmountPaise,
          outstandingAmountPaise: o.outstandingAmountPaise,
          eligibleSavingsPaise: o.paidAmountPaise,
          savingsInterestRateBps: o.savingsInterestRateBps,
          totalTermCycles: completedCycles,
        }));
      const completedPeriodCap =
        capInputs.length > 0
          ? calculateTotalSavingsInterest(capInputs).maximumCalculatedInterestPaise
          : 0;

      const requestCode = await generateNextFormattedCode(
        this.counterModel,
        'FUND_CHIT_EARLY_EXIT',
        'FEE',
        session,
      );

      const [created] = await this.earlyExitModel.create(
        [
          {
            requestCode,
            groupId: enrollment.groupId,
            termId: enrollment.termId,
            enrollmentId: enrollment._id,
            memberId: enrollment.memberId,
            requestDate: dto.requestDate,
            reason: dto.reason.trim(),
            completedCyclesAtRequest: completedCycles,
            paidSavingsAtRequestPaise: paidSavingsPaise,
            completedPeriodInterestCapPaise: completedPeriodCap,
            status: EarlyExitRequestStatus.PENDING,
            requestedBy: new Types.ObjectId(actor.userId),
          },
        ],
        { session },
      );

      enrollment.status = FundChitEnrollmentStatus.EARLY_EXIT_PENDING;
      await enrollment.save({ session });

      await this.auditService.record(
        {
          action: AuditAction.FUND_CHIT_EARLY_EXIT_REQUESTED,
          entityType: AuditEntityType.FUND_CHIT_EARLY_EXIT,
          entityId: created!._id.toString(),
          actorUserId: actor.userId,
          actorRole: actor.role,
          groupId: enrollment.groupId.toString(),
          termId: enrollment.termId.toString(),
          enrollmentId: enrollment._id.toString(),
          reason: dto.reason.trim(),
          afterState: {
            requestCode,
            completedCycles,
            paidSavingsPaise,
            completedPeriodInterestCapPaise: completedPeriodCap,
          },
        },
        session,
      );

      return this.toSafeRequest(created!);
    });
  }

  async findAll(
    query: EarlyExitQueryDto,
    actor: AuthenticatedUser,
  ): Promise<PaginatedResult<Record<string, unknown>>> {
    const { page, limit, skip } = normalizePagination(query.page, query.limit);
    const filter: FilterQuery<FundChitEarlyExitRequestDocument> = {};
    if (query.termId) {
      filter.termId = assertValidObjectId(query.termId, 'term ID');
    }
    if (query.status) {
      filter.status = query.status;
    }
    if (actor.role === UserRole.MEMBER) {
      const member = await this.commonService.resolveMemberForActorOrThrow(actor.userId);
      filter.memberId = member._id;
    }

    const [docs, total] = await Promise.all([
      this.earlyExitModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).exec(),
      this.earlyExitModel.countDocuments(filter).exec(),
    ]);

    return {
      items: docs.map((d) => this.toSafeRequest(d)),
      meta: buildPaginationMeta(page, limit, total),
      message: 'Early exit requests retrieved successfully',
    };
  }

  async preview(requestId: string, dto: PreviewEarlyExitDto): Promise<Record<string, unknown>> {
    const objId = assertValidObjectId(requestId, 'early exit request ID');
    const req = await this.earlyExitModel.findById(objId).exec();
    if (!req) {
      throw new NotFoundException('Early exit request not found.');
    }

    const term = await this.termModel.findById(req.termId).exec();
    if (!term) {
      throw new NotFoundException('Fund Chit term not found.');
    }

    const [obligations, agreements, interestDues, penalties] = await Promise.all([
      this.obligationModel.find({ enrollmentId: req.enrollmentId }).exec(),
      this.agreementModel
        .find({ enrollmentId: req.enrollmentId, outstandingPrincipalPaise: { $gt: 0 } })
        .exec(),
      this.interestDueModel
        .find({ enrollmentId: req.enrollmentId, outstandingInterestPaise: { $gt: 0 } })
        .exec(),
      this.penaltyModel
        .find({
          enrollmentId: req.enrollmentId,
          outstandingPenaltyAmountPaise: { $gt: 0 },
          status: { $ne: PenaltyStatus.WAIVED },
        })
        .exec(),
    ]);

    const actualPaidSavingsPaise = obligations.reduce((s, o) => s + o.paidAmountPaise, 0);
    const proposedInterest = dto.proposedEarlyExitInterestPaise ?? 0;

    if (proposedInterest > req.completedPeriodInterestCapPaise) {
      throw new BadRequestException(
        `Proposed early exit interest (${proposedInterest}) exceeds completed-period eligibility cap (${req.completedPeriodInterestCapPaise}).`,
      );
    }

    const preview = calculateEarlyExitPreview({
      actualPaidSavingsPaise,
      approvedEarlyExitInterestPaise: proposedInterest,
      earlyExitPenaltyType: term.earlyExitPenaltyType,
      earlyExitPenaltyValue: term.earlyExitPenaltyValue,
      outstandingFundPrincipalPaise: agreements.reduce(
        (s, a) => s + a.outstandingPrincipalPaise,
        0,
      ),
      outstandingFundInterestPaise: interestDues.reduce(
        (s, d) => s + d.outstandingInterestPaise,
        0,
      ),
      outstandingPenaltiesPaise: penalties.reduce((s, p) => s + p.outstandingPenaltyAmountPaise, 0),
    });

    return {
      request: this.toSafeRequest(req),
      completedPeriodInterestCapPaise: req.completedPeriodInterestCapPaise,
      earlyExitPenaltyType: term.earlyExitPenaltyType,
      earlyExitPenaltyValue: term.earlyExitPenaltyValue,
      preview,
    };
  }

  async approve(
    requestId: string,
    dto: ApproveEarlyExitDto,
    actorUserId: string,
  ): Promise<Record<string, unknown>> {
    this.commonService.assertFundChitOperationsEnabled();
    assertSafeNonNegativePaise(
      dto.approvedEarlyExitInterestPaise,
      'approvedEarlyExitInterestPaise',
    );
    const objId = assertValidObjectId(requestId, 'early exit request ID');

    return runInTransaction(this.connection, async (session) => {
      const req = await this.earlyExitModel.findById(objId, null, { session }).exec();
      if (!req) {
        throw new NotFoundException('Early exit request not found.');
      }
      if (req.status !== EarlyExitRequestStatus.PENDING) {
        throw new BadRequestException(
          `Only PENDING early exit requests can be approved (current status: ${req.status}).`,
        );
      }

      if (dto.approvedEarlyExitInterestPaise > req.completedPeriodInterestCapPaise) {
        throw new BadRequestException(
          `Approved early exit interest (${dto.approvedEarlyExitInterestPaise}) cannot exceed completed-period cap (${req.completedPeriodInterestCapPaise}).`,
        );
      }

      const term = await this.commonService.acquireGroupAndTermLocksInSession(
        req.groupId.toString(),
        req.termId.toString(),
        session,
      );

      const enrollment = await this.enrollmentModel
        .findById(req.enrollmentId, null, { session })
        .exec();
      if (!enrollment) {
        throw new NotFoundException('Enrollment not found.');
      }

      const [obligations, agreements, interestDues, penalties] = await Promise.all([
        this.obligationModel.find({ enrollmentId: enrollment._id }, null, { session }).exec(),
        this.agreementModel
          .find({ enrollmentId: enrollment._id, outstandingPrincipalPaise: { $gt: 0 } }, null, {
            session,
          })
          .exec(),
        this.interestDueModel
          .find({ enrollmentId: enrollment._id, outstandingInterestPaise: { $gt: 0 } }, null, {
            session,
          })
          .exec(),
        this.penaltyModel
          .find(
            {
              enrollmentId: enrollment._id,
              outstandingPenaltyAmountPaise: { $gt: 0 },
              status: { $ne: PenaltyStatus.WAIVED },
            },
            null,
            { session },
          )
          .exec(),
      ]);

      // Close unresolved past unpaid obligations as SETTLED_BY_ADJUSTMENT while preserving paid records
      for (const obl of obligations) {
        if (obl.outstandingAmountPaise > 0) {
          obl.settlementAdjustmentPaise += obl.outstandingAmountPaise;
          obl.outstandingAmountPaise = 0;
          obl.paymentStatus = SavingsObligationPaymentStatus.SETTLED_BY_ADJUSTMENT;
          await obl.save({ session });
        }
      }

      const actualPaidSavingsPaise = obligations.reduce((s, o) => s + o.paidAmountPaise, 0);
      const calc = calculateEarlyExitPreview({
        actualPaidSavingsPaise,
        approvedEarlyExitInterestPaise: dto.approvedEarlyExitInterestPaise,
        earlyExitPenaltyType: term.earlyExitPenaltyType,
        earlyExitPenaltyValue: term.earlyExitPenaltyValue,
        outstandingFundPrincipalPaise: agreements.reduce(
          (s, a) => s + a.outstandingPrincipalPaise,
          0,
        ),
        outstandingFundInterestPaise: interestDues.reduce(
          (s, d) => s + d.outstandingInterestPaise,
          0,
        ),
        outstandingPenaltiesPaise: penalties.reduce(
          (s, p) => s + p.outstandingPenaltyAmountPaise,
          0,
        ),
      });

      const settlementCode = await generateNextFormattedCode(
        this.counterModel,
        'FUND_CHIT_SETTLEMENT',
        'FST',
        session,
      );

      const [settlement] = await this.settlementModel.create(
        [
          {
            settlementCode,
            settlementType: SettlementType.EARLY_EXIT,
            groupId: enrollment.groupId,
            termId: enrollment.termId,
            enrollmentId: enrollment._id,
            memberId: enrollment.memberId,
            earlyExitRequestId: req._id,
            scheduledSavingsPaise: enrollment.totalScheduledSavingsPaise,
            paidSavingsPaise: actualPaidSavingsPaise,
            outstandingSavingsPaise: 0,
            approvedBenefitPaise: dto.approvedEarlyExitInterestPaise,
            grossScheduledMaturityPaise:
              actualPaidSavingsPaise + dto.approvedEarlyExitInterestPaise,
            savingsDeductionPaise: 0,
            fundPrincipalDeductionPaise: calc.fundPrincipalDeductionPaise,
            fundInterestDeductionPaise: calc.fundInterestDeductionPaise,
            penaltyDeductionPaise: calc.penaltyDeductionPaise,
            earlyExitPenaltyType: term.earlyExitPenaltyType,
            earlyExitPenaltyPaise: calc.earlyExitPenaltyAppliedPaise,
            additionalSettlementInterestPaise: 0,
            netMaturityPayablePaise: calc.netCashPayablePaise,
            totalSettlementPaidPaise: 0,
            pendingSettlementPaise: calc.netCashPayablePaise,
            remainingRecoveryPaise: calc.remainingRecoveryPaise,
            offsetsPosted: false,
            reviewStatus: LateReviewStatus.APPROVED,
            settlementStatus: FundChitSettlementStatus.CALCULATION_PENDING,
            sourceDataVersion: 1,
            calculationVersion: term.calculationVersion,
          },
        ],
        { session },
      );

      if (!settlement) {
        throw new Error('Failed to create early exit settlement.');
      }

      req.approvedEarlyExitInterestPaise = dto.approvedEarlyExitInterestPaise;
      req.interestEligibilityRationale = dto.interestEligibilityRationale.trim();
      req.appliedPenaltyType = term.earlyExitPenaltyType;
      req.appliedPenaltyValue = term.earlyExitPenaltyValue;
      req.earlyExitPenaltyPaise = calc.earlyExitPenaltyAppliedPaise;
      req.status = EarlyExitRequestStatus.APPROVED;
      req.settlementId = settlement._id;
      req.reviewedBy = new Types.ObjectId(actorUserId);
      req.reviewedAt = this.clock.getNow();
      await req.save({ session });

      enrollment.earlyExitSettlementId = settlement._id;
      await enrollment.save({ session });

      await this.auditService.record(
        {
          action: AuditAction.FUND_CHIT_EARLY_EXIT_APPROVED,
          entityType: AuditEntityType.FUND_CHIT_EARLY_EXIT,
          entityId: req._id.toString(),
          actorUserId,
          actorRole: UserRole.ADMIN,
          groupId: enrollment.groupId.toString(),
          termId: enrollment.termId.toString(),
          enrollmentId: enrollment._id.toString(),
          reason: dto.interestEligibilityRationale.trim(),
          afterState: {
            settlementId: settlement._id.toString(),
            settlementCode,
            approvedEarlyExitInterestPaise: dto.approvedEarlyExitInterestPaise,
            earlyExitPenaltyPaise: calc.earlyExitPenaltyAppliedPaise,
            netCashPayablePaise: calc.netCashPayablePaise,
            remainingRecoveryPaise: calc.remainingRecoveryPaise,
          },
        },
        session,
      );

      return {
        earlyExitRequest: this.toSafeRequest(req),
        settlementId: settlement._id.toString(),
        settlementCode,
        netCashPayablePaise: calc.netCashPayablePaise,
        remainingRecoveryPaise: calc.remainingRecoveryPaise,
      };
    });
  }

  async reject(
    requestId: string,
    dto: RejectEarlyExitDto,
    actorUserId: string,
  ): Promise<Record<string, unknown>> {
    const objId = assertValidObjectId(requestId, 'early exit request ID');

    return runInTransaction(this.connection, async (session) => {
      const req = await this.earlyExitModel.findById(objId, null, { session }).exec();
      if (!req) {
        throw new NotFoundException('Early exit request not found.');
      }
      if (req.status !== EarlyExitRequestStatus.PENDING) {
        throw new BadRequestException(
          `Only PENDING early exit requests can be rejected (current status: ${req.status}).`,
        );
      }

      req.status = EarlyExitRequestStatus.REJECTED;
      req.rejectionReason = dto.reason.trim();
      req.reviewedBy = new Types.ObjectId(actorUserId);
      req.reviewedAt = this.clock.getNow();
      await req.save({ session });

      await this.enrollmentModel
        .updateOne(
          { _id: req.enrollmentId, status: FundChitEnrollmentStatus.EARLY_EXIT_PENDING },
          { $set: { status: FundChitEnrollmentStatus.ACTIVE } },
          { session },
        )
        .exec();

      await this.auditService.record(
        {
          action: AuditAction.FUND_CHIT_EARLY_EXIT_REJECTED,
          entityType: AuditEntityType.FUND_CHIT_EARLY_EXIT,
          entityId: req._id.toString(),
          actorUserId,
          actorRole: UserRole.ADMIN,
          groupId: req.groupId.toString(),
          termId: req.termId.toString(),
          enrollmentId: req.enrollmentId.toString(),
          reason: dto.reason.trim(),
        },
        session,
      );

      return this.toSafeRequest(req);
    });
  }

  toSafeRequest(doc: FundChitEarlyExitRequestDocument): Record<string, unknown> {
    return {
      id: doc._id.toString(),
      requestCode: doc.requestCode,
      groupId: doc.groupId.toString(),
      termId: doc.termId.toString(),
      enrollmentId: doc.enrollmentId.toString(),
      memberId: doc.memberId.toString(),
      requestDate: doc.requestDate,
      reason: doc.reason,
      completedCyclesAtRequest: doc.completedCyclesAtRequest,
      paidSavingsAtRequestPaise: doc.paidSavingsAtRequestPaise,
      completedPeriodInterestCapPaise: doc.completedPeriodInterestCapPaise,
      approvedEarlyExitInterestPaise: doc.approvedEarlyExitInterestPaise ?? null,
      interestEligibilityRationale: doc.interestEligibilityRationale ?? null,
      appliedPenaltyType: doc.appliedPenaltyType ?? null,
      appliedPenaltyValue: doc.appliedPenaltyValue ?? null,
      earlyExitPenaltyPaise: doc.earlyExitPenaltyPaise ?? null,
      status: doc.status,
      settlementId: doc.settlementId ? doc.settlementId.toString() : null,
      rejectionReason: doc.rejectionReason ?? null,
      reviewedAt: doc.reviewedAt ?? null,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
    };
  }
}
