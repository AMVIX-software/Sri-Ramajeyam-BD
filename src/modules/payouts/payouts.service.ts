import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
  UnprocessableEntityException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, FilterQuery, Model, Types } from 'mongoose';
import { PaginatedResult } from '@/common/interceptors/response.interceptor';
import {
  Counter,
  CounterDocument,
  generateNextFormattedCode,
} from '@/common/schemas/counter.schema';
import { BusinessClockService } from '@/common/services/business-clock.service';
import { assertSafePositivePaise } from '@/common/utils/money.util';
import { assertValidObjectId, isMongoDuplicateKeyError } from '@/common/utils/mongo-error.util';
import { buildPaginationMeta, normalizePagination } from '@/common/utils/pagination.util';
import { AuditService } from '@/modules/audit/audit.service';
import { AuditAction, AuditEntityType } from '@/modules/audit/enums/audit-action.enum';
import { EnrollmentPayoutStatus } from '@/modules/enrollments/enums/enrollment-status.enum';
import { Enrollment, EnrollmentDocument } from '@/modules/enrollments/schemas/enrollment.schema';
import { FundReservationStatus } from '@/modules/fund-reservations/enums/fund-reservation.enum';
import { FundReservationsService } from '@/modules/fund-reservations/fund-reservations.service';
import {
  FundReservation,
  FundReservationDocument,
} from '@/modules/fund-reservations/schemas/fund-reservation.schema';
import { GroupDocument } from '@/modules/groups/schemas/group.schema';
import {
  AccountCode,
  LedgerReferenceType,
  LedgerTransactionType,
} from '@/modules/ledger/enums/ledger.enum';
import { LedgerService } from '@/modules/ledger/ledger.service';
import { Member, MemberDocument } from '@/modules/members/schemas/member.schema';
import { ObligationsService } from '@/modules/obligations/obligations.service';
import { PaymentMethod } from '@/modules/payments/enums/payment.enum';
import { PayoutQueryDto } from '@/modules/payouts/dto/payout-query.dto';
import { PayoutRecordStatus, PayoutType } from '@/modules/payouts/enums/payout.enum';
import { Payout, PayoutDocument } from '@/modules/payouts/schemas/payout.schema';
import {
  PayoutDisbursementResult,
  SafePayout,
  toSafePayout,
} from '@/modules/payouts/types/payout.types';
import { ReceiptType } from '@/modules/receipts/enums/receipt-status.enum';
import { ReceiptsService } from '@/modules/receipts/receipts.service';
import { UserRole } from '@/modules/users/enums/user-role.enum';

export interface ExecutePayoutDisbursementInput {
  payoutType: PayoutType;
  payoutRequestId?: string | null;
  maturitySettlementId?: string | null;
  enrollment: EnrollmentDocument;
  member: MemberDocument;
  group: GroupDocument;
  requestedGroupMonth: number | null;
  originalRequestedAt: Date | null;
  originalQuotedAmountPaise: number;
  actualDisbursementGroupMonth: number;
  applicablePayoutGroupMonth: number;
  payoutAmountPaise: number;
  confirmedApplicableAmountPaise: number;
  disbursementDate: string;
  paymentMethod: PaymentMethod;
  referenceNumber: string | null;
  notes: string | null;
  outstandingInstallmentsPaise: number;
  fundReservationId: string | null;
  idempotencyKey: string;
  actorUserId: string;
}

@Injectable()
export class PayoutsService {
  private readonly clock: BusinessClockService;

  constructor(
    @InjectModel(Payout.name) private readonly payoutModel: Model<PayoutDocument>,
    @InjectModel(Enrollment.name) private readonly enrollmentModel: Model<EnrollmentDocument>,
    @InjectModel(Member.name) private readonly memberModel: Model<MemberDocument>,
    @InjectModel(FundReservation.name)
    private readonly reservationModel: Model<FundReservationDocument>,
    @InjectModel(Counter.name) private readonly counterModel: Model<CounterDocument>,
    private readonly ledgerService: LedgerService,
    private readonly reservationsService: FundReservationsService,
    private readonly obligationsService: ObligationsService,
    private readonly receiptsService: ReceiptsService,
    private readonly auditService: AuditService,
    @Optional() clock?: BusinessClockService,
  ) {
    this.clock = clock ?? new BusinessClockService();
  }

