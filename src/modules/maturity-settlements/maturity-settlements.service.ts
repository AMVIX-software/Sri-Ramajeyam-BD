import { createHash } from 'crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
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
import { generateScheduleDueDate } from '@/common/utils/date.util';
import { assertValidObjectId, isMongoDuplicateKeyError } from '@/common/utils/mongo-error.util';
import { buildPaginationMeta, normalizePagination } from '@/common/utils/pagination.util';
import { runInTransaction } from '@/common/utils/transaction.util';
import { AuditService } from '@/modules/audit/audit.service';
import { AuditAction, AuditEntityType } from '@/modules/audit/enums/audit-action.enum';
import {
  EnrollmentPayoutStatus,
  EnrollmentStatus,
} from '@/modules/enrollments/enums/enrollment-status.enum';
import { Enrollment, EnrollmentDocument } from '@/modules/enrollments/schemas/enrollment.schema';
import {
  FundReservationReferenceType,
  FundReservationStatus,
} from '@/modules/fund-reservations/enums/fund-reservation.enum';
import { FundReservationsService } from '@/modules/fund-reservations/fund-reservations.service';
import {
  FundReservation,
  FundReservationDocument,
} from '@/modules/fund-reservations/schemas/fund-reservation.schema';
import { GroupStatus } from '@/modules/groups/enums/group-status.enum';
import { GroupType } from '@/modules/groups/enums/group-type.enum';
import { Group, GroupDocument } from '@/modules/groups/schemas/group.schema';
import { calculatePayoutAmount } from '@/modules/groups/utils/chit-calculator.util';
import { LedgerService } from '@/modules/ledger/ledger.service';
import { Member, MemberDocument } from '@/modules/members/schemas/member.schema';
import { ObligationsService } from '@/modules/obligations/obligations.service';
import {
  PaymentIdempotency,
  PaymentIdempotencyDocument,
} from '@/modules/payments/schemas/payment-idempotency.schema';
import {
  ACTIVE_PAYOUT_REQUEST_STATUSES,
  PayoutRequestStatus,
} from '@/modules/payout-requests/enums/payout-request-status.enum';
import {
  PayoutRequest,
  PayoutRequestDocument,
} from '@/modules/payout-requests/schemas/payout-request.schema';
import { DisbursePayoutDto } from '@/modules/payouts/dto/disburse-payout.dto';
import { PayoutType } from '@/modules/payouts/enums/payout.enum';
import { PayoutsService } from '@/modules/payouts/payouts.service';
import { PayoutDisbursementResult } from '@/modules/payouts/types/payout.types';
import {
  GenerateMaturitySettlementsDto,
  MaturitySettlementQueryDto,
  ReviewMaturitySettlementDto,
} from '@/modules/maturity-settlements/dto/maturity-settlement.dto';
import {
  MaturityDisbursementStatus,
  MaturityReviewStatus,
} from '@/modules/maturity-settlements/enums/maturity-settlement.enum';
import {
  MaturitySettlement,
  MaturitySettlementDocument,
} from '@/modules/maturity-settlements/schemas/maturity-settlement.schema';
import {
  ReleaseReservationDto,
  ReservePayoutFundsDto,
} from '@/modules/payout-requests/dto/payout-request-actions.dto';
import { UserRole } from '@/modules/users/enums/user-role.enum';

