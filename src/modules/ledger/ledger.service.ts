import { ConflictException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, FilterQuery, Model, Types } from 'mongoose';
import { PaginatedResult } from '@/common/interceptors/response.interceptor';
import {
  Counter,
  CounterDocument,
  generateNextFormattedCode,
} from '@/common/schemas/counter.schema';
import { BusinessClockService } from '@/common/services/business-clock.service';
import { assertValidObjectId, isMongoDuplicateKeyError } from '@/common/utils/mongo-error.util';
import { buildPaginationMeta, normalizePagination } from '@/common/utils/pagination.util';
import { AuditService } from '@/modules/audit/audit.service';
import { AuditAction, AuditEntityType } from '@/modules/audit/enums/audit-action.enum';
import { FundReservationStatus } from '@/modules/fund-reservations/enums/fund-reservation.enum';
import {
  FundReservation,
  FundReservationDocument,
} from '@/modules/fund-reservations/schemas/fund-reservation.schema';
import { Group, GroupDocument } from '@/modules/groups/schemas/group.schema';
import { LedgerQueryDto } from '@/modules/ledger/dto/ledger-query.dto';
import { AccountCode, LedgerTransactionType } from '@/modules/ledger/enums/ledger.enum';
import {
  FinancialLedger,
  FinancialLedgerDocument,
} from '@/modules/ledger/schemas/financial-ledger.schema';
import {
  GroupFundBalanceView,
  PostLedgerTransactionInput,
  SafeFinancialLedger,
  TermFundBalanceView,
  toSafeFinancialLedger,
  validateBalancedJournalEntries,
} from '@/modules/ledger/types/ledger.types';
import {
  MonthlyObligation,
  MonthlyObligationDocument,
} from '@/modules/obligations/schemas/monthly-obligation.schema';

@Injectable()
export class LedgerService {
  private readonly clock: BusinessClockService;

  constructor(
    @InjectModel(FinancialLedger.name)
    private readonly ledgerModel: Model<FinancialLedgerDocument>,
    @InjectModel(Group.name)
    private readonly groupModel: Model<GroupDocument>,
    @InjectModel(MonthlyObligation.name)
    private readonly obligationModel: Model<MonthlyObligationDocument>,
    @InjectModel(FundReservation.name)
    private readonly reservationModel: Model<FundReservationDocument>,
    @InjectModel(Counter.name)
    private readonly counterModel: Model<CounterDocument>,
    private readonly auditService: AuditService,
    @Optional() clock?: BusinessClockService,
  ) {
    this.clock = clock ?? new BusinessClockService();
  }

  /**
   * Acquires a MongoDB document write lock on the Group inside an active transaction
   * to serialize cash-affecting operations (payments, reversals, reservations, payouts).
   */
  async acquireGroupLockInSession(groupId: string, session: ClientSession): Promise<void> {
    const groupObjectId = assertValidObjectId(groupId, 'group ID');
    const updated = await this.groupModel
      .findOneAndUpdate(
        { _id: groupObjectId },
        { $inc: { financialLockVersion: 1 } },
        { new: true, session },
      )
      .exec();
    if (!updated) {
      throw new NotFoundException('Group not found.');
    }
  }

  /**
   * Acquires deterministic write locks across multiple groups in sorted ObjectId order
   * so simultaneous reciprocal inter-group transfers never deadlock.
   */
  async acquireMultipleGroupLocksInSession(
    groupIds: string[],
    session: ClientSession,
  ): Promise<void> {
    const sortedUniqueIds = Array.from(
      new Set(groupIds.map((id) => assertValidObjectId(id, 'group ID').toString())),
    ).sort();
    for (const groupId of sortedUniqueIds) {
      await this.acquireGroupLockInSession(groupId, session);
    }
  }

