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
import { assertValidObjectId, escapeRegex, isMongoDuplicateKeyError } from '@/common/utils/mongo-error.util';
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
import { MemberStatus } from '@/modules/members/enums/member-status.enum';
import { Member, MemberDocument } from '@/modules/members/schemas/member.schema';
import { ObligationsService } from '@/modules/obligations/obligations.service';
import {
  PaymentIdempotency,
  PaymentIdempotencyDocument,
} from '@/modules/payments/schemas/payment-idempotency.schema';
import { ApprovePayoutRequestDto } from '@/modules/payout-requests/dto/approve-payout-request.dto';
import { ConfirmUpdatedPayoutAmountDto } from '@/modules/payout-requests/dto/confirm-updated-payout-amount.dto';
import { CreateBatchPayoutRequestsDto } from '@/modules/payout-requests/dto/create-batch-payout-requests.dto';
import { CreatePayoutRequestDto } from '@/modules/payout-requests/dto/create-payout-request.dto';
import { MemberGroupedEnrollmentsQueryDto } from '@/modules/payout-requests/dto/member-grouped-enrollments-query.dto';
import {
  AdjustReservationDto,
  CancelPayoutRequestDto,
  RejectPayoutRequestDto,
  ReleaseReservationDto,
  ReservePayoutFundsDto,
} from '@/modules/payout-requests/dto/payout-request-actions.dto';
import { PayoutRequestQueryDto } from '@/modules/payout-requests/dto/payout-request-query.dto';
import { UpdatePayoutPriorityDto } from '@/modules/payout-requests/dto/update-payout-priority.dto';
import {
  ACTIVE_PAYOUT_REQUEST_STATUSES,
  APPROVED_PIPELINE_PAYOUT_REQUEST_STATUSES,
  PayoutRequestStatus,
} from '@/modules/payout-requests/enums/payout-request-status.enum';
import {
  PayoutRequest,
  PayoutRequestDocument,
} from '@/modules/payout-requests/schemas/payout-request.schema';
import {
  BatchPayoutRequestsResult,
  MemberGroupedEnrollmentItem,
  MemberGroupedEnrollmentSummaryView,
  PayoutEligibilityIneligibleReason,
  PayoutRequestFundAvailabilityView,
  PayoutRequestView,
} from '@/modules/payout-requests/types/payout-request.types';
import { DisbursePayoutDto } from '@/modules/payouts/dto/disburse-payout.dto';
import { PayoutType } from '@/modules/payouts/enums/payout.enum';
import { PayoutsService } from '@/modules/payouts/payouts.service';
import { PayoutDisbursementResult } from '@/modules/payouts/types/payout.types';
import { UserRole } from '@/modules/users/enums/user-role.enum';

