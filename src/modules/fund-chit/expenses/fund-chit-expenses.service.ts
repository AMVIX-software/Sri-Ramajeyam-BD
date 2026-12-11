import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { Connection, FilterQuery, Model, Types } from 'mongoose';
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
import { runInTransaction } from '@/common/utils/transaction.util';
import { AuditService } from '@/modules/audit/audit.service';
import { AuditAction, AuditEntityType } from '@/modules/audit/enums/audit-action.enum';
import { FundChitExpenseApprovalStatus } from '@/modules/fund-chit/common/enums/fund-chit.enum';
import { FundChitCommonService } from '@/modules/fund-chit/common/services/fund-chit-common.service';
import {
  ApproveFundChitExpenseDto,
  CreateFundChitExpenseDto,
  FundChitExpenseQueryDto,
} from '@/modules/fund-chit/expenses/dto/fund-chit-expense.dto';
import {
  FundChitExpense,
  FundChitExpenseDocument,
} from '@/modules/fund-chit/expenses/schemas/fund-chit-expense.schema';
import {
  FundChitGroup,
  FundChitGroupDocument,
} from '@/modules/fund-chit/groups/schemas/fund-chit-group.schema';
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
import { ReceiptType } from '@/modules/receipts/enums/receipt-status.enum';
import { ReceiptsService } from '@/modules/receipts/receipts.service';
import { UserRole } from '@/modules/users/enums/user-role.enum';

