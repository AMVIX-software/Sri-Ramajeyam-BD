import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { BusinessClockService } from '@/common/services/business-clock.service';
import { AuthenticatedUser } from '@/common/types/authenticated-user.types';
import { PaginationMeta } from '@/common/types/api-response.types';
import { assertValidObjectId } from '@/common/utils/mongo-error.util';
import { buildPaginationMeta, normalizePagination } from '@/common/utils/pagination.util';
import { GroupType } from '@/modules/groups/enums/group-type.enum';
import { Group, GroupDocument } from '@/modules/groups/schemas/group.schema';
import { AccountCode, LedgerTransactionType } from '@/modules/ledger/enums/ledger.enum';
import {
  FinancialLedger,
  FinancialLedgerDocument,
} from '@/modules/ledger/schemas/financial-ledger.schema';
import { Member, MemberDocument } from '@/modules/members/schemas/member.schema';
import { CommonReportQueryDto } from '@/modules/reports/dto/common-report-query.dto';
import { ReportGroupTypeFilter } from '@/modules/reports/enums/report.enum';
import { ReportEnvelope, ResolvedDateWindow } from '@/modules/reports/types/report-metadata.types';
import {
  buildReportEnvelope,
  resolveReportingDateWindow,
} from '@/modules/reports/utils/reporting.util';
import { UserRole } from '@/modules/users/enums/user-role.enum';

export interface HistoricalAccountSummary {
  accountCode: AccountCode;
  totalDebitsPaise: number;
  totalCreditsPaise: number;
  netDebitMinusCreditPaise: number;
  netCreditMinusDebitPaise: number;
}

@Injectable()
export class ReportingFoundationService {
  readonly clock: BusinessClockService;

  constructor(
    @InjectModel(Group.name) private readonly groupModel: Model<GroupDocument>,
    @InjectModel(Member.name) private readonly memberModel: Model<MemberDocument>,
    @InjectModel(FinancialLedger.name)
    private readonly ledgerModel: Model<FinancialLedgerDocument>,
    @Optional() clock?: BusinessClockService,
  ) {
    this.clock = clock ?? new BusinessClockService();
  }

  resolveWindow(query: CommonReportQueryDto): ResolvedDateWindow {
    return resolveReportingDateWindow({
      todayIst: this.clock.getTodayIstIsoDate(),
      datePreset: query.datePreset,
      fromDate: query.fromDate,
      toDate: query.toDate,
      asOfDate: query.asOfDate,
      financialYear: query.financialYear,
    });
  }

  async resolveMatchingGroupIds(query: CommonReportQueryDto): Promise<{
    groupIds: Types.ObjectId[];
    groups: GroupDocument[];
    groupMap: Map<string, GroupDocument>;
  }> {
    const filter: Record<string, unknown> = {};
    if (query.groupId) {
      filter._id = assertValidObjectId(query.groupId, 'groupId');
    }
    if (query.groupType === ReportGroupTypeFilter.FIXED_CHIT) {
      filter.type = GroupType.FIXED_CHIT;
    } else if (query.groupType === ReportGroupTypeFilter.FUND_CHIT) {
      filter.type = { $in: [GroupType.FUND_CHIT, GroupType.AMAVASAI_SAVINGS] };
    }

    const groups = await this.groupModel.find(filter).exec();
    const groupMap = new Map(groups.map((g) => [g._id.toString(), g]));
    return {
      groupIds: groups.map((g) => g._id),
      groups,
      groupMap,
    };
  }

  async resolveMemberForActor(actor: AuthenticatedUser): Promise<MemberDocument> {
    const member = await this.memberModel
      .findOne({ userId: new Types.ObjectId(actor.userId) })
      .exec();
    if (!member) {
      throw new ForbiddenException('No member profile is linked to your account.');
    }
    return member;
  }

  async resolveTargetMemberOrThrow(memberId: string): Promise<MemberDocument> {
    const oid = assertValidObjectId(memberId, 'memberId');
    const member = await this.memberModel.findById(oid).exec();
    if (!member) {
      throw new NotFoundException('Member not found.');
    }
    return member;
  }

  async assertMemberOwnership(
    actor: AuthenticatedUser,
    ownerMemberId: string | Types.ObjectId,
    resourceName = 'resource',
  ): Promise<void> {
    if (actor.role === UserRole.ADMIN) {
      return;
    }
    const member = await this.resolveMemberForActor(actor);
    if (!member._id.equals(new Types.ObjectId(ownerMemberId.toString()))) {
      throw new ForbiddenException(`You are not authorized to access this ${resourceName}.`);
    }
  }

