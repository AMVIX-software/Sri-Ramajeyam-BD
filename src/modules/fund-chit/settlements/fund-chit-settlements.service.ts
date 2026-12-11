import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { ClientSession, Connection, FilterQuery, Model, Types } from 'mongoose';
import { PaginatedResult } from '@/common/interceptors/response.interceptor';
import {
  Counter,
  CounterDocument,
  generateNextFormattedCode,
} from '@/common/schemas/counter.schema';
import { BusinessClockService } from '@/common/services/business-clock.service';
import { AuthenticatedUser } from '@/common/types/authenticated-user.types';
import { assertSafePositivePaise } from '@/common/utils/money.util';
import { assertValidObjectId, isMongoDuplicateKeyError } from '@/common/utils/mongo-error.util';
import { buildPaginationMeta, normalizePagination } from '@/common/utils/pagination.util';
import { runInTransaction } from '@/common/utils/transaction.util';
import { AuditService } from '@/modules/audit/audit.service';
import { AuditAction, AuditEntityType } from '@/modules/audit/enums/audit-action.enum';
import {
  FundChitBenefitApproval,
  FundChitBenefitApprovalDocument,
} from '@/modules/fund-chit/benefit-approvals/schemas/fund-chit-benefit-approval.schema';
import {
  BenefitApprovalStatus,
  FundAgreementStatus,
  FundChitEnrollmentStatus,
  FundChitSettlementStatus,
  FundChitTermStatus,
  FundRepaymentStatus,
  LateReviewStatus,
  PendingSavingsSettlementMethod,
  PenaltyStatus,
  SavingsObligationPaymentStatus,
  SettlementType,
} from '@/modules/fund-chit/common/enums/fund-chit.enum';
import { FundChitCommonService } from '@/modules/fund-chit/common/services/fund-chit-common.service';
import {
  calculateMaturityPreview,
  calculateSettlementOutstanding,
  MaturityPreviewResult,
} from '@/modules/fund-chit/common/utils/settlement-calculator.util';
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
  FundChitGroup,
  FundChitGroupDocument,
} from '@/modules/fund-chit/groups/schemas/fund-chit-group.schema';
import {
  FundChitObligation,
  FundChitObligationDocument,
} from '@/modules/fund-chit/obligations/schemas/fund-chit-obligation.schema';
import {
  FundChitPenalty,
  FundChitPenaltyDocument,
} from '@/modules/fund-chit/penalties/schemas/fund-chit-penalty.schema';
import {
  FundChitMaturityCalculation,
  FundChitMaturityCalculationDocument,
} from '@/modules/fund-chit/savings-interest/schemas/fund-chit-maturity-calculation.schema';
import {
  ApproveAdditionalSettlementInterestDto,
  ApproveSettlementDto,
  FundChitSettlementQueryDto,
  GenerateMaturitySettlementDto,
  MaturityPreviewDto,
  RecordSettlementPaymentDto,
  ReviewSettlementDto,
  SettlementPaymentPreviewDto,
} from '@/modules/fund-chit/settlements/dto/fund-chit-settlement.dto';
import {
  FundChitSettlementPayment,
  FundChitSettlementPaymentDocument,
} from '@/modules/fund-chit/settlements/schemas/fund-chit-settlement-payment.schema';
import {
  FundChitSettlement,
  FundChitSettlementDocument,
  SettlementOffsetAllocationEntry,
} from '@/modules/fund-chit/settlements/schemas/fund-chit-settlement.schema';
import {
  FundChitTerm,
  FundChitTermDocument,
} from '@/modules/fund-chit/terms/schemas/fund-chit-term.schema';
import {
  AccountCode,
  LedgerReferenceType,
  LedgerTransactionType,
} from '@/modules/ledger/enums/ledger.enum';
import { LedgerService } from '@/modules/ledger/ledger.service';
import { Member, MemberDocument } from '@/modules/members/schemas/member.schema';
import { ReceiptType } from '@/modules/receipts/enums/receipt-status.enum';
import { ReceiptsService } from '@/modules/receipts/receipts.service';
import { UserRole } from '@/modules/users/enums/user-role.enum';

