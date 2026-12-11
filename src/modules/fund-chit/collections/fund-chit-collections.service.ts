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
  FundChitCycle,
  FundChitCycleDocument,
} from '@/modules/fund-chit/calendar/schemas/fund-chit-cycle.schema';
import {
  FundChitPaymentQueryDto,
  PreviewFundChitPaymentDto,
  RecordFundChitPaymentDto,
} from '@/modules/fund-chit/collections/dto/fund-chit-payment.dto';
import {
  FundChitPaymentAllocation,
  FundChitPaymentAllocationDocument,
} from '@/modules/fund-chit/collections/schemas/fund-chit-payment-allocation.schema';
import {
  FundChitPayment,
  FundChitPaymentDocument,
} from '@/modules/fund-chit/collections/schemas/fund-chit-payment.schema';
import {
  AllocationMethod,
  FundChitEnrollmentStatus,
  FundChitTermStatus,
  LateReviewStatus,
  SavingsObligationPaymentStatus,
} from '@/modules/fund-chit/common/enums/fund-chit.enum';
import { FundChitCommonService } from '@/modules/fund-chit/common/services/fund-chit-common.service';
import { calculateEffectivePaymentDeadline } from '@/modules/fund-chit/common/utils/payment-window.util';
import {
  FundChitEnrollment,
  FundChitEnrollmentDocument,
} from '@/modules/fund-chit/enrollments/schemas/fund-chit-enrollment.schema';
import {
  FundChitGroup,
  FundChitGroupDocument,
} from '@/modules/fund-chit/groups/schemas/fund-chit-group.schema';
import { FundChitObligationsService } from '@/modules/fund-chit/obligations/fund-chit-obligations.service';
import {
  FundChitObligation,
  FundChitObligationDocument,
} from '@/modules/fund-chit/obligations/schemas/fund-chit-obligation.schema';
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
import { MemberStatus } from '@/modules/members/enums/member-status.enum';
import { Member, MemberDocument } from '@/modules/members/schemas/member.schema';
import { PaymentMethod, PaymentStatus } from '@/modules/payments/enums/payment.enum';
import { ReceiptType } from '@/modules/receipts/enums/receipt-status.enum';
import { ReceiptsService } from '@/modules/receipts/receipts.service';
import { UserRole } from '@/modules/users/enums/user-role.enum';

export interface ProposedAllocationRow {
  obligationId: string | null;
  cycleNumber: number;
  collectionDate: string;
  allocatedAmountPaise: number;
  isAdvanceAllocation: boolean;
  resultingOutstandingPaise: number;
}

export interface SafeFundChitPayment {
  id: string;
  paymentCode: string;
  groupId: string;
  termId: string;
  memberId: string;
  enrollmentId: string;
  receivedAmountPaise: number;
  paymentDate: string;
  paymentMethod: PaymentMethod;
  referenceNumber: string | null;
  allocationMethod: AllocationMethod;
  notes: string | null;
  status: PaymentStatus;
  ledgerTransactionId: string;
  receiptId: string;
  recordedBy: string;
  recordedAt: Date;
  createdAt: Date;
  allocations?: Array<{
    obligationId: string;
    cycleNumber: number;
    allocatedAmountPaise: number;
    isAdvanceAllocation: boolean;
  }>;
}

