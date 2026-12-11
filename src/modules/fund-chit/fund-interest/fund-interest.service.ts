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
import { FundChitCalendarService } from '@/modules/fund-chit/calendar/fund-chit-calendar.service';
import {
  FundChitCycle,
  FundChitCycleDocument,
} from '@/modules/fund-chit/calendar/schemas/fund-chit-cycle.schema';
import {
  AllocationMethod,
  FundAgreementStatus,
  FundChitTermStatus,
  LateReviewStatus,
  SavingsObligationPaymentStatus,
} from '@/modules/fund-chit/common/enums/fund-chit.enum';
import { FundChitCommonService } from '@/modules/fund-chit/common/services/fund-chit-common.service';
import {
  calculateCycleFundInterest,
  calculateFundOpeningPrincipal,
} from '@/modules/fund-chit/common/utils/fund-interest-calculator.util';
import { calculateEffectivePaymentDeadline } from '@/modules/fund-chit/common/utils/payment-window.util';
import {
  FundAgreementVersion,
  FundAgreementVersionDocument,
} from '@/modules/fund-chit/fund-agreements/schemas/fund-agreement-version.schema';
import {
  FundAgreement,
  FundAgreementDocument,
} from '@/modules/fund-chit/fund-agreements/schemas/fund-agreement.schema';
import {
  FundDisbursement,
  FundDisbursementDocument,
} from '@/modules/fund-chit/fund-distributions/schemas/fund-disbursement.schema';
import {
  FundInterestDueQueryDto,
  GenerateFundInterestDto,
  PreviewFundInterestPaymentDto,
  RecordFundInterestPaymentDto,
} from '@/modules/fund-chit/fund-interest/dto/fund-interest.dto';
import {
  FundInterestDue,
  FundInterestDueDocument,
} from '@/modules/fund-chit/fund-interest/schemas/fund-interest-due.schema';
import {
  FundInterestPaymentAllocation,
  FundInterestPaymentAllocationDocument,
} from '@/modules/fund-chit/fund-interest/schemas/fund-interest-payment-allocation.schema';
import {
  FundInterestPayment,
  FundInterestPaymentDocument,
} from '@/modules/fund-chit/fund-interest/schemas/fund-interest-payment.schema';
import {
  FundChitGroup,
  FundChitGroupDocument,
} from '@/modules/fund-chit/groups/schemas/fund-chit-group.schema';
import {
  FundPrincipalRepayment,
  FundPrincipalRepaymentDocument,
} from '@/modules/fund-chit/principal-repayments/schemas/fund-principal-repayment.schema';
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

export interface SafeFundInterestDue {
  id: string;
  interestDueCode: string;
  fundAgreementId: string;
  groupId: string;
  termId: string;
  enrollmentId: string;
  memberId: string;
  interestCycleNumber: number;
  cycleDate: string;
  openingPrincipalPaise: number;
  eligibleDistributedPrincipalPaise: number;
  eligibleRepaidPrincipalPaise: number;
  roundedInterestPaise: number;
  paidInterestPaise: number;
  settlementAdjustmentPaise: number;
  outstandingInterestPaise: number;
  normalDueDate: string;
  noPaymentExtendedDueDate: string;
  firstPartialPaymentDate: string | null;
  partialPaymentExtendedDueDate: string | null;
  effectivePaymentDeadline: string;
  penaltyStartDate: string;
  termsVersion: number;
  status: SavingsObligationPaymentStatus;
  isOverdue: boolean;
  latePaymentReviewStatus: LateReviewStatus;
  ledgerTransactionId: string;
  generatedAt: Date;
}