@Injectable()
export class FundChitSettlementsService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(FundChitSettlement.name)
    private readonly settlementModel: Model<FundChitSettlementDocument>,
    @InjectModel(FundChitSettlementPayment.name)
    private readonly settlementPaymentModel: Model<FundChitSettlementPaymentDocument>,
    @InjectModel(FundChitEnrollment.name)
    private readonly enrollmentModel: Model<FundChitEnrollmentDocument>,
    @InjectModel(FundChitTerm.name) private readonly termModel: Model<FundChitTermDocument>,
    @InjectModel(FundChitGroup.name) private readonly fcGroupModel: Model<FundChitGroupDocument>,
    @InjectModel(FundChitObligation.name)
    private readonly obligationModel: Model<FundChitObligationDocument>,
    @InjectModel(FundChitMaturityCalculation.name)
    private readonly calcModel: Model<FundChitMaturityCalculationDocument>,
    @InjectModel(FundChitBenefitApproval.name)
    private readonly approvalModel: Model<FundChitBenefitApprovalDocument>,
    @InjectModel(FundAgreement.name)
    private readonly agreementModel: Model<FundAgreementDocument>,
    @InjectModel(FundInterestDue.name)
    private readonly interestDueModel: Model<FundInterestDueDocument>,
    @InjectModel(FundChitPenalty.name)
    private readonly penaltyModel: Model<FundChitPenaltyDocument>,
    @InjectModel(Member.name) private readonly memberModel: Model<MemberDocument>,
    @InjectModel(Counter.name) private readonly counterModel: Model<CounterDocument>,
    private readonly commonService: FundChitCommonService,
    private readonly ledgerService: LedgerService,
    private readonly receiptsService: ReceiptsService,
    private readonly auditService: AuditService,
    private readonly clock: BusinessClockService,
  ) {}

  async previewMaturity(dto: MaturityPreviewDto): Promise<Record<string, unknown>> {
    const enrollObjId = assertValidObjectId(dto.enrollmentId, 'enrollmentId');
    const method =
      dto.pendingSavingsSettlementMethod ?? PendingSavingsSettlementMethod.DEDUCT_UNPAID_SAVINGS;

    const live = await this.computeLiveMaturityState(enrollObjId, method);
    return {
      isPreviewOnly: true,
      ...live,
    };
  }

  async generateMaturity(
    dto: GenerateMaturitySettlementDto,
    actorUserId: string,
  ): Promise<{ generatedCount: number; settlements: Array<Record<string, unknown>> }> {
    this.commonService.assertFundChitOperationsEnabled();
    if (!dto.enrollmentId && !dto.termId) {
      throw new BadRequestException('Either enrollmentId or termId must be provided.');
    }

    const method =
      dto.pendingSavingsSettlementMethod ?? PendingSavingsSettlementMethod.DEDUCT_UNPAID_SAVINGS;

    return runInTransaction(this.connection, async (session) => {
      const filter: FilterQuery<FundChitEnrollmentDocument> = {};
      if (dto.enrollmentId) {
        filter._id = assertValidObjectId(dto.enrollmentId, 'enrollmentId');
      }
      if (dto.termId) {
        filter.termId = assertValidObjectId(dto.termId, 'termId');
      }

      const enrollments = await this.enrollmentModel.find(filter, null, { session }).exec();
      if (enrollments.length === 0) {
        throw new NotFoundException('No matching Fund Chit enrollments found.');
      }

      const createdList: Array<Record<string, unknown>> = [];

      for (const enrollment of enrollments) {
        if (
          enrollment.status !== FundChitEnrollmentStatus.MATURED &&
          enrollment.status !== FundChitEnrollmentStatus.ACTIVE
        ) {
          continue;
        }

        const term = await this.termModel.findById(enrollment.termId, null, { session }).exec();
        if (
          !term ||
          (term.status !== FundChitTermStatus.MATURED &&
            term.status !== FundChitTermStatus.SETTLEMENT_IN_PROGRESS)
        ) {
          throw new BadRequestException(
            `Enrollment ${enrollment.enrollmentCode} term must be MATURED before generating maturity settlement.`,
          );
        }

        const existing = await this.settlementModel
          .findOne({ enrollmentId: enrollment._id }, null, { session })
          .exec();
        if (existing) {
          createdList.push(this.toSafeSettlement(existing));
          continue;
        }

        const live = await this.computeLiveMaturityState(enrollment._id, method, session);
        const settlementCode = await generateNextFormattedCode(
          this.counterModel,
          'FUND_CHIT_SETTLEMENT',
          'FST',
          session,
        );

        const needsReview =
          live.pendingEligibilityReviews > 0 ||
          !live.benefitApprovalId ||
          !live.preview.canSettleImmediately;

        const [created] = await this.settlementModel.create(
          [
            {
              settlementCode,
              settlementType: SettlementType.MATURITY,
              groupId: enrollment.groupId,
              termId: enrollment.termId,
              enrollmentId: enrollment._id,
              memberId: enrollment.memberId,
              maturityCalculationId: live.maturityCalculationId
                ? new Types.ObjectId(live.maturityCalculationId)
                : null,
              benefitApprovalId: live.benefitApprovalId
                ? new Types.ObjectId(live.benefitApprovalId)
                : null,
              scheduledSavingsPaise: live.preview.scheduledSavingsPaise,
              paidSavingsPaise: live.preview.paidSavingsPaise,
              outstandingSavingsPaise: live.preview.outstandingSavingsPaise,
              pendingSavingsSettlementMethod: method,
              approvedBenefitPaise: live.preview.approvedBenefitPaise,
              grossScheduledMaturityPaise: live.preview.grossScheduledMaturityPaise,
              savingsDeductionPaise: live.preview.savingsDeductionPaise,
              fundPrincipalDeductionPaise: live.preview.fundPrincipalDeductionPaise,
              fundInterestDeductionPaise: live.preview.fundInterestDeductionPaise,
              penaltyDeductionPaise: live.preview.penaltyDeductionPaise,
              additionalSettlementInterestPaise: 0,
              netMaturityPayablePaise: live.preview.netCashPayablePaise,
              totalSettlementPaidPaise: 0,
              pendingSettlementPaise: live.preview.netCashPayablePaise,
              remainingRecoveryPaise: live.preview.remainingRecoveryPaise,
              offsetsPosted: false,
              reviewStatus: needsReview
                ? LateReviewStatus.REVIEW_REQUIRED
                : LateReviewStatus.APPROVED,
              settlementStatus: needsReview
                ? FundChitSettlementStatus.REVIEW_REQUIRED
                : FundChitSettlementStatus.CALCULATION_PENDING,
              sourceDataVersion: 1,
              calculationVersion: term.calculationVersion,
            },
          ],
          { session },
        );

        if (!created) {
          throw new Error('Failed to create maturity settlement.');
        }

        enrollment.maturitySettlementId = created._id;
        if (enrollment.status === FundChitEnrollmentStatus.ACTIVE) {
          enrollment.status = FundChitEnrollmentStatus.MATURED;
        }
        await enrollment.save({ session });

        await this.auditService.record(
          {
            action: AuditAction.FUND_CHIT_SETTLEMENT_GENERATED,
            entityType: AuditEntityType.FUND_CHIT_SETTLEMENT,
            entityId: created._id.toString(),
            actorUserId,
            actorRole: UserRole.ADMIN,
            groupId: enrollment.groupId.toString(),
            termId: enrollment.termId.toString(),
            enrollmentId: enrollment._id.toString(),
            afterState: {
              settlementCode,
              pendingSavingsSettlementMethod: method,
              netMaturityPayablePaise: created.netMaturityPayablePaise,
              remainingRecoveryPaise: created.remainingRecoveryPaise,
              settlementStatus: created.settlementStatus,
            },
          },
          session,
        );

        createdList.push(this.toSafeSettlement(created));
      }

      return {
        generatedCount: createdList.length,
        settlements: createdList,
      };
    });
  }

  async findAll(
    query: FundChitSettlementQueryDto,
  ): Promise<PaginatedResult<Record<string, unknown>>> {
    const { page, limit, skip } = normalizePagination(query.page, query.limit);
    const filter: FilterQuery<FundChitSettlementDocument> = {};
    if (query.groupId) {
      filter.groupId = assertValidObjectId(query.groupId, 'group ID');
    }
    if (query.termId) {
      filter.termId = assertValidObjectId(query.termId, 'term ID');
    }
    if (query.enrollmentId) {
      filter.enrollmentId = assertValidObjectId(query.enrollmentId, 'enrollment ID');
    }
    if (query.memberId) {
      filter.memberId = assertValidObjectId(query.memberId, 'member ID');
    }
    if (query.settlementStatus) {
      filter.settlementStatus = query.settlementStatus;
    }

    const [docs, total] = await Promise.all([
      this.settlementModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).exec(),
      this.settlementModel.countDocuments(filter).exec(),
    ]);

    return {
      items: docs.map((d) => this.toSafeSettlement(d)),
      meta: buildPaginationMeta(page, limit, total),
      message: 'Fund Chit settlements retrieved successfully',
    };
  }

  async findMine(
    userId: string,
    query: FundChitSettlementQueryDto,
  ): Promise<PaginatedResult<Record<string, unknown>>> {
    const member = await this.commonService.resolveMemberForActorOrThrow(userId);
    return this.findAll({ ...query, memberId: member._id.toString() });
  }

  async findById(settlementId: string, actor: AuthenticatedUser): Promise<Record<string, unknown>> {
    const objId = assertValidObjectId(settlementId, 'settlement ID');
    const doc = await this.settlementModel.findById(objId).exec();
    if (!doc) {
      throw new NotFoundException('Fund Chit settlement not found.');
    }
    await this.commonService.assertMemberOwnership(actor, doc.memberId, 'settlements');
    return this.toSafeSettlement(doc);
  }

  async review(
    settlementId: string,
    dto: ReviewSettlementDto,
    actorUserId: string,
  ): Promise<Record<string, unknown>> {
    const objId = assertValidObjectId(settlementId, 'settlement ID');

    return runInTransaction(this.connection, async (session) => {
      const settlement = await this.settlementModel.findById(objId, null, { session }).exec();
      if (!settlement) {
        throw new NotFoundException('Fund Chit settlement not found.');
      }

      if (settlement.settlementStartedAt !== null || settlement.offsetsPosted) {
        throw new ConflictException('Cannot review settlement after offsets or payments started.');
      }
      if (settlement.settlementType !== SettlementType.MATURITY) {
        throw new BadRequestException('Review applies to MATURITY settlements.');
      }

      const live = await this.computeLiveMaturityState(
        settlement.enrollmentId,
        dto.pendingSavingsSettlementMethod,
        session,
      );

      if (
        dto.pendingSavingsSettlementMethod ===
          PendingSavingsSettlementMethod.COLLECT_PENDING_SAVINGS_FIRST &&
        live.preview.outstandingSavingsPaise > 0
      ) {
        throw new ConflictException(
          `Cannot complete COLLECT_PENDING_SAVINGS_FIRST review while ₹${(live.preview.outstandingSavingsPaise / 100).toFixed(2)} savings remain unpaid.`,
        );
      }

      settlement.maturityCalculationId = live.maturityCalculationId
        ? new Types.ObjectId(live.maturityCalculationId)
        : null;
      settlement.benefitApprovalId = live.benefitApprovalId
        ? new Types.ObjectId(live.benefitApprovalId)
        : null;
      settlement.pendingSavingsSettlementMethod = dto.pendingSavingsSettlementMethod;
      settlement.scheduledSavingsPaise = live.preview.scheduledSavingsPaise;
      settlement.paidSavingsPaise = live.preview.paidSavingsPaise;
      settlement.outstandingSavingsPaise = live.preview.outstandingSavingsPaise;
      settlement.approvedBenefitPaise = live.preview.approvedBenefitPaise;
      settlement.grossScheduledMaturityPaise = live.preview.grossScheduledMaturityPaise;
      settlement.savingsDeductionPaise = live.preview.savingsDeductionPaise;
      settlement.fundPrincipalDeductionPaise = live.preview.fundPrincipalDeductionPaise;
      settlement.fundInterestDeductionPaise = live.preview.fundInterestDeductionPaise;
      settlement.penaltyDeductionPaise = live.preview.penaltyDeductionPaise;
      settlement.netMaturityPayablePaise = live.preview.netCashPayablePaise;
      settlement.pendingSettlementPaise = live.preview.netCashPayablePaise;
      settlement.remainingRecoveryPaise = live.preview.remainingRecoveryPaise;
      settlement.reviewStatus = LateReviewStatus.APPROVED;
      settlement.reviewNotes = dto.reviewNotes.trim();
      settlement.settlementStatus = FundChitSettlementStatus.CALCULATION_PENDING;
      settlement.sourceDataVersion += 1;
      const saved = await settlement.save({ session });

      await this.auditService.record(
        {
          action: AuditAction.FUND_CHIT_SETTLEMENT_REVIEWED,
          entityType: AuditEntityType.FUND_CHIT_SETTLEMENT,
          entityId: saved._id.toString(),
          actorUserId,
          actorRole: UserRole.ADMIN,
          groupId: saved.groupId.toString(),
          termId: saved.termId.toString(),
          enrollmentId: saved.enrollmentId.toString(),
          reason: dto.reviewNotes.trim(),
          afterState: {
            pendingSavingsSettlementMethod: saved.pendingSavingsSettlementMethod,
            netMaturityPayablePaise: saved.netMaturityPayablePaise,
            sourceDataVersion: saved.sourceDataVersion,
          },
        },
        session,
      );

      return this.toSafeSettlement(saved);
    });
  }

  async approve(
    settlementId: string,
    dto: ApproveSettlementDto,
    actorUserId: string,
  ): Promise<Record<string, unknown>> {
    this.commonService.assertFundChitOperationsEnabled();
    const objId = assertValidObjectId(settlementId, 'settlement ID');

    return runInTransaction(this.connection, async (session) => {
      const settlement = await this.settlementModel
        .findOneAndUpdate(
          { _id: objId },
          { $inc: { settlementLockVersion: 1 } },
          { new: true, session },
        )
        .exec();
      if (!settlement) {
        throw new NotFoundException('Fund Chit settlement not found.');
      }

      if (
        dto.expectedSourceDataVersion !== undefined &&
        dto.expectedSourceDataVersion !== settlement.sourceDataVersion
      ) {
        throw new ConflictException(
          `Stale settlement preview: expected sourceDataVersion=${dto.expectedSourceDataVersion}, current=${settlement.sourceDataVersion}. Re-preview before approving.`,
        );
      }

      if (
        settlement.settlementStatus === FundChitSettlementStatus.APPROVED ||
        settlement.settlementStatus === FundChitSettlementStatus.AWAITING_FUNDS ||
        settlement.settlementStatus === FundChitSettlementStatus.PARTIALLY_SETTLED ||
        settlement.settlementStatus === FundChitSettlementStatus.SETTLED
      ) {
        throw new ConflictException(
          `Settlement is already in ${settlement.settlementStatus} status.`,
        );
      }

      const term = await this.commonService.acquireGroupAndTermLocksInSession(
        settlement.groupId.toString(),
        settlement.termId.toString(),
        session,
      );

      // Re-validate live financial balances before approving
      if (settlement.settlementType === SettlementType.MATURITY) {
        const method =
          settlement.pendingSavingsSettlementMethod ??
          PendingSavingsSettlementMethod.DEDUCT_UNPAID_SAVINGS;
        const live = await this.computeLiveMaturityState(settlement.enrollmentId, method, session);

        if (
          method === PendingSavingsSettlementMethod.COLLECT_PENDING_SAVINGS_FIRST &&
          live.preview.outstandingSavingsPaise > 0
        ) {
          throw new ConflictException(
            'Cannot approve Method B (COLLECT_PENDING_SAVINGS_FIRST) settlement while unpaid savings remain.',
          );
        }

        // If Method A, settle unpaid savings obligations as explicit non-cash adjustment (never fake cash!)
        if (
          method === PendingSavingsSettlementMethod.DEDUCT_UNPAID_SAVINGS &&
          live.preview.outstandingSavingsPaise > 0
        ) {
          const unpaidObligations = await this.obligationModel
            .find(
              {
                enrollmentId: settlement.enrollmentId,
                outstandingAmountPaise: { $gt: 0 },
              },
              null,
              { session },
            )
            .exec();
          for (const obl of unpaidObligations) {
            obl.settlementAdjustmentPaise += obl.outstandingAmountPaise;
            obl.outstandingAmountPaise = 0;
            obl.paymentStatus = SavingsObligationPaymentStatus.SETTLED_BY_ADJUSTMENT;
            await obl.save({ session });
          }
        }

        settlement.paidSavingsPaise = live.preview.paidSavingsPaise;
        settlement.outstandingSavingsPaise = live.preview.outstandingSavingsPaise;
        settlement.approvedBenefitPaise = live.preview.approvedBenefitPaise;
        settlement.grossScheduledMaturityPaise = live.preview.grossScheduledMaturityPaise;
        settlement.savingsDeductionPaise = live.preview.savingsDeductionPaise;
        settlement.fundPrincipalDeductionPaise = live.preview.fundPrincipalDeductionPaise;
        settlement.fundInterestDeductionPaise = live.preview.fundInterestDeductionPaise;
        settlement.penaltyDeductionPaise = live.preview.penaltyDeductionPaise;
        settlement.netMaturityPayablePaise = live.preview.netCashPayablePaise;
        settlement.pendingSettlementPaise = live.preview.netCashPayablePaise;
        settlement.remainingRecoveryPaise = live.preview.remainingRecoveryPaise;
      }

      // Post settlement recognition ledger entry moving paid savings + approved benefit -> settlement payable
      const recognitionTotal = settlement.paidSavingsPaise + settlement.approvedBenefitPaise;
      if (recognitionTotal > 0 && !settlement.recognitionLedgerTransactionId) {
        const entries = [];
        if (settlement.paidSavingsPaise > 0) {
          entries.push({
            groupId: settlement.groupId.toString(),
            termId: settlement.termId.toString(),
            accountCode: AccountCode.MEMBER_SAVINGS_LIABILITY,
            debitPaise: settlement.paidSavingsPaise,
            creditPaise: 0,
          });
        }
        if (settlement.approvedBenefitPaise > 0) {
          if (settlement.settlementType === SettlementType.MATURITY) {
            entries.push({
              groupId: settlement.groupId.toString(),
              termId: settlement.termId.toString(),
              accountCode: AccountCode.APPROVED_SAVINGS_BENEFIT_LIABILITY,
              debitPaise: settlement.approvedBenefitPaise,
              creditPaise: 0,
            });
          } else {
            entries.push({
              groupId: settlement.groupId.toString(),
              termId: settlement.termId.toString(),
              accountCode: AccountCode.MEMBER_BENEFIT_EXPENSE,
              debitPaise: settlement.approvedBenefitPaise,
              creditPaise: 0,
            });
          }
        }

        const earlyExitPenaltyCredit = Math.min(recognitionTotal, settlement.earlyExitPenaltyPaise);
        const payableCredit = recognitionTotal - earlyExitPenaltyCredit;
        if (earlyExitPenaltyCredit > 0) {
          entries.push({
            groupId: settlement.groupId.toString(),
            termId: settlement.termId.toString(),
            accountCode: AccountCode.PENALTY_INCOME,
            debitPaise: 0,
            creditPaise: earlyExitPenaltyCredit,
          });
        }
        if (payableCredit > 0) {
          entries.push({
            groupId: settlement.groupId.toString(),
            termId: settlement.termId.toString(),
            accountCode: AccountCode.MEMBER_MATURITY_SETTLEMENT_PAYABLE,
            debitPaise: 0,
            creditPaise: payableCredit,
          });
        }

        const ledgerTx = await this.ledgerService.postTransaction(
          {
            transactionType: LedgerTransactionType.FUND_CHIT_SETTLEMENT_RECOGNITION,
            effectiveDate: this.clock.getTodayIstIsoDate(),
            referenceType: LedgerReferenceType.FUND_CHIT_SETTLEMENT,
            referenceId: settlement._id.toString(),
            idempotencyKey: `FC_SET_REC:${settlement._id.toString()}`,
            termId: term._id.toString(),
            actorUserId,
            entries,
          },
          session,
        );
        settlement.recognitionLedgerTransactionId = new Types.ObjectId(ledgerTx.id);
      }

      if (settlement.benefitApprovalId) {
        await this.approvalModel
          .updateOne(
            { _id: settlement.benefitApprovalId },
            { $set: { status: BenefitApprovalStatus.LOCKED_FOR_SETTLEMENT } },
            { session },
          )
          .exec();
      }

      const totalOffsets =
        settlement.fundPrincipalDeductionPaise +
        settlement.fundInterestDeductionPaise +
        settlement.penaltyDeductionPaise;
      if (totalOffsets === 0) {
        settlement.offsetsPosted = true;
      }

      const balance = await this.ledgerService.getTermFundBalance(
        settlement.groupId.toString(),
        settlement.termId.toString(),
        session,
      );

      settlement.reviewStatus = LateReviewStatus.APPROVED;
      settlement.approvedBy = new Types.ObjectId(actorUserId);
      settlement.approvedAt = this.clock.getNow();
      settlement.settlementStartedAt = settlement.settlementStartedAt ?? this.clock.getNow();

      if (settlement.netMaturityPayablePaise === 0 && totalOffsets === 0) {
        if (settlement.remainingRecoveryPaise > 0) {
          settlement.settlementStatus = FundChitSettlementStatus.RECOVERY_PENDING;
        } else {
          settlement.settlementStatus = FundChitSettlementStatus.SETTLED;
          settlement.settledAt = this.clock.getNow();
        }
      } else {
        settlement.settlementStatus =
          balance.effectiveAvailableFundsPaise < settlement.netMaturityPayablePaise
            ? FundChitSettlementStatus.AWAITING_FUNDS
            : FundChitSettlementStatus.APPROVED;
      }

      const saved = await settlement.save({ session });

      if (term.status === FundChitTermStatus.MATURED) {
        term.status = FundChitTermStatus.SETTLEMENT_IN_PROGRESS;
        await term.save({ session });
      }

      if (saved.settlementStatus === FundChitSettlementStatus.SETTLED) {
        await this.enrollmentModel
          .updateOne(
            { _id: saved.enrollmentId },
            {
              $set: {
                status:
                  saved.settlementType === SettlementType.EARLY_EXIT
                    ? FundChitEnrollmentStatus.EARLY_EXITED
                    : FundChitEnrollmentStatus.SETTLED,
              },
            },
            { session },
          )
          .exec();
      } else if (saved.settlementType === SettlementType.MATURITY) {
        await this.enrollmentModel
          .updateOne(
            { _id: saved.enrollmentId },
            { $set: { status: FundChitEnrollmentStatus.SETTLEMENT_PENDING } },
            { session },
          )
          .exec();
      }

      await this.auditService.record(
        {
          action: AuditAction.FUND_CHIT_SETTLEMENT_APPROVED,
          entityType: AuditEntityType.FUND_CHIT_SETTLEMENT,
          entityId: saved._id.toString(),
          actorUserId,
          actorRole: UserRole.ADMIN,
          groupId: saved.groupId.toString(),
          termId: saved.termId.toString(),
          enrollmentId: saved.enrollmentId.toString(),
          reason: dto.approvalNotes ?? null,
          afterState: {
            settlementStatus: saved.settlementStatus,
            netMaturityPayablePaise: saved.netMaturityPayablePaise,
            remainingRecoveryPaise: saved.remainingRecoveryPaise,
          },
        },
        session,
      );

      return this.toSafeSettlement(saved);
    });
  }

  /**
   * Posts explicit non-cash offset journals reducing actual FundAgreement principal,
   * FundInterestDue, and FundChitPenalty receivables in strict priority order:
   * 1. Fund principal -> 2. Fund interest -> 3. Penalties.
   */
  async applyOffsets(
    settlementId: string,
    idempotencyKeyHeader: string | undefined,
    actorUserId: string,
  ): Promise<Record<string, unknown>> {
    this.commonService.assertFundChitOperationsEnabled();
    const idempotencyKey = this.commonService.requireIdempotencyKey(idempotencyKeyHeader);
    const objId = assertValidObjectId(settlementId, 'settlement ID');
    const operationKey = `FC_SET_OFF:${objId.toString()}:${idempotencyKey}`;
    const requestHash = this.commonService.computeHash({ settlementId: objId.toString() });

    try {
      return await runInTransaction(this.connection, async (session) => {
        const existingIdem = await this.commonService.getIdempotencyRecord(operationKey, session);
        if (existingIdem) {
          if (existingIdem.requestHash !== requestHash) {
            throw new ConflictException('Idempotency-Key conflict on settlement offset posting.');
          }
          const existing = await this.settlementModel.findById(objId, null, { session }).exec();
          if (existing) {
            return this.toSafeSettlement(existing);
          }
        }

        const settlement = await this.settlementModel
          .findOneAndUpdate(
            { _id: objId },
            { $inc: { settlementLockVersion: 1 } },
            { new: true, session },
          )
          .exec();
        if (!settlement) {
          throw new NotFoundException('Fund Chit settlement not found.');
        }

        if (settlement.offsetsPosted) {
          throw new ConflictException('Settlement offsets have already been posted.');
        }

        if (
          settlement.settlementStatus !== FundChitSettlementStatus.APPROVED &&
          settlement.settlementStatus !== FundChitSettlementStatus.AWAITING_FUNDS
        ) {
          throw new BadRequestException(
            `Settlement must be APPROVED or AWAITING_FUNDS before applying offsets (current: ${settlement.settlementStatus}).`,
          );
        }

        const totalOffset =
          settlement.fundPrincipalDeductionPaise +
          settlement.fundInterestDeductionPaise +
          settlement.penaltyDeductionPaise;

        if (totalOffset === 0) {
          settlement.offsetsPosted = true;
          const savedEmpty = await settlement.save({ session });
          await this.commonService.saveIdempotencyRecord(
            operationKey,
            requestHash,
            { settlementId: savedEmpty._id.toString() },
            session,
          );
          return this.toSafeSettlement(savedEmpty);
        }

        await this.commonService.acquireGroupAndTermLocksInSession(
          settlement.groupId.toString(),
          settlement.termId.toString(),
          session,
        );

        const allocations: SettlementOffsetAllocationEntry[] = [];
        const ledgerEntries: Array<{
          groupId: string;
          termId: string;
          accountCode: AccountCode;
          debitPaise: number;
          creditPaise: number;
        }> = [
          {
            groupId: settlement.groupId.toString(),
            termId: settlement.termId.toString(),
            accountCode: AccountCode.MEMBER_MATURITY_SETTLEMENT_PAYABLE,
            debitPaise: totalOffset,
            creditPaise: 0,
          },
        ];

        // 1. Reduce Fund Principal
        if (settlement.fundPrincipalDeductionPaise > 0) {
          let rem = settlement.fundPrincipalDeductionPaise;
          const agreements = await this.agreementModel
            .find(
              {
                enrollmentId: settlement.enrollmentId,
                outstandingPrincipalPaise: { $gt: 0 },
              },
              null,
              { session },
            )
            .sort({ firstDistributedAt: 1, createdAt: 1 })
            .exec();

          for (const ag of agreements) {
            if (rem <= 0) {
              break;
            }
            const applyAmt = Math.min(rem, ag.outstandingPrincipalPaise);
            rem -= applyAmt;
            ag.totalPrincipalRepaidPaise += applyAmt;
            ag.outstandingPrincipalPaise -= applyAmt;
            ag.repaymentStatus =
              ag.outstandingPrincipalPaise === 0
                ? FundRepaymentStatus.FULLY_REPAID
                : FundRepaymentStatus.PARTIALLY_REPAID;
            if (ag.outstandingPrincipalPaise === 0) {
              ag.agreementStatus = FundAgreementStatus.PRINCIPAL_REPAID;
            }
            await ag.save({ session });

            allocations.push({
              liabilityType: 'FUND_PRINCIPAL',
              targetId: ag._id,
              targetCode: ag.agreementCode,
              offsetAmountPaise: applyAmt,
            });
          }

          if (rem > 0) {
            throw new ConflictException(
              'Live outstanding fund principal changed before offset posting. Re-review settlement.',
            );
          }

          ledgerEntries.push({
            groupId: settlement.groupId.toString(),
            termId: settlement.termId.toString(),
            accountCode: AccountCode.MEMBER_FUND_PRINCIPAL_RECEIVABLE,
            debitPaise: 0,
            creditPaise: settlement.fundPrincipalDeductionPaise,
          });
        }

        // 2. Reduce Fund Interest Dues
        if (settlement.fundInterestDeductionPaise > 0) {
          let rem = settlement.fundInterestDeductionPaise;
          const dues = await this.interestDueModel
            .find(
              {
                enrollmentId: settlement.enrollmentId,
                outstandingInterestPaise: { $gt: 0 },
              },
              null,
              { session },
            )
            .sort({ interestCycleNumber: 1 })
            .exec();

          for (const due of dues) {
            if (rem <= 0) {
              break;
            }
            const applyAmt = Math.min(rem, due.outstandingInterestPaise);
            rem -= applyAmt;
            due.settlementAdjustmentPaise += applyAmt;
            due.outstandingInterestPaise -= applyAmt;
            due.status =
              due.outstandingInterestPaise === 0
                ? SavingsObligationPaymentStatus.SETTLED_BY_ADJUSTMENT
                : SavingsObligationPaymentStatus.PARTIALLY_PAID;
            await due.save({ session });

            allocations.push({
              liabilityType: 'FUND_INTEREST',
              targetId: due._id,
              targetCode: due.interestDueCode,
              offsetAmountPaise: applyAmt,
            });
          }

          if (rem > 0) {
            throw new ConflictException(
              'Live outstanding fund interest changed before offset posting. Re-review settlement.',
            );
          }

          ledgerEntries.push({
            groupId: settlement.groupId.toString(),
            termId: settlement.termId.toString(),
            accountCode: AccountCode.FUND_INTEREST_RECEIVABLE,
            debitPaise: 0,
            creditPaise: settlement.fundInterestDeductionPaise,
          });
        }

        // 3. Reduce Penalties
        if (settlement.penaltyDeductionPaise > 0) {
          let rem = settlement.penaltyDeductionPaise;
          const penalties = await this.penaltyModel
            .find(
              {
                enrollmentId: settlement.enrollmentId,
                outstandingPenaltyAmountPaise: { $gt: 0 },
                status: { $ne: PenaltyStatus.WAIVED },
              },
              null,
              { session },
            )
            .sort({ assessmentDate: 1, createdAt: 1 })
            .exec();

          for (const pen of penalties) {
            if (rem <= 0) {
              break;
            }
            const applyAmt = Math.min(rem, pen.outstandingPenaltyAmountPaise);
            rem -= applyAmt;
            pen.settlementOffsetAmountPaise += applyAmt;
            pen.outstandingPenaltyAmountPaise -= applyAmt;
            pen.status =
              pen.outstandingPenaltyAmountPaise === 0
                ? PenaltyStatus.SETTLED_BY_ADJUSTMENT
                : PenaltyStatus.PARTIALLY_PAID;
            await pen.save({ session });

            allocations.push({
              liabilityType: 'PENALTY',
              targetId: pen._id,
              targetCode: pen.penaltyCode,
              offsetAmountPaise: applyAmt,
            });
          }

          if (rem > 0) {
            throw new ConflictException(
              'Live outstanding penalties changed before offset posting. Re-review settlement.',
            );
          }

          ledgerEntries.push({
            groupId: settlement.groupId.toString(),
            termId: settlement.termId.toString(),
            accountCode: AccountCode.PENALTY_RECEIVABLE,
            debitPaise: 0,
            creditPaise: settlement.penaltyDeductionPaise,
          });
        }

        const ledgerTx = await this.ledgerService.postTransaction(
          {
            transactionType: LedgerTransactionType.FUND_CHIT_SETTLEMENT_OFFSET,
            effectiveDate: this.clock.getTodayIstIsoDate(),
            referenceType: LedgerReferenceType.FUND_CHIT_SETTLEMENT,
            referenceId: settlement._id.toString(),
            idempotencyKey: `FC_SET_OFF_TXN:${settlement._id.toString()}:${idempotencyKey}`,
            termId: settlement.termId.toString(),
            actorUserId,
            entries: ledgerEntries,
          },
          session,
        );

        settlement.offsetsPosted = true;
        settlement.offsetAllocations = allocations;
        settlement.offsetLedgerTransactionId = new Types.ObjectId(ledgerTx.id);

        if (settlement.netMaturityPayablePaise === 0) {
          if (settlement.remainingRecoveryPaise > 0) {
            settlement.settlementStatus = FundChitSettlementStatus.RECOVERY_PENDING;
          } else {
            settlement.settlementStatus = FundChitSettlementStatus.SETTLED;
            settlement.settledAt = this.clock.getNow();
            await this.enrollmentModel
              .updateOne(
                { _id: settlement.enrollmentId },
                {
                  $set: {
                    status:
                      settlement.settlementType === SettlementType.EARLY_EXIT
                        ? FundChitEnrollmentStatus.EARLY_EXITED
                        : FundChitEnrollmentStatus.SETTLED,
                  },
                },
                { session },
              )
              .exec();
          }
        }

        const saved = await settlement.save({ session });

        await this.auditService.record(
          {
            action: AuditAction.FUND_CHIT_SETTLEMENT_OFFSET_POSTED,
            entityType: AuditEntityType.FUND_CHIT_SETTLEMENT,
            entityId: saved._id.toString(),
            actorUserId,
            actorRole: UserRole.ADMIN,
            groupId: saved.groupId.toString(),
            termId: saved.termId.toString(),
            enrollmentId: saved.enrollmentId.toString(),
            afterState: {
              totalOffsetPaise: totalOffset,
              allocationsCount: allocations.length,
              settlementStatus: saved.settlementStatus,
              ledgerTransactionId: ledgerTx.id,
            },
          },
          session,
        );

        await this.commonService.saveIdempotencyRecord(
          operationKey,
          requestHash,
          { settlementId: saved._id.toString() },
          session,
        );

        return this.toSafeSettlement(saved);
      });
    } catch (error: unknown) {
      if (isMongoDuplicateKeyError(error)) {
        const persisted = await this.commonService.getIdempotencyRecord(operationKey);
        if (persisted) {
          const existing = await this.settlementModel.findById(objId).exec();
          if (existing) {
            return this.toSafeSettlement(existing);
          }
        }
      }
      throw error;
    }
  }

  async previewPayment(
    settlementId: string,
    dto: SettlementPaymentPreviewDto,
  ): Promise<Record<string, unknown>> {
    assertSafePositivePaise(dto.paidAmountPaise, 'paidAmountPaise');
    const objId = assertValidObjectId(settlementId, 'settlement ID');
    const settlement = await this.settlementModel.findById(objId).exec();
    if (!settlement) {
      throw new NotFoundException('Fund Chit settlement not found.');
    }

    const balance = await this.ledgerService.getTermFundBalance(
      settlement.groupId.toString(),
      settlement.termId.toString(),
    );

    const exceedsPending = dto.paidAmountPaise > settlement.pendingSettlementPaise;
    const hasSufficientCash = balance.effectiveAvailableFundsPaise >= dto.paidAmountPaise;

    return {
      settlementId: settlement._id.toString(),
      pendingSettlementPaise: settlement.pendingSettlementPaise,
      requestedPaymentPaise: dto.paidAmountPaise,
      pendingAfterPaise: Math.max(0, settlement.pendingSettlementPaise - dto.paidAmountPaise),
      effectiveAvailableTermCashPaise: balance.effectiveAvailableFundsPaise,
      exceedsPending,
      hasSufficientCash,
      offsetsPosted: settlement.offsetsPosted,
      canPay: !exceedsPending && hasSufficientCash && settlement.offsetsPosted,
    };
  }

  async recordPayment(
    settlementId: string,
    dto: RecordSettlementPaymentDto,
    idempotencyKeyHeader: string | undefined,
    actorUserId: string,
  ): Promise<Record<string, unknown>> {
    this.commonService.assertFundChitOperationsEnabled();
    const idempotencyKey = this.commonService.requireIdempotencyKey(idempotencyKeyHeader);
    assertSafePositivePaise(dto.paidAmountPaise, 'paidAmountPaise');
    this.commonService.assertClearedPaymentMethod(dto.paymentMethod, dto.chequeCleared);
    this.commonService.assertNotFutureBusinessDate(dto.paymentDate, 'paymentDate');

    const objId = assertValidObjectId(settlementId, 'settlement ID');
    const operationKey = `FC_SET_PAY:${objId.toString()}:${idempotencyKey}`;
    const requestHash = this.commonService.computeHash({
      settlementId: objId.toString(),
      paidAmountPaise: dto.paidAmountPaise,
      paymentDate: dto.paymentDate,
      paymentMethod: dto.paymentMethod,
      referenceNumber: dto.referenceNumber ?? null,
    });

    try {
      return await runInTransaction(this.connection, async (session) => {
        const existingIdem = await this.commonService.getIdempotencyRecord(operationKey, session);
        if (existingIdem) {
          if (existingIdem.requestHash !== requestHash) {
            throw new ConflictException(
              'Idempotency-Key was already used with a different settlement payment payload.',
            );
          }
          return existingIdem.responseSnapshot;
        }

        const settlement = await this.settlementModel
          .findOneAndUpdate(
            { _id: objId },
            { $inc: { settlementLockVersion: 1 } },
            { new: true, session },
          )
          .exec();
        if (!settlement) {
          throw new NotFoundException('Fund Chit settlement not found.');
        }

        await this.commonService.acquireGroupAndTermLocksInSession(
          settlement.groupId.toString(),
          settlement.termId.toString(),
          session,
        );

        if (
          settlement.settlementStatus !== FundChitSettlementStatus.APPROVED &&
          settlement.settlementStatus !== FundChitSettlementStatus.AWAITING_FUNDS &&
          settlement.settlementStatus !== FundChitSettlementStatus.PARTIALLY_SETTLED
        ) {
          throw new BadRequestException(
            `Cannot record settlement payment in ${settlement.settlementStatus} status.`,
          );
        }

        const totalOffsets =
          settlement.fundPrincipalDeductionPaise +
          settlement.fundInterestDeductionPaise +
          settlement.penaltyDeductionPaise;
        if (totalOffsets > 0 && !settlement.offsetsPosted) {
          throw new ConflictException(
            'Apply non-cash liability offsets (/apply-offsets) before disbursing settlement cash.',
          );
        }

        if (dto.paidAmountPaise > settlement.pendingSettlementPaise) {
          throw new ConflictException(
            `Settlement payment (${dto.paidAmountPaise} paise) exceeds pending settlement (${settlement.pendingSettlementPaise} paise).`,
          );
        }

        await this.commonService.assertSufficientTermAvailableCash(
          settlement.groupId.toString(),
          settlement.termId.toString(),
          dto.paidAmountPaise,
          'maturity/early-exit settlement payment',
          session,
        );

        const [group, member] = await Promise.all([
          this.fcGroupModel.findById(settlement.groupId, null, { session }).exec(),
          this.memberModel.findById(settlement.memberId, null, { session }).exec(),
        ]);
        if (!group || !member) {
          throw new NotFoundException('Group or member not found.');
        }

        const payObjId = new Types.ObjectId();
        const paymentCode = await generateNextFormattedCode(
          this.counterModel,
          'FUND_CHIT_SETTLEMENT_PAYMENT',
          'FSP',
          session,
        );

        const pendingBefore = settlement.pendingSettlementPaise;
        const pendingAfter = pendingBefore - dto.paidAmountPaise;

        const ledgerTx = await this.ledgerService.postTransaction(
          {
            transactionType: LedgerTransactionType.FUND_CHIT_SETTLEMENT_PAYMENT,
            effectiveDate: dto.paymentDate,
            referenceType: LedgerReferenceType.FUND_CHIT_SETTLEMENT_PAYMENT,
            referenceId: payObjId.toString(),
            idempotencyKey: `FC_SET_PAY_TXN:${payObjId.toString()}:${idempotencyKey}`,
            termId: settlement.termId.toString(),
            actorUserId,
            entries: [
              {
                groupId: group._id.toString(),
                termId: settlement.termId.toString(),
                accountCode: AccountCode.MEMBER_MATURITY_SETTLEMENT_PAYABLE,
                debitPaise: dto.paidAmountPaise,
                creditPaise: 0,
              },
              {
                groupId: group._id.toString(),
                termId: settlement.termId.toString(),
                accountCode: AccountCode.CASH_BANK,
                debitPaise: 0,
                creditPaise: dto.paidAmountPaise,
              },
            ],
          },
          session,
        );

        const receipt = await this.receiptsService.issueFundChitVoucherInSession(
          {
            receiptType: ReceiptType.FUND_CHIT_SETTLEMENT_VOUCHER,
            fundChitTransactionId: payObjId.toString(),
            transactionCode: paymentCode,
            groupId: group._id.toString(),
            termId: settlement.termId.toString(),
            groupCode: group.groupCode,
            groupName: group.groupName,
            memberId: member._id.toString(),
            memberCode: member.memberCode,
            memberName: member.name,
            memberPhoneNumber: member.phoneNumber,
            amountPaise: dto.paidAmountPaise,
            transactionDate: dto.paymentDate,
            paymentMethod: dto.paymentMethod,
            referenceNumber: dto.referenceNumber ? dto.referenceNumber.trim() : null,
            ledgerTransactionId: ledgerTx.id,
            voucherSnapshot: {
              settlementCode: settlement.settlementCode,
              settlementType: settlement.settlementType,
              pendingBeforePaise: pendingBefore,
              pendingAfterPaise: pendingAfter,
              approvedBenefitPaise: settlement.approvedBenefitPaise,
              additionalSettlementInterestPaise: settlement.additionalSettlementInterestPaise,
            },
            actorUserId,
          },
          session,
        );

        const now = this.clock.getNow();
        const [createdPay] = await this.settlementPaymentModel.create(
          [
            {
              _id: payObjId,
              paymentCode,
              settlementId: settlement._id,
              groupId: group._id,
              termId: settlement.termId,
              enrollmentId: settlement.enrollmentId,
              memberId: member._id,
              paidAmountPaise: dto.paidAmountPaise,
              paymentDate: dto.paymentDate,
              paymentMethod: dto.paymentMethod,
              referenceNumber: dto.referenceNumber ? dto.referenceNumber.trim() : null,
              notes: dto.notes ? dto.notes.trim() : null,
              pendingBeforePaise: pendingBefore,
              pendingAfterPaise: pendingAfter,
              idempotencyKey,
              ledgerTransactionId: new Types.ObjectId(ledgerTx.id),
              receiptId: new Types.ObjectId(receipt.id),
              recordedBy: new Types.ObjectId(actorUserId),
              recordedAt: now,
            },
          ],
          { session },
        );

        settlement.totalSettlementPaidPaise += dto.paidAmountPaise;
        settlement.pendingSettlementPaise = calculateSettlementOutstanding({
          netMaturityPayablePaise: settlement.netMaturityPayablePaise,
          additionalSettlementInterestPaise: settlement.additionalSettlementInterestPaise,
          totalSettlementPaidPaise: settlement.totalSettlementPaidPaise,
        });
        settlement.settlementStartedAt = settlement.settlementStartedAt ?? now;

        if (settlement.pendingSettlementPaise === 0) {
          if (settlement.remainingRecoveryPaise > 0) {
            settlement.settlementStatus = FundChitSettlementStatus.RECOVERY_PENDING;
          } else {
            settlement.settlementStatus = FundChitSettlementStatus.SETTLED;
            settlement.settledAt = now;
            await this.enrollmentModel
              .updateOne(
                { _id: settlement.enrollmentId },
                {
                  $set: {
                    status:
                      settlement.settlementType === SettlementType.EARLY_EXIT
                        ? FundChitEnrollmentStatus.EARLY_EXITED
                        : FundChitEnrollmentStatus.SETTLED,
                  },
                },
                { session },
              )
              .exec();
          }
        } else {
          settlement.settlementStatus = FundChitSettlementStatus.PARTIALLY_SETTLED;
        }
        await settlement.save({ session });

        await this.auditService.record(
          {
            action: AuditAction.FUND_CHIT_SETTLEMENT_PAYMENT_RECORDED,
            entityType: AuditEntityType.FUND_CHIT_SETTLEMENT_PAYMENT,
            entityId: createdPay!._id.toString(),
            actorUserId,
            actorRole: UserRole.ADMIN,
            groupId: group._id.toString(),
            termId: settlement.termId.toString(),
            enrollmentId: settlement.enrollmentId.toString(),
            afterState: {
              paymentCode,
              paidAmountPaise: dto.paidAmountPaise,
              pendingAfterPaise: settlement.pendingSettlementPaise,
              settlementStatus: settlement.settlementStatus,
              ledgerTransactionId: ledgerTx.id,
              receiptId: receipt.id,
            },
          },
          session,
        );

        const response = {
          id: createdPay!._id.toString(),
          paymentCode,
          settlementId: settlement._id.toString(),
          paidAmountPaise: dto.paidAmountPaise,
          pendingAfterPaise: settlement.pendingSettlementPaise,
          settlementStatus: settlement.settlementStatus,
          ledgerTransactionId: ledgerTx.id,
          receiptId: receipt.id,
        };

        await this.commonService.saveIdempotencyRecord(
          operationKey,
          requestHash,
          response,
          session,
        );

        return response;
      });
    } catch (error: unknown) {
      if (isMongoDuplicateKeyError(error)) {
        const persisted = await this.commonService.getIdempotencyRecord(operationKey);
        if (persisted) {
          if (persisted.requestHash !== requestHash) {
            throw new ConflictException(
              'Idempotency-Key conflict with different settlement payment payload.',
            );
          }
          return persisted.responseSnapshot;
        }
        throw new ConflictException('Duplicate settlement payment blocked.');
      }
      throw error;
    }
  }

  async approveAdditionalInterest(
    settlementId: string,
    dto: ApproveAdditionalSettlementInterestDto,
    idempotencyKeyHeader: string | undefined,
    actorUserId: string,
  ): Promise<Record<string, unknown>> {
    this.commonService.assertFundChitOperationsEnabled();
    const idempotencyKey = this.commonService.requireIdempotencyKey(idempotencyKeyHeader);
    assertSafePositivePaise(dto.additionalInterestPaise, 'additionalInterestPaise');
    const objId = assertValidObjectId(settlementId, 'settlement ID');

    const operationKey = `FC_SET_ADD_INT:${objId.toString()}:${idempotencyKey}`;
    const requestHash = this.commonService.computeHash({
      settlementId: objId.toString(),
      additionalInterestPaise: dto.additionalInterestPaise,
      reason: dto.reason.trim(),
    });

    try {
      return await runInTransaction(this.connection, async (session) => {
        const existingIdem = await this.commonService.getIdempotencyRecord(operationKey, session);
        if (existingIdem) {
          if (existingIdem.requestHash !== requestHash) {
            throw new ConflictException(
              'Idempotency-Key conflict on additional settlement interest.',
            );
          }
          const existing = await this.settlementModel.findById(objId, null, { session }).exec();
          if (existing) {
            return this.toSafeSettlement(existing);
          }
        }

        const settlement = await this.settlementModel
          .findOneAndUpdate(
            { _id: objId },
            { $inc: { settlementLockVersion: 1 } },
            { new: true, session },
          )
          .exec();
        if (!settlement) {
          throw new NotFoundException('Fund Chit settlement not found.');
        }

        if (settlement.pendingSettlementPaise <= 0) {
          throw new ConflictException(
            'Additional settlement interest can only be approved when pending settlement balance > 0.',
          );
        }

        const ledgerTx = await this.ledgerService.postTransaction(
          {
            transactionType: LedgerTransactionType.FUND_CHIT_ADDITIONAL_SETTLEMENT_INTEREST,
            effectiveDate: this.clock.getTodayIstIsoDate(),
            referenceType: LedgerReferenceType.FUND_CHIT_SETTLEMENT,
            referenceId: settlement._id.toString(),
            idempotencyKey: `FC_SET_ADD_INT_TXN:${settlement._id.toString()}:${idempotencyKey}`,
            termId: settlement.termId.toString(),
            actorUserId,
            entries: [
              {
                groupId: settlement.groupId.toString(),
                termId: settlement.termId.toString(),
                accountCode: AccountCode.MEMBER_BENEFIT_EXPENSE,
                debitPaise: dto.additionalInterestPaise,
                creditPaise: 0,
              },
              {
                groupId: settlement.groupId.toString(),
                termId: settlement.termId.toString(),
                accountCode: AccountCode.MEMBER_MATURITY_SETTLEMENT_PAYABLE,
                debitPaise: 0,
                creditPaise: dto.additionalInterestPaise,
              },
            ],
          },
          session,
        );

        settlement.additionalSettlementInterestPaise += dto.additionalInterestPaise;
        settlement.additionalSettlementInterestHistory.push({
          amountPaise: dto.additionalInterestPaise,
          reason: dto.reason.trim(),
          approvedBy: new Types.ObjectId(actorUserId),
          approvedAt: this.clock.getNow(),
          ledgerTransactionId: new Types.ObjectId(ledgerTx.id),
        });
        settlement.pendingSettlementPaise = calculateSettlementOutstanding({
          netMaturityPayablePaise: settlement.netMaturityPayablePaise,
          additionalSettlementInterestPaise: settlement.additionalSettlementInterestPaise,
          totalSettlementPaidPaise: settlement.totalSettlementPaidPaise,
        });

        const saved = await settlement.save({ session });

        await this.auditService.record(
          {
            action: AuditAction.FUND_CHIT_ADDITIONAL_SETTLEMENT_INTEREST_APPROVED,
            entityType: AuditEntityType.FUND_CHIT_SETTLEMENT,
            entityId: saved._id.toString(),
            actorUserId,
            actorRole: UserRole.ADMIN,
            groupId: saved.groupId.toString(),
            termId: saved.termId.toString(),
            enrollmentId: saved.enrollmentId.toString(),
            reason: dto.reason.trim(),
            afterState: {
              additionalInterestPaise: dto.additionalInterestPaise,
              totalAdditionalSettlementInterestPaise: saved.additionalSettlementInterestPaise,
              approvedBenefitPaisePreserved: saved.approvedBenefitPaise,
              pendingSettlementPaise: saved.pendingSettlementPaise,
              ledgerTransactionId: ledgerTx.id,
            },
          },
          session,
        );

        await this.commonService.saveIdempotencyRecord(
          operationKey,
          requestHash,
          { settlementId: saved._id.toString() },
          session,
        );

        return this.toSafeSettlement(saved);
      });
    } catch (error: unknown) {
      if (isMongoDuplicateKeyError(error)) {
        const persisted = await this.commonService.getIdempotencyRecord(operationKey);
        if (persisted) {
          const existing = await this.settlementModel.findById(objId).exec();
          if (existing) {
            return this.toSafeSettlement(existing);
          }
        }
      }
      throw error;
    }
  }

  async getStatement(
    settlementId: string,
    actor: AuthenticatedUser,
  ): Promise<Record<string, unknown>> {
    const objId = assertValidObjectId(settlementId, 'settlement ID');
    const settlement = await this.settlementModel.findById(objId).exec();
    if (!settlement) {
      throw new NotFoundException('Fund Chit settlement not found.');
    }
    await this.commonService.assertMemberOwnership(
      actor,
      settlement.memberId,
      'settlement statement',
    );

    const payments = await this.settlementPaymentModel
      .find({ settlementId: settlement._id })
      .sort({ paymentDate: 1, createdAt: 1 })
      .exec();

    return {
      settlement: this.toSafeSettlement(settlement),
      payments: payments.map((p) => ({
        id: p._id.toString(),
        paymentCode: p.paymentCode,
        paidAmountPaise: p.paidAmountPaise,
        paymentDate: p.paymentDate,
        paymentMethod: p.paymentMethod,
        pendingBeforePaise: p.pendingBeforePaise,
        pendingAfterPaise: p.pendingAfterPaise,
        ledgerTransactionId: p.ledgerTransactionId.toString(),
        receiptId: p.receiptId.toString(),
        recordedAt: p.recordedAt,
      })),
    };
  }

  private async computeLiveMaturityState(
    enrollObjId: Types.ObjectId,
    method: PendingSavingsSettlementMethod,
    session?: ClientSession,
  ): Promise<{
    enrollmentId: string;
    enrollmentCode: string;
    maturityCalculationId: string | null;
    benefitApprovalId: string | null;
    maximumCalculatedInterestPaise: number;
    pendingEligibilityReviews: number;
    pendingSavingsSettlementMethod: PendingSavingsSettlementMethod;
    outstandingFundPrincipalPaise: number;
    outstandingFundInterestPaise: number;
    outstandingPenaltiesPaise: number;
    preview: MaturityPreviewResult;
  }> {
    const enrollment = await this.enrollmentModel
      .findById(enrollObjId, null, session ? { session } : undefined)
      .exec();
    if (!enrollment) {
      throw new NotFoundException('Fund Chit enrollment not found.');
    }

    const [obligations, latestCalc, approval, agreements, interestDues, penalties] =
      await Promise.all([
        this.obligationModel
          .find({ enrollmentId: enrollment._id }, null, session ? { session } : undefined)
          .exec(),
        this.calcModel
          .findOne({ enrollmentId: enrollment._id }, null, session ? { session } : undefined)
          .sort({ createdAt: -1 })
          .exec(),
        this.approvalModel
          .findOne({ enrollmentId: enrollment._id }, null, session ? { session } : undefined)
          .exec(),
        this.agreementModel
          .find(
            {
              enrollmentId: enrollment._id,
              outstandingPrincipalPaise: { $gt: 0 },
            },
            null,
            session ? { session } : undefined,
          )
          .exec(),
        this.interestDueModel
          .find(
            {
              enrollmentId: enrollment._id,
              outstandingInterestPaise: { $gt: 0 },
            },
            null,
            session ? { session } : undefined,
          )
          .exec(),
        this.penaltyModel
          .find(
            {
              enrollmentId: enrollment._id,
              outstandingPenaltyAmountPaise: { $gt: 0 },
              status: { $ne: PenaltyStatus.WAIVED },
            },
            null,
            session ? { session } : undefined,
          )
          .exec(),
      ]);

    const paidSavingsPaise = obligations.reduce((s, o) => s + o.paidAmountPaise, 0);
    const approvedBenefitPaise = approval ? approval.approvedBenefitPaise : 0;
    const outstandingFundPrincipalPaise = agreements.reduce(
      (s, a) => s + a.outstandingPrincipalPaise,
      0,
    );
    const outstandingFundInterestPaise = interestDues.reduce(
      (s, d) => s + d.outstandingInterestPaise,
      0,
    );
    const outstandingPenaltiesPaise = penalties.reduce(
      (s, p) => s + p.outstandingPenaltyAmountPaise,
      0,
    );

    const preview = calculateMaturityPreview({
      scheduledSavingsPaise: enrollment.totalScheduledSavingsPaise,
      paidSavingsPaise,
      approvedBenefitPaise,
      pendingSavingsSettlementMethod: method,
      outstandingFundPrincipalPaise,
      outstandingFundInterestPaise,
      outstandingPenaltiesPaise,
    });

    return {
      enrollmentId: enrollment._id.toString(),
      enrollmentCode: enrollment.enrollmentCode,
      maturityCalculationId: latestCalc ? latestCalc._id.toString() : null,
      benefitApprovalId: approval ? approval._id.toString() : null,
      maximumCalculatedInterestPaise: latestCalc ? latestCalc.maximumCalculatedInterestPaise : 0,
      pendingEligibilityReviews: latestCalc ? latestCalc.pendingEligibilityReviews : 0,
      pendingSavingsSettlementMethod: method,
      outstandingFundPrincipalPaise,
      outstandingFundInterestPaise,
      outstandingPenaltiesPaise,
      preview,
    };
  }

  toSafeSettlement(doc: FundChitSettlementDocument): Record<string, unknown> {
    return {
      id: doc._id.toString(),
      settlementCode: doc.settlementCode,
      settlementType: doc.settlementType,
      groupId: doc.groupId.toString(),
      termId: doc.termId.toString(),
      enrollmentId: doc.enrollmentId.toString(),
      memberId: doc.memberId.toString(),
      maturityCalculationId: doc.maturityCalculationId
        ? doc.maturityCalculationId.toString()
        : null,
      benefitApprovalId: doc.benefitApprovalId ? doc.benefitApprovalId.toString() : null,
      earlyExitRequestId: doc.earlyExitRequestId ? doc.earlyExitRequestId.toString() : null,
      scheduledSavingsPaise: doc.scheduledSavingsPaise,
      paidSavingsPaise: doc.paidSavingsPaise,
      outstandingSavingsPaise: doc.outstandingSavingsPaise,
      pendingSavingsSettlementMethod: doc.pendingSavingsSettlementMethod ?? null,
      approvedBenefitPaise: doc.approvedBenefitPaise,
      grossScheduledMaturityPaise: doc.grossScheduledMaturityPaise,
      savingsDeductionPaise: doc.savingsDeductionPaise,
      fundPrincipalDeductionPaise: doc.fundPrincipalDeductionPaise,
      fundInterestDeductionPaise: doc.fundInterestDeductionPaise,
      penaltyDeductionPaise: doc.penaltyDeductionPaise,
      earlyExitPenaltyType: doc.earlyExitPenaltyType ?? null,
      earlyExitPenaltyPaise: doc.earlyExitPenaltyPaise,
      additionalSettlementInterestPaise: doc.additionalSettlementInterestPaise,
      additionalSettlementInterestHistory: doc.additionalSettlementInterestHistory ?? [],
      netMaturityPayablePaise: doc.netMaturityPayablePaise,
      totalSettlementPaidPaise: doc.totalSettlementPaidPaise,
      pendingSettlementPaise: doc.pendingSettlementPaise,
      remainingRecoveryPaise: doc.remainingRecoveryPaise,
      offsetsPosted: doc.offsetsPosted,
      offsetAllocations: (doc.offsetAllocations ?? []).map((a) => ({
        liabilityType: a.liabilityType,
        targetId: a.targetId.toString(),
        targetCode: a.targetCode,
        offsetAmountPaise: a.offsetAmountPaise,
      })),
      reviewStatus: doc.reviewStatus,
      reviewNotes: doc.reviewNotes ?? null,
      settlementStatus: doc.settlementStatus,
      sourceDataVersion: doc.sourceDataVersion,
      approvedAt: doc.approvedAt ?? null,
      settlementStartedAt: doc.settlementStartedAt ?? null,
      settledAt: doc.settledAt ?? null,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
    };
  }
}