  /**
   * Shared transactional executor for both REGULAR and MATURITY full payouts.
   * Must be called within an active MongoDB transaction session.
   */
  async executeDisbursementInSession(
    input: ExecutePayoutDisbursementInput,
    session: ClientSession,
  ): Promise<PayoutDisbursementResult> {
    assertSafePositivePaise(input.payoutAmountPaise, 'payoutAmountPaise');
    assertSafePositivePaise(input.confirmedApplicableAmountPaise, 'confirmedApplicableAmountPaise');

    if (input.paymentMethod === PaymentMethod.CHEQUE) {
      throw new BadRequestException(
        'Uncleared CHEQUE payout method is not supported in Phase 5. Use CASH, UPI, or BANK_TRANSFER.',
      );
    }

    const todayIst = this.clock.getTodayIstIsoDate();
    if (input.disbursementDate > todayIst) {
      throw new BadRequestException(
        `Future-dated disbursementDate (${input.disbursementDate}) is rejected. Current business date is ${todayIst}.`,
      );
    }

    // Strict server-side authority: confirmation must match calculated applicable amount
    if (input.confirmedApplicableAmountPaise !== input.payoutAmountPaise) {
      throw new BadRequestException(
        `Confirmed payout amount (${input.confirmedApplicableAmountPaise} paise) does not match current server-calculated applicable payout (${input.payoutAmountPaise} paise). Please confirm the updated amount.`,
      );
    }

    // Serialize all group fund balance operations inside this transaction
    await this.ledgerService.acquireGroupLockInSession(input.group._id.toString(), session);

    const existingCompleted = await this.payoutModel
      .findOne(
        {
          enrollmentId: input.enrollment._id,
          status: PayoutRecordStatus.COMPLETED,
        },
        null,
        { session },
      )
      .exec();

    if (
      existingCompleted ||
      input.enrollment.payoutStatus === EnrollmentPayoutStatus.RECEIVED ||
      input.enrollment.confirmedPayoutMonth !== null
    ) {
      throw new ConflictException(
        `Enrollment ${input.enrollment.enrollmentCode} has already received a completed payout.`,
      );
    }

    // Revalidate group funds & active reservation
    const fundBalance = await this.ledgerService.getGroupFundBalance(
      input.group._id.toString(),
      session,
    );

    let ownActiveReservedPaise = 0;
    let activeReservation: FundReservationDocument | null = null;
    if (input.fundReservationId) {
      activeReservation = await this.reservationModel
        .findById(input.fundReservationId, null, { session })
        .exec();
      if (
        !activeReservation ||
        activeReservation.status !== FundReservationStatus.ACTIVE ||
        !activeReservation.groupId.equals(input.group._id)
      ) {
        throw new ConflictException('Referenced fund reservation is missing or no longer active.');
      }
      if (activeReservation.reservedAmountPaise < input.payoutAmountPaise) {
        const diff = input.payoutAmountPaise - activeReservation.reservedAmountPaise;
        if (fundBalance.availableFundsPaise < diff) {
          throw new UnprocessableEntityException(
            `Reservation (${activeReservation.reservedAmountPaise} paise) is below applicable payout (${input.payoutAmountPaise} paise) and unreserved available funds (${fundBalance.availableFundsPaise} paise) cannot cover the ₹${((diff - fundBalance.availableFundsPaise) / 100).toFixed(2)} shortfall.`,
          );
        }
        // Automatically adjust reservation only if explicitly caller-verified; prompt requires explicit reservation adjustment step first!
        throw new BadRequestException(
          `Active reservation (${activeReservation.reservedAmountPaise} paise) is lower than current applicable payout (${input.payoutAmountPaise} paise). Adjust the reservation by ${diff} paise first.`,
        );
      }
      ownActiveReservedPaise = activeReservation.reservedAmountPaise;
    }

    const usableFundsPaise = fundBalance.availableFundsPaise + ownActiveReservedPaise;
    if (usableFundsPaise < input.payoutAmountPaise) {
      const shortfallPaise = input.payoutAmountPaise - usableFundsPaise;
      throw new UnprocessableEntityException(
        `Insufficient usable group funds for full payout. Required: ₹${(input.payoutAmountPaise / 100).toFixed(2)}, Usable: ₹${(usableFundsPaise / 100).toFixed(2)}, Shortfall: ₹${(shortfallPaise / 100).toFixed(2)}.`,
      );
    }

    // Consume reservation atomically if present
    if (activeReservation) {
      await this.reservationsService.consumeReservationInSession(
        activeReservation._id.toString(),
        input.actorUserId,
        session,
      );
    }

    const payoutCode = await generateNextFormattedCode(this.counterModel, 'PAYOUT', 'PO', session);
    const payoutObjectId = new Types.ObjectId();

    const ledgerTxType =
      input.payoutType === PayoutType.MATURITY
        ? LedgerTransactionType.MATURITY_PAYOUT_DISBURSEMENT
        : LedgerTransactionType.MEMBER_PAYOUT_DISBURSEMENT;
    const ledgerRefType =
      input.payoutType === PayoutType.MATURITY
        ? LedgerReferenceType.MATURITY_SETTLEMENT
        : LedgerReferenceType.PAYOUT;

    // Post balanced double-entry payout journal (Operational Cash-Clearing: DR Pool Clearing Liability, CR Cash)
    const ledgerTx = await this.ledgerService.postTransaction(
      {
        transactionType: ledgerTxType,
        effectiveDate: input.disbursementDate,
        referenceType: ledgerRefType,
        referenceId: payoutObjectId.toString(),
        idempotencyKey: `LEDGER_PAYOUT:${input.idempotencyKey}`,
        entries: [
          {
            groupId: input.group._id.toString(),
            accountCode: AccountCode.MEMBER_CONTRIBUTION_LIABILITY,
            debitPaise: input.payoutAmountPaise,
            creditPaise: 0,
          },
          {
            groupId: input.group._id.toString(),
            accountCode: AccountCode.CASH_BANK,
            debitPaise: 0,
            creditPaise: input.payoutAmountPaise,
          },
        ],
        actorUserId: input.actorUserId,
      },
      session,
    );

    // Atomically lock Enrollment payout state so no concurrent payout can succeed for the same enrollment
    const updatedEnrollment = await this.enrollmentModel
      .findOneAndUpdate(
        {
          _id: input.enrollment._id,
          confirmedPayoutMonth: null,
          payoutStatus: { $ne: EnrollmentPayoutStatus.RECEIVED },
        },
        {
          $set: {
            payoutStatus: EnrollmentPayoutStatus.RECEIVED,
            confirmedPayoutMonth: input.applicablePayoutGroupMonth,
            confirmedPayoutDate: input.disbursementDate,
            confirmedPayoutAmountPaise: input.payoutAmountPaise,
            payoutId: payoutObjectId,
            updatedBy: new Types.ObjectId(input.actorUserId),
          },
        },
        { new: true, session },
      )
      .exec();

    if (!updatedEnrollment) {
      throw new ConflictException(
        `Enrollment ${input.enrollment.enrollmentCode} payout state changed concurrently.`,
      );
    }

    // Safely adjust already-generated future unpaid obligations (> applicablePayoutGroupMonth)
    const adjustmentRes = await this.obligationsService.adjustFutureObligationsAfterPayoutInSession(
      input.group,
      updatedEnrollment,
      input.applicablePayoutGroupMonth,
      input.actorUserId,
      session,
    );

    const hasRemainingMonths = input.applicablePayoutGroupMonth < input.group.durationMonths;
    const nextMonthInstallmentPaise = hasRemainingMonths
      ? (input.group.baseContributionPaise ?? 0) + (input.group.monthlyInterestPaise ?? 0)
      : null;

    const receiptType =
      input.payoutType === PayoutType.MATURITY
        ? ReceiptType.MATURITY_PAYOUT_RECEIPT
        : ReceiptType.PAYOUT_RECEIPT;

    const receipt = await this.receiptsService.issueForPayoutInSession(
      {
        receiptType,
        payoutId: payoutObjectId.toString(),
        payoutCode,
        memberId: input.member._id.toString(),
        groupId: input.group._id.toString(),
        enrollmentId: input.enrollment._id.toString(),
        enrollmentCode: input.enrollment.enrollmentCode,
        enrollmentNumber: input.enrollment.enrollmentNumber,
        payoutAmountPaise: input.payoutAmountPaise,
        originalRequestedAt: input.originalRequestedAt,
        originalQuotedAmountPaise: input.originalQuotedAmountPaise,
        disbursementDate: input.disbursementDate,
        applicablePayoutGroupMonth: input.applicablePayoutGroupMonth,
        paymentMethod: input.paymentMethod,
        referenceNumber: input.referenceNumber,
        outstandingInstallmentsPaise: input.outstandingInstallmentsPaise,
        nextMonthInstallmentPaise,
        memberCode: input.member.memberCode,
        memberName: input.member.name,
        memberPhoneNumber: input.member.phoneNumber,
        groupCode: input.group.groupCode,
        groupName: input.group.name,
        actorUserId: input.actorUserId,
      },
      session,
    );

    try {
      const [createdPayout] = await this.payoutModel.create(
        [
          {
            _id: payoutObjectId,
            payoutCode,
            payoutRequestId: input.payoutRequestId
              ? new Types.ObjectId(input.payoutRequestId)
              : null,
            maturitySettlementId: input.maturitySettlementId
              ? new Types.ObjectId(input.maturitySettlementId)
              : null,
            enrollmentId: input.enrollment._id,
            memberId: input.member._id,
            groupId: input.group._id,
            payoutType: input.payoutType,
            requestedGroupMonth: input.requestedGroupMonth,
            originalQuotedAmountPaise: input.originalQuotedAmountPaise,
            actualDisbursementGroupMonth: input.actualDisbursementGroupMonth,
            applicablePayoutGroupMonth: input.applicablePayoutGroupMonth,
            payoutAmountPaise: input.payoutAmountPaise,
            disbursementDate: input.disbursementDate,
            paymentMethod: input.paymentMethod,
            referenceNumber: input.referenceNumber,
            notes: input.notes,
            calculationVersion: input.group.calculationVersion,
            status: PayoutRecordStatus.COMPLETED,
            fundReservationId: activeReservation ? activeReservation._id : null,
            ledgerTransactionId: new Types.ObjectId(ledgerTx.id),
            receiptId: new Types.ObjectId(receipt.id),
            idempotencyKey: input.idempotencyKey,
            recordedBy: new Types.ObjectId(input.actorUserId),
            recordedAt: this.clock.getNow(),
          },
        ],
        { session },
      );

      if (!createdPayout) {
        throw new Error('Failed to create completed payout record.');
      }

      await Promise.all([
        this.auditService.record(
          {
            action:
              input.payoutType === PayoutType.MATURITY
                ? AuditAction.MATURITY_DISBURSED
                : AuditAction.PAYOUT_DISBURSED,
            entityType: AuditEntityType.PAYOUT,
            entityId: createdPayout._id.toString(),
            actorUserId: input.actorUserId,
            actorRole: UserRole.ADMIN,
            groupId: input.group._id.toString(),
            afterState: {
              payoutCode,
              payoutType: input.payoutType,
              payoutAmountPaise: input.payoutAmountPaise,
              applicablePayoutGroupMonth: input.applicablePayoutGroupMonth,
              disbursementDate: input.disbursementDate,
              ledgerTransactionCode: ledgerTx.transactionCode,
              receiptNumber: receipt.receiptNumber,
            },
          },
          session,
        ),
        this.auditService.record(
          {
            action: AuditAction.ENROLLMENT_PAYOUT_UPDATED,
            entityType: AuditEntityType.ENROLLMENT,
            entityId: input.enrollment._id.toString(),
            actorUserId: input.actorUserId,
            actorRole: UserRole.ADMIN,
            groupId: input.group._id.toString(),
            beforeState: {
              payoutStatus: EnrollmentPayoutStatus.NOT_RECEIVED,
              confirmedPayoutMonth: null,
            },
            afterState: {
              payoutStatus: EnrollmentPayoutStatus.RECEIVED,
              confirmedPayoutMonth: input.applicablePayoutGroupMonth,
              confirmedPayoutAmountPaise: input.payoutAmountPaise,
            },
          },
          session,
        ),
      ]);

      return {
        payout: toSafePayout(createdPayout),
        ledgerTransaction: {
          id: ledgerTx.id,
          transactionCode: ledgerTx.transactionCode,
        },
        receipt: {
          id: receipt.id,
          receiptNumber: receipt.receiptNumber,
          receiptType: receipt.receiptType,
        },
        adjustedFutureObligationsCount: adjustmentRes.adjustedCount,
        nextMonthInstallmentPaise,
      };
    } catch (error: unknown) {
      if (isMongoDuplicateKeyError(error)) {
        throw new ConflictException(
          'Duplicate payout blocked: an enrollment cannot receive more than one completed payout.',
        );
      }
      throw error;
    }
  }