export interface MaturitySettlementView {
  id: string;
  settlementCode: string;
  enrollmentId: string;
  memberId: string;
  groupId: string;
  originalPayoutRequestId: string | null;
  maturityDate: string;
  applicablePayoutGroupMonth: number;
  grossEntitlementPaise: number;
  totalContributionDuePaise: number;
  totalContributionPaidPaise: number;
  outstandingDuesAtReviewPaise: number;
  currentOutstandingDuesPaise: number;
  reviewStatus: MaturityReviewStatus;
  disbursementStatus: MaturityDisbursementStatus;
  reviewReason: string | null;
  reviewedAt: Date | null;
  fundReservationId: string | null;
  payoutId: string | null;
  ledgerTransactionId: string | null;
  receiptId: string | null;
  ownReservedAmountPaise: number | null;
  availableFundsPaise: number | null;
  fundingShortfallPaise: number | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface GenerateMaturityResult {
  groupId: string;
  groupCode: string;
  generatedCount: number;
  skippedExistingCount: number;
  transferredRequestsCount: number;
  reconciledReservationsCount: number;
  settlements: MaturitySettlementView[];
}

@Injectable()
export class MaturitySettlementsService {
  private readonly clock: BusinessClockService;

  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(MaturitySettlement.name)
    private readonly settlementModel: Model<MaturitySettlementDocument>,
    @InjectModel(Group.name) private readonly groupModel: Model<GroupDocument>,
    @InjectModel(Enrollment.name) private readonly enrollmentModel: Model<EnrollmentDocument>,
    @InjectModel(Member.name) private readonly memberModel: Model<MemberDocument>,
    @InjectModel(PayoutRequest.name) private readonly requestModel: Model<PayoutRequestDocument>,
    @InjectModel(FundReservation.name)
    private readonly reservationModel: Model<FundReservationDocument>,
    @InjectModel(PaymentIdempotency.name)
    private readonly idempotencyModel: Model<PaymentIdempotencyDocument>,
    @InjectModel(Counter.name) private readonly counterModel: Model<CounterDocument>,
    private readonly ledgerService: LedgerService,
    private readonly reservationsService: FundReservationsService,
    private readonly obligationsService: ObligationsService,
    private readonly payoutsService: PayoutsService,
    private readonly auditService: AuditService,
    @Optional() clock?: BusinessClockService,
  ) {
    this.clock = clock ?? new BusinessClockService();
  }

