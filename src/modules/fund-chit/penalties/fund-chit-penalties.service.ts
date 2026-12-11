import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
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
  FundChitCycle,
  FundChitCycleDocument,
} from '@/modules/fund-chit/calendar/schemas/fund-chit-cycle.schema';
import {
  FundChitEnrollmentStatus,
  FundChitTermStatus,
  LateReviewStatus,
  PenaltyAdjustmentType,
  PenaltySourceType,
  PenaltyStatus,
  SavingsObligationPaymentStatus,
} from '@/modules/fund-chit/common/enums/fund-chit.enum';
import { FundChitCommonService } from '@/modules/fund-chit/common/services/fund-chit-common.service';
import { calculateRecurringPenalty } from '@/modules/fund-chit/common/utils/penalty-calculator.util';
import {
  FundChitEnrollment,
  FundChitEnrollmentDocument,
} from '@/modules/fund-chit/enrollments/schemas/fund-chit-enrollment.schema';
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
  EnrollmentPenaltyReviewDecision,
  EvaluatePenaltiesDto,
  FundChitPenaltyQueryDto,
  RecordPenaltyPaymentDto,
  ReducePenaltyDto,
  ReviewEnrollmentPenaltyTreatmentDto,
  UpdatePenaltyConfigurationDto,
  WaivePenaltyDto,
} from '@/modules/fund-chit/penalties/dto/fund-chit-penalty.dto';
import {
  FundChitPenaltyAdjustment,
  FundChitPenaltyAdjustmentDocument,
} from '@/modules/fund-chit/penalties/schemas/fund-chit-penalty-adjustment.schema';
import {
  FundChitPenaltyConfiguration,
  FundChitPenaltyConfigurationDocument,
} from '@/modules/fund-chit/penalties/schemas/fund-chit-penalty-configuration.schema';
import {
  FundChitPenaltyPayment,
  FundChitPenaltyPaymentDocument,
} from '@/modules/fund-chit/penalties/schemas/fund-chit-penalty-payment.schema';
import {
  FundChitPenalty,
  FundChitPenaltyDocument,
} from '@/modules/fund-chit/penalties/schemas/fund-chit-penalty.schema';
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

export interface SafeFundChitPenalty {
  id: string;
  penaltyCode: string;
  groupId: string;
  termId: string;
  enrollmentId: string;
  memberId: string;
  sourceType: PenaltySourceType;
  sourceObligationId: string;
  assessmentCycleNumber: number;
  assessmentDate: string;
  outstandingSourceAmountPaise: number;
  configuredPenaltyAmountPaise: number;
  assessedPenaltyAmountPaise: number;
  paidPenaltyAmountPaise: number;
  waivedPenaltyAmountPaise: number;
  settlementOffsetAmountPaise: number;
  outstandingPenaltyAmountPaise: number;
  configurationVersion: number;
  status: PenaltyStatus;
  ledgerTransactionId: string;
  createdAt: Date;
  updatedAt: Date;
}

interface PenaltyCandidate {
  enrollmentId: Types.ObjectId;
  memberId: Types.ObjectId;
  sourceType: PenaltySourceType;
  sourceObligationId: Types.ObjectId;
  assessmentCycleNumber: number;
  assessmentDate: string;
  outstandingSourceAmountPaise: number;
  configuredPenaltyAmountPaise: number;
  configurationVersion: number;
}