  /**
   * Internal-only double-entry posting helper invoked by domain services inside MongoDB transactions.
   */
  async postTransaction(
    input: PostLedgerTransactionInput,
    session: ClientSession,
  ): Promise<SafeFinancialLedger> {
    const { totalDebitPaise } = validateBalancedJournalEntries(input.entries);
    const transactionCode = await generateNextFormattedCode(
      this.counterModel,
      'LEDGER',
      'TXN',
      session,
    );

    try {
      const [created] = await this.ledgerModel.create(
        [
          {
            transactionCode,
            transactionType: input.transactionType,
            effectiveDate: input.effectiveDate,
            postedAt: this.clock.getNow(),
            referenceType: input.referenceType,
            referenceId: input.referenceId,
            idempotencyKey: input.idempotencyKey,
            termId: input.termId ? new Types.ObjectId(input.termId) : null,
            entries: input.entries.map((entry) => ({
              groupId: new Types.ObjectId(entry.groupId),
              termId: entry.termId
                ? new Types.ObjectId(entry.termId)
                : input.termId
                  ? new Types.ObjectId(input.termId)
                  : null,
              accountCode: entry.accountCode,
              debitPaise: entry.debitPaise,
              creditPaise: entry.creditPaise,
            })),
            reversalOfTransactionId: input.reversalOfTransactionId
              ? new Types.ObjectId(input.reversalOfTransactionId)
              : null,
            createdBy: new Types.ObjectId(input.actorUserId),
          },
        ],
        { session },
      );

      if (!created) {
        throw new Error('Failed to post financial ledger transaction.');
      }

      const distinctGroupId = input.entries[0]?.groupId ?? null;
      await this.auditService.record(
        {
          action: AuditAction.LEDGER_POSTED,
          entityType: AuditEntityType.LEDGER,
          entityId: created._id.toString(),
          actorUserId: input.actorUserId,
          groupId: distinctGroupId,
          afterState: {
            transactionCode,
            transactionType: input.transactionType,
            totalPaise: totalDebitPaise,
            referenceType: input.referenceType,
            referenceId: input.referenceId,
          },
        },
        session,
      );

      return toSafeFinancialLedger(created);
    } catch (error: unknown) {
      if (isMongoDuplicateKeyError(error)) {
        throw new ConflictException(
          `Duplicate ledger posting detected for idempotencyKey "${input.idempotencyKey}".`,
        );
      }
      throw error;
    }
  }