  async generateForGroup(
    dto: GenerateMaturitySettlementsDto,
    idempotencyKeyHeader: string | undefined,
    actorUserId: string,
  ): Promise<GenerateMaturityResult> {
    const idempotencyKey = idempotencyKeyHeader
      ? this.requireIdempotencyKey(idempotencyKeyHeader)
      : null;
    const groupObjectId = assertValidObjectId(dto.groupId, 'group ID');

    const resultData = await runInTransaction(this.connection, async (session) => {
      if (idempotencyKey) {
        const opKey = `GEN_MATURITY:${groupObjectId.toString()}:${idempotencyKey}`;
        const existingIdem = await this.idempotencyModel
          .findOne({ operationKey: opKey }, null, { session })
          .exec();
        if (existingIdem) {
          return existingIdem.responseSnapshot as unknown as {
            groupCode: string;
            generatedIds: string[];
            skippedExistingCount: number;
            transferredRequestsCount: number;
            reconciledReservationsCount: number;
          };
        }
      }

      const group = await this.groupModel.findById(groupObjectId, null, { session }).exec();
      if (!group) {
        throw new NotFoundException('Group not found.');
      }
      if (group.type !== GroupType.FIXED_CHIT || group.status !== GroupStatus.ACTIVE) {
        throw new BadRequestException('Maturity settlements apply to ACTIVE FIXED_CHIT groups.');
      }

      const termState = this.clock.resolveGroupTermState(group.startMonth, group.durationMonths);
      if (!termState.isTermEnded) {
        throw new BadRequestException(
          `Group "${group.groupCode}" has not completed its ${group.durationMonths}-month term yet (current month index: ${termState.calendarMonthIndex}).`,
        );
      }

      const config = {
        initialPayoutPaise: group.initialPayoutPaise ?? 0,
        baseContributionPaise: group.baseContributionPaise ?? 0,
        monthlyInterestPaise: group.monthlyInterestPaise ?? 0,
        durationMonths: group.durationMonths,
        startMonth: group.startMonth,
        dueDay: group.dueDay,
      };
      const grossEntitlementPaise = calculatePayoutAmount(config, group.durationMonths);
      const maturityDate = generateScheduleDueDate(
        group.startMonth,
        group.durationMonths,
        group.dueDay,
      );

      // Eligible unpaid non-cancelled enrollments only
      const unpaidEnrollments = await this.enrollmentModel
        .find(
          {
            groupId: groupObjectId,
            status: { $in: [EnrollmentStatus.ACTIVE, EnrollmentStatus.COMPLETED] },
            confirmedPayoutMonth: null,
            payoutStatus: { $ne: EnrollmentPayoutStatus.RECEIVED },
          },
          null,
          { session },
        )
        .sort({ enrollmentNumber: 1 })
        .exec();

      let skippedExistingCount = 0;
      let transferredRequestsCount = 0;
      let reconciledReservationsCount = 0;
      const generatedIds: string[] = [];

      for (const enrollment of unpaidEnrollments) {
        const existingSettlement = await this.settlementModel
          .findOne({ enrollmentId: enrollment._id }, null, { session })
          .exec();
        if (existingSettlement) {
          skippedExistingCount += 1;
          continue;
        }

        const duesSummary = await this.obligationsService.getEnrollmentOutstandingSummary(
          enrollment._id.toString(),
          group.durationMonths,
          session,
        );

        const activeRequest = await this.requestModel
          .findOne(
            {
              enrollmentId: enrollment._id,
              status: { $in: ACTIVE_PAYOUT_REQUEST_STATUSES },
            },
            null,
            { session },
          )
          .exec();

        const settlementCode = await generateNextFormattedCode(
          this.counterModel,
          'MATURITY_SETTLEMENT',
          'MAT',
          session,
        );

        const initialReviewStatus =
          duesSummary.totalOutstandingPaise > 0
            ? MaturityReviewStatus.REVIEW_REQUIRED
            : MaturityReviewStatus.PENDING;

        const settlementId = new Types.ObjectId();
        let linkedReservationId: Types.ObjectId | null = null;
        let initialDisbursementStatus = MaturityDisbursementStatus.NOT_DISBURSED;

        if (activeRequest?.fundReservationId) {
          const existingRes = await this.reservationModel
            .findById(activeRequest.fundReservationId, null, { session })
            .exec();
          if (existingRes && existingRes.status === FundReservationStatus.ACTIVE) {
            await this.reservationsService.reattachReferenceInSession(
              {
                reservationId: existingRes._id.toString(),
                newReferenceType: FundReservationReferenceType.MATURITY_SETTLEMENT,
                newReferenceId: settlementId.toString(),
              },
              session,
            );
            linkedReservationId = existingRes._id;
            initialDisbursementStatus = MaturityDisbursementStatus.RESERVED;
            reconciledReservationsCount += 1;
          }
        }

        const [createdSettlement] = await this.settlementModel.create(
          [
            {
              _id: settlementId,
              settlementCode,
              enrollmentId: enrollment._id,
              memberId: enrollment.memberId,
              groupId: group._id,
              originalPayoutRequestId: activeRequest ? activeRequest._id : null,
              maturityDate,
              applicablePayoutGroupMonth: group.durationMonths,
              grossEntitlementPaise,
              totalContributionDuePaise: duesSummary.totalDuePaise,
              totalContributionPaidPaise: duesSummary.totalPaidPaise,
              outstandingDuesAtReviewPaise: duesSummary.totalOutstandingPaise,
              reviewStatus: initialReviewStatus,
              disbursementStatus: initialDisbursementStatus,
              fundReservationId: linkedReservationId,
            },
          ],
          { session },
        );

        if (!createdSettlement) {
          throw new Error('Failed to create maturity settlement.');
        }

        generatedIds.push(createdSettlement._id.toString());

        if (activeRequest) {
          const previousRequestStatus = activeRequest.status;
          activeRequest.status = PayoutRequestStatus.TRANSFERRED_TO_MATURITY;
          activeRequest.maturitySettlementId = createdSettlement._id;
          await activeRequest.save({ session });
          transferredRequestsCount += 1;

          await this.auditService.record(
            {
              action: AuditAction.PAYOUT_REQUEST_TRANSFERRED_TO_MATURITY,
              entityType: AuditEntityType.PAYOUT_REQUEST,
              entityId: activeRequest._id.toString(),
              actorUserId,
              actorRole: UserRole.ADMIN,
              groupId: group._id.toString(),
              beforeState: { status: previousRequestStatus },
              afterState: {
                status: PayoutRequestStatus.TRANSFERRED_TO_MATURITY,
                maturitySettlementCode: settlementCode,
                grossEntitlementPaise,
              },
            },
            session,
          );
        }

        await this.auditService.record(
          {
            action: AuditAction.MATURITY_SETTLEMENT_GENERATED,
            entityType: AuditEntityType.MATURITY_SETTLEMENT,
            entityId: createdSettlement._id.toString(),
            actorUserId,
            actorRole: UserRole.ADMIN,
            groupId: group._id.toString(),
            afterState: {
              settlementCode,
              enrollmentCode: enrollment.enrollmentCode,
              grossEntitlementPaise,
              outstandingDuesAtReviewPaise: duesSummary.totalOutstandingPaise,
              reviewStatus: initialReviewStatus,
            },
          },
          session,
        );
      }

      const summaryPayload = {
        groupCode: group.groupCode,
        generatedIds,
        skippedExistingCount,
        transferredRequestsCount,
        reconciledReservationsCount,
      };

      if (idempotencyKey) {
        const opKey = `GEN_MATURITY:${groupObjectId.toString()}:${idempotencyKey}`;
        await this.idempotencyModel.create(
          [
            {
              operationKey: opKey,
              requestHash: this.computeHash({ groupId: groupObjectId.toString() }),
              responseSnapshot: summaryPayload as unknown as Record<string, unknown>,
            },
          ],
          { session },
        );
      }

      return summaryPayload;
    });

    const createdDocs =
      resultData.generatedIds.length > 0
        ? await this.settlementModel
            .find({
              _id: { $in: resultData.generatedIds.map((id) => new Types.ObjectId(id)) },
            })
            .exec()
        : [];
    const views = await Promise.all(
      createdDocs.map((doc) => this.buildSettlementView(doc, UserRole.ADMIN)),
    );

    return {
      groupId: groupObjectId.toString(),
      groupCode: resultData.groupCode,
      generatedCount: views.length,
      skippedExistingCount: resultData.skippedExistingCount,
      transferredRequestsCount: resultData.transferredRequestsCount,
      reconciledReservationsCount: resultData.reconciledReservationsCount,
      settlements: views,
    };
  }