  async findAll(query: PayoutQueryDto): Promise<PaginatedResult<SafePayout>> {
    const { page, limit, skip } = normalizePagination(query.page, query.limit);
    const filter: FilterQuery<PayoutDocument> = {};

    if (query.groupId) {
      filter.groupId = assertValidObjectId(query.groupId, 'group ID');
    }
    if (query.memberId) {
      filter.memberId = assertValidObjectId(query.memberId, 'member ID');
    }
    if (query.enrollmentId) {
      filter.enrollmentId = assertValidObjectId(query.enrollmentId, 'enrollment ID');
    }
    if (query.payoutType) {
      filter.payoutType = query.payoutType;
    }
    if (query.fromDate || query.toDate) {
      const range: Record<string, string> = {};
      if (query.fromDate) range.$gte = query.fromDate.slice(0, 10);
      if (query.toDate) range.$lte = query.toDate.slice(0, 10);
      filter.disbursementDate = range;
    }

    const [docs, total] = await Promise.all([
      this.payoutModel.find(filter).sort({ recordedAt: -1 }).skip(skip).limit(limit).exec(),
      this.payoutModel.countDocuments(filter).exec(),
    ]);

    return {
      items: docs.map(toSafePayout),
      meta: buildPaginationMeta(page, limit, total),
      message: 'Payouts retrieved successfully',
    };
  }