  /**
   * Reconstructs ledger account balances as of an inclusive YYYY-MM-DD cutoff
   * strictly from posted FinancialLedger journal entries (never mutating records).
   */
  async aggregateLedgerAsOf(params: {
    asOfDate: string;
    fromDate?: string | null;
    groupIds?: Types.ObjectId[];
    termId?: string;
    excludeInterGroupEliminations?: boolean;
  }): Promise<{
    byAccount: Map<AccountCode, HistoricalAccountSummary>;
    byTxTypeCash: Map<LedgerTransactionType, { inflowsPaise: number; outflowsPaise: number }>;
    cashInflowsPaise: number;
    cashOutflowsPaise: number;
    internalTransferCashVolumePaise: number;
  }> {
    const match: Record<string, unknown> = {};
    if (params.fromDate || params.asOfDate) {
      const range: Record<string, string> = {};
      if (params.fromDate) range.$gte = params.fromDate;
      if (params.asOfDate) range.$lte = params.asOfDate;
      match.effectiveDate = range;
    }
    if (params.groupIds) {
      match['entries.groupId'] = { $in: params.groupIds };
    }
    if (params.termId) {
      match['entries.termId'] = assertValidObjectId(params.termId, 'termId');
    }

    const entryMatch: Record<string, unknown> = {};
    if (params.groupIds) {
      entryMatch['entries.groupId'] = { $in: params.groupIds };
    }
    if (params.termId) {
      entryMatch['entries.termId'] = assertValidObjectId(params.termId, 'termId');
    }

    const pipeline: Array<Record<string, unknown>> = [{ $match: match }, { $unwind: '$entries' }];
    if (Object.keys(entryMatch).length > 0) {
      pipeline.push({ $match: entryMatch });
    }
    pipeline.push({
      $group: {
        _id: {
          accountCode: '$entries.accountCode',
          transactionType: '$transactionType',
        },
        totalDebits: { $sum: '$entries.debitPaise' },
        totalCredits: { $sum: '$entries.creditPaise' },
      },
    });

    const rows = await this.ledgerModel.aggregate<{
      _id: { accountCode: AccountCode; transactionType: LedgerTransactionType };
      totalDebits: number;
      totalCredits: number;
    }>(pipeline as never[]);

    const byAccount = new Map<AccountCode, HistoricalAccountSummary>();
    const byTxTypeCash = new Map<
      LedgerTransactionType,
      { inflowsPaise: number; outflowsPaise: number }
    >();

    let cashInflowsPaise = 0;
    let cashOutflowsPaise = 0;
    let internalTransferCashVolumePaise = 0;

    for (const row of rows) {
      const { accountCode, transactionType } = row._id;
      const existing = byAccount.get(accountCode) ?? {
        accountCode,
        totalDebitsPaise: 0,
        totalCreditsPaise: 0,
        netDebitMinusCreditPaise: 0,
        netCreditMinusDebitPaise: 0,
      };
      existing.totalDebitsPaise += row.totalDebits;
      existing.totalCreditsPaise += row.totalCredits;
      existing.netDebitMinusCreditPaise = existing.totalDebitsPaise - existing.totalCreditsPaise;
      existing.netCreditMinusDebitPaise = existing.totalCreditsPaise - existing.totalDebitsPaise;
      byAccount.set(accountCode, existing);

      if (accountCode === AccountCode.CASH_BANK) {
        if (transactionType === LedgerTransactionType.INTER_GROUP_BORROWING_TRANSFER) {
          internalTransferCashVolumePaise += row.totalDebits;
        }
        if (
          params.excludeInterGroupEliminations &&
          (transactionType === LedgerTransactionType.INTER_GROUP_BORROWING_TRANSFER ||
            transactionType === LedgerTransactionType.INTER_GROUP_PRINCIPAL_REPAYMENT ||
            transactionType === LedgerTransactionType.INTER_GROUP_INTEREST_PAYMENT)
        ) {
          // For consolidated external cash flow, reciprocal internal inflows and outflows net out
          const net = row.totalDebits - row.totalCredits;
          if (net > 0) cashInflowsPaise += net;
          if (net < 0) cashOutflowsPaise += Math.abs(net);
        } else {
          cashInflowsPaise += row.totalDebits;
          cashOutflowsPaise += row.totalCredits;
        }
        const txEntry = byTxTypeCash.get(transactionType) ?? { inflowsPaise: 0, outflowsPaise: 0 };
        txEntry.inflowsPaise += row.totalDebits;
        txEntry.outflowsPaise += row.totalCredits;
        byTxTypeCash.set(transactionType, txEntry);
      }
    }

    return {
      byAccount,
      byTxTypeCash,
      cashInflowsPaise,
      cashOutflowsPaise,
      internalTransferCashVolumePaise,
    };
  }

  paginateAndSort<T extends Record<string, unknown>>(
    rows: T[],
    query: Pick<CommonReportQueryDto, 'page' | 'limit' | 'sortBy' | 'sortOrder'>,
    allowedSortFields?: readonly string[],
  ): { items: T[]; pagination: PaginationMeta } {
    const { page, limit, skip } = normalizePagination(query.page, query.limit);
    let sorted = [...rows];
    if (query.sortBy) {
      if (allowedSortFields && !allowedSortFields.includes(query.sortBy)) {
        throw new BadRequestException(
          `Unsupported sortBy field "${query.sortBy}". Allowed: ${allowedSortFields.join(', ')}.`,
        );
      }
      const field = query.sortBy;
      const dir = query.sortOrder === 'asc' ? 1 : -1;
      sorted = sorted.sort((a, b) => {
        const av = a[field];
        const bv = b[field];
        if (typeof av === 'number' && typeof bv === 'number') {
          return (av - bv) * dir;
        }
        const asText = (v: unknown): string =>
          typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean' ? String(v) : '';
        return asText(av).localeCompare(asText(bv)) * dir;
      });
    }

    const total = sorted.length;
    const items = sorted.slice(skip, skip + limit);
    return {
      items,
      pagination: buildPaginationMeta(page, limit, total),
    };
  }

  envelope<TSummary, TRow>(params: {
    reportType: string;
    asOfDate: string;
    filters: Record<string, unknown>;
    summary: TSummary;
    data: TRow[];
    pagination?: PaginationMeta;
    warnings?: string[];
  }): ReportEnvelope<TSummary, TRow> {
    return buildReportEnvelope({
      ...params,
      generatedAt: this.clock.getNow(),
    });
  }
}