@Injectable()
export class FundChitPenaltiesService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(FundChitPenalty.name)
    private readonly penaltyModel: Model<FundChitPenaltyDocument>,
    @InjectModel(FundChitPenaltyAdjustment.name)
    private readonly adjustmentModel: Model<FundChitPenaltyAdjustmentDocument>,
    @InjectModel(FundChitPenaltyConfiguration.name)
    private readonly configModel: Model<FundChitPenaltyConfigurationDocument>,
    @InjectModel(FundChitPenaltyPayment.name)
    private readonly penaltyPaymentModel: Model<FundChitPenaltyPaymentDocument>,
    @InjectModel(FundChitTerm.name) private readonly termModel: Model<FundChitTermDocument>,
    @InjectModel(FundChitGroup.name) private readonly fcGroupModel: Model<FundChitGroupDocument>,
    @InjectModel(FundChitCycle.name) private readonly cycleModel: Model<FundChitCycleDocument>,
    @InjectModel(FundChitEnrollment.name)
    private readonly enrollmentModel: Model<FundChitEnrollmentDocument>,
    @InjectModel(FundChitObligation.name)
    private readonly obligationModel: Model<FundChitObligationDocument>,
    @InjectModel(FundInterestDue.name)
    private readonly interestDueModel: Model<FundInterestDueDocument>,
    @InjectModel(Member.name) private readonly memberModel: Model<MemberDocument>,
    @InjectModel(Counter.name) private readonly counterModel: Model<CounterDocument>,
    private readonly commonService: FundChitCommonService,
    private readonly ledgerService: LedgerService,
    private readonly receiptsService: ReceiptsService,
    private readonly auditService: AuditService,
    private readonly clock: BusinessClockService,
  ) {}

  async previewAssessments(dto: EvaluatePenaltiesDto): Promise<{
    termId: string;
    asOfDate: string;
    pendingAssessmentCount: number;
    totalProposedPenaltyPaise: number;
    requiresReviewCount: number;
    candidates: Array<{
      enrollmentId: string;
      sourceType: PenaltySourceType;
      sourceObligationId: string;
      assessmentCycleNumber: number;
      assessmentDate: string;
      outstandingSourceAmountPaise: number;
      penaltyAmountPaise: number;
      configurationVersion: number;
    }>;
  }> {
    const asOfDate = dto.asOfDate ?? this.clock.getTodayIstIsoDate();
    this.commonService.assertNotFutureBusinessDate(asOfDate, 'asOfDate');
    const termObjId = assertValidObjectId(dto.termId, 'term ID');
    const term = await this.termModel.findById(termObjId).exec();
    if (!term) {
      throw new NotFoundException('Fund Chit term not found.');
    }

    const { candidates, requiresReviewCount } = await this.collectPenaltyCandidates(
      term,
      asOfDate,
      dto.enrollmentId,
      false,
    );

    return {
      termId: term._id.toString(),
      asOfDate,
      pendingAssessmentCount: candidates.length,
      totalProposedPenaltyPaise: candidates.reduce((s, c) => s + c.configuredPenaltyAmountPaise, 0),
      requiresReviewCount,
      candidates: candidates.map((c) => ({
        enrollmentId: c.enrollmentId.toString(),
        sourceType: c.sourceType,
        sourceObligationId: c.sourceObligationId.toString(),
        assessmentCycleNumber: c.assessmentCycleNumber,
        assessmentDate: c.assessmentDate,
        outstandingSourceAmountPaise: c.outstandingSourceAmountPaise,
        penaltyAmountPaise: c.configuredPenaltyAmountPaise,
        configurationVersion: c.configurationVersion,
      })),
    };
  }

  async generateAssessments(
    dto: EvaluatePenaltiesDto,
    actorUserId: string,
  ): Promise<{
    termId: string;
    asOfDate: string;
    assessedCount: number;
    totalAssessedPaise: number;
    requiresReviewCount: number;
    penalties: SafeFundChitPenalty[];
  }> {
    this.commonService.assertFundChitOperationsEnabled();
    const asOfDate = dto.asOfDate ?? this.clock.getTodayIstIsoDate();
    this.commonService.assertNotFutureBusinessDate(asOfDate, 'asOfDate');
    const termObjId = assertValidObjectId(dto.termId, 'term ID');

    return runInTransaction(this.connection, async (session) => {
      const term = await this.termModel.findById(termObjId, null, { session }).exec();
      if (!term) {
        throw new NotFoundException('Fund Chit term not found.');
      }

      await this.commonService.acquireGroupAndTermLocksInSession(
        term.groupId.toString(),
        term._id.toString(),
        session,
      );

      const { candidates, requiresReviewCount } = await this.collectPenaltyCandidates(
        term,
        asOfDate,
        dto.enrollmentId,
        false,
        session,
      );

      const createdPenalties: FundChitPenaltyDocument[] = [];

      for (const candidate of candidates) {
        const penaltyObjId = new Types.ObjectId();
        const penaltyCode = await generateNextFormattedCode(
          this.counterModel,
          'FUND_CHIT_PENALTY',
          'FPN',
          session,
        );

        const ledgerTx = await this.ledgerService.postTransaction(
          {
            transactionType: LedgerTransactionType.FUND_CHIT_PENALTY_ACCRUAL,
            effectiveDate: candidate.assessmentDate,
            referenceType: LedgerReferenceType.FUND_CHIT_PENALTY,
            referenceId: penaltyObjId.toString(),
            idempotencyKey: `FC_PEN_ACC:${candidate.sourceType}:${candidate.sourceObligationId.toString()}:${candidate.assessmentCycleNumber}`,
            termId: term._id.toString(),
            actorUserId,
            entries: [
              {
                groupId: term.groupId.toString(),
                termId: term._id.toString(),
                accountCode: AccountCode.PENALTY_RECEIVABLE,
                debitPaise: candidate.configuredPenaltyAmountPaise,
                creditPaise: 0,
              },
              {
                groupId: term.groupId.toString(),
                termId: term._id.toString(),
                accountCode: AccountCode.PENALTY_INCOME,
                debitPaise: 0,
                creditPaise: candidate.configuredPenaltyAmountPaise,
              },
            ],
          },
          session,
        );

        const [created] = await this.penaltyModel.create(
          [
            {
              _id: penaltyObjId,
              penaltyCode,
              groupId: term.groupId,
              termId: term._id,
              enrollmentId: candidate.enrollmentId,
              memberId: candidate.memberId,
              sourceType: candidate.sourceType,
              sourceObligationId: candidate.sourceObligationId,
              assessmentCycleNumber: candidate.assessmentCycleNumber,
              assessmentDate: candidate.assessmentDate,
              outstandingSourceAmountPaise: candidate.outstandingSourceAmountPaise,
              configuredPenaltyAmountPaise: candidate.configuredPenaltyAmountPaise,
              assessedPenaltyAmountPaise: candidate.configuredPenaltyAmountPaise,
              paidPenaltyAmountPaise: 0,
              waivedPenaltyAmountPaise: 0,
              settlementOffsetAmountPaise: 0,
              outstandingPenaltyAmountPaise: candidate.configuredPenaltyAmountPaise,
              configurationVersion: candidate.configurationVersion,
              status: PenaltyStatus.UNPAID,
              ledgerTransactionId: new Types.ObjectId(ledgerTx.id),
            },
          ],
          { session },
        );

        if (!created) {
          throw new Error('Failed to create Fund Chit penalty record.');
        }

        await this.auditService.record(
          {
            action: AuditAction.FUND_CHIT_PENALTY_ASSESSED,
            entityType: AuditEntityType.FUND_CHIT_PENALTY,
            entityId: created._id.toString(),
            actorUserId,
            actorRole: UserRole.ADMIN,
            groupId: term.groupId.toString(),
            termId: term._id.toString(),
            enrollmentId: candidate.enrollmentId.toString(),
            afterState: {
              penaltyCode,
              sourceType: candidate.sourceType,
              sourceObligationId: candidate.sourceObligationId.toString(),
              assessmentCycleNumber: candidate.assessmentCycleNumber,
              assessedPenaltyAmountPaise: candidate.configuredPenaltyAmountPaise,
            },
          },
          session,
        );

        createdPenalties.push(created);
      }

      return {
        termId: term._id.toString(),
        asOfDate,
        assessedCount: createdPenalties.length,
        totalAssessedPaise: createdPenalties.reduce((s, p) => s + p.assessedPenaltyAmountPaise, 0),
        requiresReviewCount,
        penalties: createdPenalties.map((p) => this.toSafePenalty(p)),
      };
    });
  }

  async findAll(
    query: FundChitPenaltyQueryDto,
    actor: AuthenticatedUser,
  ): Promise<PaginatedResult<SafeFundChitPenalty>> {
    const { page, limit, skip } = normalizePagination(query.page, query.limit);
    const filter: FilterQuery<FundChitPenaltyDocument> = {};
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
    if (query.sourceType) {
      filter.sourceType = query.sourceType;
    }
    if (query.status) {
      filter.status = query.status;
    }

    if (actor.role === UserRole.MEMBER) {
      const member = await this.commonService.resolveMemberForActorOrThrow(actor.userId);
      filter.memberId = member._id;
    }

    const [docs, total] = await Promise.all([
      this.penaltyModel
        .find(filter)
        .sort({ assessmentDate: -1, createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .exec(),
      this.penaltyModel.countDocuments(filter).exec(),
    ]);

    return {
      items: docs.map((p) => this.toSafePenalty(p)),
      meta: buildPaginationMeta(page, limit, total),
      message: 'Fund Chit penalties retrieved successfully',
    };
  }

  async findMine(
    userId: string,
    query: FundChitPenaltyQueryDto,
  ): Promise<PaginatedResult<SafeFundChitPenalty>> {
    const member = await this.commonService.resolveMemberForActorOrThrow(userId);
    return this.findAll({ ...query, memberId: member._id.toString() }, {
      userId,
      role: UserRole.ADMIN,
    } as AuthenticatedUser);
  }

  async findById(penaltyId: string, actor: AuthenticatedUser): Promise<SafeFundChitPenalty> {
    const objId = assertValidObjectId(penaltyId, 'penalty ID');
    const doc = await this.penaltyModel.findById(objId).exec();
    if (!doc) {
      throw new NotFoundException('Fund Chit penalty not found.');
    }
    await this.commonService.assertMemberOwnership(actor, doc.memberId, 'penalties');
    return this.toSafePenalty(doc);
  }

  async reducePenalty(
    penaltyId: string,
    dto: ReducePenaltyDto,
    idempotencyKeyHeader: string | undefined,
    actorUserId: string,
  ): Promise<SafeFundChitPenalty> {
    this.commonService.assertFundChitOperationsEnabled();
    const idempotencyKey = this.commonService.requireIdempotencyKey(idempotencyKeyHeader);
    assertSafePositivePaise(dto.reductionAmountPaise, 'reductionAmountPaise');
    return this.adjustPenalty(
      penaltyId,
      dto.reductionAmountPaise,
      PenaltyAdjustmentType.REDUCTION,
      dto.reason,
      idempotencyKey,
      actorUserId,
    );
  }

  async waivePenalty(
    penaltyId: string,
    dto: WaivePenaltyDto,
    idempotencyKeyHeader: string | undefined,
    actorUserId: string,
  ): Promise<SafeFundChitPenalty> {
    this.commonService.assertFundChitOperationsEnabled();
    const idempotencyKey = this.commonService.requireIdempotencyKey(idempotencyKeyHeader);
    return this.adjustPenalty(
      penaltyId,
      null,
      PenaltyAdjustmentType.WAIVER,
      dto.reason,
      idempotencyKey,
      actorUserId,
    );
  }

  async recordPenaltyPayment(
    dto: RecordPenaltyPaymentDto,
    idempotencyKeyHeader: string | undefined,
    actorUserId: string,
  ): Promise<Record<string, unknown>> {
    this.commonService.assertFundChitOperationsEnabled();
    const idempotencyKey = this.commonService.requireIdempotencyKey(idempotencyKeyHeader);
    assertSafePositivePaise(dto.receivedAmountPaise, 'receivedAmountPaise');
    this.commonService.assertClearedPaymentMethod(dto.paymentMethod, dto.chequeCleared);
    this.commonService.assertNotFutureBusinessDate(dto.paymentDate, 'paymentDate');

    const enrollmentObjId = assertValidObjectId(dto.enrollmentId, 'enrollment ID');
    const allocSum = dto.allocations.reduce((s, a) => s + a.allocatedAmountPaise, 0);
    if (allocSum !== dto.receivedAmountPaise) {
      throw new BadRequestException(
        `Penalty allocations sum (${allocSum} paise) must equal receivedAmountPaise (${dto.receivedAmountPaise} paise).`,
      );
    }

    const operationKey = `FC_PEN_PAY:${idempotencyKey}`;
    const requestHash = this.commonService.computeHash({
      enrollmentId: enrollmentObjId.toString(),
      receivedAmountPaise: dto.receivedAmountPaise,
      paymentDate: dto.paymentDate,
      paymentMethod: dto.paymentMethod,
      allocations: dto.allocations,
    });

    try {
      return await runInTransaction(this.connection, async (session) => {
        const existingIdem = await this.commonService.getIdempotencyRecord(operationKey, session);
        if (existingIdem) {
          if (existingIdem.requestHash !== requestHash) {
            throw new ConflictException(
              'Idempotency-Key was already used with a different penalty payment payload.',
            );
          }
          return existingIdem.responseSnapshot;
        }

        const enrollment = await this.enrollmentModel
          .findById(enrollmentObjId, null, { session })
          .exec();
        if (!enrollment) {
          throw new NotFoundException('Fund Chit enrollment not found.');
        }

        const term = await this.commonService.acquireGroupAndTermLocksInSession(
          enrollment.groupId.toString(),
          enrollment.termId.toString(),
          session,
        );

        const [group, member] = await Promise.all([
          this.fcGroupModel.findById(enrollment.groupId, null, { session }).exec(),
          this.memberModel.findById(enrollment.memberId, null, { session }).exec(),
        ]);
        if (!group || !member) {
          throw new NotFoundException('Group or member not found.');
        }

        const seenPenalties = new Set<string>();
        const allocSnapshot: Array<{
          penaltyId: Types.ObjectId;
          penaltyCode: string;
          allocatedAmountPaise: number;
        }> = [];

        for (const item of dto.allocations) {
          assertSafePositivePaise(item.allocatedAmountPaise, 'allocatedAmountPaise');
          if (seenPenalties.has(item.penaltyId)) {
            throw new BadRequestException(
              `Duplicate penaltyId "${item.penaltyId}" in allocations.`,
            );
          }
          seenPenalties.add(item.penaltyId);

          const penObjId = assertValidObjectId(item.penaltyId, 'penaltyId');
          const pen = await this.penaltyModel.findById(penObjId, null, { session }).exec();
          if (!pen || !pen.enrollmentId.equals(enrollment._id)) {
            throw new NotFoundException(
              `Penalty "${item.penaltyId}" not found on enrollment ${enrollment.enrollmentCode}.`,
            );
          }
          if (item.allocatedAmountPaise > pen.outstandingPenaltyAmountPaise) {
            throw new ConflictException(
              `Allocated amount (${item.allocatedAmountPaise}) exceeds outstanding penalty (${pen.outstandingPenaltyAmountPaise}) for ${pen.penaltyCode}.`,
            );
          }

          pen.paidPenaltyAmountPaise += item.allocatedAmountPaise;
          pen.outstandingPenaltyAmountPaise -= item.allocatedAmountPaise;
          pen.status =
            pen.outstandingPenaltyAmountPaise === 0
              ? PenaltyStatus.PAID
              : PenaltyStatus.PARTIALLY_PAID;
          await pen.save({ session });

          allocSnapshot.push({
            penaltyId: pen._id,
            penaltyCode: pen.penaltyCode,
            allocatedAmountPaise: item.allocatedAmountPaise,
          });
        }

        const payObjId = new Types.ObjectId();
        const paymentCode = await generateNextFormattedCode(
          this.counterModel,
          'FUND_CHIT_PENALTY_PAYMENT',
          'FPP',
          session,
        );

        const ledgerTx = await this.ledgerService.postTransaction(
          {
            transactionType: LedgerTransactionType.FUND_CHIT_PENALTY_COLLECTION,
            effectiveDate: dto.paymentDate,
            referenceType: LedgerReferenceType.FUND_CHIT_PENALTY_PAYMENT,
            referenceId: payObjId.toString(),
            idempotencyKey: `FC_PEN_PAY_TXN:${payObjId.toString()}:${idempotencyKey}`,
            termId: term._id.toString(),
            actorUserId,
            entries: [
              {
                groupId: group._id.toString(),
                termId: term._id.toString(),
                accountCode: AccountCode.CASH_BANK,
                debitPaise: dto.receivedAmountPaise,
                creditPaise: 0,
              },
              {
                groupId: group._id.toString(),
                termId: term._id.toString(),
                accountCode: AccountCode.PENALTY_RECEIVABLE,
                debitPaise: 0,
                creditPaise: dto.receivedAmountPaise,
              },
            ],
          },
          session,
        );

        const receipt = await this.receiptsService.issueFundChitVoucherInSession(
          {
            receiptType: ReceiptType.FUND_CHIT_PENALTY_RECEIPT,
            fundChitTransactionId: payObjId.toString(),
            transactionCode: paymentCode,
            groupId: group._id.toString(),
            termId: term._id.toString(),
            groupCode: group.groupCode,
            groupName: group.groupName,
            memberId: member._id.toString(),
            memberCode: member.memberCode,
            memberName: member.name,
            memberPhoneNumber: member.phoneNumber,
            amountPaise: dto.receivedAmountPaise,
            transactionDate: dto.paymentDate,
            paymentMethod: dto.paymentMethod,
            referenceNumber: dto.referenceNumber ? dto.referenceNumber.trim() : null,
            ledgerTransactionId: ledgerTx.id,
            voucherSnapshot: {
              enrollmentCode: enrollment.enrollmentCode,
              allocations: allocSnapshot.map((a) => ({
                penaltyCode: a.penaltyCode,
                allocatedAmountPaise: a.allocatedAmountPaise,
              })),
            },
            actorUserId,
          },
          session,
        );

        const now = this.clock.getNow();
        const [createdPay] = await this.penaltyPaymentModel.create(
          [
            {
              _id: payObjId,
              paymentCode,
              groupId: group._id,
              termId: term._id,
              enrollmentId: enrollment._id,
              memberId: member._id,
              receivedAmountPaise: dto.receivedAmountPaise,
              paymentDate: dto.paymentDate,
              paymentMethod: dto.paymentMethod,
              referenceNumber: dto.referenceNumber ? dto.referenceNumber.trim() : null,
              notes: dto.notes ? dto.notes.trim() : null,
              allocations: allocSnapshot,
              idempotencyKey,
              ledgerTransactionId: new Types.ObjectId(ledgerTx.id),
              receiptId: new Types.ObjectId(receipt.id),
              recordedBy: new Types.ObjectId(actorUserId),
              recordedAt: now,
            },
          ],
          { session },
        );

        if (!createdPay) {
          throw new Error('Failed to record penalty payment.');
        }

        await this.auditService.record(
          {
            action: AuditAction.FUND_CHIT_PENALTY_PAID,
            entityType: AuditEntityType.FUND_CHIT_PENALTY_PAYMENT,
            entityId: createdPay._id.toString(),
            actorUserId,
            actorRole: UserRole.ADMIN,
            groupId: group._id.toString(),
            termId: term._id.toString(),
            enrollmentId: enrollment._id.toString(),
            afterState: {
              paymentCode,
              receivedAmountPaise: dto.receivedAmountPaise,
              ledgerTransactionId: ledgerTx.id,
              receiptId: receipt.id,
            },
          },
          session,
        );

        const response = {
          id: createdPay._id.toString(),
          paymentCode,
          enrollmentId: enrollment._id.toString(),
          receivedAmountPaise: dto.receivedAmountPaise,
          paymentDate: dto.paymentDate,
          paymentMethod: dto.paymentMethod,
          ledgerTransactionId: ledgerTx.id,
          receiptId: receipt.id,
          allocations: allocSnapshot.map((a) => ({
            penaltyId: a.penaltyId.toString(),
            penaltyCode: a.penaltyCode,
            allocatedAmountPaise: a.allocatedAmountPaise,
          })),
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
              'Idempotency-Key conflict with different penalty payment payload.',
            );
          }
          return persisted.responseSnapshot;
        }
        throw new ConflictException('Duplicate penalty payment blocked.');
      }
      throw error;
    }
  }

  async getPenaltyConfigurationHistory(
    termId: string,
    actor: AuthenticatedUser,
  ): Promise<{
    termId: string;
    currentPenaltyAmountPaise: number;
    currentVersion: number;
    versions: Array<Record<string, unknown>>;
  }> {
    const termObjId = assertValidObjectId(termId, 'term ID');
    const term = await this.termModel.findById(termObjId).exec();
    if (!term) {
      throw new NotFoundException('Fund Chit term not found.');
    }

    const isMember = actor.role === UserRole.MEMBER;
    if (isMember) {
      const member = await this.commonService.resolveMemberForActorOrThrow(actor.userId);
      const enrolled = await this.enrollmentModel
        .exists({
          termId: term._id,
          memberId: member._id,
          status: { $ne: FundChitEnrollmentStatus.CANCELLED },
        })
        .exec();
      if (!enrolled) {
        throw new ForbiddenException(
          'You can only view penalty configuration for terms in which you are enrolled.',
        );
      }
    }

    const configs = await this.configModel.find({ termId: term._id }).sort({ version: -1 }).exec();

    return {
      termId: term._id.toString(),
      currentPenaltyAmountPaise: term.penaltyAmountPaise,
      currentVersion: term.penaltyConfigVersion,
      versions: configs.map((c) => ({
        id: c._id.toString(),
        version: c.version,
        penaltyAmountPaise: c.penaltyAmountPaise,
        effectiveFromCycleNumber: c.effectiveFromCycleNumber,
        effectiveFromDate: c.effectiveFromDate,
        reason: c.reason,
        // Internal admin identity is not exposed to member viewers.
        approvedBy: isMember ? null : c.approvedBy.toString(),
        approvedAt: c.approvedAt,
      })),
    };
  }

  async updatePenaltyConfiguration(
    termId: string,
    dto: UpdatePenaltyConfigurationDto,
    actorUserId: string,
  ): Promise<Record<string, unknown>> {
    this.commonService.assertFundChitOperationsEnabled();
    const termObjId = assertValidObjectId(termId, 'term ID');

    return runInTransaction(this.connection, async (session) => {
      const term = await this.termModel.findById(termObjId, null, { session }).exec();
      if (!term) {
        throw new NotFoundException('Fund Chit term not found.');
      }

      await this.commonService.acquireGroupAndTermLocksInSession(
        term.groupId.toString(),
        term._id.toString(),
        session,
      );

      // Ensure future-only modification: cannot retroactively apply to cycles that already have assessments
      const latestAssessed = await this.penaltyModel
        .findOne({ termId: term._id }, { assessmentCycleNumber: 1 }, { session })
        .sort({ assessmentCycleNumber: -1 })
        .exec();

      if (latestAssessed && dto.effectiveFromCycleNumber <= latestAssessed.assessmentCycleNumber) {
        throw new BadRequestException(
          `effectiveFromCycleNumber (${dto.effectiveFromCycleNumber}) must be strictly greater than latest assessed cycle (${latestAssessed.assessmentCycleNumber}). Historical assessments are never recalculated.`,
        );
      }

      const cycle = await this.cycleModel
        .findOne({ termId: term._id, cycleNumber: dto.effectiveFromCycleNumber }, null, { session })
        .exec();
      const effectiveFromDate = cycle ? cycle.collectionDate : this.clock.getTodayIstIsoDate();

      const nextVersion = term.penaltyConfigVersion + 1;
      const now = this.clock.getNow();
      const prevAmount = term.penaltyAmountPaise;

      const [createdConfig] = await this.configModel.create(
        [
          {
            groupId: term.groupId,
            termId: term._id,
            version: nextVersion,
            penaltyAmountPaise: dto.penaltyAmountPaise,
            effectiveFromCycleNumber: dto.effectiveFromCycleNumber,
            effectiveFromDate,
            reason: dto.reason.trim(),
            approvedBy: new Types.ObjectId(actorUserId),
            approvedAt: now,
          },
        ],
        { session },
      );

      term.penaltyAmountPaise = dto.penaltyAmountPaise;
      term.penaltyConfigVersion = nextVersion;
      term.updatedBy = new Types.ObjectId(actorUserId);
      await term.save({ session });

      await this.auditService.record(
        {
          action: AuditAction.FUND_CHIT_PENALTY_CONFIG_UPDATED,
          entityType: AuditEntityType.FUND_CHIT_PENALTY_CONFIG,
          entityId: createdConfig!._id.toString(),
          actorUserId,
          actorRole: UserRole.ADMIN,
          groupId: term.groupId.toString(),
          termId: term._id.toString(),
          reason: dto.reason.trim(),
          beforeState: {
            penaltyAmountPaise: prevAmount,
            version: nextVersion - 1,
          },
          afterState: {
            penaltyAmountPaise: dto.penaltyAmountPaise,
            version: nextVersion,
            effectiveFromCycleNumber: dto.effectiveFromCycleNumber,
          },
        },
        session,
      );

      return {
        termId: term._id.toString(),
        version: nextVersion,
        penaltyAmountPaise: dto.penaltyAmountPaise,
        effectiveFromCycleNumber: dto.effectiveFromCycleNumber,
        effectiveFromDate,
        reason: dto.reason.trim(),
      };
    });
  }

  async reviewLateJoiningPenalty(
    enrollmentId: string,
    dto: ReviewEnrollmentPenaltyTreatmentDto,
    actorUserId: string,
  ): Promise<Record<string, unknown>> {
    const enrollObjId = assertValidObjectId(enrollmentId, 'enrollment ID');

    return runInTransaction(this.connection, async (session) => {
      const enrollment = await this.enrollmentModel.findById(enrollObjId, null, { session }).exec();
      if (!enrollment) {
        throw new NotFoundException('Fund Chit enrollment not found.');
      }

      const term = await this.commonService.acquireGroupAndTermLocksInSession(
        enrollment.groupId.toString(),
        enrollment.termId.toString(),
        session,
      );

      if (enrollment.lateJoiningReviewStatus !== LateReviewStatus.REVIEW_REQUIRED) {
        throw new BadRequestException(
          `Enrollment ${enrollment.enrollmentCode} does not have pending late-joining penalty review.`,
        );
      }

      const nextStatus =
        dto.decision === EnrollmentPenaltyReviewDecision.WAIVE
          ? LateReviewStatus.WAIVED
          : LateReviewStatus.APPROVED;

      enrollment.lateJoiningReviewStatus = nextStatus;
      enrollment.lateJoiningReviewReason = dto.reason.trim();
      enrollment.lateJoiningReviewedBy = new Types.ObjectId(actorUserId);
      enrollment.lateJoiningReviewedAt = this.clock.getNow();
      await enrollment.save({ session });

      await this.obligationModel
        .updateMany(
          { enrollmentId: enrollment._id, isLateJoiningObligation: true },
          {
            $set: {
              latePaymentReviewStatus: nextStatus,
              latePaymentReviewDecision: dto.decision,
              latePaymentReviewReason: dto.reason.trim(),
              latePaymentReviewedBy: new Types.ObjectId(actorUserId),
              latePaymentReviewedAt: this.clock.getNow(),
            },
          },
          { session },
        )
        .exec();

      await this.auditService.record(
        {
          action: AuditAction.FUND_CHIT_LATE_JOINING_PENALTY_REVIEWED,
          entityType: AuditEntityType.FUND_CHIT_ENROLLMENT,
          entityId: enrollment._id.toString(),
          actorUserId,
          actorRole: UserRole.ADMIN,
          groupId: term.groupId.toString(),
          termId: term._id.toString(),
          enrollmentId: enrollment._id.toString(),
          reason: dto.reason.trim(),
          afterState: {
            decision: dto.decision,
            lateJoiningReviewStatus: nextStatus,
          },
        },
        session,
      );

      return {
        enrollmentId: enrollment._id.toString(),
        enrollmentCode: enrollment.enrollmentCode,
        decision: dto.decision,
        lateJoiningReviewStatus: nextStatus,
        reason: dto.reason.trim(),
      };
    });
  }

  async reviewPostMaturityPenalty(
    enrollmentId: string,
    dto: ReviewEnrollmentPenaltyTreatmentDto,
    actorUserId: string,
  ): Promise<Record<string, unknown>> {
    const enrollObjId = assertValidObjectId(enrollmentId, 'enrollment ID');
    const asOfDate = dto.asOfDate ?? this.clock.getTodayIstIsoDate();
    this.commonService.assertNotFutureBusinessDate(asOfDate, 'asOfDate');

    return runInTransaction(this.connection, async (session) => {
      const enrollment = await this.enrollmentModel.findById(enrollObjId, null, { session }).exec();
      if (!enrollment) {
        throw new NotFoundException('Fund Chit enrollment not found.');
      }

      const term = await this.commonService.acquireGroupAndTermLocksInSession(
        enrollment.groupId.toString(),
        enrollment.termId.toString(),
        session,
      );

      if (
        term.status !== FundChitTermStatus.MATURED &&
        term.status !== FundChitTermStatus.SETTLEMENT_IN_PROGRESS
      ) {
        throw new BadRequestException(
          'Post-maturity savings penalty review applies only to MATURED or SETTLEMENT_IN_PROGRESS terms.',
        );
      }

      let assessedCount = 0;
      if (dto.decision === EnrollmentPenaltyReviewDecision.APPROVE_ASSESSMENT) {
        const { candidates } = await this.collectPenaltyCandidates(
          term,
          asOfDate,
          enrollment._id.toString(),
          true,
          session,
        );
        for (const candidate of candidates) {
          const penaltyObjId = new Types.ObjectId();
          const penaltyCode = await generateNextFormattedCode(
            this.counterModel,
            'FUND_CHIT_PENALTY',
            'FPN',
            session,
          );
          const ledgerTx = await this.ledgerService.postTransaction(
            {
              transactionType: LedgerTransactionType.FUND_CHIT_PENALTY_ACCRUAL,
              effectiveDate: candidate.assessmentDate,
              referenceType: LedgerReferenceType.FUND_CHIT_PENALTY,
              referenceId: penaltyObjId.toString(),
              idempotencyKey: `FC_PEN_ACC:${candidate.sourceType}:${candidate.sourceObligationId.toString()}:${candidate.assessmentCycleNumber}`,
              termId: term._id.toString(),
              actorUserId,
              entries: [
                {
                  groupId: term.groupId.toString(),
                  termId: term._id.toString(),
                  accountCode: AccountCode.PENALTY_RECEIVABLE,
                  debitPaise: candidate.configuredPenaltyAmountPaise,
                  creditPaise: 0,
                },
                {
                  groupId: term.groupId.toString(),
                  termId: term._id.toString(),
                  accountCode: AccountCode.PENALTY_INCOME,
                  debitPaise: 0,
                  creditPaise: candidate.configuredPenaltyAmountPaise,
                },
              ],
            },
            session,
          );
          await this.penaltyModel.create(
            [
              {
                _id: penaltyObjId,
                penaltyCode,
                groupId: term.groupId,
                termId: term._id,
                enrollmentId: candidate.enrollmentId,
                memberId: candidate.memberId,
                sourceType: candidate.sourceType,
                sourceObligationId: candidate.sourceObligationId,
                assessmentCycleNumber: candidate.assessmentCycleNumber,
                assessmentDate: candidate.assessmentDate,
                outstandingSourceAmountPaise: candidate.outstandingSourceAmountPaise,
                configuredPenaltyAmountPaise: candidate.configuredPenaltyAmountPaise,
                assessedPenaltyAmountPaise: candidate.configuredPenaltyAmountPaise,
                paidPenaltyAmountPaise: 0,
                waivedPenaltyAmountPaise: 0,
                settlementOffsetAmountPaise: 0,
                outstandingPenaltyAmountPaise: candidate.configuredPenaltyAmountPaise,
                configurationVersion: candidate.configurationVersion,
                status: PenaltyStatus.UNPAID,
                ledgerTransactionId: new Types.ObjectId(ledgerTx.id),
              },
            ],
            { session },
          );
          assessedCount += 1;
        }
      }

      await this.auditService.record(
        {
          action: AuditAction.FUND_CHIT_POST_MATURITY_PENALTY_REVIEWED,
          entityType: AuditEntityType.FUND_CHIT_ENROLLMENT,
          entityId: enrollment._id.toString(),
          actorUserId,
          actorRole: UserRole.ADMIN,
          groupId: term.groupId.toString(),
          termId: term._id.toString(),
          enrollmentId: enrollment._id.toString(),
          reason: dto.reason.trim(),
          afterState: {
            decision: dto.decision,
            assessedCount,
          },
        },
        session,
      );

      return {
        enrollmentId: enrollment._id.toString(),
        decision: dto.decision,
        assessedCount,
        reason: dto.reason.trim(),
      };
    });
  }

  private async adjustPenalty(
    penaltyId: string,
    requestedAmountPaise: number | null,
    adjustmentType: PenaltyAdjustmentType,
    reason: string,
    idempotencyKey: string,
    actorUserId: string,
  ): Promise<SafeFundChitPenalty> {
    const objId = assertValidObjectId(penaltyId, 'penalty ID');
    const operationKey = `FC_PEN_ADJ:${objId.toString()}:${idempotencyKey}`;
    const requestHash = this.commonService.computeHash({
      penaltyId: objId.toString(),
      requestedAmountPaise,
      adjustmentType,
      reason: reason.trim(),
    });

    try {
      return await runInTransaction(this.connection, async (session) => {
        const existingIdem = await this.commonService.getIdempotencyRecord(operationKey, session);
        if (existingIdem) {
          if (existingIdem.requestHash !== requestHash) {
            throw new ConflictException(
              'Idempotency-Key was already used with a different penalty adjustment payload.',
            );
          }
          const existing = await this.penaltyModel.findById(objId, null, { session }).exec();
          if (existing) {
            return this.toSafePenalty(existing);
          }
        }

        const penalty = await this.penaltyModel.findById(objId, null, { session }).exec();
        if (!penalty) {
          throw new NotFoundException('Fund Chit penalty not found.');
        }

        const term = await this.commonService.acquireGroupAndTermLocksInSession(
          penalty.groupId.toString(),
          penalty.termId.toString(),
          session,
        );

        if (penalty.outstandingPenaltyAmountPaise <= 0) {
          throw new ConflictException(
            `Penalty ${penalty.penaltyCode} has zero outstanding amount to adjust.`,
          );
        }

        const adjustmentAmountPaise = requestedAmountPaise ?? penalty.outstandingPenaltyAmountPaise;
        if (adjustmentAmountPaise > penalty.outstandingPenaltyAmountPaise) {
          throw new BadRequestException(
            `Adjustment amount (${adjustmentAmountPaise} paise) cannot exceed outstanding penalty (${penalty.outstandingPenaltyAmountPaise} paise).`,
          );
        }

        const ledgerTx = await this.ledgerService.postTransaction(
          {
            transactionType: LedgerTransactionType.FUND_CHIT_PENALTY_ADJUSTMENT,
            effectiveDate: this.clock.getTodayIstIsoDate(),
            referenceType: LedgerReferenceType.FUND_CHIT_PENALTY_ADJUSTMENT,
            referenceId: penalty._id.toString(),
            idempotencyKey: `FC_PEN_ADJ_TXN:${penalty._id.toString()}:${idempotencyKey}`,
            termId: term._id.toString(),
            actorUserId,
            entries: [
              {
                groupId: penalty.groupId.toString(),
                termId: term._id.toString(),
                accountCode: AccountCode.PENALTY_INCOME,
                debitPaise: adjustmentAmountPaise,
                creditPaise: 0,
              },
              {
                groupId: penalty.groupId.toString(),
                termId: term._id.toString(),
                accountCode: AccountCode.PENALTY_RECEIVABLE,
                debitPaise: 0,
                creditPaise: adjustmentAmountPaise,
              },
            ],
          },
          session,
        );

        const beforeState = {
          waivedPenaltyAmountPaise: penalty.waivedPenaltyAmountPaise,
          outstandingPenaltyAmountPaise: penalty.outstandingPenaltyAmountPaise,
          status: penalty.status,
        };

        penalty.waivedPenaltyAmountPaise += adjustmentAmountPaise;
        penalty.outstandingPenaltyAmountPaise -= adjustmentAmountPaise;
        if (penalty.outstandingPenaltyAmountPaise === 0) {
          penalty.status =
            penalty.paidPenaltyAmountPaise > 0 ? PenaltyStatus.PAID : PenaltyStatus.WAIVED;
        }
        const saved = await penalty.save({ session });

        await this.adjustmentModel.create(
          [
            {
              penaltyId: penalty._id,
              groupId: penalty.groupId,
              termId: penalty.termId,
              enrollmentId: penalty.enrollmentId,
              originalPenaltyAmountPaise: penalty.assessedPenaltyAmountPaise,
              adjustmentAmountPaise,
              adjustmentType,
              reason: reason.trim(),
              approvedBy: new Types.ObjectId(actorUserId),
              approvedAt: this.clock.getNow(),
              ledgerTransactionId: new Types.ObjectId(ledgerTx.id),
            },
          ],
          { session },
        );

        await this.auditService.record(
          {
            action:
              adjustmentType === PenaltyAdjustmentType.WAIVER
                ? AuditAction.FUND_CHIT_PENALTY_WAIVED
                : AuditAction.FUND_CHIT_PENALTY_REDUCED,
            entityType: AuditEntityType.FUND_CHIT_PENALTY,
            entityId: saved._id.toString(),
            actorUserId,
            actorRole: UserRole.ADMIN,
            groupId: saved.groupId.toString(),
            termId: saved.termId.toString(),
            enrollmentId: saved.enrollmentId.toString(),
            reason: reason.trim(),
            beforeState,
            afterState: {
              adjustmentAmountPaise,
              waivedPenaltyAmountPaise: saved.waivedPenaltyAmountPaise,
              outstandingPenaltyAmountPaise: saved.outstandingPenaltyAmountPaise,
              status: saved.status,
              ledgerTransactionId: ledgerTx.id,
            },
          },
          session,
        );

        await this.commonService.saveIdempotencyRecord(
          operationKey,
          requestHash,
          { penaltyId: saved._id.toString() },
          session,
        );

        return this.toSafePenalty(saved);
      });
    } catch (error: unknown) {
      if (isMongoDuplicateKeyError(error)) {
        const persisted = await this.commonService.getIdempotencyRecord(operationKey);
        if (persisted) {
          if (persisted.requestHash !== requestHash) {
            throw new ConflictException(
              'Idempotency-Key conflict with different penalty adjustment payload.',
            );
          }
          const existing = await this.penaltyModel.findById(objId).exec();
          if (existing) {
            return this.toSafePenalty(existing);
          }
        }
      }
      throw error;
    }
  }

  private async collectPenaltyCandidates(
    term: FundChitTermDocument,
    asOfDate: string,
    enrollmentId?: string,
    allowPostMaturitySavingsAssessment = false,
    session?: ClientSession,
  ): Promise<{ candidates: PenaltyCandidate[]; requiresReviewCount: number }> {
    const enrollFilter: FilterQuery<FundChitEnrollmentDocument> = { termId: term._id };
    if (enrollmentId) {
      enrollFilter._id = assertValidObjectId(enrollmentId, 'enrollment ID');
    }

    const [cycles, configs, enrollments, obligations, interestDues, existingPenalties] =
      await Promise.all([
        this.cycleModel
          .find({ termId: term._id }, null, session ? { session } : undefined)
          .sort({ cycleNumber: 1 })
          .exec(),
        this.configModel
          .find({ termId: term._id }, null, session ? { session } : undefined)
          .sort({ effectiveFromCycleNumber: 1, version: 1 })
          .exec(),
        this.enrollmentModel.find(enrollFilter, null, session ? { session } : undefined).exec(),
        this.obligationModel
          .find(
            {
              termId: term._id,
              ...(enrollmentId ? { enrollmentId: enrollFilter._id } : {}),
              outstandingAmountPaise: { $gt: 0 },
              paymentStatus: { $ne: SavingsObligationPaymentStatus.SETTLED_BY_ADJUSTMENT },
            },
            null,
            session ? { session } : undefined,
          )
          .exec(),
        this.interestDueModel
          .find(
            {
              termId: term._id,
              ...(enrollmentId ? { enrollmentId: enrollFilter._id } : {}),
              outstandingInterestPaise: { $gt: 0 },
              status: { $ne: SavingsObligationPaymentStatus.SETTLED_BY_ADJUSTMENT },
            },
            null,
            session ? { session } : undefined,
          )
          .exec(),
        this.penaltyModel
          .find(
            {
              termId: term._id,
              ...(enrollmentId ? { enrollmentId: enrollFilter._id } : {}),
            },
            { sourceType: 1, sourceObligationId: 1, assessmentCycleNumber: 1 },
            session ? { session } : undefined,
          )
          .exec(),
      ]);

    const enrollmentMap = new Map(enrollments.map((e) => [e._id.toString(), e]));
    const existingKeySet = new Set(
      existingPenalties.map(
        (p) => `${p.sourceType}:${p.sourceObligationId.toString()}:${p.assessmentCycleNumber}`,
      ),
    );

    const resolveConfigForCycle = (
      cycleNumber: number,
    ): {
      amountPaise: number;
      version: number;
    } => {
      let chosen = { amountPaise: term.penaltyAmountPaise, version: term.penaltyConfigVersion };
      for (const cfg of configs) {
        if (cfg.effectiveFromCycleNumber <= cycleNumber) {
          chosen = { amountPaise: cfg.penaltyAmountPaise, version: cfg.version };
        }
      }
      return chosen;
    };

    const candidates: PenaltyCandidate[] = [];
    let requiresReviewCount = 0;

    // 1. Evaluate Savings Installment obligations
    for (const obl of obligations) {
      const enrollment = enrollmentMap.get(obl.enrollmentId.toString());
      if (!enrollment) {
        continue;
      }
      if (
        enrollment.status === FundChitEnrollmentStatus.SETTLED ||
        enrollment.status === FundChitEnrollmentStatus.EARLY_EXITED ||
        enrollment.status === FundChitEnrollmentStatus.CANCELLED
      ) {
        continue;
      }

      const lateJoinBlocked =
        obl.isLateJoiningObligation &&
        obl.latePaymentReviewStatus === LateReviewStatus.REVIEW_REQUIRED;
      const latePartialBlocked =
        !obl.isLateJoiningObligation &&
        obl.latePaymentReviewStatus === LateReviewStatus.REVIEW_REQUIRED;
      const postMaturityBlocked =
        !allowPostMaturitySavingsAssessment &&
        (term.status === FundChitTermStatus.MATURED ||
          term.status === FundChitTermStatus.SETTLEMENT_IN_PROGRESS ||
          enrollment.status !== FundChitEnrollmentStatus.ACTIVE);

      if (lateJoinBlocked || latePartialBlocked || postMaturityBlocked) {
        if (asOfDate >= obl.penaltyStartDate) {
          requiresReviewCount += 1;
        }
        continue;
      }

      if (obl.latePaymentReviewStatus === LateReviewStatus.WAIVED) {
        continue;
      }

      for (const cycle of cycles) {
        if (cycle.cycleNumber < obl.cycleNumber) {
          continue;
        }
        if (cycle.isContinuationCycle && !allowPostMaturitySavingsAssessment) {
          continue;
        }
        const assessmentDate =
          cycle.cycleNumber === obl.cycleNumber
            ? obl.penaltyStartDate
            : cycle.collectionDate > obl.penaltyStartDate
              ? cycle.collectionDate
              : obl.penaltyStartDate;

        if (asOfDate < assessmentDate) {
          continue;
        }

        const dedupKey = `${PenaltySourceType.SAVINGS_INSTALLMENT}:${obl._id.toString()}:${cycle.cycleNumber}`;
        if (existingKeySet.has(dedupKey)) {
          continue;
        }

        const cfg = resolveConfigForCycle(cycle.cycleNumber);
        const evalRes = calculateRecurringPenalty({
          outstandingSourceAmountPaise: obl.outstandingAmountPaise,
          penaltyStartDate: obl.penaltyStartDate,
          businessDate: asOfDate,
          configuredPenaltyAmountPaise: cfg.amountPaise,
          requiresAdminReview: false,
        });

        if (evalRes.isEligibleForAssessment) {
          candidates.push({
            enrollmentId: obl.enrollmentId,
            memberId: obl.memberId,
            sourceType: PenaltySourceType.SAVINGS_INSTALLMENT,
            sourceObligationId: obl._id,
            assessmentCycleNumber: cycle.cycleNumber,
            assessmentDate,
            outstandingSourceAmountPaise: obl.outstandingAmountPaise,
            configuredPenaltyAmountPaise: evalRes.assessedPenaltyAmountPaise,
            configurationVersion: cfg.version,
          });
          existingKeySet.add(dedupKey);
        }
      }
    }

    // 2. Evaluate Fund Interest obligations (continues post-maturity on continuation cycles)
    for (const due of interestDues) {
      if (due.latePaymentReviewStatus === LateReviewStatus.REVIEW_REQUIRED) {
        if (asOfDate >= due.penaltyStartDate) {
          requiresReviewCount += 1;
        }
        continue;
      }
      for (const cycle of cycles) {
        if (cycle.cycleNumber < due.interestCycleNumber) {
          continue;
        }
        const assessmentDate =
          cycle.cycleNumber === due.interestCycleNumber
            ? due.penaltyStartDate
            : cycle.collectionDate > due.penaltyStartDate
              ? cycle.collectionDate
              : due.penaltyStartDate;

        if (asOfDate < assessmentDate) {
          continue;
        }

        const dedupKey = `${PenaltySourceType.FUND_INTEREST}:${due._id.toString()}:${cycle.cycleNumber}`;
        if (existingKeySet.has(dedupKey)) {
          continue;
        }

        const cfg = resolveConfigForCycle(cycle.cycleNumber);
        const evalRes = calculateRecurringPenalty({
          outstandingSourceAmountPaise: due.outstandingInterestPaise,
          penaltyStartDate: due.penaltyStartDate,
          businessDate: asOfDate,
          configuredPenaltyAmountPaise: cfg.amountPaise,
          requiresAdminReview: false,
        });

        if (evalRes.isEligibleForAssessment) {
          candidates.push({
            enrollmentId: due.enrollmentId,
            memberId: due.memberId,
            sourceType: PenaltySourceType.FUND_INTEREST,
            sourceObligationId: due._id,
            assessmentCycleNumber: cycle.cycleNumber,
            assessmentDate,
            outstandingSourceAmountPaise: due.outstandingInterestPaise,
            configuredPenaltyAmountPaise: evalRes.assessedPenaltyAmountPaise,
            configurationVersion: cfg.version,
          });
          existingKeySet.add(dedupKey);
        }
      }
    }

    return { candidates, requiresReviewCount };
  }

  toSafePenalty(doc: FundChitPenaltyDocument): SafeFundChitPenalty {
    return {
      id: doc._id.toString(),
      penaltyCode: doc.penaltyCode,
      groupId: doc.groupId.toString(),
      termId: doc.termId.toString(),
      enrollmentId: doc.enrollmentId.toString(),
      memberId: doc.memberId.toString(),
      sourceType: doc.sourceType,
      sourceObligationId: doc.sourceObligationId.toString(),
      assessmentCycleNumber: doc.assessmentCycleNumber,
      assessmentDate: doc.assessmentDate,
      outstandingSourceAmountPaise: doc.outstandingSourceAmountPaise,
      configuredPenaltyAmountPaise: doc.configuredPenaltyAmountPaise,
      assessedPenaltyAmountPaise: doc.assessedPenaltyAmountPaise,
      paidPenaltyAmountPaise: doc.paidPenaltyAmountPaise,
      waivedPenaltyAmountPaise: doc.waivedPenaltyAmountPaise,
      settlementOffsetAmountPaise: doc.settlementOffsetAmountPaise,
      outstandingPenaltyAmountPaise: doc.outstandingPenaltyAmountPaise,
      configurationVersion: doc.configurationVersion,
      status: doc.status,
      ledgerTransactionId: doc.ledgerTransactionId.toString(),
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
    };
  }
}