  async findAll(
    query: MaturitySettlementQueryDto,
    actorRole: UserRole,
  ): Promise<PaginatedResult<MaturitySettlementView>> {
    const { page, limit, skip } = normalizePagination(query.page, query.limit);
    const filter: FilterQuery<MaturitySettlementDocument> = {};

    if (query.groupId) filter.groupId = assertValidObjectId(query.groupId, 'group ID');
    if (query.memberId) filter.memberId = assertValidObjectId(query.memberId, 'member ID');
    if (query.reviewStatus) filter.reviewStatus = query.reviewStatus;
    if (query.disbursementStatus) filter.disbursementStatus = query.disbursementStatus;

    const [docs, total] = await Promise.all([
      this.settlementModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).exec(),
      this.settlementModel.countDocuments(filter).exec(),
    ]);

    const items = await Promise.all(docs.map((d) => this.buildSettlementView(d, actorRole)));
    return {
      items,
      meta: buildPaginationMeta(page, limit, total),
      message: 'Maturity settlements retrieved successfully',
    };
  }

  async findMine(
    userId: string,
    query: MaturitySettlementQueryDto,
  ): Promise<PaginatedResult<MaturitySettlementView>> {
    const member = await this.memberModel.findOne({ userId: new Types.ObjectId(userId) }).exec();
    if (!member) {
      throw new NotFoundException('No member profile is linked to your account.');
    }
    return this.findAll({ ...query, memberId: member._id.toString() }, UserRole.MEMBER);
  }

  async findById(
    id: string,
    actor: { userId: string; role: UserRole },
  ): Promise<MaturitySettlementView> {
    const objectId = assertValidObjectId(id, 'maturity settlement ID');
    const doc = await this.settlementModel.findById(objectId).exec();
    if (!doc) {
      throw new NotFoundException('Maturity settlement not found.');
    }

    if (actor.role === UserRole.MEMBER) {
      const ownMember = await this.memberModel
        .findOne({ userId: new Types.ObjectId(actor.userId) })
        .exec();
      if (!ownMember || !doc.memberId.equals(ownMember._id)) {
        throw new ForbiddenException('You can only view your own maturity settlements.');
      }
    }

    return this.buildSettlementView(doc, actor.role);
  }

  async review(
    id: string,
    dto: ReviewMaturitySettlementDto,
    actorUserId: string,
  ): Promise<MaturitySettlementView> {
    const objectId = assertValidObjectId(id, 'maturity settlement ID');

    const saved = await runInTransaction(this.connection, async (session) => {
      const settlement = await this.settlementModel.findById(objectId, null, { session }).exec();
      if (!settlement) {
        throw new NotFoundException('Maturity settlement not found.');
      }
      if (settlement.disbursementStatus === MaturityDisbursementStatus.DISBURSED) {
        throw new BadRequestException('Cannot review an already disbursed maturity settlement.');
      }

      const duesSummary = await this.obligationsService.getEnrollmentOutstandingSummary(
        settlement.enrollmentId.toString(),
        settlement.applicablePayoutGroupMonth,
        session,
      );

      const previousReviewStatus = settlement.reviewStatus;
      settlement.totalContributionDuePaise = duesSummary.totalDuePaise;
      settlement.totalContributionPaidPaise = duesSummary.totalPaidPaise;
      settlement.outstandingDuesAtReviewPaise = duesSummary.totalOutstandingPaise;
      settlement.reviewStatus = dto.decision;
      settlement.reviewReason = dto.reviewReason.trim();
      settlement.reviewedBy = new Types.ObjectId(actorUserId);
      settlement.reviewedAt = this.clock.getNow();

      const updated = await settlement.save({ session });
      await this.auditService.record(
        {
          action: AuditAction.MATURITY_SETTLEMENT_REVIEWED,
          entityType: AuditEntityType.MATURITY_SETTLEMENT,
          entityId: updated._id.toString(),
          actorUserId,
          actorRole: UserRole.ADMIN,
          groupId: updated.groupId.toString(),
          reason: dto.reviewReason.trim(),
          beforeState: { reviewStatus: previousReviewStatus },
          afterState: {
            reviewStatus: dto.decision,
            outstandingDuesAtReviewPaise: duesSummary.totalOutstandingPaise,
            grossEntitlementPaise: updated.grossEntitlementPaise,
          },
        },
        session,
      );
      return updated;
    });

    return this.buildSettlementView(saved, UserRole.ADMIN);
  }

  async reserve(
    id: string,
    dto: ReservePayoutFundsDto,
    idempotencyKeyHeader: string | undefined,
    actorUserId: string,
  ): Promise<MaturitySettlementView> {
    const idempotencyKey = this.requireIdempotencyKey(idempotencyKeyHeader);
    const objectId = assertValidObjectId(id, 'maturity settlement ID');
    const operationKey = `RESERVE_MATURITY:${objectId.toString()}:${idempotencyKey}`;
    const requestHash = this.computeHash({
      settlementId: objectId.toString(),
      expectedApplicableAmountPaise: dto.expectedApplicableAmountPaise ?? null,
    });

    const saved = await this.executeIdempotentMutation(
      operationKey,
      requestHash,
      async (session) => {
        const settlement = await this.settlementModel.findById(objectId, null, { session }).exec();
        if (!settlement) {
          throw new NotFoundException('Maturity settlement not found.');
        }
        if (settlement.disbursementStatus === MaturityDisbursementStatus.DISBURSED) {
          throw new ConflictException('Maturity settlement is already disbursed.');
        }

        if (
          dto.expectedApplicableAmountPaise !== undefined &&
          dto.expectedApplicableAmountPaise !== settlement.grossEntitlementPaise
        ) {
          throw new BadRequestException(
            `Expected amount (${dto.expectedApplicableAmountPaise}) does not match fixed maturity entitlement (${settlement.grossEntitlementPaise}).`,
          );
        }

        if (settlement.fundReservationId) {
          const existingRes = await this.reservationModel
            .findById(settlement.fundReservationId, null, { session })
            .exec();
          if (existingRes && existingRes.status === FundReservationStatus.ACTIVE) {
            if (existingRes.reservedAmountPaise !== settlement.grossEntitlementPaise) {
              await this.reservationsService.adjustReservationInSession(
                {
                  reservationId: existingRes._id.toString(),
                  newTargetAmountPaise: settlement.grossEntitlementPaise,
                  actorUserId,
                  reason: 'Reconcile transferred reservation to final maturity entitlement',
                },
                session,
              );
            }
            settlement.disbursementStatus = MaturityDisbursementStatus.RESERVED;
            return settlement.save({ session });
          }
        }

        const createdRes = await this.reservationsService.reserveFundsInSession(
          {
            groupId: settlement.groupId.toString(),
            enrollmentId: settlement.enrollmentId.toString(),
            referenceType: FundReservationReferenceType.MATURITY_SETTLEMENT,
            referenceId: settlement._id.toString(),
            amountPaise: settlement.grossEntitlementPaise,
            actorUserId,
          },
          session,
        );

        settlement.fundReservationId = new Types.ObjectId(createdRes.id);
        settlement.disbursementStatus = MaturityDisbursementStatus.RESERVED;
        return settlement.save({ session });
      },
    );

    return this.buildSettlementView(saved, UserRole.ADMIN);
  }

  async releaseReservation(
    id: string,
    dto: ReleaseReservationDto,
    idempotencyKeyHeader: string | undefined,
    actorUserId: string,
  ): Promise<MaturitySettlementView> {
    const idempotencyKey = this.requireIdempotencyKey(idempotencyKeyHeader);
    const objectId = assertValidObjectId(id, 'maturity settlement ID');
    const operationKey = `RELEASE_MATURITY_RES:${objectId.toString()}:${idempotencyKey}`;
    const requestHash = this.computeHash({
      settlementId: objectId.toString(),
      reason: dto.reason.trim(),
    });

    const saved = await this.executeIdempotentMutation(
      operationKey,
      requestHash,
      async (session) => {
        const settlement = await this.settlementModel.findById(objectId, null, { session }).exec();
        if (!settlement) {
          throw new NotFoundException('Maturity settlement not found.');
        }
        if (
          !settlement.fundReservationId ||
          settlement.disbursementStatus === MaturityDisbursementStatus.DISBURSED
        ) {
          throw new BadRequestException('No active releasable reservation on this settlement.');
        }

        await this.reservationsService.releaseReservationInSession(
          {
            reservationId: settlement.fundReservationId.toString(),
            reason: dto.reason,
            actorUserId,
          },
          session,
        );

        settlement.fundReservationId = null;
        settlement.disbursementStatus = MaturityDisbursementStatus.NOT_DISBURSED;
        return settlement.save({ session });
      },
    );

    return this.buildSettlementView(saved, UserRole.ADMIN);
  }

  async disburse(
    id: string,
    dto: DisbursePayoutDto,
    idempotencyKeyHeader: string | undefined,
    actorUserId: string,
  ): Promise<PayoutDisbursementResult> {
    const idempotencyKey = this.requireIdempotencyKey(idempotencyKeyHeader);
    const objectId = assertValidObjectId(id, 'maturity settlement ID');
    const operationKey = `DISBURSE_MATURITY:${objectId.toString()}:${idempotencyKey}`;
    const requestHash = this.computeHash({
      settlementId: objectId.toString(),
      disbursementDate: dto.disbursementDate,
      paymentMethod: dto.paymentMethod,
      referenceNumber: dto.referenceNumber ?? null,
      confirmedApplicableAmountPaise: dto.confirmedApplicableAmountPaise,
      notes: dto.notes ?? null,
    });

    try {
      return await runInTransaction(this.connection, async (session) => {
        const existingIdem = await this.idempotencyModel
          .findOne({ operationKey }, null, { session })
          .exec();
        if (existingIdem) {
          if (existingIdem.requestHash !== requestHash) {
            throw new ConflictException(
              'Idempotency-Key was already used with a different maturity disbursement payload.',
            );
          }
          return existingIdem.responseSnapshot as unknown as PayoutDisbursementResult;
        }

        const settlement = await this.settlementModel.findById(objectId, null, { session }).exec();
        if (!settlement) {
          throw new NotFoundException('Maturity settlement not found.');
        }
        if (settlement.disbursementStatus === MaturityDisbursementStatus.DISBURSED) {
          throw new ConflictException(
            `Maturity settlement ${settlement.settlementCode} has already been disbursed.`,
          );
        }

        const duesSummary = await this.obligationsService.getEnrollmentOutstandingSummary(
          settlement.enrollmentId.toString(),
          settlement.applicablePayoutGroupMonth,
          session,
        );

        if (
          duesSummary.totalOutstandingPaise > 0 &&
          settlement.reviewStatus !== MaturityReviewStatus.APPROVED
        ) {
          throw new BadRequestException(
            `Maturity settlement has ₹${(duesSummary.totalOutstandingPaise / 100).toFixed(2)} in outstanding dues and requires administrator review APPROVAL before disbursement (current reviewStatus: ${settlement.reviewStatus}).`,
          );
        }
        if (settlement.reviewStatus === MaturityReviewStatus.ON_HOLD) {
          throw new BadRequestException('Maturity settlement is ON_HOLD and cannot be disbursed.');
        }
        if (
          settlement.reviewedAt !== null &&
          duesSummary.totalOutstandingPaise > settlement.outstandingDuesAtReviewPaise
        ) {
          throw new ConflictException(
            'Outstanding dues increased since last maturity review. Re-review settlement before disbursement.',
          );
        }

        const [enrollment, member, group, origReq] = await Promise.all([
          this.enrollmentModel.findById(settlement.enrollmentId, null, { session }).exec(),
          this.memberModel.findById(settlement.memberId, null, { session }).exec(),
          this.groupModel.findById(settlement.groupId, null, { session }).exec(),
          settlement.originalPayoutRequestId
            ? this.requestModel
                .findById(settlement.originalPayoutRequestId, null, { session })
                .exec()
            : null,
        ]);

        if (!enrollment || !member || !group) {
          throw new NotFoundException('Associated enrollment, member, or group not found.');
        }

        const termState = this.clock.resolveGroupTermState(group.startMonth, group.durationMonths);
        const result = await this.payoutsService.executeDisbursementInSession(
          {
            payoutType: PayoutType.MATURITY,
            payoutRequestId: origReq ? origReq._id.toString() : null,
            maturitySettlementId: settlement._id.toString(),
            enrollment,
            member,
            group,
            requestedGroupMonth: origReq ? origReq.requestedGroupMonth : null,
            originalRequestedAt: origReq ? origReq.requestedAt : null,
            originalQuotedAmountPaise: origReq
              ? origReq.quotedPayoutAmountPaise
              : settlement.grossEntitlementPaise,
            actualDisbursementGroupMonth: termState.calendarMonthIndex,
            applicablePayoutGroupMonth: group.durationMonths,
            payoutAmountPaise: settlement.grossEntitlementPaise,
            confirmedApplicableAmountPaise: dto.confirmedApplicableAmountPaise,
            disbursementDate: dto.disbursementDate,
            paymentMethod: dto.paymentMethod,
            referenceNumber: dto.referenceNumber ? dto.referenceNumber.trim() : null,
            notes: dto.notes ? dto.notes.trim() : null,
            outstandingInstallmentsPaise: duesSummary.totalOutstandingPaise,
            fundReservationId: settlement.fundReservationId
              ? settlement.fundReservationId.toString()
              : null,
            idempotencyKey,
            actorUserId,
          },
          session,
        );

        settlement.disbursementStatus = MaturityDisbursementStatus.DISBURSED;
        settlement.payoutId = new Types.ObjectId(result.payout.id);
        settlement.ledgerTransactionId = new Types.ObjectId(result.ledgerTransaction.id);
        settlement.receiptId = new Types.ObjectId(result.receipt.id);
        await settlement.save({ session });

        await this.idempotencyModel.create(
          [
            {
              operationKey,
              requestHash,
              responseSnapshot: result as unknown as Record<string, unknown>,
            },
          ],
          { session },
        );

        return result;
      });
    } catch (error: unknown) {
      if (isMongoDuplicateKeyError(error)) {
        const persisted = await this.idempotencyModel.findOne({ operationKey }).exec();
        if (persisted) {
          if (persisted.requestHash !== requestHash) {
            throw new ConflictException(
              'Idempotency-Key was already used with a different maturity disbursement payload.',
            );
          }
          return persisted.responseSnapshot as unknown as PayoutDisbursementResult;
        }
        throw new ConflictException('Duplicate maturity disbursement prevented.');
      }
      throw error;
    }
  }

  private async executeIdempotentMutation(
    operationKey: string,
    requestHash: string,
    work: (session: ClientSession) => Promise<MaturitySettlementDocument>,
  ): Promise<MaturitySettlementDocument> {
    try {
      return await runInTransaction(this.connection, async (session) => {
        const existingIdem = await this.idempotencyModel
          .findOne({ operationKey }, null, { session })
          .exec();
        if (existingIdem) {
          if (existingIdem.requestHash !== requestHash) {
            throw new ConflictException('Idempotency-Key conflict with different payload.');
          }
          const settlementId = existingIdem.responseSnapshot.settlementId as string;
          const doc = await this.settlementModel.findById(settlementId, null, { session }).exec();
          if (!doc) {
            throw new NotFoundException('Cached maturity settlement not found.');
          }
          return doc;
        }

        const saved = await work(session);
        await this.idempotencyModel.create(
          [
            {
              operationKey,
              requestHash,
              responseSnapshot: { settlementId: saved._id.toString() },
            },
          ],
          { session },
        );
        return saved;
      });
    } catch (error: unknown) {
      if (isMongoDuplicateKeyError(error)) {
        const persisted = await this.idempotencyModel.findOne({ operationKey }).exec();
        if (persisted) {
          if (persisted.requestHash !== requestHash) {
            throw new ConflictException('Idempotency-Key conflict with different payload.');
          }
          const doc = await this.settlementModel
            .findById(String(persisted.responseSnapshot.settlementId))
            .exec();
          if (doc) {
            return doc;
          }
        }
        throw new ConflictException('Duplicate idempotent maturity operation blocked.');
      }
      throw error;
    }
  }

  private async buildSettlementView(
    doc: MaturitySettlementDocument,
    viewerRole: UserRole,
  ): Promise<MaturitySettlementView> {
    const duesSummary = await this.obligationsService.getEnrollmentOutstandingSummary(
      doc.enrollmentId.toString(),
      doc.applicablePayoutGroupMonth,
    );

    let ownReservedAmountPaise: number | null = null;
    let availableFundsPaise: number | null = null;
    let fundingShortfallPaise: number | null = null;

    if (viewerRole === UserRole.ADMIN) {
      const [balance, resDoc] = await Promise.all([
        this.ledgerService.getGroupFundBalance(doc.groupId.toString()),
        doc.fundReservationId ? this.reservationModel.findById(doc.fundReservationId).exec() : null,
      ]);
      const ownReserved =
        resDoc && resDoc.status === FundReservationStatus.ACTIVE ? resDoc.reservedAmountPaise : 0;
      const usable = balance.availableFundsPaise + ownReserved;
      ownReservedAmountPaise = ownReserved;
      availableFundsPaise = balance.availableFundsPaise;
      fundingShortfallPaise = Math.max(0, doc.grossEntitlementPaise - usable);
    }

    return {
      id: doc._id.toString(),
      settlementCode: doc.settlementCode,
      enrollmentId: doc.enrollmentId.toString(),
      memberId: doc.memberId.toString(),
      groupId: doc.groupId.toString(),
      originalPayoutRequestId: doc.originalPayoutRequestId
        ? doc.originalPayoutRequestId.toString()
        : null,
      maturityDate: doc.maturityDate,
      applicablePayoutGroupMonth: doc.applicablePayoutGroupMonth,
      grossEntitlementPaise: doc.grossEntitlementPaise,
      totalContributionDuePaise: doc.totalContributionDuePaise,
      totalContributionPaidPaise: doc.totalContributionPaidPaise,
      outstandingDuesAtReviewPaise: doc.outstandingDuesAtReviewPaise,
      currentOutstandingDuesPaise: duesSummary.totalOutstandingPaise,
      reviewStatus: doc.reviewStatus,
      disbursementStatus: doc.disbursementStatus,
      reviewReason: doc.reviewReason ?? null,
      reviewedAt: doc.reviewedAt ?? null,
      fundReservationId: doc.fundReservationId ? doc.fundReservationId.toString() : null,
      payoutId: doc.payoutId ? doc.payoutId.toString() : null,
      ledgerTransactionId: doc.ledgerTransactionId ? doc.ledgerTransactionId.toString() : null,
      receiptId: doc.receiptId ? doc.receiptId.toString() : null,
      ownReservedAmountPaise,
      availableFundsPaise,
      fundingShortfallPaise,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
    };
  }

  private requireIdempotencyKey(raw: string | undefined): string {
    if (!raw || raw.trim().length < 4 || raw.trim().length > 128) {
      throw new BadRequestException(
        'A valid Idempotency-Key header (4–128 characters) is required.',
      );
    }
    return raw.trim();
  }

  private computeHash(payload: Record<string, unknown>): string {
    return createHash('sha256').update(JSON.stringify(payload)).digest('hex');
  }
}