@Injectable()
export class FundChitExpensesService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(FundChitExpense.name)
    private readonly expenseModel: Model<FundChitExpenseDocument>,
    @InjectModel(FundChitTerm.name) private readonly termModel: Model<FundChitTermDocument>,
    @InjectModel(FundChitGroup.name) private readonly fcGroupModel: Model<FundChitGroupDocument>,
    @InjectModel(Counter.name) private readonly counterModel: Model<CounterDocument>,
    private readonly commonService: FundChitCommonService,
    private readonly ledgerService: LedgerService,
    private readonly receiptsService: ReceiptsService,
    private readonly auditService: AuditService,
    private readonly clock: BusinessClockService,
  ) {}

  async create(
    dto: CreateFundChitExpenseDto,
    actorUserId: string,
  ): Promise<Record<string, unknown>> {
    this.commonService.assertFundChitOperationsEnabled();
    assertSafePositivePaise(dto.expenseAmountPaise, 'expenseAmountPaise');
    this.commonService.assertClearedPaymentMethod(dto.paymentMethod, dto.chequeCleared);
    this.commonService.assertNotFutureBusinessDate(dto.expenseDate, 'expenseDate');

    const termObjId = assertValidObjectId(dto.termId, 'termId');

    return runInTransaction(this.connection, async (session) => {
      const term = await this.termModel.findById(termObjId, null, { session }).exec();
      if (!term) {
        throw new NotFoundException('Fund Chit term not found.');
      }

      const expenseCode = await generateNextFormattedCode(
        this.counterModel,
        'FUND_CHIT_EXPENSE',
        'FEX',
        session,
      );

      const [created] = await this.expenseModel.create(
        [
          {
            expenseCode,
            groupId: term.groupId,
            termId: term._id,
            expenseCategory: dto.expenseCategory,
            description: dto.description.trim(),
            expenseAmountPaise: dto.expenseAmountPaise,
            expenseDate: dto.expenseDate,
            paymentMethod: dto.paymentMethod,
            referenceNumber: dto.referenceNumber ? dto.referenceNumber.trim() : null,
            approvalStatus: FundChitExpenseApprovalStatus.PENDING,
            createdBy: new Types.ObjectId(actorUserId),
          },
        ],
        { session },
      );

      await this.auditService.record(
        {
          action: AuditAction.FUND_CHIT_EXPENSE_CREATED,
          entityType: AuditEntityType.FUND_CHIT_EXPENSE,
          entityId: created!._id.toString(),
          actorUserId,
          actorRole: UserRole.ADMIN,
          groupId: term.groupId.toString(),
          termId: term._id.toString(),
          afterState: {
            expenseCode,
            expenseCategory: dto.expenseCategory,
            expenseAmountPaise: dto.expenseAmountPaise,
            approvalStatus: FundChitExpenseApprovalStatus.PENDING,
          },
        },
        session,
      );

      return this.toSafeExpense(created!);
    });
  }

  async findAll(query: FundChitExpenseQueryDto): Promise<PaginatedResult<Record<string, unknown>>> {
    const { page, limit, skip } = normalizePagination(query.page, query.limit);
    const filter: FilterQuery<FundChitExpenseDocument> = {};
    if (query.groupId) {
      filter.groupId = assertValidObjectId(query.groupId, 'group ID');
    }
    if (query.termId) {
      filter.termId = assertValidObjectId(query.termId, 'term ID');
    }
    if (query.approvalStatus) {
      filter.approvalStatus = query.approvalStatus;
    }

    const [docs, total] = await Promise.all([
      this.expenseModel
        .find(filter)
        .sort({ expenseDate: -1, createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .exec(),
      this.expenseModel.countDocuments(filter).exec(),
    ]);

    return {
      items: docs.map((d) => this.toSafeExpense(d)),
      meta: buildPaginationMeta(page, limit, total),
      message: 'Fund Chit expenses retrieved successfully',
    };
  }

  async approve(
    expenseId: string,
    dto: ApproveFundChitExpenseDto,
    actorUserId: string,
  ): Promise<Record<string, unknown>> {
    const objId = assertValidObjectId(expenseId, 'expense ID');

    return runInTransaction(this.connection, async (session) => {
      const expense = await this.expenseModel.findById(objId, null, { session }).exec();
      if (!expense) {
        throw new NotFoundException('Fund Chit expense not found.');
      }
      if (expense.approvalStatus !== FundChitExpenseApprovalStatus.PENDING) {
        throw new BadRequestException(
          `Only PENDING expenses can be approved (current status: ${expense.approvalStatus}).`,
        );
      }

      expense.approvalStatus = FundChitExpenseApprovalStatus.APPROVED;
      expense.approvedBy = new Types.ObjectId(actorUserId);
      expense.approvedAt = this.clock.getNow();
      expense.approvalNotes = dto.approvalNotes ? dto.approvalNotes.trim() : null;
      const saved = await expense.save({ session });

      await this.auditService.record(
        {
          action: AuditAction.FUND_CHIT_EXPENSE_APPROVED,
          entityType: AuditEntityType.FUND_CHIT_EXPENSE,
          entityId: saved._id.toString(),
          actorUserId,
          actorRole: UserRole.ADMIN,
          groupId: saved.groupId.toString(),
          termId: saved.termId.toString(),
          reason: saved.approvalNotes,
        },
        session,
      );

      return this.toSafeExpense(saved);
    });
  }

  async post(
    expenseId: string,
    idempotencyKeyHeader: string | undefined,
    actorUserId: string,
  ): Promise<Record<string, unknown>> {
    this.commonService.assertFundChitOperationsEnabled();
    const idempotencyKey = this.commonService.requireIdempotencyKey(idempotencyKeyHeader);
    const objId = assertValidObjectId(expenseId, 'expense ID');
    const operationKey = `FC_EXP_POST:${objId.toString()}:${idempotencyKey}`;
    const requestHash = this.commonService.computeHash({ expenseId: objId.toString() });

    try {
      return await runInTransaction(this.connection, async (session) => {
        const existingIdem = await this.commonService.getIdempotencyRecord(operationKey, session);
        if (existingIdem) {
          if (existingIdem.requestHash !== requestHash) {
            throw new ConflictException('Idempotency-Key conflict on expense posting.');
          }
          const existing = await this.expenseModel.findById(objId, null, { session }).exec();
          if (existing) {
            return this.toSafeExpense(existing);
          }
        }

        const expense = await this.expenseModel.findById(objId, null, { session }).exec();
        if (!expense) {
          throw new NotFoundException('Fund Chit expense not found.');
        }

        if (expense.approvalStatus === FundChitExpenseApprovalStatus.POSTED) {
          throw new ConflictException(`Expense ${expense.expenseCode} is already POSTED.`);
        }
        if (expense.approvalStatus !== FundChitExpenseApprovalStatus.APPROVED) {
          throw new BadRequestException(
            `Expense must be APPROVED before posting (current status: ${expense.approvalStatus}).`,
          );
        }

        await this.commonService.acquireGroupAndTermLocksInSession(
          expense.groupId.toString(),
          expense.termId.toString(),
          session,
        );

        await this.commonService.assertSufficientTermAvailableCash(
          expense.groupId.toString(),
          expense.termId.toString(),
          expense.expenseAmountPaise,
          'group operating expense',
          session,
        );

        const group = await this.fcGroupModel.findById(expense.groupId, null, { session }).exec();
        if (!group) {
          throw new NotFoundException('Fund Chit group not found.');
        }

        const ledgerTx = await this.ledgerService.postTransaction(
          {
            transactionType: LedgerTransactionType.FUND_CHIT_EXPENSE,
            effectiveDate: expense.expenseDate,
            referenceType: LedgerReferenceType.FUND_CHIT_EXPENSE,
            referenceId: expense._id.toString(),
            idempotencyKey: `FC_EXP_TXN:${expense._id.toString()}:${idempotencyKey}`,
            termId: expense.termId.toString(),
            actorUserId,
            entries: [
              {
                groupId: expense.groupId.toString(),
                termId: expense.termId.toString(),
                accountCode: AccountCode.GROUP_OPERATING_EXPENSE,
                debitPaise: expense.expenseAmountPaise,
                creditPaise: 0,
              },
              {
                groupId: expense.groupId.toString(),
                termId: expense.termId.toString(),
                accountCode: AccountCode.CASH_BANK,
                debitPaise: 0,
                creditPaise: expense.expenseAmountPaise,
              },
            ],
          },
          session,
        );

        const receipt = await this.receiptsService.issueFundChitVoucherInSession(
          {
            receiptType: ReceiptType.FUND_CHIT_EXPENSE_VOUCHER,
            fundChitTransactionId: expense._id.toString(),
            transactionCode: expense.expenseCode,
            groupId: group._id.toString(),
            termId: expense.termId.toString(),
            groupCode: group.groupCode,
            groupName: group.groupName,
            memberId: null,
            memberCode: null,
            memberName: null,
            memberPhoneNumber: null,
            amountPaise: expense.expenseAmountPaise,
            transactionDate: expense.expenseDate,
            paymentMethod: expense.paymentMethod,
            referenceNumber: expense.referenceNumber,
            ledgerTransactionId: ledgerTx.id,
            voucherSnapshot: {
              expenseCategory: expense.expenseCategory,
              description: expense.description,
            },
            actorUserId,
          },
          session,
        );

        expense.approvalStatus = FundChitExpenseApprovalStatus.POSTED;
        expense.ledgerTransactionId = new Types.ObjectId(ledgerTx.id);
        expense.receiptId = new Types.ObjectId(receipt.id);
        expense.postIdempotencyKey = idempotencyKey;
        expense.postedBy = new Types.ObjectId(actorUserId);
        expense.postedAt = this.clock.getNow();
        const saved = await expense.save({ session });

        await this.auditService.record(
          {
            action: AuditAction.FUND_CHIT_EXPENSE_POSTED,
            entityType: AuditEntityType.FUND_CHIT_EXPENSE,
            entityId: saved._id.toString(),
            actorUserId,
            actorRole: UserRole.ADMIN,
            groupId: saved.groupId.toString(),
            termId: saved.termId.toString(),
            afterState: {
              expenseCode: saved.expenseCode,
              expenseAmountPaise: saved.expenseAmountPaise,
              ledgerTransactionId: ledgerTx.id,
              receiptId: receipt.id,
            },
          },
          session,
        );

        await this.commonService.saveIdempotencyRecord(
          operationKey,
          requestHash,
          { expenseId: saved._id.toString() },
          session,
        );

        return this.toSafeExpense(saved);
      });
    } catch (error: unknown) {
      if (isMongoDuplicateKeyError(error)) {
        const persisted = await this.commonService.getIdempotencyRecord(operationKey);
        if (persisted) {
          const existing = await this.expenseModel.findById(objId).exec();
          if (existing) {
            return this.toSafeExpense(existing);
          }
        }
        throw new ConflictException('Duplicate expense posting blocked.');
      }
      throw error;
    }
  }

  toSafeExpense(doc: FundChitExpenseDocument): Record<string, unknown> {
    return {
      id: doc._id.toString(),
      expenseCode: doc.expenseCode,
      groupId: doc.groupId.toString(),
      termId: doc.termId.toString(),
      expenseCategory: doc.expenseCategory,
      description: doc.description,
      expenseAmountPaise: doc.expenseAmountPaise,
      expenseDate: doc.expenseDate,
      paymentMethod: doc.paymentMethod,
      referenceNumber: doc.referenceNumber ?? null,
      approvalStatus: doc.approvalStatus,
      approvedAt: doc.approvedAt ?? null,
      approvalNotes: doc.approvalNotes ?? null,
      ledgerTransactionId: doc.ledgerTransactionId ? doc.ledgerTransactionId.toString() : null,
      receiptId: doc.receiptId ? doc.receiptId.toString() : null,
      postedAt: doc.postedAt ?? null,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
    };
  }
}