@Injectable()
export class PayoutRequestsService {
  private readonly clock: BusinessClockService;

  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(PayoutRequest.name)
    private readonly requestModel: Model<PayoutRequestDocument>,
    @InjectModel(Enrollment.name)
    private readonly enrollmentModel: Model<EnrollmentDocument>,
    @InjectModel(Member.name)
    private readonly memberModel: Model<MemberDocument>,
    @InjectModel(Group.name)
    private readonly groupModel: Model<GroupDocument>,
    @InjectModel(FundReservation.name)
    private readonly reservationModel: Model<FundReservationDocument>,
    @InjectModel(PaymentIdempotency.name)
    private readonly idempotencyModel: Model<PaymentIdempotencyDocument>,
    @InjectModel(Counter.name)
    private readonly counterModel: Model<CounterDocument>,
    private readonly ledgerService: LedgerService,
    private readonly reservationsService: FundReservationsService,
    private readonly obligationsService: ObligationsService,
    private readonly payoutsService: PayoutsService,
    private readonly auditService: AuditService,
    @Optional() clock?: BusinessClockService,
  ) {
    this.clock = clock ?? new BusinessClockService();
  }

  async create(
    dto: CreatePayoutRequestDto,
    actor: { userId: string; role: UserRole },
  ): Promise<PayoutRequestView> {
    const enrollmentObjectId = assertValidObjectId(dto.enrollmentId, 'enrollment ID');

    const createdDoc = await runInTransaction(this.connection, async (session) => {
      const enrollment = await this.enrollmentModel
        .findById(enrollmentObjectId, null, { session })
        .exec();
      if (!enrollment) {
        throw new NotFoundException('Enrollment not found.');
      }
      if (enrollment.status !== EnrollmentStatus.ACTIVE) {
        throw new BadRequestException(
          `Only ACTIVE enrollments can request a payout (current status: ${enrollment.status}).`,
        );
      }
      if (
        enrollment.payoutStatus === EnrollmentPayoutStatus.RECEIVED ||
        enrollment.confirmedPayoutMonth !== null
      ) {
        throw new ConflictException(
          `Enrollment ${enrollment.enrollmentCode} has already received a payout.`,
        );
      }

      const [member, group] = await Promise.all([
        this.memberModel.findById(enrollment.memberId, null, { session }).exec(),
        this.groupModel.findById(enrollment.groupId, null, { session }).exec(),
      ]);

      if (!member || member.status !== MemberStatus.ACTIVE) {
        throw new BadRequestException('Enrollment member is missing or inactive.');
      }
      if (actor.role === UserRole.MEMBER) {
        const ownMember = await this.memberModel
          .findOne({ userId: new Types.ObjectId(actor.userId) }, null, { session })
          .exec();
        if (!ownMember || !ownMember._id.equals(member._id)) {
          throw new ForbiddenException(
            'Members may only create payout requests for their own enrollments.',
          );
        }
      }

      if (!group) {
        throw new NotFoundException('Group not found.');
      }
      if (group.type !== GroupType.FIXED_CHIT || group.status !== GroupStatus.ACTIVE) {
        throw new BadRequestException(
          'Payout requests are supported only for ACTIVE FIXED_CHIT groups.',
        );
      }

      const termState = this.clock.resolveGroupTermState(group.startMonth, group.durationMonths);
      if (termState.isBeforeStart) {
        throw new BadRequestException(
          `Group "${group.groupCode}" has not started yet (starts ${group.startMonth}).`,
        );
      }
      if (termState.isTermEnded) {
        throw new BadRequestException(
          `Group "${group.groupCode}" term has ended. Use the Maturity Settlement workflow instead.`,
        );
      }

      const duplicateActive = await this.requestModel
        .findOne(
          {
            enrollmentId: enrollment._id,
            status: { $in: ACTIVE_PAYOUT_REQUEST_STATUSES },
          },
          null,
          { session },
        )
        .exec();
      if (duplicateActive) {
        throw new ConflictException(
          `An active payout request (${duplicateActive.requestCode}) already exists for enrollment ${enrollment.enrollmentCode}.`,
        );
      }

      const quotedPayoutAmountPaise = calculatePayoutAmount(
        this.extractFixedConfig(group),
        termState.calendarMonthIndex,
      );
      const requestCode = await generateNextFormattedCode(
        this.counterModel,
        'PAYOUT_REQUEST',
        'PRQ',
        session,
      );

      try {
        const [created] = await this.requestModel.create(
          [
            {
              requestCode,
              enrollmentId: enrollment._id,
              memberId: member._id,
              groupId: group._id,
              requestedBy: new Types.ObjectId(actor.userId),
              requestedAt: this.clock.getNow(),
              requestedGroupMonth: termState.calendarMonthIndex,
              quotedPayoutAmountPaise,
              quoteCalculationVersion: group.calculationVersion,
              status: PayoutRequestStatus.PENDING,
              requestNotes: dto.requestNotes ? dto.requestNotes.trim() : null,
            },
          ],
          { session },
        );

        if (!created) {
          throw new Error('Failed to create payout request.');
        }

        await this.auditService.record(
          {
            action: AuditAction.PAYOUT_REQUEST_CREATED,
            entityType: AuditEntityType.PAYOUT_REQUEST,
            entityId: created._id.toString(),
            actorUserId: actor.userId,
            actorRole: actor.role,
            groupId: group._id.toString(),
            afterState: {
              requestCode,
              enrollmentCode: enrollment.enrollmentCode,
              requestedGroupMonth: termState.calendarMonthIndex,
              quotedPayoutAmountPaise,
            },
          },
          session,
        );

        return created;
      } catch (error: unknown) {
        if (isMongoDuplicateKeyError(error)) {
          throw new ConflictException(
            `An active payout request already exists for enrollment ${enrollment.enrollmentCode}.`,
          );
        }
        throw error;
      }
    });

    return this.buildRequestView(createdDoc, actor.role);
  }

  /**
   * Returns enrollments grouped strictly by (memberId, groupId) — never by name or phone.
   * Server-side search, pagination, and authorization enforced; zero N+1 queries.
   */
  async getMemberGroupedEnrollments(
    query: MemberGroupedEnrollmentsQueryDto,
    actor: { userId: string; role: UserRole },
  ): Promise<PaginatedResult<MemberGroupedEnrollmentSummaryView>> {
    const { page, limit, skip } = normalizePagination(query.page, query.limit);
    const enrollmentMatch: FilterQuery<EnrollmentDocument> = {
      status: EnrollmentStatus.ACTIVE,
    };

    if (query.groupId) {
      enrollmentMatch.groupId = assertValidObjectId(query.groupId, 'group ID');
    }

    if (actor.role === UserRole.MEMBER) {
      const ownMember = await this.memberModel
        .findOne({ userId: new Types.ObjectId(actor.userId) })
        .exec();
      if (!ownMember) {
        return {
          items: [],
          meta: buildPaginationMeta(page, limit, 0),
          message: 'Member-grouped enrollments retrieved successfully',
        };
      }
      enrollmentMatch.memberId = ownMember._id;
    } else if (query.memberId) {
      enrollmentMatch.memberId = assertValidObjectId(query.memberId, 'member ID');
    }

    // Restrict to FIXED_CHIT groups (optionally filtered by search on groupCode/name)
    const groupFilter: FilterQuery<GroupDocument> = {
      type: GroupType.FIXED_CHIT,
    };
    if (query.groupId) {
      groupFilter._id = enrollmentMatch.groupId;
    }

    if (query.search && query.search.trim().length > 0) {
      const pattern = new RegExp(escapeRegex(query.search.trim()), 'i');
      const [matchingMembers, matchingGroups] = await Promise.all([
        this.memberModel
          .find(
            {
              $or: [{ name: pattern }, { memberCode: pattern }, { phoneNumber: pattern }],
              ...(actor.role === UserRole.MEMBER && enrollmentMatch.memberId
                ? { _id: enrollmentMatch.memberId }
                : {}),
            },
            { _id: 1 },
          )
          .exec(),
        this.groupModel
          .find(
            {
              type: GroupType.FIXED_CHIT,
              $or: [{ groupCode: pattern }, { name: pattern }],
              ...(query.groupId ? { _id: enrollmentMatch.groupId } : {}),
            },
            { _id: 1 },
          )
          .exec(),
      ]);

      const orConditions: FilterQuery<EnrollmentDocument>[] = [];
      if (matchingMembers.length > 0) {
        orConditions.push({ memberId: { $in: matchingMembers.map((m) => m._id) } });
      }
      if (matchingGroups.length > 0) {
        orConditions.push({ groupId: { $in: matchingGroups.map((g) => g._id) } });
      }
      if (orConditions.length === 0) {
        return {
          items: [],
          meta: buildPaginationMeta(page, limit, 0),
          message: 'Member-grouped enrollments retrieved successfully',
        };
      }
      enrollmentMatch.$and = [...(enrollmentMatch.$and ?? []), { $or: orConditions }];
    }

    const fixedGroups = await this.groupModel.find(groupFilter, { _id: 1 }).exec();
    const fixedGroupIds = fixedGroups.map((g) => g._id);
    if (fixedGroupIds.length === 0) {
      return {
        items: [],
        meta: buildPaginationMeta(page, limit, 0),
        message: 'Member-grouped enrollments retrieved successfully',
      };
    }

    if (enrollmentMatch.groupId) {
      const targetIdStr = String(enrollmentMatch.groupId);
      if (!fixedGroupIds.some((id) => id.toString() === targetIdStr)) {
        return {
          items: [],
          meta: buildPaginationMeta(page, limit, 0),
          message: 'Member-grouped enrollments retrieved successfully',
        };
      }
    } else {
      enrollmentMatch.groupId = { $in: fixedGroupIds };
    }

    const pipeline: any[] = [
      { $match: enrollmentMatch },
      { $sort: { enrollmentNumber: 1, _id: 1 } },
      {
        $group: {
          _id: { memberId: '$memberId', groupId: '$groupId' },
          enrollmentIds: { $push: '$_id' },
          totalEnrollments: { $sum: 1 },
        },
      },
      {
        $lookup: {
          from: 'members',
          localField: '_id.memberId',
          foreignField: '_id',
          as: 'memberDoc',
        },
      },
      { $unwind: '$memberDoc' },
      {
        $lookup: {
          from: 'groups',
          localField: '_id.groupId',
          foreignField: '_id',
          as: 'groupDoc',
        },
      },
      { $unwind: '$groupDoc' },
    ];

    if (query.eligibleOnly) {
      pipeline.push(
        {
          $lookup: {
            from: 'enrollments',
            localField: 'enrollmentIds',
            foreignField: '_id',
            as: 'enrollmentDocs',
          },
        },
        {
          $lookup: {
            from: 'payout_requests',
            let: { enrIds: '$enrollmentIds' },
            pipeline: [
              {
                $match: {
                  $expr: {
                    $and: [
                      { $in: ['$enrollmentId', '$$enrIds'] },
                      { $in: ['$status', ACTIVE_PAYOUT_REQUEST_STATUSES] },
                    ],
                  },
                },
              },
              { $project: { enrollmentId: 1 } },
            ],
            as: 'activeReqDocs',
          },
        },
        {
          $addFields: {
            eligibleEnrollmentCount: {
              $size: {
                $filter: {
                  input: '$enrollmentDocs',
                  as: 'enr',
                  cond: {
                    $and: [
                      { $eq: ['$$enr.status', EnrollmentStatus.ACTIVE] },
                      { $ne: ['$$enr.payoutStatus', EnrollmentPayoutStatus.RECEIVED] },
                      { $eq: [{ $ifNull: ['$$enr.confirmedPayoutMonth', null] }, null] },
                      {
                        $not: {
                          $in: [
                            '$$enr._id',
                            { $map: { input: '$activeReqDocs', as: 'ar', in: '$$ar.enrollmentId' } },
                          ],
                        },
                      },
                    ],
                  },
                },
              },
            },
          },
        },
        { $match: { eligibleEnrollmentCount: { $gt: 0 } } },
      );
    }

    pipeline.push(
      { $sort: { 'memberDoc.name': 1, 'memberDoc.memberCode': 1, 'groupDoc.groupCode': 1 } },
      {
        $facet: {
          rows: [{ $skip: skip }, { $limit: limit }],
          totalCount: [{ $count: 'count' }],
        },
      },
    );

    const [facetResult] = await this.enrollmentModel.aggregate<{
      rows: Array<{
        _id: { memberId: Types.ObjectId; groupId: Types.ObjectId };
        enrollmentIds: Types.ObjectId[];
        totalEnrollments: number;
        memberDoc: MemberDocument;
        groupDoc: GroupDocument;
      }>;
      totalCount: Array<{ count: number }>;
    }>(pipeline).exec();

    const rows = facetResult?.rows ?? [];
    const total = facetResult?.totalCount?.[0]?.count ?? 0;
    if (rows.length === 0) {
      return {
        items: [],
        meta: buildPaginationMeta(page, limit, total),
        message: 'Member-grouped enrollments retrieved successfully',
      };
    }

    const pageEnrollmentIds = rows.flatMap((r) => r.enrollmentIds);
    const [enrollmentDocs, activeRequestDocs] = await Promise.all([
      this.enrollmentModel
        .find({ _id: { $in: pageEnrollmentIds } })
        .sort({ enrollmentNumber: 1, _id: 1 })
        .exec(),
      this.requestModel
        .find({
          enrollmentId: { $in: pageEnrollmentIds },
          status: { $in: ACTIVE_PAYOUT_REQUEST_STATUSES },
        })
        .exec(),
    ]);

    const enrollmentById = new Map(enrollmentDocs.map((e) => [e._id.toString(), e]));
    const activeRequestByEnrollmentId = new Map(
      activeRequestDocs.map((r) => [r.enrollmentId.toString(), r]),
    );

    const items: MemberGroupedEnrollmentSummaryView[] = rows.map((row) => {
      const group = row.groupDoc;
      const member = row.memberDoc;
      const termState = this.clock.resolveGroupTermState(group.startMonth, group.durationMonths);
      const isGroupActive = group.status === GroupStatus.ACTIVE;
      const applicableMonth =
        isGroupActive && !termState.isBeforeStart && !termState.isTermEnded
          ? Math.min(group.durationMonths, Math.max(1, termState.calendarMonthIndex))
          : null;

      let applicablePayoutPaise: number | null = null;
      if (
        applicableMonth !== null &&
        group.initialPayoutPaise !== null &&
        group.baseContributionPaise !== null &&
        group.monthlyInterestPaise !== null
      ) {
        applicablePayoutPaise = calculatePayoutAmount(
          this.extractFixedConfig(group),
          applicableMonth,
        );
      }

      let eligibleCount = 0;
      let activeRequestCount = 0;
      let disbursedCount = 0;
      let pendingCount = 0;
      let approvedCount = 0;
      let awaitingFundsCount = 0;
      let reservedCount = 0;

      const enrollments: MemberGroupedEnrollmentItem[] = [];
      for (const enrId of row.enrollmentIds) {
        const enr = enrollmentById.get(enrId.toString());
        if (!enr) continue;
        const activeReq = activeRequestByEnrollmentId.get(enr._id.toString()) ?? null;

        let ineligibleReason: PayoutEligibilityIneligibleReason | null = null;
        if (enr.status !== EnrollmentStatus.ACTIVE) {
          ineligibleReason = 'INACTIVE_ENROLLMENT';
        } else if (
          enr.payoutStatus === EnrollmentPayoutStatus.RECEIVED ||
          enr.confirmedPayoutMonth !== null
        ) {
          ineligibleReason = 'DISBURSED';
          disbursedCount += 1;
        } else if (activeReq) {
          ineligibleReason = 'ACTIVE_REQUEST';
          activeRequestCount += 1;
          if (activeReq.status === PayoutRequestStatus.PENDING) pendingCount += 1;
          else if (activeReq.status === PayoutRequestStatus.APPROVED) approvedCount += 1;
          else if (activeReq.status === PayoutRequestStatus.AWAITING_FUNDS) awaitingFundsCount += 1;
          else if (activeReq.status === PayoutRequestStatus.RESERVED) reservedCount += 1;
        } else if (!isGroupActive) {
          ineligibleReason = 'GROUP_NOT_ACTIVE';
        } else if (termState.isBeforeStart) {
          ineligibleReason = 'BEFORE_START';
        } else if (termState.isTermEnded) {
          ineligibleReason = 'TERM_ENDED';
        } else {
          eligibleCount += 1;
        }

        enrollments.push({
          enrollmentId: enr._id.toString(),
          enrollmentCode: enr.enrollmentCode,
          enrollmentNumber: enr.enrollmentNumber,
          status: enr.status,
          payoutStatus: enr.payoutStatus,
          confirmedPayoutMonth: enr.confirmedPayoutMonth ?? null,
          confirmedPayoutAmountPaise: enr.confirmedPayoutAmountPaise ?? null,
          eligible: ineligibleReason === null,
          ineligibleReason,
          activeRequest: activeReq
            ? {
                requestId: activeReq._id.toString(),
                requestCode: activeReq.requestCode,
                status: activeReq.status,
                currentApplicableGroupMonth: applicableMonth,
                currentApplicablePayoutPaise: applicablePayoutPaise,
              }
            : null,
          currentApplicableGroupMonth: applicableMonth,
          currentApplicablePayoutPaise: applicablePayoutPaise,
        });
      }

      return {
        member: {
          id: member._id.toString(),
          memberCode: member.memberCode,
          name: member.name,
          phoneNumber: member.phoneNumber,
        },
        group: {
          id: group._id.toString(),
          groupCode: group.groupCode,
          name: group.name,
          startMonth: group.startMonth,
          durationMonths: group.durationMonths,
          status: group.status,
          type: group.type,
          currentMonthIndex: termState.isBeforeStart ? null : termState.calendarMonthIndex,
          isBeforeStart: termState.isBeforeStart,
          isTermEnded: termState.isTermEnded,
        },
        totalEnrollments: enrollments.length,
        eligibleCount,
        activeRequestCount,
        disbursedCount,
        pendingCount,
        approvedCount,
        awaitingFundsCount,
        reservedCount,
        enrollments,
      };
    });

    return {
      items,
      meta: buildPaginationMeta(page, limit, total),
      message: 'Member-grouped enrollments retrieved successfully',
    };
  }

  /**
   * Atomically creates ONE independent PayoutRequest document per explicitly selected eligible enrollment.
   * Uses MongoDB transaction + PaymentIdempotency store so any invalid enrollment rolls back the entire batch.
   */
  async createBatch(
    dto: CreateBatchPayoutRequestsDto,
    rawIdempotencyKey: string | undefined,
    actor: { userId: string; role: UserRole },
  ): Promise<BatchPayoutRequestsResult> {
    const idempotencyKey = this.requireIdempotencyKey(rawIdempotencyKey);
    const groupObjectId = assertValidObjectId(dto.groupId, 'group ID');
    const memberObjectId = assertValidObjectId(dto.memberId, 'member ID');

    const normalizedIds = dto.enrollmentIds.map((id) => id.trim());
    const uniqueIds = Array.from(new Set(normalizedIds));
    if (uniqueIds.length !== normalizedIds.length) {
      throw new BadRequestException('Duplicate enrollment IDs are not allowed in a batch request.');
    }
    const enrollmentObjectIds = uniqueIds.map((id) => assertValidObjectId(id, 'enrollment ID'));
    const operationKey = `PAYOUT_REQUEST_BATCH:${idempotencyKey}`;
    const sortedIds = [...uniqueIds].sort();
    const requestNotes = dto.requestNotes ? dto.requestNotes.trim() : null;
    const requestHash = this.computeHash({
      groupId: groupObjectId.toString(),
      memberId: memberObjectId.toString(),
      enrollmentIds: sortedIds,
      requestNotes,
      actorUserId: actor.userId,
    });

    const loadBatchResult = async (requestIds: string[]): Promise<BatchPayoutRequestsResult> => {
      const docs = await this.requestModel
        .find({ _id: { $in: requestIds.map((id) => new Types.ObjectId(id)) } })
        .sort({ requestedAt: 1, _id: 1 })
        .exec();
      const views = await Promise.all(docs.map((doc) => this.buildRequestView(doc, actor.role)));
      const totalQuotedAmountPaise = views.reduce(
        (sum, v) => sum + v.originalQuotedAmountPaise,
        0,
      );
      return {
        groupId: groupObjectId.toString(),
        memberId: memberObjectId.toString(),
        createdCount: views.length,
        totalQuotedAmountPaise,
        requests: views,
      };
    };

    try {
      const createdRequestIds = await runInTransaction(this.connection, async (session) => {
        const existingIdem = await this.idempotencyModel
          .findOne({ operationKey }, null, { session })
          .exec();
        if (existingIdem) {
          if (existingIdem.requestHash !== requestHash) {
            throw new ConflictException(
              'Idempotency-Key was already used with a different batch payout request payload.',
            );
          }
          return (existingIdem.responseSnapshot.requestIds as string[]) ?? [];
        }

        const [member, group] = await Promise.all([
          this.memberModel.findById(memberObjectId, null, { session }).exec(),
          this.groupModel.findById(groupObjectId, null, { session }).exec(),
        ]);

        if (!member || member.status !== MemberStatus.ACTIVE) {
          throw new BadRequestException('Selected member is missing or inactive.');
        }

        if (actor.role === UserRole.MEMBER) {
          const ownMember = await this.memberModel
            .findOne({ userId: new Types.ObjectId(actor.userId) }, null, { session })
            .exec();
          if (!ownMember || !ownMember._id.equals(member._id)) {
            throw new ForbiddenException(
              'Members may only create payout requests for their own enrollments.',
            );
          }
        }

        if (!group) {
          throw new NotFoundException('Group not found.');
        }
        if (group.type !== GroupType.FIXED_CHIT || group.status !== GroupStatus.ACTIVE) {
          throw new BadRequestException(
            'Payout requests are supported only for ACTIVE FIXED_CHIT groups.',
          );
        }

        const termState = this.clock.resolveGroupTermState(group.startMonth, group.durationMonths);
        if (termState.isBeforeStart) {
          throw new BadRequestException(
            `Group "${group.groupCode}" has not started yet (starts ${group.startMonth}).`,
          );
        }
        if (termState.isTermEnded) {
          throw new BadRequestException(
            `Group "${group.groupCode}" term has ended. Use the Maturity Settlement workflow instead.`,
          );
        }

        const enrollments = await this.enrollmentModel
          .find({ _id: { $in: enrollmentObjectIds } }, null, { session })
          .sort({ enrollmentNumber: 1, _id: 1 })
          .exec();

        if (enrollments.length !== enrollmentObjectIds.length) {
          const foundSet = new Set(enrollments.map((e) => e._id.toString()));
          const missing = uniqueIds.filter((id) => !foundSet.has(id));
          throw new NotFoundException(`One or more enrollments were not found: ${missing.join(', ')}`);
        }

        // Validate ownership, group match, status, and disbursed status for EVERY enrollment before creating any request
        for (const enrollment of enrollments) {
          if (!enrollment.memberId.equals(member._id)) {
            throw new ForbiddenException(
              `Enrollment ${enrollment.enrollmentCode} does not belong to member ${member.memberCode}.`,
            );
          }
          if (!enrollment.groupId.equals(group._id)) {
            throw new BadRequestException(
              `Enrollment ${enrollment.enrollmentCode} does not belong to group ${group.groupCode}.`,
            );
          }
          if (enrollment.status !== EnrollmentStatus.ACTIVE) {
            throw new BadRequestException(
              `Only ACTIVE enrollments can request a payout (${enrollment.enrollmentCode} is ${enrollment.status}).`,
            );
          }
          if (
            enrollment.payoutStatus === EnrollmentPayoutStatus.RECEIVED ||
            enrollment.confirmedPayoutMonth !== null
          ) {
            throw new ConflictException(
              `Enrollment ${enrollment.enrollmentCode} has already received a payout.`,
            );
          }
        }

        const existingActive = await this.requestModel
          .find(
            {
              enrollmentId: { $in: enrollmentObjectIds },
              status: { $in: ACTIVE_PAYOUT_REQUEST_STATUSES },
            },
            null,
            { session },
          )
          .exec();

        if (existingActive.length > 0) {
          const conflictingCodes = existingActive
            .map((req) => req.requestCode)
            .join(', ');
          throw new ConflictException(
            `One or more selected enrollments already have active payout requests: ${conflictingCodes}.`,
          );
        }

        const quotedPayoutAmountPaise = calculatePayoutAmount(
          this.extractFixedConfig(group),
          termState.calendarMonthIndex,
        );
        const now = this.clock.getNow();
        const actorObjectId = new Types.ObjectId(actor.userId);
        const createdIds: string[] = [];

        for (const enrollment of enrollments) {
          const requestCode = await generateNextFormattedCode(
            this.counterModel,
            'PAYOUT_REQUEST',
            'PRQ',
            session,
          );

          const [created] = await this.requestModel.create(
            [
              {
                requestCode,
                enrollmentId: enrollment._id,
                memberId: member._id,
                groupId: group._id,
                requestedBy: actorObjectId,
                requestedAt: now,
                requestedGroupMonth: termState.calendarMonthIndex,
                quotedPayoutAmountPaise,
                quoteCalculationVersion: group.calculationVersion,
                status: PayoutRequestStatus.PENDING,
                requestNotes,
              },
            ],
            { session },
          );

          if (!created) {
            throw new Error(`Failed to create payout request for enrollment ${enrollment.enrollmentCode}.`);
          }

          await this.auditService.record(
            {
              action: AuditAction.PAYOUT_REQUEST_CREATED,
              entityType: AuditEntityType.PAYOUT_REQUEST,
              entityId: created._id.toString(),
              actorUserId: actor.userId,
              actorRole: actor.role,
              groupId: group._id.toString(),
              afterState: {
                requestCode,
                enrollmentCode: enrollment.enrollmentCode,
                requestedGroupMonth: termState.calendarMonthIndex,
                quotedPayoutAmountPaise,
                batchSize: enrollments.length,
              },
            },
            session,
          );

          createdIds.push(created._id.toString());
        }

        await this.idempotencyModel.create(
          [
            {
              operationKey,
              requestHash,
              responseSnapshot: {
                requestIds: createdIds,
                groupId: group._id.toString(),
                memberId: member._id.toString(),
                createdCount: createdIds.length,
                totalQuotedAmountPaise: quotedPayoutAmountPaise * createdIds.length,
              },
            },
          ],
          { session },
        );

        return createdIds;
      });

      return loadBatchResult(createdRequestIds);
    } catch (error: unknown) {
      if (isMongoDuplicateKeyError(error)) {
        const persisted = await this.idempotencyModel.findOne({ operationKey }).exec();
        if (persisted) {
          if (persisted.requestHash !== requestHash) {
            throw new ConflictException(
              'Idempotency-Key was already used with a different batch payout request payload.',
            );
          }
          const cachedIds = (persisted.responseSnapshot.requestIds as string[]) ?? [];
          return loadBatchResult(cachedIds);
        }
        throw new ConflictException(
          'Duplicate active payout request detected. No requests were created.',
        );
      }
      throw error;
    }
  }

  async findAll(
    query: PayoutRequestQueryDto,
    actorRole: UserRole,
  ): Promise<PaginatedResult<PayoutRequestView>> {
    const { page, limit, skip } = normalizePagination(query.page, query.limit);
    const filter: FilterQuery<PayoutRequestDocument> = {};

    if (query.groupId) filter.groupId = assertValidObjectId(query.groupId, 'group ID');
    if (query.memberId) filter.memberId = assertValidObjectId(query.memberId, 'member ID');
    if (query.enrollmentId) {
      filter.enrollmentId = assertValidObjectId(query.enrollmentId, 'enrollment ID');
    }
    if (query.status) filter.status = query.status;

    const [docs, total] = await Promise.all([
      this.requestModel
        .find(filter)
        .sort({ priorityRank: 1, requestedAt: 1 })
        .skip(skip)
        .limit(limit)
        .exec(),
      this.requestModel.countDocuments(filter).exec(),
    ]);

    const views = await Promise.all(docs.map((doc) => this.buildRequestView(doc, actorRole)));
    return {
      items: views,
      meta: buildPaginationMeta(page, limit, total),
      message: 'Payout requests retrieved successfully',
    };
  }

  async findMine(
    userId: string,
    query: PayoutRequestQueryDto,
  ): Promise<PaginatedResult<PayoutRequestView>> {
    const member = await this.memberModel.findOne({ userId: new Types.ObjectId(userId) }).exec();
    if (!member) {
      throw new NotFoundException('No member profile is linked to your account.');
    }
    return this.findAll({ ...query, memberId: member._id.toString() }, UserRole.MEMBER);
  }

  async findById(
    id: string,
    actor: { userId: string; role: UserRole },
  ): Promise<PayoutRequestView> {
    const objectId = assertValidObjectId(id, 'payout request ID');
    const doc = await this.requestModel.findById(objectId).exec();
    if (!doc) {
      throw new NotFoundException('Payout request not found.');
    }

    if (actor.role === UserRole.MEMBER) {
      const ownMember = await this.memberModel
        .findOne({ userId: new Types.ObjectId(actor.userId) })
        .exec();
      if (!ownMember || !doc.memberId.equals(ownMember._id)) {
        throw new ForbiddenException('You can only view your own payout requests.');
      }
    }

    return this.buildRequestView(doc, actor.role);
  }

  async updatePriority(
    id: string,
    dto: UpdatePayoutPriorityDto,
    actorUserId: string,
  ): Promise<PayoutRequestView> {
    const objectId = assertValidObjectId(id, 'payout request ID');

    const updated = await runInTransaction(this.connection, async (session) => {
      const reqDoc = await this.requestModel.findById(objectId, null, { session }).exec();
      if (!reqDoc) {
        throw new NotFoundException('Payout request not found.');
      }
      if (!ACTIVE_PAYOUT_REQUEST_STATUSES.includes(reqDoc.status)) {
        throw new BadRequestException(
          `Cannot update priority for payout request in ${reqDoc.status} status.`,
        );
      }

      const previousPriority = reqDoc.priorityRank;
      reqDoc.priorityRank = dto.priorityRank;
      reqDoc.priorityReason = dto.priorityReason.trim();
      reqDoc.priorityUpdatedBy = new Types.ObjectId(actorUserId);
      reqDoc.priorityUpdatedAt = this.clock.getNow();
      const saved = await reqDoc.save({ session });

      await this.auditService.record(
        {
          action: AuditAction.PAYOUT_PRIORITY_UPDATED,
          entityType: AuditEntityType.PAYOUT_REQUEST,
          entityId: saved._id.toString(),
          actorUserId,
          actorRole: UserRole.ADMIN,
          groupId: saved.groupId.toString(),
          reason: dto.priorityReason.trim(),
          beforeState: { priorityRank: previousPriority },
          afterState: { priorityRank: dto.priorityRank },
        },
        session,
      );

      return saved;
    });

    return this.buildRequestView(updated, UserRole.ADMIN);
  }

  async approve(
    id: string,
    dto: ApprovePayoutRequestDto,
    actorUserId: string,
  ): Promise<PayoutRequestView> {
    const objectId = assertValidObjectId(id, 'payout request ID');

    const savedDoc = await runInTransaction(this.connection, async (session) => {
      const reqDoc = await this.requestModel.findById(objectId, null, { session }).exec();
      if (!reqDoc) {
        throw new NotFoundException('Payout request not found.');
      }
      if (reqDoc.status !== PayoutRequestStatus.PENDING) {
        throw new BadRequestException(
          `Only PENDING requests can be approved (current status: ${reqDoc.status}).`,
        );
      }

      const [group, enrollment] = await Promise.all([
        this.groupModel.findById(reqDoc.groupId, null, { session }).exec(),
        this.enrollmentModel.findById(reqDoc.enrollmentId, null, { session }).exec(),
      ]);

      if (!group || !enrollment) {
        throw new NotFoundException('Associated group or enrollment not found.');
      }
      if (
        enrollment.confirmedPayoutMonth !== null ||
        enrollment.payoutStatus === EnrollmentPayoutStatus.RECEIVED
      ) {
        throw new ConflictException('Enrollment has already received a payout.');
      }

      const termState = this.clock.resolveGroupTermState(group.startMonth, group.durationMonths);
      if (termState.isBeforeStart || termState.isTermEnded) {
        throw new BadRequestException(
          'Group is outside its regular running period. Post-term requests must use Maturity Settlement.',
        );
      }

      const applicableAmountPaise = calculatePayoutAmount(
        this.extractFixedConfig(group),
        termState.calendarMonthIndex,
      );

      const duesSummary = await this.obligationsService.getEnrollmentOutstandingSummary(
        enrollment._id.toString(),
        termState.calendarMonthIndex,
        session,
      );

      if (duesSummary.totalOutstandingPaise > 0) {
        if (!dto.duesOverrideApproved) {
          throw new BadRequestException(
            `Enrollment has ₹${(duesSummary.totalOutstandingPaise / 100).toFixed(2)} in outstanding installments. Explicit duesOverrideApproved=true and duesOverrideReason are required.`,
          );
        }
        if (!dto.duesOverrideReason || dto.duesOverrideReason.trim().length < 3) {
          throw new BadRequestException(
            'A valid duesOverrideReason is mandatory when approving payout with outstanding dues.',
          );
        }
      }

      const fundBalance = await this.ledgerService.getGroupFundBalance(
        group._id.toString(),
        session,
      );
      const hasSufficientFunds = fundBalance.availableFundsPaise >= applicableAmountPaise;
      const nextStatus = hasSufficientFunds
        ? PayoutRequestStatus.APPROVED
        : PayoutRequestStatus.AWAITING_FUNDS;

      const now = this.clock.getNow();
      reqDoc.status = nextStatus;
      reqDoc.approvedPayoutAmountPaise = applicableAmountPaise;
      reqDoc.approvedGroupMonth = termState.calendarMonthIndex;
      reqDoc.approvedBy = new Types.ObjectId(actorUserId);
      reqDoc.approvedAt = now;
      reqDoc.confirmedApplicableAmountPaise = applicableAmountPaise;
      reqDoc.confirmedApplicableGroupMonth = termState.calendarMonthIndex;
      reqDoc.amountConfirmedBy = new Types.ObjectId(actorUserId);
      reqDoc.amountConfirmedAt = now;
      reqDoc.outstandingDuesAtApprovalPaise = duesSummary.totalOutstandingPaise;

      if (duesSummary.totalOutstandingPaise > 0 && dto.duesOverrideApproved) {
        reqDoc.duesOverrideApproved = true;
        reqDoc.duesOverrideReason = dto.duesOverrideReason?.trim() ?? null;
        reqDoc.duesOverrideApprovedBy = new Types.ObjectId(actorUserId);
        reqDoc.duesOverrideApprovedAt = now;

        await this.auditService.record(
          {
            action: AuditAction.PAYOUT_DUES_OVERRIDE_APPROVED,
            entityType: AuditEntityType.PAYOUT_REQUEST,
            entityId: reqDoc._id.toString(),
            actorUserId,
            actorRole: UserRole.ADMIN,
            groupId: group._id.toString(),
            reason: reqDoc.duesOverrideReason,
            afterState: {
              outstandingDuesAtApprovalPaise: duesSummary.totalOutstandingPaise,
            },
          },
          session,
        );
      }

      if (!hasSufficientFunds) {
        await this.auditService.record(
          {
            action: AuditAction.PAYOUT_SHORTAGE_DETECTED,
            entityType: AuditEntityType.PAYOUT_REQUEST,
            entityId: reqDoc._id.toString(),
            actorUserId,
            actorRole: UserRole.ADMIN,
            groupId: group._id.toString(),
            afterState: {
              applicableAmountPaise,
              availableFundsPaise: fundBalance.availableFundsPaise,
              shortfallPaise: applicableAmountPaise - fundBalance.availableFundsPaise,
            },
          },
          session,
        );
      }

      const saved = await reqDoc.save({ session });
      await this.auditService.record(
        {
          action: AuditAction.PAYOUT_REQUEST_APPROVED,
          entityType: AuditEntityType.PAYOUT_REQUEST,
          entityId: saved._id.toString(),
          actorUserId,
          actorRole: UserRole.ADMIN,
          groupId: group._id.toString(),
          afterState: {
            status: nextStatus,
            approvedGroupMonth: termState.calendarMonthIndex,
            approvedPayoutAmountPaise: applicableAmountPaise,
          },
        },
        session,
      );

      return saved;
    });

    return this.buildRequestView(savedDoc, UserRole.ADMIN);
  }

  async confirmUpdatedAmount(
    id: string,
    dto: ConfirmUpdatedPayoutAmountDto,
    actorUserId: string,
  ): Promise<PayoutRequestView> {
    const objectId = assertValidObjectId(id, 'payout request ID');

    const savedDoc = await runInTransaction(this.connection, async (session) => {
      const reqDoc = await this.requestModel.findById(objectId, null, { session }).exec();
      if (!reqDoc) {
        throw new NotFoundException('Payout request not found.');
      }
      if (!APPROVED_PIPELINE_PAYOUT_REQUEST_STATUSES.includes(reqDoc.status)) {
        throw new BadRequestException(
          `Only APPROVED, AWAITING_FUNDS, or RESERVED requests can confirm updated payout amounts (current status: ${reqDoc.status}).`,
        );
      }

      const group = await this.groupModel.findById(reqDoc.groupId, null, { session }).exec();
      if (!group) {
        throw new NotFoundException('Group not found.');
      }

      const termState = this.clock.resolveGroupTermState(group.startMonth, group.durationMonths);
      if (termState.isTermEnded) {
        throw new BadRequestException(
          'Group term has ended; confirm maturity entitlement via Maturity Settlements.',
        );
      }

      const currentApplicablePaise = calculatePayoutAmount(
        this.extractFixedConfig(group),
        termState.calendarMonthIndex,
      );

      if (dto.confirmedApplicableAmountPaise !== currentApplicablePaise) {
        throw new BadRequestException(
          `Confirmed amount (${dto.confirmedApplicableAmountPaise} paise) does not match actual Month ${termState.calendarMonthIndex} payout (${currentApplicablePaise} paise).`,
        );
      }

      const duesSummary = await this.obligationsService.getEnrollmentOutstandingSummary(
        reqDoc.enrollmentId.toString(),
        termState.calendarMonthIndex,
        session,
      );
      if (
        reqDoc.outstandingDuesAtApprovalPaise !== null &&
        duesSummary.totalOutstandingPaise > reqDoc.outstandingDuesAtApprovalPaise &&
        (!dto.confirmationNotes || dto.confirmationNotes.trim().length < 3)
      ) {
        throw new BadRequestException(
          `Outstanding dues increased from ₹${(reqDoc.outstandingDuesAtApprovalPaise / 100).toFixed(2)} to ₹${(duesSummary.totalOutstandingPaise / 100).toFixed(2)}. Include confirmationNotes reviewing increased dues.`,
        );
      }

      const previousConfirmed =
        reqDoc.confirmedApplicableAmountPaise ?? reqDoc.approvedPayoutAmountPaise;
      reqDoc.confirmedApplicableAmountPaise = currentApplicablePaise;
      reqDoc.confirmedApplicableGroupMonth = termState.calendarMonthIndex;
      reqDoc.amountConfirmedBy = new Types.ObjectId(actorUserId);
      reqDoc.amountConfirmedAt = this.clock.getNow();
      reqDoc.outstandingDuesAtApprovalPaise = duesSummary.totalOutstandingPaise;

      const saved = await reqDoc.save({ session });
      await this.auditService.record(
        {
          action: AuditAction.PAYOUT_AMOUNT_CONFIRMED,
          entityType: AuditEntityType.PAYOUT_REQUEST,
          entityId: saved._id.toString(),
          actorUserId,
          actorRole: UserRole.ADMIN,
          groupId: group._id.toString(),
          reason: dto.confirmationNotes?.trim() ?? 'Confirmed current applicable payout amount',
          beforeState: { confirmedAmountPaise: previousConfirmed },
          afterState: {
            confirmedAmountPaise: currentApplicablePaise,
            applicableGroupMonth: termState.calendarMonthIndex,
          },
        },
        session,
      );

      return saved;
    });

    return this.buildRequestView(savedDoc, UserRole.ADMIN);
  }

  async reject(
    id: string,
    dto: RejectPayoutRequestDto,
    actorUserId: string,
  ): Promise<PayoutRequestView> {
    const objectId = assertValidObjectId(id, 'payout request ID');

    const savedDoc = await runInTransaction(this.connection, async (session) => {
      const reqDoc = await this.requestModel.findById(objectId, null, { session }).exec();
      if (!reqDoc) {
        throw new NotFoundException('Payout request not found.');
      }
      if (!ACTIVE_PAYOUT_REQUEST_STATUSES.includes(reqDoc.status)) {
        throw new BadRequestException(`Cannot reject request in ${reqDoc.status} status.`);
      }

      if (reqDoc.fundReservationId) {
        const resDoc = await this.reservationModel
          .findById(reqDoc.fundReservationId, null, { session })
          .exec();
        if (resDoc && resDoc.status === FundReservationStatus.ACTIVE) {
          await this.reservationsService.releaseReservationInSession(
            {
              reservationId: resDoc._id.toString(),
              reason: `Payout request rejected: ${dto.reason.trim()}`,
              actorUserId,
              actorRole: UserRole.ADMIN,
            },
            session,
          );
        }
      }

      const prevStatus = reqDoc.status;
      reqDoc.status = PayoutRequestStatus.REJECTED;
      reqDoc.rejectedBy = new Types.ObjectId(actorUserId);
      reqDoc.rejectedAt = this.clock.getNow();
      reqDoc.rejectionReason = dto.reason.trim();
      const saved = await reqDoc.save({ session });

      await this.auditService.record(
        {
          action: AuditAction.PAYOUT_REQUEST_REJECTED,
          entityType: AuditEntityType.PAYOUT_REQUEST,
          entityId: saved._id.toString(),
          actorUserId,
          actorRole: UserRole.ADMIN,
          groupId: saved.groupId.toString(),
          reason: dto.reason.trim(),
          beforeState: { status: prevStatus },
          afterState: { status: PayoutRequestStatus.REJECTED },
        },
        session,
      );

      return saved;
    });

    return this.buildRequestView(savedDoc, UserRole.ADMIN);
  }

  async cancel(
    id: string,
    dto: CancelPayoutRequestDto,
    actor: { userId: string; role: UserRole },
  ): Promise<PayoutRequestView> {
    const objectId = assertValidObjectId(id, 'payout request ID');

    const savedDoc = await runInTransaction(this.connection, async (session) => {
      const reqDoc = await this.requestModel.findById(objectId, null, { session }).exec();
      if (!reqDoc) {
        throw new NotFoundException('Payout request not found.');
      }

      if (actor.role === UserRole.MEMBER) {
        const ownMember = await this.memberModel
          .findOne({ userId: new Types.ObjectId(actor.userId) }, null, { session })
          .exec();
        if (!ownMember || !reqDoc.memberId.equals(ownMember._id)) {
          throw new ForbiddenException('You can only cancel your own payout requests.');
        }
        if (reqDoc.status !== PayoutRequestStatus.PENDING) {
          throw new ForbiddenException(
            'Members may only cancel PENDING payout requests before approval or reservation.',
          );
        }
      } else if (!ACTIVE_PAYOUT_REQUEST_STATUSES.includes(reqDoc.status)) {
        throw new BadRequestException(`Cannot cancel request in ${reqDoc.status} status.`);
      }

      if (reqDoc.fundReservationId) {
        const resDoc = await this.reservationModel
          .findById(reqDoc.fundReservationId, null, { session })
          .exec();
        if (resDoc && resDoc.status === FundReservationStatus.ACTIVE) {
          await this.reservationsService.releaseReservationInSession(
            {
              reservationId: resDoc._id.toString(),
              reason: `Payout request cancelled: ${dto.reason.trim()}`,
              actorUserId: actor.userId,
              actorRole: actor.role,
            },
            session,
          );
        }
      }

      const prevStatus = reqDoc.status;
      reqDoc.status = PayoutRequestStatus.CANCELLED;
      reqDoc.cancelledBy = new Types.ObjectId(actor.userId);
      reqDoc.cancelledAt = this.clock.getNow();
      reqDoc.cancellationReason = dto.reason.trim();
      const saved = await reqDoc.save({ session });

      await this.auditService.record(
        {
          action: AuditAction.PAYOUT_REQUEST_CANCELLED,
          entityType: AuditEntityType.PAYOUT_REQUEST,
          entityId: saved._id.toString(),
          actorUserId: actor.userId,
          actorRole: actor.role,
          groupId: saved.groupId.toString(),
          reason: dto.reason.trim(),
          beforeState: { status: prevStatus },
          afterState: { status: PayoutRequestStatus.CANCELLED },
        },
        session,
      );

      return saved;
    });

    return this.buildRequestView(savedDoc, actor.role);
  }

  async getFundAvailability(id: string): Promise<PayoutRequestFundAvailabilityView> {
    const objectId = assertValidObjectId(id, 'payout request ID');
    const reqDoc = await this.requestModel.findById(objectId).exec();
    if (!reqDoc) {
      throw new NotFoundException('Payout request not found.');
    }

    const group = await this.groupModel.findById(reqDoc.groupId).exec();
    if (!group) {
      throw new NotFoundException('Group not found.');
    }

    const termState = this.clock.resolveGroupTermState(group.startMonth, group.durationMonths);
    const applicableMonth = Math.min(
      group.durationMonths,
      Math.max(1, termState.calendarMonthIndex),
    );
    const currentApplicablePayoutPaise = calculatePayoutAmount(
      this.extractFixedConfig(group),
      applicableMonth,
    );

    const [balance, activeRes] = await Promise.all([
      this.ledgerService.getGroupFundBalance(group._id.toString()),
      reqDoc.fundReservationId
        ? this.reservationModel.findById(reqDoc.fundReservationId).exec()
        : null,
    ]);

    const ownReserved =
      activeRes && activeRes.status === FundReservationStatus.ACTIVE
        ? activeRes.reservedAmountPaise
        : 0;
    const usableFundsForRequestPaise = balance.availableFundsPaise + ownReserved;
    const fundingShortfallPaise = Math.max(
      0,
      currentApplicablePayoutPaise - usableFundsForRequestPaise,
    );
    const additionalReservationRequiredPaise = Math.max(
      0,
      currentApplicablePayoutPaise - ownReserved,
    );

    return {
      requestId: reqDoc._id.toString(),
      requestCode: reqDoc.requestCode,
      currentApplicableGroupMonth: applicableMonth,
      currentApplicablePayoutPaise,
      actualGroupCashPaise: balance.actualCashBalancePaise,
      totalReservedFundsPaise: balance.reservedFundsPaise,
      ownReservedAmountPaise: ownReserved,
      availableFundsPaise: balance.availableFundsPaise,
      usableFundsForRequestPaise,
      fundingShortfallPaise,
      additionalReservationRequiredPaise,
    };
  }

  async reserve(
    id: string,
    dto: ReservePayoutFundsDto,
    idempotencyKeyHeader: string | undefined,
    actorUserId: string,
  ): Promise<PayoutRequestView> {
    const idempotencyKey = this.requireIdempotencyKey(idempotencyKeyHeader);
    const objectId = assertValidObjectId(id, 'payout request ID');
    const operationKey = `RESERVE_REQUEST:${objectId.toString()}:${idempotencyKey}`;
    const requestHash = this.computeHash({
      requestId: objectId.toString(),
      expectedApplicableAmountPaise: dto.expectedApplicableAmountPaise ?? null,
    });

    const savedDoc = await this.executeIdempotentRequestMutation(
      operationKey,
      requestHash,
      async (session) => {
        const reqDoc = await this.requestModel.findById(objectId, null, { session }).exec();
        if (!reqDoc) {
          throw new NotFoundException('Payout request not found.');
        }
        if (
          reqDoc.status !== PayoutRequestStatus.APPROVED &&
          reqDoc.status !== PayoutRequestStatus.AWAITING_FUNDS
        ) {
          throw new BadRequestException(
            `Only APPROVED or AWAITING_FUNDS requests can reserve funds (current status: ${reqDoc.status}).`,
          );
        }

        const group = await this.groupModel.findById(reqDoc.groupId, null, { session }).exec();
        if (!group) {
          throw new NotFoundException('Group not found.');
        }

        const termState = this.clock.resolveGroupTermState(group.startMonth, group.durationMonths);
        if (termState.isTermEnded) {
          throw new BadRequestException(
            'Group term has ended; reserve funds via Maturity Settlement workflow.',
          );
        }

        const applicableAmountPaise = calculatePayoutAmount(
          this.extractFixedConfig(group),
          termState.calendarMonthIndex,
        );
        if (
          dto.expectedApplicableAmountPaise !== undefined &&
          dto.expectedApplicableAmountPaise !== applicableAmountPaise
        ) {
          throw new BadRequestException(
            `Expected reserve amount (${dto.expectedApplicableAmountPaise}) does not match current Month ${termState.calendarMonthIndex} payout (${applicableAmountPaise}).`,
          );
        }

        const reservation = await this.reservationsService.reserveFundsInSession(
          {
            groupId: group._id.toString(),
            enrollmentId: reqDoc.enrollmentId.toString(),
            referenceType: FundReservationReferenceType.PAYOUT_REQUEST,
            referenceId: reqDoc._id.toString(),
            amountPaise: applicableAmountPaise,
            actorUserId,
          },
          session,
        );

        reqDoc.status = PayoutRequestStatus.RESERVED;
        reqDoc.fundReservationId = new Types.ObjectId(reservation.id);
        reqDoc.confirmedApplicableAmountPaise = applicableAmountPaise;
        reqDoc.confirmedApplicableGroupMonth = termState.calendarMonthIndex;
        return reqDoc.save({ session });
      },
    );

    return this.buildRequestView(savedDoc, UserRole.ADMIN);
  }

  async adjustReservation(
    id: string,
    dto: AdjustReservationDto,
    idempotencyKeyHeader: string | undefined,
    actorUserId: string,
  ): Promise<PayoutRequestView> {
    const idempotencyKey = this.requireIdempotencyKey(idempotencyKeyHeader);
    const objectId = assertValidObjectId(id, 'payout request ID');
    const operationKey = `ADJUST_RESERVATION_REQ:${objectId.toString()}:${idempotencyKey}`;
    const requestHash = this.computeHash({
      requestId: objectId.toString(),
      expectedTargetAmountPaise: dto.expectedTargetAmountPaise,
      reason: dto.reason ?? null,
    });

    const savedDoc = await this.executeIdempotentRequestMutation(
      operationKey,
      requestHash,
      async (session) => {
        const reqDoc = await this.requestModel.findById(objectId, null, { session }).exec();
        if (!reqDoc) {
          throw new NotFoundException('Payout request not found.');
        }
        if (!reqDoc.fundReservationId) {
          throw new BadRequestException(
            'This payout request does not have a reservation to adjust.',
          );
        }

        const group = await this.groupModel.findById(reqDoc.groupId, null, { session }).exec();
        if (!group) {
          throw new NotFoundException('Group not found.');
        }

        const termState = this.clock.resolveGroupTermState(group.startMonth, group.durationMonths);
        if (termState.isTermEnded) {
          throw new BadRequestException(
            'Group term has ended; adjust funds after Maturity Settlement transition.',
          );
        }

        const applicableAmountPaise = calculatePayoutAmount(
          this.extractFixedConfig(group),
          termState.calendarMonthIndex,
        );
        if (dto.expectedTargetAmountPaise !== applicableAmountPaise) {
          throw new BadRequestException(
            `Expected target amount (${dto.expectedTargetAmountPaise}) does not match current Month ${termState.calendarMonthIndex} payout (${applicableAmountPaise}).`,
          );
        }

        await this.reservationsService.adjustReservationInSession(
          {
            reservationId: reqDoc.fundReservationId.toString(),
            newTargetAmountPaise: applicableAmountPaise,
            actorUserId,
            reason: dto.reason,
          },
          session,
        );

        reqDoc.confirmedApplicableAmountPaise = applicableAmountPaise;
        reqDoc.confirmedApplicableGroupMonth = termState.calendarMonthIndex;
        reqDoc.amountConfirmedBy = new Types.ObjectId(actorUserId);
        reqDoc.amountConfirmedAt = this.clock.getNow();
        reqDoc.status = PayoutRequestStatus.RESERVED;
        return reqDoc.save({ session });
      },
    );

    return this.buildRequestView(savedDoc, UserRole.ADMIN);
  }

  async releaseReservation(
    id: string,
    dto: ReleaseReservationDto,
    idempotencyKeyHeader: string | undefined,
    actorUserId: string,
  ): Promise<PayoutRequestView> {
    const idempotencyKey = this.requireIdempotencyKey(idempotencyKeyHeader);
    const objectId = assertValidObjectId(id, 'payout request ID');
    const operationKey = `RELEASE_RESERVATION_REQ:${objectId.toString()}:${idempotencyKey}`;
    const requestHash = this.computeHash({
      requestId: objectId.toString(),
      reason: dto.reason.trim(),
    });

    const savedDoc = await this.executeIdempotentRequestMutation(
      operationKey,
      requestHash,
      async (session) => {
        const reqDoc = await this.requestModel.findById(objectId, null, { session }).exec();
        if (!reqDoc) {
          throw new NotFoundException('Payout request not found.');
        }
        if (!reqDoc.fundReservationId || reqDoc.status === PayoutRequestStatus.DISBURSED) {
          throw new BadRequestException('No active releasable reservation on this payout request.');
        }

        await this.reservationsService.releaseReservationInSession(
          {
            reservationId: reqDoc.fundReservationId.toString(),
            reason: dto.reason,
            actorUserId,
          },
          session,
        );

        reqDoc.fundReservationId = null;
        if (reqDoc.status === PayoutRequestStatus.RESERVED) {
          reqDoc.status = PayoutRequestStatus.APPROVED;
        }
        return reqDoc.save({ session });
      },
    );

    return this.buildRequestView(savedDoc, UserRole.ADMIN);
  }

  async disburse(
    id: string,
    dto: DisbursePayoutDto,
    idempotencyKeyHeader: string | undefined,
    actorUserId: string,
  ): Promise<PayoutDisbursementResult> {
    const idempotencyKey = this.requireIdempotencyKey(idempotencyKeyHeader);
    const objectId = assertValidObjectId(id, 'payout request ID');
    const operationKey = `DISBURSE_REQ:${objectId.toString()}:${idempotencyKey}`;
    const requestHash = this.computeHash({
      requestId: objectId.toString(),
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
              'Idempotency-Key was already used with a different disbursement payload.',
            );
          }
          return existingIdem.responseSnapshot as unknown as PayoutDisbursementResult;
        }

        const reqDoc = await this.requestModel.findById(objectId, null, { session }).exec();
        if (!reqDoc) {
          throw new NotFoundException('Payout request not found.');
        }
        if (!APPROVED_PIPELINE_PAYOUT_REQUEST_STATUSES.includes(reqDoc.status)) {
          throw new BadRequestException(
            `Only APPROVED, AWAITING_FUNDS, or RESERVED requests can be disbursed (current status: ${reqDoc.status}).`,
          );
        }

        const [enrollment, member, group] = await Promise.all([
          this.enrollmentModel.findById(reqDoc.enrollmentId, null, { session }).exec(),
          this.memberModel.findById(reqDoc.memberId, null, { session }).exec(),
          this.groupModel.findById(reqDoc.groupId, null, { session }).exec(),
        ]);

        if (!enrollment || !member || !group) {
          throw new NotFoundException('Enrollment, Member, or Group not found.');
        }

        const termState = this.clock.resolveGroupTermState(group.startMonth, group.durationMonths);
        if (termState.isBeforeStart) {
          throw new BadRequestException('Group has not started yet.');
        }
        if (termState.isTermEnded) {
          throw new BadRequestException(
            'Group term has ended. Ordinary payout disbursement is disabled; transition this request to Maturity Settlement.',
          );
        }

        const applicablePayoutAmountPaise = calculatePayoutAmount(
          this.extractFixedConfig(group),
          termState.calendarMonthIndex,
        );

        // Require confirmation when cross-month payout increased beyond previously confirmed/approved amount
        const lastConfirmedAmount =
          reqDoc.confirmedApplicableAmountPaise ?? reqDoc.approvedPayoutAmountPaise;
        if (lastConfirmedAmount !== applicablePayoutAmountPaise) {
          throw new BadRequestException(
            `Applicable payout increased from ${lastConfirmedAmount} paise to ${applicablePayoutAmountPaise} paise in Month ${termState.calendarMonthIndex}. Confirm the updated amount first before disbursing.`,
          );
        }

        // Revalidate outstanding dues against approved snapshot
        const currentDues = await this.obligationsService.getEnrollmentOutstandingSummary(
          enrollment._id.toString(),
          termState.calendarMonthIndex,
          session,
        );
        if (currentDues.totalOutstandingPaise > 0 && !reqDoc.duesOverrideApproved) {
          throw new BadRequestException(
            'Outstanding dues exist without administrator dues override approval.',
          );
        }
        if (
          reqDoc.outstandingDuesAtApprovalPaise !== null &&
          currentDues.totalOutstandingPaise > reqDoc.outstandingDuesAtApprovalPaise
        ) {
          throw new ConflictException(
            `Outstanding dues increased from ₹${(reqDoc.outstandingDuesAtApprovalPaise / 100).toFixed(2)} at approval to ₹${(currentDues.totalOutstandingPaise / 100).toFixed(2)}. Renewed review/confirmation is required before disbursement.`,
          );
        }

        const result = await this.payoutsService.executeDisbursementInSession(
          {
            payoutType: PayoutType.REGULAR,
            payoutRequestId: reqDoc._id.toString(),
            enrollment,
            member,
            group,
            requestedGroupMonth: reqDoc.requestedGroupMonth,
            originalRequestedAt: reqDoc.requestedAt,
            originalQuotedAmountPaise: reqDoc.quotedPayoutAmountPaise,
            actualDisbursementGroupMonth: termState.calendarMonthIndex,
            applicablePayoutGroupMonth: termState.calendarMonthIndex,
            payoutAmountPaise: applicablePayoutAmountPaise,
            confirmedApplicableAmountPaise: dto.confirmedApplicableAmountPaise,
            disbursementDate: dto.disbursementDate,
            paymentMethod: dto.paymentMethod,
            referenceNumber: dto.referenceNumber ? dto.referenceNumber.trim() : null,
            notes: dto.notes ? dto.notes.trim() : null,
            outstandingInstallmentsPaise: currentDues.totalOutstandingPaise,
            fundReservationId: reqDoc.fundReservationId
              ? reqDoc.fundReservationId.toString()
              : null,
            idempotencyKey,
            actorUserId,
          },
          session,
        );

        reqDoc.status = PayoutRequestStatus.DISBURSED;
        reqDoc.payoutId = new Types.ObjectId(result.payout.id);
        await reqDoc.save({ session });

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
              'Idempotency-Key was already used with a different disbursement payload.',
            );
          }
          return persisted.responseSnapshot as unknown as PayoutDisbursementResult;
        }
        throw new ConflictException('Duplicate payout disbursement prevented.');
      }
      throw error;
    }
  }

  private async executeIdempotentRequestMutation(
    operationKey: string,
    requestHash: string,
    work: (session: ClientSession) => Promise<PayoutRequestDocument>,
  ): Promise<PayoutRequestDocument> {
    try {
      return await runInTransaction(this.connection, async (session) => {
        const existingIdem = await this.idempotencyModel
          .findOne({ operationKey }, null, { session })
          .exec();
        if (existingIdem) {
          if (existingIdem.requestHash !== requestHash) {
            throw new ConflictException('Idempotency-Key conflict with different payload.');
          }
          const reqId = existingIdem.responseSnapshot.requestId as string;
          const doc = await this.requestModel.findById(reqId, null, { session }).exec();
          if (!doc) {
            throw new NotFoundException('Cached payout request not found.');
          }
          return doc;
        }

        const saved = await work(session);
        await this.idempotencyModel.create(
          [
            {
              operationKey,
              requestHash,
              responseSnapshot: { requestId: saved._id.toString() },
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
          const doc = await this.requestModel
            .findById(String(persisted.responseSnapshot.requestId))
            .exec();
          if (doc) {
            return doc;
          }
        }
        throw new ConflictException('Duplicate idempotent operation blocked.');
      }
      throw error;
    }
  }

  private async buildRequestView(
    doc: PayoutRequestDocument,
    viewerRole: UserRole,
  ): Promise<PayoutRequestView> {
    const [member, group, enrollment] = await Promise.all([
      this.memberModel.findById(doc.memberId).exec(),
      this.groupModel.findById(doc.groupId).exec(),
      this.enrollmentModel.findById(doc.enrollmentId).exec(),
    ]);

    const durationMonths = group?.durationMonths ?? 25;
    const termState = group
      ? this.clock.resolveGroupTermState(group.startMonth, durationMonths)
      : {
          calendarMonthIndex: doc.requestedGroupMonth,
          isBeforeStart: false,
          isWithinTerm: true,
          isTermEnded: false,
        };
    const applicableMonth = Math.min(durationMonths, Math.max(1, termState.calendarMonthIndex));
    const currentApplicablePayoutPaise = group
      ? calculatePayoutAmount(this.extractFixedConfig(group), applicableMonth)
      : doc.quotedPayoutAmountPaise;

    const duesSummary = await this.obligationsService.getEnrollmentOutstandingSummary(
      doc.enrollmentId.toString(),
      applicableMonth,
    );

    const lastConfirmed = doc.confirmedApplicableAmountPaise ?? doc.approvedPayoutAmountPaise;
    const requiresUpdatedAmountConfirmation =
      APPROVED_PIPELINE_PAYOUT_REQUEST_STATUSES.includes(doc.status) &&
      lastConfirmed !== null &&
      lastConfirmed !== currentApplicablePayoutPaise;

    let actualGroupCashPaise: number | null = null;
    let totalReservedFundsPaise: number | null = null;
    let ownReservedAmountPaise: number | null = null;
    let availableFundsPaise: number | null = null;
    let usableFundsForRequestPaise: number | null = null;
    let fundingShortfallPaise: number | null = null;

    if (viewerRole === UserRole.ADMIN && group) {
      const [balance, resDoc] = await Promise.all([
        this.ledgerService.getGroupFundBalance(group._id.toString()),
        doc.fundReservationId ? this.reservationModel.findById(doc.fundReservationId).exec() : null,
      ]);
      const ownReserved =
        resDoc && resDoc.status === FundReservationStatus.ACTIVE ? resDoc.reservedAmountPaise : 0;
      const usable = balance.availableFundsPaise + ownReserved;
      actualGroupCashPaise = balance.actualCashBalancePaise;
      totalReservedFundsPaise = balance.reservedFundsPaise;
      ownReservedAmountPaise = ownReserved;
      availableFundsPaise = balance.availableFundsPaise;
      usableFundsForRequestPaise = usable;
      fundingShortfallPaise = Math.max(0, currentApplicablePayoutPaise - usable);
    }

    const msPerDay = 24 * 60 * 60 * 1000;
    const waitingDays = Math.max(
      0,
      Math.floor((this.clock.getNow().getTime() - doc.requestedAt.getTime()) / msPerDay),
    );

    return {
      requestId: doc._id.toString(),
      requestCode: doc.requestCode,
      member: member
        ? {
            id: member._id.toString(),
            memberCode: member.memberCode,
            name: member.name,
            phoneNumber: member.phoneNumber,
          }
        : null,
      group: group
        ? {
            id: group._id.toString(),
            groupCode: group.groupCode,
            name: group.name,
            startMonth: group.startMonth,
            durationMonths: group.durationMonths,
          }
        : null,
      enrollment: enrollment
        ? {
            id: enrollment._id.toString(),
            enrollmentCode: enrollment.enrollmentCode,
            enrollmentNumber: enrollment.enrollmentNumber,
            payoutStatus: enrollment.payoutStatus,
            confirmedPayoutMonth: enrollment.confirmedPayoutMonth ?? null,
          }
        : null,
      requestedAt: doc.requestedAt,
      requestedGroupMonth: doc.requestedGroupMonth,
      originalQuotedAmountPaise: doc.quotedPayoutAmountPaise,
      currentApplicableGroupMonth: applicableMonth,
      currentApplicablePayoutPaise,
      payoutAmountDifferencePaise: currentApplicablePayoutPaise - doc.quotedPayoutAmountPaise,
      approvedPayoutAmountPaise: doc.approvedPayoutAmountPaise ?? null,
      approvedGroupMonth: doc.approvedGroupMonth ?? null,
      confirmedApplicableAmountPaise: doc.confirmedApplicableAmountPaise ?? null,
      requiresUpdatedAmountConfirmation,
      outstandingInstallmentsPaise: duesSummary.totalOutstandingPaise,
      outstandingDuesAtApprovalPaise: doc.outstandingDuesAtApprovalPaise ?? null,
      duesOverrideApproved: doc.duesOverrideApproved,
      duesOverrideReason: doc.duesOverrideReason ?? null,
      actualGroupCashPaise,
      totalReservedFundsPaise,
      ownReservedAmountPaise,
      availableFundsPaise,
      usableFundsForRequestPaise,
      fundingShortfallPaise,
      status: doc.status,
      priorityRank: doc.priorityRank ?? null,
      priorityReason: doc.priorityReason ?? null,
      waitingDays,
      isMatured: termState.isTermEnded,
      requestNotes: doc.requestNotes ?? null,
      fundReservationId: doc.fundReservationId ? doc.fundReservationId.toString() : null,
      maturitySettlementId: doc.maturitySettlementId ? doc.maturitySettlementId.toString() : null,
      payoutId: doc.payoutId ? doc.payoutId.toString() : null,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
    };
  }

  private extractFixedConfig(group: GroupDocument): {
    initialPayoutPaise: number;
    baseContributionPaise: number;
    monthlyInterestPaise: number;
    durationMonths: number;
    startMonth: string;
    dueDay: number;
  } {
    if (
      group.initialPayoutPaise === null ||
      group.baseContributionPaise === null ||
      group.monthlyInterestPaise === null
    ) {
      throw new BadRequestException('Group is missing required fixed chit configuration.');
    }
    return {
      initialPayoutPaise: group.initialPayoutPaise,
      baseContributionPaise: group.baseContributionPaise,
      monthlyInterestPaise: group.monthlyInterestPaise,
      durationMonths: group.durationMonths,
      startMonth: group.startMonth,
      dueDay: group.dueDay,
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