  async findMine(userId: string, query: PayoutQueryDto): Promise<PaginatedResult<SafePayout>> {
    const member = await this.memberModel.findOne({ userId: new Types.ObjectId(userId) }).exec();
    if (!member) {
      throw new NotFoundException('No member profile is linked to your account.');
    }
    return this.findAll({ ...query, memberId: member._id.toString() });
  }

  async findByEnrollment(
    enrollmentId: string,
    actor: AuthenticatedUserLike,
  ): Promise<SafePayout[]> {
    const enrollmentObjectId = assertValidObjectId(enrollmentId, 'enrollment ID');
    const enrollment = await this.enrollmentModel.findById(enrollmentObjectId).exec();
    if (!enrollment) {
      throw new NotFoundException('Enrollment not found.');
    }

    if (actor.role === UserRole.MEMBER) {
      const member = await this.memberModel
        .findOne({ userId: new Types.ObjectId(actor.userId) })
        .exec();
      if (!member || !enrollment.memberId.equals(member._id)) {
        throw new ForbiddenException('You can only view payouts for your own enrollments.');
      }
    }

    const docs = await this.payoutModel
      .find({ enrollmentId: enrollmentObjectId })
      .sort({ recordedAt: -1 })
      .exec();
    return docs.map(toSafePayout);
  }

  async findById(id: string, actor: AuthenticatedUserLike): Promise<SafePayout> {
    const objectId = assertValidObjectId(id, 'payout ID');
    const doc = await this.payoutModel.findById(objectId).exec();
    if (!doc) {
      throw new NotFoundException('Payout record not found.');
    }

    if (actor.role === UserRole.MEMBER) {
      const member = await this.memberModel
        .findOne({ userId: new Types.ObjectId(actor.userId) })
        .exec();
      if (!member || !doc.memberId.equals(member._id)) {
        throw new ForbiddenException('You can only view your own payout records.');
      }
    }

    return toSafePayout(doc);
  }
}

interface AuthenticatedUserLike {
  userId: string;
  role: UserRole;
}