@Injectable()
export class FundInterestService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(FundInterestDue.name)
    private readonly interestDueModel: Model<FundInterestDueDocument>,
    @InjectModel(FundInterestPayment.name)
    private readonly interestPaymentModel: Model<FundInterestPaymentDocument>,
    @InjectModel(FundInterestPaymentAllocation.name)
    private readonly allocationModel: Model<FundInterestPaymentAllocationDocument>,
    @InjectModel(FundAgreement.name)
    private readonly agreementModel: Model<FundAgreementDocument>,
    @InjectModel(FundAgreementVersion.name)
    private readonly versionModel: Model<FundAgreementVersionDocument>,
    @InjectModel(FundDisbursement.name)
    private readonly disbursementModel: Model<FundDisbursementDocument>,
    @InjectModel(FundPrincipalRepayment.name)
    private readonly repaymentModel: Model<FundPrincipalRepaymentDocument>,
    @InjectModel(FundChitTerm.name) private readonly termModel: Model<FundChitTermDocument>,
    @InjectModel(FundChitGroup.name) private readonly fcGroupModel: Model<FundChitGroupDocument>,
    @InjectModel(FundChitCycle.name) private readonly cycleModel: Model<FundChitCycleDocument>,
    @InjectModel(Member.name) private readonly memberModel: Model<MemberDocument>,
    @InjectModel(Counter.name) private readonly counterModel: Model<CounterDocument>,
    private readonly commonService: FundChitCommonService,
    private readonly calendarService: FundChitCalendarService,
    private readonly ledgerService: LedgerService,
    private readonly receiptsService: ReceiptsService,
    private readonly auditService: AuditService,
    private readonly clock: BusinessClockService,
  ) {}

  async previewGeneration(dto: GenerateFundInterestDto): Promise<{
    termId: string;
    asOfDate: string;
    rows: Array<Record<string, unknown>>;
    totalProposedInterestPaise: number;
  }> {
    const termObjId = assertValidObjectId(dto.termId, 'term ID');
    const term = await this.termModel.findById(termObjId).exec();
    if (!term) {
      throw new NotFoundException('Fund Chit term not found.');
    }

    const todayIst = this.clock.getTodayIstIsoDate();
    const agreementFilter: FilterQuery<FundAgreementDocument> = {
      termId: term._id,
      totalDistributedPrincipalPaise: { $gt: 0 },
      agreementStatus: {
        $in: [
          FundAgreementStatus.ACTIVE,
          FundAgreementStatus.DRAWDOWN_CLOSED,
          FundAgreementStatus.PRINCIPAL_REPAID,
        ],
      },
    };
    if (dto.fundAgreementId) {
      agreementFilter._id = assertValidObjectId(dto.fundAgreementId, 'fundAgreementId');
    }

    const [agreements, cycles] = await Promise.all([
      this.agreementModel.find(agreementFilter).exec(),
      this.cycleModel.find({ termId: term._id }).sort({ cycleNumber: 1 }).exec(),
    ]);

    const maxDueCycle =
      dto.upToCycleNumber ??
      cycles.filter((c) => c.collectionDate <= todayIst).slice(-1)[0]?.cycleNumber ??
      0;

    const rows: Array<Record<string, unknown>> = [];
    for (const agreement of agreements) {
      const [disbursements, repayments, versions, existingDues] = await Promise.all([
        this.disbursementModel.find({ fundAgreementId: agreement._id }).exec(),
        this.repaymentModel.find({ fundAgreementId: agreement._id }).exec(),
        this.versionModel
          .find({ fundAgreementId: agreement._id })
          .sort({ effectiveFromCycleNumber: 1, termsVersion: 1 })
          .exec(),
        this.interestDueModel.find({ fundAgreementId: agreement._id }).exec(),
      ]);

      const existingCycleSet = new Set(existingDues.map((d) => d.interestCycleNumber));
      for (let cycleNum = 2; cycleNum <= maxDueCycle; cycleNum += 1) {
        if (existingCycleSet.has(cycleNum)) {
          continue;
        }
        const cycleDoc = cycles.find((c) => c.cycleNumber === cycleNum);
        if (cycleDoc && cycleDoc.collectionDate > todayIst) {
          continue;
        }
        const eligibleDist = disbursements
          .filter((d) => d.interestEffectiveFromCycleNumber <= cycleNum)
          .reduce((s, d) => s + d.distributedAmountPaise, 0);
        const eligibleRepay = repayments
          .filter((r) => r.interestEffectFromCycleNumber <= cycleNum)
          .reduce((s, r) => s + r.repaymentAmountPaise, 0);
        const opening = calculateFundOpeningPrincipal({
          eligibleDistributedPrincipalPaise: eligibleDist,
          eligibleRepaidPrincipalPaise: eligibleRepay,
        });
        if (opening <= 0) {
          continue;
        }

        const activeVersion = this.resolveVersionForCycle(agreement, versions, cycleNum);
        const calc = calculateCycleFundInterest({
          openingPrincipalPaise: opening,
          interestType: activeVersion.interestType,
          rateBps: activeVersion.interestRateBps,
          fixedInterestPaise: activeVersion.fixedInterestPaise,
          referencePrincipalPaise: activeVersion.referencePrincipalPaise,
        });
        if (calc.roundedInterestPaise <= 0) {
          continue;
        }

        rows.push({
          fundAgreementId: agreement._id.toString(),
          agreementCode: agreement.agreementCode,
          interestCycleNumber: cycleNum,
          cycleDate: cycleDoc ? cycleDoc.collectionDate : null,
          openingPrincipalPaise: opening,
          roundedInterestPaise: calc.roundedInterestPaise,
          termsVersion: activeVersion.termsVersion,
        });
      }
    }

    return {
      termId: term._id.toString(),
      asOfDate: todayIst,
      rows,
      totalProposedInterestPaise: rows.reduce((s, r) => s + Number(r.roundedInterestPaise ?? 0), 0),
    };
  }

  async generate(
    dto: GenerateFundInterestDto,
    actorUserId: string,
  ): Promise<{
    termId: string;
    generatedCount: number;
    skippedExistingCount: number;
    skippedZeroPrincipalCount: number;
    dues: SafeFundInterestDue[];
  }> {
    this.commonService.assertFundChitOperationsEnabled();
    const termObjId = assertValidObjectId(dto.termId, 'term ID');

    return runInTransaction(this.connection, async (session) => {
      const term = await this.termModel.findById(termObjId, null, { session }).exec();
      if (!term) {
        throw new NotFoundException('Fund Chit term not found.');
      }

      if (
        term.status === FundChitTermStatus.DRAFT ||
        term.status === FundChitTermStatus.CANCELLED ||
        term.status === FundChitTermStatus.FINANCIALLY_CLOSED
      ) {
        throw new BadRequestException(
          `Cannot generate fund interest for term in ${term.status} status.`,
        );
      }

      await this.commonService.acquireGroupAndTermLocksInSession(
        term.groupId.toString(),
        term._id.toString(),
        session,
      );

      const todayIst = this.clock.getTodayIstIsoDate();

      if (dto.upToCycleNumber && dto.upToCycleNumber > term.durationCycles) {
        // Ensure post-maturity continuation cycles exist on the original schedule
        await this.calendarService.ensureContinuationCycleInSession(
          term,
          dto.upToCycleNumber,
          session,
        );
      }

      const cycles = await this.cycleModel
        .find({ termId: term._id }, null, { session })
        .sort({ cycleNumber: 1 })
        .exec();

      if (dto.upToCycleNumber) {
        const targetCycleDoc = cycles.find((c) => c.cycleNumber === dto.upToCycleNumber);
        if (!targetCycleDoc) {
          throw new NotFoundException(`Cycle ${dto.upToCycleNumber} not found in term.`);
        }
        if (targetCycleDoc.collectionDate > todayIst) {
          throw new BadRequestException(
            `Cannot prematurely generate future interest for cycle ${dto.upToCycleNumber} (${targetCycleDoc.collectionDate}). Current business date is ${todayIst}.`,
          );
        }
      }

      const eligibleCycles = cycles.filter(
        (c) =>
          c.collectionDate <= todayIst &&
          (dto.upToCycleNumber === undefined || c.cycleNumber <= dto.upToCycleNumber),
      );

      const agreementFilter: FilterQuery<FundAgreementDocument> = {
        termId: term._id,
        totalDistributedPrincipalPaise: { $gt: 0 },
        agreementStatus: {
          $in: [
            FundAgreementStatus.ACTIVE,
            FundAgreementStatus.DRAWDOWN_CLOSED,
            FundAgreementStatus.PRINCIPAL_REPAID,
          ],
        },
      };
      if (dto.fundAgreementId) {
        agreementFilter._id = assertValidObjectId(dto.fundAgreementId, 'fundAgreementId');
      }

      const agreements = await this.agreementModel.find(agreementFilter, null, { session }).exec();

      let generatedCount = 0;
      let skippedExistingCount = 0;
      let skippedZeroPrincipalCount = 0;
      const createdDues: FundInterestDueDocument[] = [];

      for (const agreement of agreements) {
        const [disbursements, repayments, versions, existingDues] = await Promise.all([
          this.disbursementModel.find({ fundAgreementId: agreement._id }, null, { session }).exec(),
          this.repaymentModel.find({ fundAgreementId: agreement._id }, null, { session }).exec(),
          this.versionModel
            .find({ fundAgreementId: agreement._id }, null, { session })
            .sort({ effectiveFromCycleNumber: 1, termsVersion: 1 })
            .exec(),
          this.interestDueModel.find({ fundAgreementId: agreement._id }, null, { session }).exec(),
        ]);

        const existingMap = new Map(existingDues.map((d) => [d.interestCycleNumber, d]));

        for (const cycle of eligibleCycles) {
          if (cycle.cycleNumber < 2) {
            continue;
          }
          if (existingMap.has(cycle.cycleNumber)) {
            skippedExistingCount += 1;
            continue;
          }

          const eligibleDist = disbursements
            .filter((d) => d.interestEffectiveFromCycleNumber <= cycle.cycleNumber)
            .reduce((s, d) => s + d.distributedAmountPaise, 0);
          const eligibleRepay = repayments
            .filter((r) => r.interestEffectFromCycleNumber <= cycle.cycleNumber)
            .reduce((s, r) => s + r.repaymentAmountPaise, 0);
          const openingPrincipalPaise = calculateFundOpeningPrincipal({
            eligibleDistributedPrincipalPaise: eligibleDist,
            eligibleRepaidPrincipalPaise: eligibleRepay,
          });

          if (openingPrincipalPaise <= 0) {
            skippedZeroPrincipalCount += 1;
            continue;
          }

          const activeVersion = this.resolveVersionForCycle(agreement, versions, cycle.cycleNumber);
          const calc = calculateCycleFundInterest({
            openingPrincipalPaise,
            interestType: activeVersion.interestType,
            rateBps: activeVersion.interestRateBps,
            fixedInterestPaise: activeVersion.fixedInterestPaise,
            referencePrincipalPaise: activeVersion.referencePrincipalPaise,
          });

          if (calc.roundedInterestPaise <= 0) {
            skippedZeroPrincipalCount += 1;
            continue;
          }

          const dueObjId = new Types.ObjectId();
          const interestDueCode = await generateNextFormattedCode(
            this.counterModel,
            'FUND_INTEREST_DUE',
            'FID',
            session,
          );

          const ledgerTx = await this.ledgerService.postTransaction(
            {
              transactionType: LedgerTransactionType.FUND_CHIT_INTEREST_ACCRUAL,
              effectiveDate: cycle.collectionDate,
              referenceType: LedgerReferenceType.FUND_INTEREST_DUE,
              referenceId: dueObjId.toString(),
              idempotencyKey: `FC_INT_ACC:${agreement._id.toString()}:${cycle.cycleNumber}`,
              termId: term._id.toString(),
              actorUserId,
              entries: [
                {
                  groupId: term.groupId.toString(),
                  termId: term._id.toString(),
                  accountCode: AccountCode.FUND_INTEREST_RECEIVABLE,
                  debitPaise: calc.roundedInterestPaise,
                  creditPaise: 0,
                },
                {
                  groupId: term.groupId.toString(),
                  termId: term._id.toString(),
                  accountCode: AccountCode.FUND_INTEREST_INCOME,
                  debitPaise: 0,
                  creditPaise: calc.roundedInterestPaise,
                },
              ],
            },
            session,
          );

          const deadline = calculateEffectivePaymentDeadline({
            collectionDate: cycle.collectionDate,
            normalWindowDays: term.normalPaymentWindowDays,
            extendedWindowDays: term.extendedPaymentWindowDays,
          });

          const [created] = await this.interestDueModel.create(
            [
              {
                _id: dueObjId,
                interestDueCode,
                fundAgreementId: agreement._id,
                groupId: agreement.groupId,
                termId: agreement.termId,
                enrollmentId: agreement.enrollmentId,
                memberId: agreement.memberId,
                interestCycleNumber: cycle.cycleNumber,
                cycleDate: cycle.collectionDate,
                openingPrincipalPaise,
                eligibleDistributedPrincipalPaise: eligibleDist,
                eligibleRepaidPrincipalPaise: eligibleRepay,
                interestType: activeVersion.interestType,
                appliedRateBps: activeVersion.interestRateBps,
                appliedFixedInterestPaise: activeVersion.fixedInterestPaise,
                referencePrincipalPaise: activeVersion.referencePrincipalPaise,
                rawInterestNumerator: calc.rawInterestNumerator,
                rawInterestDenominator: calc.rawInterestDenominator,
                roundedInterestPaise: calc.roundedInterestPaise,
                paidInterestPaise: 0,
                settlementAdjustmentPaise: 0,
                outstandingInterestPaise: calc.roundedInterestPaise,
                normalDueDate: deadline.normalDueDate,
                noPaymentExtendedDueDate: deadline.noPaymentExtendedDueDate,
                firstPartialPaymentDate: null,
                partialPaymentExtendedDueDate: null,
                effectivePaymentDeadline: deadline.effectivePaymentDeadline,
                penaltyStartDate: deadline.penaltyStartDate,
                termsVersion: activeVersion.termsVersion,
                calculationVersion: term.calculationVersion,
                status: SavingsObligationPaymentStatus.UNPAID,
                ledgerTransactionId: new Types.ObjectId(ledgerTx.id),
                generatedAt: this.clock.getNow(),
              },
            ],
            { session },
          );

          if (!created) {
            throw new Error('Failed to generate fund interest due.');
          }

          await this.auditService.record(
            {
              action: AuditAction.FUND_INTEREST_GENERATED,
              entityType: AuditEntityType.FUND_INTEREST_DUE,
              entityId: created._id.toString(),
              actorUserId,
              actorRole: UserRole.ADMIN,
              groupId: term.groupId.toString(),
              termId: term._id.toString(),
              enrollmentId: agreement.enrollmentId.toString(),
              afterState: {
                interestDueCode,
                interestCycleNumber: cycle.cycleNumber,
                openingPrincipalPaise,
                roundedInterestPaise: calc.roundedInterestPaise,
                termsVersion: activeVersion.termsVersion,
              },
            },
            session,
          );

          createdDues.push(created);
          generatedCount += 1;
        }
      }

      return {
        termId: term._id.toString(),
        generatedCount,
        skippedExistingCount,
        skippedZeroPrincipalCount,
        dues: createdDues.map((d) => this.toSafeInterestDue(d, todayIst)),
      };
    });
  }

  async findDues(
    query: FundInterestDueQueryDto,
    actor: AuthenticatedUser,
  ): Promise<PaginatedResult<SafeFundInterestDue>> {
    const { page, limit, skip } = normalizePagination(query.page, query.limit);
    const filter: FilterQuery<FundInterestDueDocument> = {};
    if (query.groupId) {
      filter.groupId = assertValidObjectId(query.groupId, 'group ID');
    }
    if (query.termId) {
      filter.termId = assertValidObjectId(query.termId, 'term ID');
    }
    if (query.enrollmentId) {
      filter.enrollmentId = assertValidObjectId(query.enrollmentId, 'enrollment ID');
    }
    if (query.fundAgreementId) {
      filter.fundAgreementId = assertValidObjectId(query.fundAgreementId, 'fundAgreementId');
    }
    if (query.memberId) {
      filter.memberId = assertValidObjectId(query.memberId, 'member ID');
    }
    if (query.status) {
      filter.status = query.status;
    }

    if (actor.role === UserRole.MEMBER) {
      const member = await this.commonService.resolveMemberForActorOrThrow(actor.userId);
      filter.memberId = member._id;
    }

    const todayIst = this.clock.getTodayIstIsoDate();
    const [docs, total] = await Promise.all([
      this.interestDueModel
        .find(filter)
        .sort({ interestCycleNumber: 1, createdAt: 1 })
        .skip(skip)
        .limit(limit)
        .exec(),
      this.interestDueModel.countDocuments(filter).exec(),
    ]);

    return {
      items: docs.map((d) => this.toSafeInterestDue(d, todayIst)),
      meta: buildPaginationMeta(page, limit, total),
      message: 'Fund interest dues retrieved successfully',
    };
  }

  async findMyDues(
    userId: string,
    query: FundInterestDueQueryDto,
  ): Promise<PaginatedResult<SafeFundInterestDue>> {
    const member = await this.commonService.resolveMemberForActorOrThrow(userId);
    return this.findDues({ ...query, memberId: member._id.toString() }, {
      userId,
      role: UserRole.ADMIN,
    } as AuthenticatedUser);
  }

  async findByAgreement(
    agreementId: string,
    query: FundInterestDueQueryDto,
    actor: AuthenticatedUser,
  ): Promise<PaginatedResult<SafeFundInterestDue>> {
    const objId = assertValidObjectId(agreementId, 'fund agreement ID');
    const agreement = await this.agreementModel.findById(objId).exec();
    if (!agreement) {
      throw new NotFoundException('Fund agreement not found.');
    }
    await this.commonService.assertMemberOwnership(actor, agreement.memberId, 'fund interest');
    return this.findDues({ ...query, fundAgreementId: agreement._id.toString() }, actor);
  }

  async findPaymentsByAgreement(
    agreementId: string,
    actor: AuthenticatedUser,
  ): Promise<Array<Record<string, unknown>>> {
    const objId = assertValidObjectId(agreementId, 'fund agreement ID');
    const agreement = await this.agreementModel.findById(objId).exec();
    if (!agreement) {
      throw new NotFoundException('Fund agreement not found.');
    }
    await this.commonService.assertMemberOwnership(actor, agreement.memberId, 'fund interest');

    const payments = await this.interestPaymentModel
      .find({ fundAgreementId: objId })
      .sort({ paymentDate: 1, createdAt: 1 })
      .exec();
    return payments.map((p) => ({
      id: p._id.toString(),
      paymentCode: p.paymentCode,
      paidAmountPaise: p.paidAmountPaise,
      paymentDate: p.paymentDate,
      paymentMethod: p.paymentMethod,
      allocationMethod: p.allocationMethod,
      referenceNumber: p.referenceNumber ?? null,
      ledgerTransactionId: p.ledgerTransactionId.toString(),
      receiptId: p.receiptId.toString(),
      recordedAt: p.recordedAt,
    }));
  }

  async previewInterestPayment(
    dto: PreviewFundInterestPaymentDto,
  ): Promise<Record<string, unknown>> {
    assertSafePositivePaise(dto.paidAmountPaise, 'paidAmountPaise');
    const agreementObjId = assertValidObjectId(dto.fundAgreementId, 'fundAgreementId');
    const agreement = await this.agreementModel.findById(agreementObjId).exec();
    if (!agreement) {
      throw new NotFoundException('Fund agreement not found.');
    }

    const method = dto.allocationMethod ?? AllocationMethod.OLDEST_FIRST;
    const planned = await this.planInterestAllocations(
      agreement._id,
      dto.paidAmountPaise,
      method,
      dto.allocations,
    );

    return {
      fundAgreementId: agreement._id.toString(),
      paidAmountPaise: dto.paidAmountPaise,
      allocationMethod: method,
      allocations: planned,
    };
  }

  async recordInterestPayment(
    dto: RecordFundInterestPaymentDto,
    idempotencyKeyHeader: string | undefined,
    actorUserId: string,
  ): Promise<Record<string, unknown>> {
    this.commonService.assertFundChitOperationsEnabled();
    const idempotencyKey = this.commonService.requireIdempotencyKey(idempotencyKeyHeader);
    assertSafePositivePaise(dto.paidAmountPaise, 'paidAmountPaise');
    this.commonService.assertClearedPaymentMethod(dto.paymentMethod, dto.chequeCleared);
    this.commonService.assertNotFutureBusinessDate(dto.paymentDate, 'paymentDate');

    const agreementObjId = assertValidObjectId(dto.fundAgreementId, 'fundAgreementId');
    const method = dto.allocationMethod ?? AllocationMethod.OLDEST_FIRST;
    const operationKey = `FC_INT_PAY:${agreementObjId.toString()}:${idempotencyKey}`;
    const requestHash = this.commonService.computeHash({
      fundAgreementId: agreementObjId.toString(),
      paidAmountPaise: dto.paidAmountPaise,
      paymentDate: dto.paymentDate,
      paymentMethod: dto.paymentMethod,
      allocationMethod: method,
      allocations: dto.allocations ?? null,
    });

    try {
      return await runInTransaction(this.connection, async (session) => {
        const existingIdem = await this.commonService.getIdempotencyRecord(operationKey, session);
        if (existingIdem) {
          if (existingIdem.requestHash !== requestHash) {
            throw new ConflictException(
              'Idempotency-Key was already used with a different interest payment payload.',
            );
          }
          return existingIdem.responseSnapshot;
        }

        const agreement = await this.agreementModel
          .findById(agreementObjId, null, { session })
          .exec();
        if (!agreement) {
          throw new NotFoundException('Fund agreement not found.');
        }

        const term = await this.commonService.acquireGroupAndTermLocksInSession(
          agreement.groupId.toString(),
          agreement.termId.toString(),
          session,
        );

        const [group, member] = await Promise.all([
          this.fcGroupModel.findById(agreement.groupId, null, { session }).exec(),
          this.memberModel.findById(agreement.memberId, null, { session }).exec(),
        ]);
        if (!group || !member) {
          throw new NotFoundException('Group or member not found.');
        }

        const planned = await this.planInterestAllocations(
          agreement._id,
          dto.paidAmountPaise,
          method,
          dto.allocations,
          session,
        );

        const payObjId = new Types.ObjectId();
        const paymentCode = await generateNextFormattedCode(
          this.counterModel,
          'FUND_INTEREST_PAYMENT',
          'FIP',
          session,
        );

        const ledgerTx = await this.ledgerService.postTransaction(
          {
            transactionType: LedgerTransactionType.FUND_CHIT_INTEREST_COLLECTION,
            effectiveDate: dto.paymentDate,
            referenceType: LedgerReferenceType.FUND_INTEREST_PAYMENT,
            referenceId: payObjId.toString(),
            idempotencyKey: `FC_INT_PAY_TXN:${payObjId.toString()}:${idempotencyKey}`,
            termId: term._id.toString(),
            actorUserId,
            entries: [
              {
                groupId: group._id.toString(),
                termId: term._id.toString(),
                accountCode: AccountCode.CASH_BANK,
                debitPaise: dto.paidAmountPaise,
                creditPaise: 0,
              },
              {
                groupId: group._id.toString(),
                termId: term._id.toString(),
                accountCode: AccountCode.FUND_INTEREST_RECEIVABLE,
                debitPaise: 0,
                creditPaise: dto.paidAmountPaise,
              },
            ],
          },
          session,
        );

        for (const item of planned) {
          const due = await this.interestDueModel
            .findById(item.interestDueId, null, { session })
            .exec();
          if (!due) {
            throw new NotFoundException(`Interest due ${item.interestDueId} not found.`);
          }

          const wasZeroPaid = due.paidInterestPaise === 0;
          const newPaid = due.paidInterestPaise + item.allocatedAmountPaise;
          const newOutstanding = due.roundedInterestPaise - newPaid - due.settlementAdjustmentPaise;
          const isNowPartial = newOutstanding > 0;

          if (wasZeroPaid && isNowPartial && !due.firstPartialPaymentDate) {
            const deadline = calculateEffectivePaymentDeadline({
              collectionDate: due.cycleDate,
              normalWindowDays: term.normalPaymentWindowDays,
              extendedWindowDays: term.extendedPaymentWindowDays,
              existingFirstPartialPaymentDate: null,
              existingEffectiveDeadline: due.effectivePaymentDeadline,
              newPartialPaymentDate: dto.paymentDate,
            });
            due.firstPartialPaymentDate = dto.paymentDate;
            due.partialPaymentExtendedDueDate = deadline.partialPaymentExtendedDueDate;
            due.effectivePaymentDeadline = deadline.effectivePaymentDeadline;
            due.penaltyStartDate = deadline.penaltyStartDate;
            if (deadline.requiresLatePaymentAdminReview) {
              due.latePaymentReviewStatus = LateReviewStatus.REVIEW_REQUIRED;
            }
          }

          due.paidInterestPaise = newPaid;
          due.outstandingInterestPaise = newOutstanding;
          due.status =
            newOutstanding === 0
              ? SavingsObligationPaymentStatus.PAID
              : SavingsObligationPaymentStatus.PARTIALLY_PAID;
          await due.save({ session });

          await this.allocationModel.create(
            [
              {
                interestPaymentId: payObjId,
                interestDueId: due._id,
                fundAgreementId: agreement._id,
                interestCycleNumber: due.interestCycleNumber,
                allocatedAmountPaise: item.allocatedAmountPaise,
              },
            ],
            { session },
          );
        }

        const receipt = await this.receiptsService.issueFundChitVoucherInSession(
          {
            receiptType: ReceiptType.FUND_CHIT_INTEREST_RECEIPT,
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
            amountPaise: dto.paidAmountPaise,
            transactionDate: dto.paymentDate,
            paymentMethod: dto.paymentMethod,
            referenceNumber: dto.referenceNumber ? dto.referenceNumber.trim() : null,
            ledgerTransactionId: ledgerTx.id,
            voucherSnapshot: {
              agreementCode: agreement.agreementCode,
              allocationMethod: method,
              allocations: planned,
            },
            actorUserId,
          },
          session,
        );

        const [createdPay] = await this.interestPaymentModel.create(
          [
            {
              _id: payObjId,
              paymentCode,
              fundAgreementId: agreement._id,
              groupId: group._id,
              termId: term._id,
              enrollmentId: agreement.enrollmentId,
              memberId: member._id,
              paidAmountPaise: dto.paidAmountPaise,
              paymentDate: dto.paymentDate,
              paymentMethod: dto.paymentMethod,
              referenceNumber: dto.referenceNumber ? dto.referenceNumber.trim() : null,
              allocationMethod: method,
              notes: dto.notes ? dto.notes.trim() : null,
              idempotencyKey,
              ledgerTransactionId: new Types.ObjectId(ledgerTx.id),
              receiptId: new Types.ObjectId(receipt.id),
              recordedBy: new Types.ObjectId(actorUserId),
              recordedAt: this.clock.getNow(),
            },
          ],
          { session },
        );

        if (!createdPay) {
          throw new Error('Failed to record fund interest payment.');
        }

        await this.auditService.record(
          {
            action: AuditAction.FUND_INTEREST_PAYMENT_RECORDED,
            entityType: AuditEntityType.FUND_INTEREST_PAYMENT,
            entityId: createdPay._id.toString(),
            actorUserId,
            actorRole: UserRole.ADMIN,
            groupId: group._id.toString(),
            termId: term._id.toString(),
            enrollmentId: agreement.enrollmentId.toString(),
            afterState: {
              paymentCode,
              paidAmountPaise: dto.paidAmountPaise,
              ledgerTransactionId: ledgerTx.id,
              receiptId: receipt.id,
            },
          },
          session,
        );

        const response = {
          id: createdPay._id.toString(),
          paymentCode,
          fundAgreementId: agreement._id.toString(),
          paidAmountPaise: dto.paidAmountPaise,
          paymentDate: dto.paymentDate,
          paymentMethod: dto.paymentMethod,
          allocationMethod: method,
          ledgerTransactionId: ledgerTx.id,
          receiptId: receipt.id,
          allocations: planned,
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
              'Idempotency-Key conflict with different interest payment payload.',
            );
          }
          return persisted.responseSnapshot;
        }
        throw new ConflictException('Duplicate fund interest payment blocked.');
      }
      throw error;
    }
  }

  private async planInterestAllocations(
    agreementId: Types.ObjectId,
    paidAmountPaise: number,
    method: AllocationMethod,
    manualItems?: Array<{ interestDueId: string; allocatedAmountPaise: number }>,
    session?: ClientSession,
  ): Promise<
    Array<{
      interestDueId: string;
      interestCycleNumber: number;
      allocatedAmountPaise: number;
    }>
  > {
    if (method === AllocationMethod.OLDEST_THEN_ADVANCE) {
      throw new BadRequestException(
        'Advance allocation is not supported for fund interest payments.',
      );
    }

    const dues = await this.interestDueModel
      .find(
        {
          fundAgreementId: agreementId,
          outstandingInterestPaise: { $gt: 0 },
        },
        null,
        session ? { session } : undefined,
      )
      .sort({ interestCycleNumber: 1 })
      .exec();

    const dueMap = new Map(dues.map((d) => [d._id.toString(), d]));

    if (method === AllocationMethod.MANUAL) {
      if (!manualItems || manualItems.length === 0) {
        throw new BadRequestException('MANUAL allocation requires allocations array.');
      }
      let sum = 0;
      const seen = new Set<string>();
      const planned: Array<{
        interestDueId: string;
        interestCycleNumber: number;
        allocatedAmountPaise: number;
      }> = [];

      for (const item of manualItems) {
        assertSafePositivePaise(item.allocatedAmountPaise, 'allocatedAmountPaise');
        if (seen.has(item.interestDueId)) {
          throw new BadRequestException(`Duplicate interestDueId "${item.interestDueId}".`);
        }
        seen.add(item.interestDueId);

        const due = dueMap.get(item.interestDueId);
        if (!due) {
          throw new NotFoundException(
            `Outstanding interest due "${item.interestDueId}" not found on agreement.`,
          );
        }
        if (item.allocatedAmountPaise > due.outstandingInterestPaise) {
          throw new ConflictException(
            `Allocated amount (${item.allocatedAmountPaise}) exceeds outstanding interest (${due.outstandingInterestPaise}) for cycle ${due.interestCycleNumber}.`,
          );
        }
        sum += item.allocatedAmountPaise;
        planned.push({
          interestDueId: due._id.toString(),
          interestCycleNumber: due.interestCycleNumber,
          allocatedAmountPaise: item.allocatedAmountPaise,
        });
      }

      if (sum !== paidAmountPaise) {
        throw new BadRequestException(
          `Interest allocation sum (${sum}) must equal paidAmountPaise (${paidAmountPaise}).`,
        );
      }
      return planned;
    }

    // OLDEST_FIRST
    let remaining = paidAmountPaise;
    const planned: Array<{
      interestDueId: string;
      interestCycleNumber: number;
      allocatedAmountPaise: number;
    }> = [];

    for (const due of dues) {
      if (remaining <= 0) {
        break;
      }
      const alloc = Math.min(remaining, due.outstandingInterestPaise);
      remaining -= alloc;
      planned.push({
        interestDueId: due._id.toString(),
        interestCycleNumber: due.interestCycleNumber,
        allocatedAmountPaise: alloc,
      });
    }

    if (remaining > 0) {
      throw new BadRequestException(
        `Excess fund interest payment of ${remaining} paise exceeds total outstanding interest (overpayment and automatic principal repayment are prohibited).`,
      );
    }

    return planned;
  }

  private resolveVersionForCycle(
    agreement: FundAgreementDocument,
    versions: FundAgreementVersionDocument[],
    cycleNumber: number,
  ): {
    termsVersion: number;
    interestType: FundAgreementDocument['interestType'];
    interestRateBps: number | null;
    fixedInterestPaise: number | null;
    referencePrincipalPaise: number | null;
  } {
    let chosen = {
      termsVersion: 1,
      interestType: agreement.interestType,
      interestRateBps: agreement.interestRateBps ?? null,
      fixedInterestPaise: agreement.originalFixedInterestPaise ?? null,
      referencePrincipalPaise: agreement.fixedInterestReferencePrincipalPaise ?? null,
    };

    for (const v of versions) {
      if (v.effectiveFromCycleNumber <= cycleNumber) {
        chosen = {
          termsVersion: v.termsVersion,
          interestType: v.interestType,
          interestRateBps: v.interestRateBps ?? null,
          fixedInterestPaise: v.fixedInterestPaise ?? null,
          referencePrincipalPaise: v.referencePrincipalPaise ?? null,
        };
      }
    }

    return chosen;
  }

  toSafeInterestDue(doc: FundInterestDueDocument, todayIst: string): SafeFundInterestDue {
    const isOverdue =
      doc.outstandingInterestPaise > 0 &&
      doc.status !== SavingsObligationPaymentStatus.SETTLED_BY_ADJUSTMENT &&
      todayIst > doc.effectivePaymentDeadline;

    return {
      id: doc._id.toString(),
      interestDueCode: doc.interestDueCode,
      fundAgreementId: doc.fundAgreementId.toString(),
      groupId: doc.groupId.toString(),
      termId: doc.termId.toString(),
      enrollmentId: doc.enrollmentId.toString(),
      memberId: doc.memberId.toString(),
      interestCycleNumber: doc.interestCycleNumber,
      cycleDate: doc.cycleDate,
      openingPrincipalPaise: doc.openingPrincipalPaise,
      eligibleDistributedPrincipalPaise: doc.eligibleDistributedPrincipalPaise,
      eligibleRepaidPrincipalPaise: doc.eligibleRepaidPrincipalPaise,
      roundedInterestPaise: doc.roundedInterestPaise,
      paidInterestPaise: doc.paidInterestPaise,
      settlementAdjustmentPaise: doc.settlementAdjustmentPaise,
      outstandingInterestPaise: doc.outstandingInterestPaise,
      normalDueDate: doc.normalDueDate,
      noPaymentExtendedDueDate: doc.noPaymentExtendedDueDate,
      firstPartialPaymentDate: doc.firstPartialPaymentDate ?? null,
      partialPaymentExtendedDueDate: doc.partialPaymentExtendedDueDate ?? null,
      effectivePaymentDeadline: doc.effectivePaymentDeadline,
      penaltyStartDate: doc.penaltyStartDate,
      termsVersion: doc.termsVersion,
      status: doc.status,
      isOverdue,
      latePaymentReviewStatus: doc.latePaymentReviewStatus,
      ledgerTransactionId: doc.ledgerTransactionId.toString(),
      generatedAt: doc.generatedAt,
    };
  }
}