  async findAll(query: LedgerQueryDto): Promise<PaginatedResult<SafeFinancialLedger>> {
    const { page, limit, skip } = normalizePagination(query.page, query.limit);
    const filter: FilterQuery<FinancialLedgerDocument> = {};

    if (query.groupId) {
      filter['entries.groupId'] = assertValidObjectId(query.groupId, 'group ID');
    }
    if (query.transactionType) {
      filter.transactionType = query.transactionType;
    }
    if (query.accountCode) {
      filter['entries.accountCode'] = query.accountCode;
    }
    if (query.fromDate || query.toDate) {
      const range: Record<string, string> = {};
      if (query.fromDate) {
        range.$gte = query.fromDate.slice(0, 10);
      }
      if (query.toDate) {
        range.$lte = query.toDate.slice(0, 10);
      }
      filter.effectiveDate = range;
    }

    const [docs, total] = await Promise.all([
      this.ledgerModel
        .find(filter)
        .sort({ postedAt: -1, createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .exec(),
      this.ledgerModel.countDocuments(filter).exec(),
    ]);

    return {
      items: docs.map(toSafeFinancialLedger),
      meta: buildPaginationMeta(page, limit, total),
      message: 'Ledger transactions retrieved successfully',
    };
  }

  async findByGroup(
    groupId: string,
    query: LedgerQueryDto,
  ): Promise<PaginatedResult<SafeFinancialLedger>> {
    assertValidObjectId(groupId, 'group ID');
    const groupExists = await this.groupModel.exists({ _id: groupId }).exec();
    if (!groupExists) {
      throw new NotFoundException('Group not found.');
    }
    return this.findAll({ ...query, groupId });
  }

  async findById(id: string): Promise<SafeFinancialLedger> {
    const objectId = assertValidObjectId(id, 'ledger transaction ID');
    const doc = await this.ledgerModel.findById(objectId).exec();
    if (!doc) {
      throw new NotFoundException('Ledger transaction not found.');
    }
    return toSafeFinancialLedger(doc);
  }

  /**
   * Computes actual group cash balance strictly from posted 1001_CASH_BANK movements
   * and subtracts ACTIVE fund_reservations to compute usable available funds.
   */
  async getGroupFundBalance(
    groupId: string,
    session?: ClientSession,
  ): Promise<GroupFundBalanceView> {
    const groupObjectId = assertValidObjectId(groupId, 'group ID');
    const group = await this.groupModel
      .findById(groupObjectId, null, session ? { session } : undefined)
      .exec();
    if (!group) {
      throw new NotFoundException('Group not found.');
    }

    interface LedgerTxTypeTotals {
      _id: {
        accountCode: AccountCode;
        transactionType: LedgerTransactionType;
      };
      totalDebits: number;
      totalCredits: number;
    }

    const ledgerAggregate = this.ledgerModel.aggregate<LedgerTxTypeTotals>([
      { $match: { 'entries.groupId': groupObjectId } },
      { $unwind: '$entries' },
      { $match: { 'entries.groupId': groupObjectId } },
      {
        $group: {
          _id: {
            accountCode: '$entries.accountCode',
            transactionType: '$transactionType',
          },
          totalDebits: { $sum: '$entries.debitPaise' },
          totalCredits: { $sum: '$entries.creditPaise' },
        },
      },
    ]);
    if (session) {
      ledgerAggregate.session(session);
    }

    const obligationAggregate = this.obligationModel.aggregate<{ _id: null; outstanding: number }>([
      { $match: { groupId: groupObjectId } },
      {
        $group: {
          _id: null,
          outstanding: { $sum: { $subtract: ['$totalDuePaise', '$paidAmountPaise'] } },
        },
      },
    ]);
    if (session) {
      obligationAggregate.session(session);
    }

    const reservationAggregate = this.reservationModel.aggregate<{ _id: null; reserved: number }>([
      { $match: { groupId: groupObjectId, status: FundReservationStatus.ACTIVE } },
      {
        $group: {
          _id: null,
          reserved: { $sum: '$reservedAmountPaise' },
        },
      },
    ]);
    if (session) {
      reservationAggregate.session(session);
    }

    const [accountTotals, obligationTotals, reservationTotals] = await Promise.all([
      ledgerAggregate.exec(),
      obligationAggregate.exec(),
      reservationAggregate.exec(),
    ]);

    let cashInflowsPaise = 0;
    let cashOutflowsPaise = 0;
    let totalCollectionsPaise = 0;
    let totalPayoutsDisbursedPaise = 0;
    let externalBorrowingsReceivedPaise = 0;
    let interGroupBorrowingsReceivedPaise = 0;
    let interGroupLendingOutflowsPaise = 0;
    let externalPrincipalRepaidPaise = 0;
    let interGroupPrincipalRepaidPaise = 0;
    let externalInterestPaidPaise = 0;
    let interGroupInterestPaidPaise = 0;
    let externalLiabilityDebits = 0;
    let externalLiabilityCredits = 0;
    let interGroupPayableDebits = 0;
    let interGroupPayableCredits = 0;
    let interGroupReceivableDebits = 0;
    let interGroupReceivableCredits = 0;
    let externalInterestPayableDebits = 0;
    let externalInterestPayableCredits = 0;
    let interGroupInterestPayableDebits = 0;
    let interGroupInterestPayableCredits = 0;
    let interGroupInterestReceivableDebits = 0;
    let interGroupInterestReceivableCredits = 0;

    for (const row of accountTotals) {
      const { accountCode, transactionType } = row._id;
      if (accountCode === AccountCode.CASH_BANK) {
        cashInflowsPaise += row.totalDebits;
        cashOutflowsPaise += row.totalCredits;

        if (
          transactionType === LedgerTransactionType.MEMBER_PAYOUT_DISBURSEMENT ||
          transactionType === LedgerTransactionType.MATURITY_PAYOUT_DISBURSEMENT
        ) {
          totalPayoutsDisbursedPaise += row.totalCredits;
        } else if (transactionType === LedgerTransactionType.EXTERNAL_BORROWING_RECEIPT) {
          externalBorrowingsReceivedPaise += row.totalDebits;
        } else if (transactionType === LedgerTransactionType.INTER_GROUP_BORROWING_TRANSFER) {
          interGroupBorrowingsReceivedPaise += row.totalDebits;
          interGroupLendingOutflowsPaise += row.totalCredits;
        } else if (transactionType === LedgerTransactionType.BORROWING_PRINCIPAL_REPAYMENT) {
          externalPrincipalRepaidPaise += row.totalCredits;
        } else if (transactionType === LedgerTransactionType.INTER_GROUP_PRINCIPAL_REPAYMENT) {
          interGroupPrincipalRepaidPaise += row.totalCredits;
        } else if (transactionType === LedgerTransactionType.BORROWING_INTEREST_PAYMENT) {
          externalInterestPaidPaise += row.totalCredits;
        } else if (transactionType === LedgerTransactionType.INTER_GROUP_INTEREST_PAYMENT) {
          interGroupInterestPaidPaise += row.totalCredits;
        }
      } else if (accountCode === AccountCode.MEMBER_CONTRIBUTION_LIABILITY) {
        if (transactionType === LedgerTransactionType.MEMBER_PAYMENT_COLLECTION) {
          totalCollectionsPaise += row.totalCredits;
        } else if (transactionType === LedgerTransactionType.MEMBER_PAYMENT_REVERSAL) {
          totalCollectionsPaise -= row.totalDebits;
        }
      } else if (accountCode === AccountCode.EXTERNAL_BORROWING_LIABILITY) {
        externalLiabilityDebits += row.totalDebits;
        externalLiabilityCredits += row.totalCredits;
      } else if (accountCode === AccountCode.INTER_GROUP_PAYABLE) {
        interGroupPayableDebits += row.totalDebits;
        interGroupPayableCredits += row.totalCredits;
      } else if (accountCode === AccountCode.INTER_GROUP_RECEIVABLE) {
        interGroupReceivableDebits += row.totalDebits;
        interGroupReceivableCredits += row.totalCredits;
      } else if (accountCode === AccountCode.INTEREST_PAYABLE) {
        externalInterestPayableDebits += row.totalDebits;
        externalInterestPayableCredits += row.totalCredits;
      } else if (accountCode === AccountCode.INTER_GROUP_INTEREST_PAYABLE) {
        interGroupInterestPayableDebits += row.totalDebits;
        interGroupInterestPayableCredits += row.totalCredits;
      } else if (accountCode === AccountCode.INTER_GROUP_INTEREST_RECEIVABLE) {
        interGroupInterestReceivableDebits += row.totalDebits;
        interGroupInterestReceivableCredits += row.totalCredits;
      }
    }

    const actualCashBalancePaise = cashInflowsPaise - cashOutflowsPaise;
    const reservedFundsPaise = reservationTotals[0]?.reserved ?? 0;
    const availableFundsPaise = actualCashBalancePaise - reservedFundsPaise;
    const outstandingMemberInstallmentsPaise = obligationTotals[0]?.outstanding ?? 0;

    return {
      groupId: group._id.toString(),
      groupCode: group.groupCode,
      groupName: group.name,
      currency: group.currency,
      accountingModel: 'OPERATIONAL_CASH_CLEARING',
      actualCashBalancePaise,
      reservedFundsPaise,
      availableFundsPaise,
      totalCollectionsPaise,
      totalPayoutsDisbursedPaise,
      cashInflowsPaise,
      cashOutflowsPaise,
      externalBorrowingsReceivedPaise,
      interGroupBorrowingsReceivedPaise,
      interGroupLendingOutflowsPaise,
      externalPrincipalRepaidPaise,
      interGroupPrincipalRepaidPaise,
      externalInterestPaidPaise,
      interGroupInterestPaidPaise,
      outstandingExternalPrincipalPaise: externalLiabilityCredits - externalLiabilityDebits,
      outstandingInterGroupPayablePaise: interGroupPayableCredits - interGroupPayableDebits,
      interGroupPrincipalReceivablePaise: interGroupReceivableDebits - interGroupReceivableCredits,
      outstandingInterestPayablePaise:
        externalInterestPayableCredits -
        externalInterestPayableDebits +
        (interGroupInterestPayableCredits - interGroupInterestPayableDebits),
      interGroupInterestReceivablePaise:
        interGroupInterestReceivableDebits - interGroupInterestReceivableCredits,
      outstandingMemberInstallmentsPaise,
      asOfTimestamp: this.clock.getNow(),
    };
  }

  /**
   * Computes strict term-level cash balance and available cash for a Fund Chit term,
   * preventing one term from silently consuming another term's funds while respecting
   * overall group cash & active reservations.
   */
  async getTermFundBalance(
    groupId: string,
    termId: string,
    session?: ClientSession,
  ): Promise<TermFundBalanceView> {
    const groupObjectId = assertValidObjectId(groupId, 'group ID');
    const termObjectId = assertValidObjectId(termId, 'term ID');

    const groupBalance = await this.getGroupFundBalance(groupId, session);

    const termCashAgg = this.ledgerModel.aggregate<{
      _id: null;
      totalDebits: number;
      totalCredits: number;
    }>([
      {
        $match: {
          'entries.groupId': groupObjectId,
          'entries.termId': termObjectId,
        },
      },
      { $unwind: '$entries' },
      {
        $match: {
          'entries.groupId': groupObjectId,
          'entries.termId': termObjectId,
          'entries.accountCode': AccountCode.CASH_BANK,
        },
      },
      {
        $group: {
          _id: null,
          totalDebits: { $sum: '$entries.debitPaise' },
          totalCredits: { $sum: '$entries.creditPaise' },
        },
      },
    ]);
    if (session) {
      termCashAgg.session(session);
    }

    const termResAgg = this.reservationModel.aggregate<{ _id: null; reserved: number }>([
      {
        $match: {
          groupId: groupObjectId,
          termId: termObjectId,
          status: FundReservationStatus.ACTIVE,
        },
      },
      {
        $group: {
          _id: null,
          reserved: { $sum: '$reservedAmountPaise' },
        },
      },
    ]);
    if (session) {
      termResAgg.session(session);
    }

    const [cashRows, resRows] = await Promise.all([termCashAgg.exec(), termResAgg.exec()]);
    const termCashInflowsPaise = cashRows[0]?.totalDebits ?? 0;
    const termCashOutflowsPaise = cashRows[0]?.totalCredits ?? 0;
    const actualTermCashBalancePaise = termCashInflowsPaise - termCashOutflowsPaise;
    const termReservedFundsPaise = resRows[0]?.reserved ?? 0;
    const termAvailableFundsPaise = actualTermCashBalancePaise - termReservedFundsPaise;
    const effectiveAvailableFundsPaise = Math.min(
      termAvailableFundsPaise,
      groupBalance.availableFundsPaise,
    );

    return {
      groupId: groupObjectId.toString(),
      termId: termObjectId.toString(),
      actualTermCashBalancePaise,
      termReservedFundsPaise,
      termAvailableFundsPaise,
      groupActualCashBalancePaise: groupBalance.actualCashBalancePaise,
      groupReservedFundsPaise: groupBalance.reservedFundsPaise,
      groupAvailableFundsPaise: groupBalance.availableFundsPaise,
      effectiveAvailableFundsPaise,
      termCashInflowsPaise,
      termCashOutflowsPaise,
      asOfTimestamp: this.clock.getNow(),
    };
  }
}