@Injectable()
export class FundChitCollectionsService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(FundChitPayment.name)
    private readonly paymentModel: Model<FundChitPaymentDocument>,
    @InjectModel(FundChitPaymentAllocation.name)
    private readonly allocationModel: Model<FundChitPaymentAllocationDocument>,
    @InjectModel(FundChitEnrollment.name)
    private readonly enrollmentModel: Model<FundChitEnrollmentDocument>,
    @InjectModel(FundChitTerm.name) private readonly termModel: Model<FundChitTermDocument>,
    @InjectModel(FundChitGroup.name) private readonly fcGroupModel: Model<FundChitGroupDocument>,
    @InjectModel(FundChitCycle.name) private readonly cycleModel: Model<FundChitCycleDocument>,
    @InjectModel(FundChitObligation.name)
    private readonly obligationModel: Model<FundChitObligationDocument>,
    @InjectModel(Member.name) private readonly memberModel: Model<MemberDocument>,
    @InjectModel(Counter.name) private readonly counterModel: Model<CounterDocument>,
    private readonly commonService: FundChitCommonService,
    private readonly obligationsService: FundChitObligationsService,
    private readonly ledgerService: LedgerService,
    private readonly receiptsService: ReceiptsService,
    private readonly auditService: AuditService,
    private readonly clock: BusinessClockService,
  ) {}

  async preview(dto: PreviewFundChitPaymentDto): Promise<{
    enrollmentId: string;
    receivedAmountPaise: number;
    paymentDate: string;
    allocationMethod: AllocationMethod;
    allocations: ProposedAllocationRow[];
  }> {
    assertSafePositivePaise(dto.receivedAmountPaise, 'receivedAmountPaise');
    const enrollmentObjId = assertValidObjectId(dto.enrollmentId, 'enrollment ID');
    const enrollment = await this.enrollmentModel.findById(enrollmentObjId).exec();
    if (!enrollment) {
      throw new NotFoundException('Fund Chit enrollment not found.');
    }

    const term = await this.termModel.findById(enrollment.termId).exec();
    if (!term) {
      throw new NotFoundException('Fund Chit term not found.');
    }
    this.assertPaymentAllowedForTermAndEnrollment(term, enrollment);

    const allocationMethod = dto.allocationMethod ?? term.defaultAllocationMethod;
    const allocations = await this.planAllocations(
      term,
      enrollment,
      dto.receivedAmountPaise,
      dto.paymentDate,
      allocationMethod,
      dto.allocations,
    );

    return {
      enrollmentId: enrollment._id.toString(),
      receivedAmountPaise: dto.receivedAmountPaise,
      paymentDate: dto.paymentDate,
      allocationMethod,
      allocations,
    };
  }

  async recordPayment(
    dto: RecordFundChitPaymentDto,
    idempotencyKeyHeader: string | undefined,
    actorUserId: string,
  ): Promise<SafeFundChitPayment> {
    this.commonService.assertFundChitOperationsEnabled();
    const idempotencyKey = this.commonService.requireIdempotencyKey(idempotencyKeyHeader);
    assertSafePositivePaise(dto.receivedAmountPaise, 'receivedAmountPaise');
    this.commonService.assertClearedPaymentMethod(dto.paymentMethod, dto.chequeCleared);
    this.commonService.assertNotFutureBusinessDate(dto.paymentDate, 'paymentDate');

    const enrollmentObjId = assertValidObjectId(dto.enrollmentId, 'enrollment ID');
    const operationKey = `FC_SAV_PAY:${idempotencyKey}`;
    const requestHash = this.commonService.computeHash({
      enrollmentId: enrollmentObjId.toString(),
      receivedAmountPaise: dto.receivedAmountPaise,
      paymentDate: dto.paymentDate,
      paymentMethod: dto.paymentMethod,
      allocationMethod: dto.allocationMethod ?? null,
      allocations: dto.allocations ?? null,
      referenceNumber: dto.referenceNumber ?? null,
    });

    try {
      return await runInTransaction(this.connection, async (session) => {
        const existingIdem = await this.commonService.getIdempotencyRecord(operationKey, session);
        if (existingIdem) {
          if (existingIdem.requestHash !== requestHash) {
            throw new ConflictException(
              'Idempotency-Key was already used with a different savings payment payload.',
            );
          }
          const existing = await this.paymentModel
            .findById(String(existingIdem.responseSnapshot.paymentId), null, { session })
            .exec();
          if (existing) {
            const allocs = await this.allocationModel
              .find({ paymentId: existing._id }, null, { session })
              .exec();
            return this.toSafePayment(existing, allocs);
          }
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
        this.assertPaymentAllowedForTermAndEnrollment(term, enrollment);

        const [group, member] = await Promise.all([
          this.fcGroupModel.findById(enrollment.groupId, null, { session }).exec(),
          this.memberModel.findById(enrollment.memberId, null, { session }).exec(),
        ]);
        if (!group || !member || member.status !== MemberStatus.ACTIVE) {
          throw new BadRequestException('Group or member is missing or inactive.');
        }

        const allocationMethod = dto.allocationMethod ?? term.defaultAllocationMethod;
        const planned = await this.planAllocations(
          term,
          enrollment,
          dto.receivedAmountPaise,
          dto.paymentDate,
          allocationMethod,
          dto.allocations,
          session,
        );

        const paymentObjId = new Types.ObjectId();
        const paymentCode = await generateNextFormattedCode(
          this.counterModel,
          'FUND_CHIT_PAYMENT',
          'FCP',
          session,
        );

        const ledgerTx = await this.ledgerService.postTransaction(
          {
            transactionType: LedgerTransactionType.FUND_CHIT_SAVINGS_COLLECTION,
            effectiveDate: dto.paymentDate,
            referenceType: LedgerReferenceType.FUND_CHIT_PAYMENT,
            referenceId: paymentObjId.toString(),
            idempotencyKey: `FC_SAV_PAY_TXN:${paymentObjId.toString()}:${idempotencyKey}`,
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
                accountCode: AccountCode.MEMBER_SAVINGS_LIABILITY,
                debitPaise: 0,
                creditPaise: dto.receivedAmountPaise,
              },
            ],
          },
          session,
        );

        const createdAllocations: FundChitPaymentAllocationDocument[] = [];
        const receiptAllocSnapshot = [];

        for (const row of planned) {
          const obl = await this.obligationsService.ensureObligationForCycleInSession(
            term,
            enrollment,
            row.cycleNumber,
            session,
          );

          if (row.allocatedAmountPaise > obl.outstandingAmountPaise) {
            throw new ConflictException(
              `Allocated amount (${row.allocatedAmountPaise} paise) exceeds outstanding (${obl.outstandingAmountPaise} paise) for cycle ${obl.cycleNumber}.`,
            );
          }

          const wasZeroPaid = obl.paidAmountPaise === 0;
          const newPaid = obl.paidAmountPaise + row.allocatedAmountPaise;
          const newOutstanding = obl.scheduledAmountPaise - newPaid - obl.settlementAdjustmentPaise;
          const isNowPartial = newOutstanding > 0;

          if (wasZeroPaid && isNowPartial && !obl.firstPartialPaymentDate) {
            const deadline = calculateEffectivePaymentDeadline({
              collectionDate: obl.collectionDate,
              normalWindowDays: term.normalPaymentWindowDays,
              extendedWindowDays: term.extendedPaymentWindowDays,
              existingFirstPartialPaymentDate: null,
              existingEffectiveDeadline: obl.effectivePaymentDeadline,
              newPartialPaymentDate: dto.paymentDate,
            });
            obl.firstPartialPaymentDate = dto.paymentDate;
            obl.partialPaymentExtendedDueDate = deadline.partialPaymentExtendedDueDate;
            obl.effectivePaymentDeadline = deadline.effectivePaymentDeadline;
            obl.penaltyStartDate = deadline.penaltyStartDate;
            if (deadline.requiresLatePaymentAdminReview) {
              obl.latePaymentReviewStatus = LateReviewStatus.REVIEW_REQUIRED;
            }
          }

          obl.paidAmountPaise = newPaid;
          obl.outstandingAmountPaise = newOutstanding;
          obl.paymentStatus =
            newOutstanding === 0
              ? SavingsObligationPaymentStatus.PAID
              : SavingsObligationPaymentStatus.PARTIALLY_PAID;
          await obl.save({ session });

          const [allocDoc] = await this.allocationModel.create(
            [
              {
                paymentId: paymentObjId,
                obligationId: obl._id,
                enrollmentId: enrollment._id,
                cycleNumber: obl.cycleNumber,
                allocatedAmountPaise: row.allocatedAmountPaise,
                isAdvanceAllocation: row.isAdvanceAllocation,
              },
            ],
            { session },
          );
          if (!allocDoc) {
            throw new Error('Failed to create savings payment allocation.');
          }
          createdAllocations.push(allocDoc);

          receiptAllocSnapshot.push({
            obligationId: obl._id.toString(),
            obligationCode: obl.obligationCode,
            enrollmentId: enrollment._id.toString(),
            enrollmentCode: enrollment.enrollmentCode,
            enrollmentNumber: enrollment.enrollmentNumber,
            monthNumber: obl.cycleNumber,
            obligationMonth: obl.collectionDate.slice(0, 7),
            allocatedAmountPaise: row.allocatedAmountPaise,
          });
        }

        const receipt = await this.receiptsService.issueFundChitVoucherInSession(
          {
            receiptType: ReceiptType.FUND_CHIT_SAVINGS_RECEIPT,
            fundChitTransactionId: paymentObjId.toString(),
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
            allocationSnapshot: receiptAllocSnapshot,
            voucherSnapshot: {
              enrollmentCode: enrollment.enrollmentCode,
              termCode: term.termCode,
              allocationMethod,
              cycles: planned.map((p) => ({
                cycleNumber: p.cycleNumber,
                allocatedAmountPaise: p.allocatedAmountPaise,
                isAdvanceAllocation: p.isAdvanceAllocation,
              })),
            },
            actorUserId,
          },
          session,
        );

        const now = this.clock.getNow();
        const [createdPayment] = await this.paymentModel.create(
          [
            {
              _id: paymentObjId,
              paymentCode,
              groupId: group._id,
              termId: term._id,
              memberId: member._id,
              enrollmentId: enrollment._id,
              receivedAmountPaise: dto.receivedAmountPaise,
              paymentDate: dto.paymentDate,
              paymentMethod: dto.paymentMethod,
              referenceNumber: dto.referenceNumber ? dto.referenceNumber.trim() : null,
              allocationMethod,
              notes: dto.notes ? dto.notes.trim() : null,
              status: PaymentStatus.CONFIRMED,
              idempotencyKey,
              ledgerTransactionId: new Types.ObjectId(ledgerTx.id),
              receiptId: new Types.ObjectId(receipt.id),
              recordedBy: new Types.ObjectId(actorUserId),
              recordedAt: now,
            },
          ],
          { session },
        );

        if (!createdPayment) {
          throw new Error('Failed to create Fund Chit savings payment.');
        }

        await this.auditService.record(
          {
            action: AuditAction.FUND_CHIT_PAYMENT_RECORDED,
            entityType: AuditEntityType.FUND_CHIT_PAYMENT,
            entityId: createdPayment._id.toString(),
            actorUserId,
            actorRole: UserRole.ADMIN,
            groupId: group._id.toString(),
            termId: term._id.toString(),
            enrollmentId: enrollment._id.toString(),
            afterState: {
              paymentCode,
              receivedAmountPaise: dto.receivedAmountPaise,
              paymentDate: dto.paymentDate,
              allocationMethod,
              cyclesAllocated: planned.map((p) => p.cycleNumber),
              ledgerTransactionId: ledgerTx.id,
              receiptId: receipt.id,
            },
          },
          session,
        );

        await this.commonService.saveIdempotencyRecord(
          operationKey,
          requestHash,
          { paymentId: createdPayment._id.toString() },
          session,
        );

        return this.toSafePayment(createdPayment, createdAllocations);
      });
    } catch (error: unknown) {
      if (isMongoDuplicateKeyError(error)) {
        const persisted = await this.commonService.getIdempotencyRecord(operationKey);
        if (persisted) {
          if (persisted.requestHash !== requestHash) {
            throw new ConflictException('Idempotency-Key conflict with different payment payload.');
          }
          const existing = await this.paymentModel
            .findById(String(persisted.responseSnapshot.paymentId))
            .exec();
          if (existing) {
            const allocs = await this.allocationModel.find({ paymentId: existing._id }).exec();
            return this.toSafePayment(existing, allocs);
          }
        }
        throw new ConflictException('Duplicate Fund Chit savings payment blocked.');
      }
      throw error;
    }
  }

  async findAll(query: FundChitPaymentQueryDto): Promise<PaginatedResult<SafeFundChitPayment>> {
    const { page, limit, skip } = normalizePagination(query.page, query.limit);
    const filter: FilterQuery<FundChitPaymentDocument> = {};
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

    const [docs, total] = await Promise.all([
      this.paymentModel
        .find(filter)
        .sort({ paymentDate: -1, createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .exec(),
      this.paymentModel.countDocuments(filter).exec(),
    ]);

    return {
      items: docs.map((d) => this.toSafePayment(d)),
      meta: buildPaginationMeta(page, limit, total),
      message: 'Fund Chit savings payments retrieved successfully',
    };
  }

  async findMine(
    userId: string,
    query: FundChitPaymentQueryDto,
  ): Promise<PaginatedResult<SafeFundChitPayment>> {
    const member = await this.commonService.resolveMemberForActorOrThrow(userId);
    return this.findAll({ ...query, memberId: member._id.toString() });
  }

  async findById(paymentId: string, actor: AuthenticatedUser): Promise<SafeFundChitPayment> {
    const objectId = assertValidObjectId(paymentId, 'payment ID');
    const doc = await this.paymentModel.findById(objectId).exec();
    if (!doc) {
      throw new NotFoundException('Fund Chit savings payment not found.');
    }
    await this.commonService.assertMemberOwnership(actor, doc.memberId, 'payments');
    const allocs = await this.allocationModel.find({ paymentId: doc._id }).exec();
    return this.toSafePayment(doc, allocs);
  }

  private assertPaymentAllowedForTermAndEnrollment(
    term: FundChitTermDocument,
    enrollment: FundChitEnrollmentDocument,
  ): void {
    if (
      term.status !== FundChitTermStatus.ACTIVE &&
      term.status !== FundChitTermStatus.MATURED &&
      term.status !== FundChitTermStatus.SETTLEMENT_IN_PROGRESS
    ) {
      throw new BadRequestException(
        `Savings payments are not permitted when term is in ${term.status} status.`,
      );
    }
    if (
      enrollment.status !== FundChitEnrollmentStatus.ACTIVE &&
      enrollment.status !== FundChitEnrollmentStatus.MATURED &&
      enrollment.status !== FundChitEnrollmentStatus.SETTLEMENT_PENDING
    ) {
      throw new BadRequestException(
        `Savings payments are not permitted for enrollment in ${enrollment.status} status.`,
      );
    }
  }

  private async planAllocations(
    term: FundChitTermDocument,
    enrollment: FundChitEnrollmentDocument,
    receivedAmountPaise: number,
    paymentDate: string,
    allocationMethod: AllocationMethod,
    manualItems?: Array<{
      obligationId?: string;
      cycleNumber?: number;
      allocatedAmountPaise: number;
    }>,
    session?: ClientSession,
  ): Promise<ProposedAllocationRow[]> {
    const [cycles, existingObligations] = await Promise.all([
      this.cycleModel
        .find(
          { termId: term._id, isContinuationCycle: false },
          null,
          session ? { session } : undefined,
        )
        .sort({ cycleNumber: 1 })
        .exec(),
      this.obligationModel
        .find({ enrollmentId: enrollment._id }, null, session ? { session } : undefined)
        .sort({ cycleNumber: 1 })
        .exec(),
    ]);

    const cycleByNumber = new Map(cycles.map((c) => [c.cycleNumber, c]));
    const oblById = new Map(existingObligations.map((o) => [o._id.toString(), o]));
    const oblByCycle = new Map(existingObligations.map((o) => [o.cycleNumber, o]));

    if (allocationMethod === AllocationMethod.MANUAL) {
      if (!manualItems || manualItems.length === 0) {
        throw new BadRequestException('MANUAL allocation requires non-empty allocations array.');
      }

      let sum = 0;
      const seenCycles = new Set<number>();
      const planned: ProposedAllocationRow[] = [];

      for (const item of manualItems) {
        assertSafePositivePaise(item.allocatedAmountPaise, 'allocatedAmountPaise');
        let targetCycleNumber: number;
        let existingObl: FundChitObligationDocument | undefined;

        if (item.obligationId) {
          existingObl = oblById.get(item.obligationId);
          if (!existingObl) {
            throw new NotFoundException(
              `Obligation "${item.obligationId}" not found on enrollment ${enrollment.enrollmentCode}.`,
            );
          }
          targetCycleNumber = existingObl.cycleNumber;
        } else if (item.cycleNumber !== undefined) {
          if (item.cycleNumber < 1 || item.cycleNumber > term.durationCycles) {
            throw new BadRequestException(
              `cycleNumber ${item.cycleNumber} is outside term duration (1..${term.durationCycles}).`,
            );
          }
          targetCycleNumber = item.cycleNumber;
          existingObl = oblByCycle.get(targetCycleNumber);
        } else {
          throw new BadRequestException(
            'Each manual allocation must provide either obligationId or cycleNumber.',
          );
        }

        if (seenCycles.has(targetCycleNumber)) {
          throw new BadRequestException(
            `Duplicate allocation for cycle ${targetCycleNumber} is not allowed.`,
          );
        }
        seenCycles.add(targetCycleNumber);

        const cycleDoc = cycleByNumber.get(targetCycleNumber);
        if (!cycleDoc) {
          throw new NotFoundException(`Cycle ${targetCycleNumber} not found in term calendar.`);
        }

        const currentOutstanding = existingObl
          ? existingObl.outstandingAmountPaise
          : enrollment.savingsAmountPaise;
        if (item.allocatedAmountPaise > currentOutstanding) {
          throw new BadRequestException(
            `Allocated amount (${item.allocatedAmountPaise} paise) exceeds outstanding (${currentOutstanding} paise) for cycle ${targetCycleNumber}.`,
          );
        }

        sum += item.allocatedAmountPaise;
        planned.push({
          obligationId: existingObl ? existingObl._id.toString() : null,
          cycleNumber: targetCycleNumber,
          collectionDate: cycleDoc.collectionDate,
          allocatedAmountPaise: item.allocatedAmountPaise,
          isAdvanceAllocation: cycleDoc.collectionDate > paymentDate,
          resultingOutstandingPaise: currentOutstanding - item.allocatedAmountPaise,
        });
      }

      if (sum !== receivedAmountPaise) {
        throw new BadRequestException(
          `Allocation sum (${sum} paise) must exactly equal receivedAmountPaise (${receivedAmountPaise} paise).`,
        );
      }
      return planned;
    }

    // Automatic allocation: OLDEST_FIRST (due/existing obligations) or OLDEST_THEN_ADVANCE
    const includeAdvance = allocationMethod === AllocationMethod.OLDEST_THEN_ADVANCE;
    let remaining = receivedAmountPaise;
    const planned: ProposedAllocationRow[] = [];

    for (const cycle of cycles) {
      if (remaining <= 0) {
        break;
      }
      const existingObl = oblByCycle.get(cycle.cycleNumber);
      const isDueOrExisting = Boolean(existingObl) || cycle.collectionDate <= paymentDate;

      if (!isDueOrExisting && !includeAdvance) {
        continue;
      }

      const currentOutstanding = existingObl
        ? existingObl.outstandingAmountPaise
        : enrollment.savingsAmountPaise;
      if (currentOutstanding <= 0) {
        continue;
      }

      const allocate = Math.min(remaining, currentOutstanding);
      remaining -= allocate;

      planned.push({
        obligationId: existingObl ? existingObl._id.toString() : null,
        cycleNumber: cycle.cycleNumber,
        collectionDate: cycle.collectionDate,
        allocatedAmountPaise: allocate,
        isAdvanceAllocation: cycle.collectionDate > paymentDate,
        resultingOutstandingPaise: currentOutstanding - allocate,
      });
    }

    if (remaining > 0) {
      throw new BadRequestException(
        `Excess payment of ${remaining} paise exceeds total eligible obligations for this enrollment (unallocated wallet balances are not permitted).`,
      );
    }

    return planned;
  }

  toSafePayment(
    doc: FundChitPaymentDocument,
    allocations?: FundChitPaymentAllocationDocument[],
  ): SafeFundChitPayment {
    return {
      id: doc._id.toString(),
      paymentCode: doc.paymentCode,
      groupId: doc.groupId.toString(),
      termId: doc.termId.toString(),
      memberId: doc.memberId.toString(),
      enrollmentId: doc.enrollmentId.toString(),
      receivedAmountPaise: doc.receivedAmountPaise,
      paymentDate: doc.paymentDate,
      paymentMethod: doc.paymentMethod,
      referenceNumber: doc.referenceNumber ?? null,
      allocationMethod: doc.allocationMethod,
      notes: doc.notes ?? null,
      status: doc.status,
      ledgerTransactionId: doc.ledgerTransactionId.toString(),
      receiptId: doc.receiptId.toString(),
      recordedBy: doc.recordedBy.toString(),
      recordedAt: doc.recordedAt,
      createdAt: doc.createdAt,
      ...(allocations
        ? {
            allocations: allocations.map((a) => ({
              obligationId: a.obligationId.toString(),
              cycleNumber: a.cycleNumber,
              allocatedAmountPaise: a.allocatedAmountPaise,
              isAdvanceAllocation: a.isAdvanceAllocation,
            })),
          }
        : {}),
    };
  }
}
