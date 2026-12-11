import { Injectable, NotFoundException, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { FilterQuery, Model, SortOrder, Types } from 'mongoose';
import { PaginatedResult } from '@/common/interceptors/response.interceptor';
import { BusinessClockService } from '@/common/services/business-clock.service';
import { assertValidObjectId, escapeRegex } from '@/common/utils/mongo-error.util';
import { buildPaginationMeta, normalizePagination } from '@/common/utils/pagination.util';
import { CollectionQueryDto } from '@/modules/collections/dto/collection-query.dto';
import { Enrollment, EnrollmentDocument } from '@/modules/enrollments/schemas/enrollment.schema';
import { Group, GroupDocument } from '@/modules/groups/schemas/group.schema';
import { Member, MemberDocument } from '@/modules/members/schemas/member.schema';
import { ObligationPaymentStatus } from '@/modules/obligations/enums/obligation-payment-status.enum';
import {
  MonthlyObligation,
  MonthlyObligationDocument,
} from '@/modules/obligations/schemas/monthly-obligation.schema';
import { SafeObligation, toSafeObligation } from '@/modules/obligations/types/obligation.types';
import { PaymentStatus } from '@/modules/payments/enums/payment.enum';
import { Payment, PaymentDocument } from '@/modules/payments/schemas/payment.schema';

export interface CollectionItemView extends SafeObligation {
  member: {
    id: string;
    memberCode: string;
    name: string;
    phoneNumber: string;
  } | null;
  group: {
    id: string;
    groupCode: string;
    name: string;
  } | null;
  enrollment: {
    id: string;
    enrollmentCode: string;
    enrollmentNumber: number;
  } | null;
}

export interface CollectionSummaryView {
  referenceMonthIst: string;
  totalApplicableInstallmentPaise: number;
  totalAllocatedToObligationsPaise: number;
  cashReceivedInPeriodPaise: number;
  totalOutstandingPaise: number;
  totalOverduePaise: number;
  currentMonthObligationPaise: number;
  previousMonthArrearsPaise: number;
  paidObligationCount: number;
  partiallyPaidObligationCount: number;
  unpaidObligationCount: number;
  distinctMemberCount: number;
  enrollmentCount: number;
}

@Injectable()
export class CollectionsService {
  private readonly clock: BusinessClockService;

  constructor(
    @InjectModel(MonthlyObligation.name)
    private readonly obligationModel: Model<MonthlyObligationDocument>,
    @InjectModel(Payment.name)
    private readonly paymentModel: Model<PaymentDocument>,
    @InjectModel(Member.name)
    private readonly memberModel: Model<MemberDocument>,
    @InjectModel(Group.name)
    private readonly groupModel: Model<GroupDocument>,
    @InjectModel(Enrollment.name)
    private readonly enrollmentModel: Model<EnrollmentDocument>,
    @Optional() clock?: BusinessClockService,
  ) {
    this.clock = clock ?? new BusinessClockService();
  }

  async findAll(query: CollectionQueryDto): Promise<PaginatedResult<CollectionItemView>> {
    const { page, limit, skip } = normalizePagination(query.page, query.limit);
    const todayIst = this.clock.getTodayIstIsoDate();
    const filter = await this.buildObligationFilter(query, todayIst);

    const sortFieldMap: Record<NonNullable<CollectionQueryDto['sortBy']>, string> = {
      dueDate: 'dueDate',
      monthNumber: 'monthNumber',
      totalDuePaise: 'totalDuePaise',
      obligationMonth: 'obligationMonth',
    };
    const sortField = sortFieldMap[query.sortBy ?? 'dueDate'];
    const sortDir: SortOrder = query.sortOrder === 'desc' ? -1 : 1;

    const [docs, total] = await Promise.all([
      this.obligationModel
        .find(filter)
        .sort({ [sortField]: sortDir, _id: 1 })
        .skip(skip)
        .limit(limit)
        .exec(),
      this.obligationModel.countDocuments(filter).exec(),
    ]);

    const items = await this.hydrateCollectionItems(docs, todayIst);
    return {
      items,
      meta: buildPaginationMeta(page, limit, total),
      message: 'Collection obligations retrieved successfully',
    };
  }

  async findByGroup(
    groupId: string,
    query: CollectionQueryDto,
  ): Promise<PaginatedResult<CollectionItemView>> {
    assertValidObjectId(groupId, 'group ID');
    const exists = await this.groupModel.exists({ _id: groupId }).exec();
    if (!exists) {
      throw new NotFoundException('Group not found.');
    }
    return this.findAll({ ...query, groupId });
  }

  async findByMember(
    memberId: string,
    query: CollectionQueryDto,
  ): Promise<PaginatedResult<CollectionItemView>> {
    assertValidObjectId(memberId, 'member ID');
    const exists = await this.memberModel.exists({ _id: memberId }).exec();
    if (!exists) {
      throw new NotFoundException('Member not found.');
    }
    return this.findAll({ ...query, memberId });
  }

  /**
   * Computes collection summary metrics, explicitly distinguishing:
   * - `cashReceivedInPeriodPaise` (confirmed payments received within the reporting period)
   * - `totalAllocatedToObligationsPaise` (funds allocated toward the matching obligation months)
   */
  async getSummary(query: CollectionQueryDto): Promise<CollectionSummaryView> {
    const todayIst = this.clock.getTodayIstIsoDate();
    const referenceMonthIst = query.obligationMonth ?? this.clock.getCurrentIstYearMonth();
    const oblFilter = await this.buildObligationFilter(query, todayIst);

    const paymentFilter: FilterQuery<PaymentDocument> = { status: PaymentStatus.CONFIRMED };
    if (query.groupId) {
      paymentFilter.groupId = assertValidObjectId(query.groupId, 'group ID');
    }
    if (query.memberId) {
      paymentFilter.memberId = assertValidObjectId(query.memberId, 'member ID');
    }
    if (query.obligationMonth) {
      paymentFilter.paymentDate = {
        $gte: `${query.obligationMonth}-01`,
        $lte: `${query.obligationMonth}-31`,
      };
    } else if (query.dueDateFrom || query.dueDateTo) {
      const range: Record<string, string> = {};
      if (query.dueDateFrom) {
        range.$gte = query.dueDateFrom.slice(0, 10);
      }
      if (query.dueDateTo) {
        range.$lte = query.dueDateTo.slice(0, 10);
      }
      paymentFilter.paymentDate = range;
    }

    const [obligations, payments] = await Promise.all([
      this.obligationModel.find(oblFilter).exec(),
      this.paymentModel.find(paymentFilter, { receivedAmountPaise: 1 }).exec(),
    ]);

    let totalApplicableInstallmentPaise = 0;
    let totalAllocatedToObligationsPaise = 0;
    let totalOutstandingPaise = 0;
    let totalOverduePaise = 0;
    let currentMonthObligationPaise = 0;
    let previousMonthArrearsPaise = 0;
    let paidObligationCount = 0;
    let partiallyPaidObligationCount = 0;
    let unpaidObligationCount = 0;

    const distinctMembers = new Set<string>();
    const distinctEnrollments = new Set<string>();

    for (const obl of obligations) {
      const outstanding = Math.max(0, obl.totalDuePaise - obl.paidAmountPaise);
      totalApplicableInstallmentPaise += obl.totalDuePaise;
      totalAllocatedToObligationsPaise += obl.paidAmountPaise;
      totalOutstandingPaise += outstanding;

      if (outstanding > 0 && todayIst > obl.dueDate) {
        totalOverduePaise += outstanding;
      }
      if (obl.obligationMonth === referenceMonthIst) {
        currentMonthObligationPaise += obl.totalDuePaise;
      }
      if (obl.obligationMonth < referenceMonthIst) {
        previousMonthArrearsPaise += outstanding;
      }

      if (obl.paymentStatus === ObligationPaymentStatus.PAID) {
        paidObligationCount += 1;
      } else if (obl.paymentStatus === ObligationPaymentStatus.PARTIALLY_PAID) {
        partiallyPaidObligationCount += 1;
      } else {
        unpaidObligationCount += 1;
      }

      distinctMembers.add(obl.memberId.toString());
      distinctEnrollments.add(obl.enrollmentId.toString());
    }

    const cashReceivedInPeriodPaise = payments.reduce((sum, p) => sum + p.receivedAmountPaise, 0);

    return {
      referenceMonthIst,
      totalApplicableInstallmentPaise,
      totalAllocatedToObligationsPaise,
      cashReceivedInPeriodPaise,
      totalOutstandingPaise,
      totalOverduePaise,
      currentMonthObligationPaise,
      previousMonthArrearsPaise,
      paidObligationCount,
      partiallyPaidObligationCount,
      unpaidObligationCount,
      distinctMemberCount: distinctMembers.size,
      enrollmentCount: distinctEnrollments.size,
    };
  }

  private async buildObligationFilter(
    query: CollectionQueryDto,
    todayIst: string,
  ): Promise<FilterQuery<MonthlyObligationDocument>> {
    const filter: FilterQuery<MonthlyObligationDocument> = {};

    if (query.groupId) {
      filter.groupId = assertValidObjectId(query.groupId, 'group ID');
    }
    if (query.memberId) {
      filter.memberId = assertValidObjectId(query.memberId, 'member ID');
    }
    if (query.enrollmentId) {
      filter.enrollmentId = assertValidObjectId(query.enrollmentId, 'enrollment ID');
    }
    if (query.obligationMonth) {
      filter.obligationMonth = query.obligationMonth;
    }
    if (query.dueDateFrom || query.dueDateTo) {
      const range: Record<string, string> = {};
      if (query.dueDateFrom) {
        range.$gte = query.dueDateFrom.slice(0, 10);
      }
      if (query.dueDateTo) {
        range.$lte = query.dueDateTo.slice(0, 10);
      }
      filter.dueDate = range;
    }
    if (query.paymentStatus) {
      filter.paymentStatus = query.paymentStatus;
    }
    if (query.isOverdue === true) {
      filter.dueDate = {
        ...(typeof filter.dueDate === 'object' ? (filter.dueDate as Record<string, string>) : {}),
        $lt: todayIst,
      };
      filter.paymentStatus = { $ne: ObligationPaymentStatus.PAID };
    } else if (query.isOverdue === false) {
      filter.$or = [
        { dueDate: { $gte: todayIst } },
        { paymentStatus: ObligationPaymentStatus.PAID },
      ];
    }

    if (query.search && query.search.trim().length > 0) {
      const pattern = new RegExp(escapeRegex(query.search.trim()), 'i');
      const [matchingMembers, matchingGroups] = await Promise.all([
        this.memberModel
          .find(
            { $or: [{ name: pattern }, { phoneNumber: pattern }, { memberCode: pattern }] },
            { _id: 1 },
          )
          .exec(),
        this.groupModel
          .find({ $or: [{ name: pattern }, { groupCode: pattern }] }, { _id: 1 })
          .exec(),
      ]);

      const searchOr: FilterQuery<MonthlyObligationDocument>[] = [{ obligationCode: pattern }];
      if (matchingMembers.length > 0) {
        searchOr.push({ memberId: { $in: matchingMembers.map((m) => m._id) } });
      }
      if (matchingGroups.length > 0) {
        searchOr.push({ groupId: { $in: matchingGroups.map((g) => g._id) } });
      }
      filter.$and = [...(filter.$and ?? []), { $or: searchOr }];
    }

    return filter;
  }

  private async hydrateCollectionItems(
    docs: MonthlyObligationDocument[],
    todayIst: string,
  ): Promise<CollectionItemView[]> {
    if (docs.length === 0) {
      return [];
    }

    const memberIds = Array.from(new Set(docs.map((d) => d.memberId.toString()))).map(
      (id) => new Types.ObjectId(id),
    );
    const groupIds = Array.from(new Set(docs.map((d) => d.groupId.toString()))).map(
      (id) => new Types.ObjectId(id),
    );
    const enrollmentIds = Array.from(new Set(docs.map((d) => d.enrollmentId.toString()))).map(
      (id) => new Types.ObjectId(id),
    );

    const [members, groups, enrollments] = await Promise.all([
      this.memberModel.find({ _id: { $in: memberIds } }).exec(),
      this.groupModel.find({ _id: { $in: groupIds } }).exec(),
      this.enrollmentModel.find({ _id: { $in: enrollmentIds } }).exec(),
    ]);

    const memberMap = new Map(members.map((m) => [m._id.toString(), m]));
    const groupMap = new Map(groups.map((g) => [g._id.toString(), g]));
    const enrollmentMap = new Map(enrollments.map((e) => [e._id.toString(), e]));

    return docs.map((doc) => {
      const safe = toSafeObligation(doc, todayIst);
      const member = memberMap.get(safe.memberId);
      const group = groupMap.get(safe.groupId);
      const enrollment = enrollmentMap.get(safe.enrollmentId);
      return {
        ...safe,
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
            }
          : null,
        enrollment: enrollment
          ? {
              id: enrollment._id.toString(),
              enrollmentCode: enrollment.enrollmentCode,
              enrollmentNumber: enrollment.enrollmentNumber,
            }
          : null,
      };
    });
  }
}
