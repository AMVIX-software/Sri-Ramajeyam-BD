import { ForbiddenException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, FilterQuery, Model, Types } from 'mongoose';
import { PaginatedResult } from '@/common/interceptors/response.interceptor';
import {
  Counter,
  CounterDocument,
  generateNextFormattedCode,
} from '@/common/schemas/counter.schema';
import { BusinessClockService } from '@/common/services/business-clock.service';
import { AuthenticatedUser } from '@/common/types/authenticated-user.types';
import { assertValidObjectId, escapeRegex } from '@/common/utils/mongo-error.util';
import { buildPaginationMeta, normalizePagination } from '@/common/utils/pagination.util';
import { AuditService } from '@/modules/audit/audit.service';
import { AuditAction, AuditEntityType } from '@/modules/audit/enums/audit-action.enum';
import { Member, MemberDocument } from '@/modules/members/schemas/member.schema';
import { ReceiptQueryDto } from '@/modules/receipts/dto/receipt-query.dto';
import { ReceiptStatus, ReceiptType } from '@/modules/receipts/enums/receipt-status.enum';
import {
  Receipt,
  ReceiptAllocationSnapshot,
  ReceiptDocument,
} from '@/modules/receipts/schemas/receipt.schema';
import { UserRole } from '@/modules/users/enums/user-role.enum';

export interface IssueReceiptInput {
  paymentId: string;
  memberId: string;
  groupId: string;
  receivedAmountPaise: number;
  paymentDate: string;
  paymentMethod: string;
  referenceNumber: string | null;
  memberCode: string;
  memberName: string;
  memberPhoneNumber: string;
  groupCode: string;
  groupName: string;
  allocationSnapshot: ReceiptAllocationSnapshot[];
  actorUserId: string;
}

export interface IssuePayoutReceiptInput {
  receiptType: ReceiptType.PAYOUT_RECEIPT | ReceiptType.MATURITY_PAYOUT_RECEIPT;
  payoutId: string;
  payoutCode: string;
  memberId: string;
  groupId: string;
  enrollmentId: string;
  enrollmentCode: string;
  enrollmentNumber: number;
  payoutAmountPaise: number;
  originalRequestedAt: Date | null;
  originalQuotedAmountPaise: number;
  disbursementDate: string;
  applicablePayoutGroupMonth: number;
  paymentMethod: string;
  referenceNumber: string | null;
  outstandingInstallmentsPaise: number;
  nextMonthInstallmentPaise: number | null;
  memberCode: string;
  memberName: string;
  memberPhoneNumber: string;
  groupCode: string;
  groupName: string;
  actorUserId: string;
}

export interface IssueBorrowingVoucherInput {
  receiptType:
    | ReceiptType.BORROWING_RECEIPT
    | ReceiptType.PRINCIPAL_REPAYMENT_VOUCHER
    | ReceiptType.INTEREST_PAYMENT_VOUCHER
    | ReceiptType.INTER_GROUP_TRANSFER_VOUCHER;
  borrowingId: string;
  borrowingCode: string;
  borrowingTransactionId: string;
  groupId: string;
  groupCode: string;
  groupName: string;
  counterpartyLabel: string;
  amountPaise: number;
  transactionDate: string;
  paymentMethod: string;
  referenceNumber: string | null;
  ledgerTransactionId: string;
  voucherSnapshot: Record<string, unknown>;
  actorUserId: string;
}

export interface IssueFundChitVoucherInput {
  receiptType:
    | ReceiptType.FUND_CHIT_SAVINGS_RECEIPT
    | ReceiptType.FUND_CHIT_DISTRIBUTION_VOUCHER
    | ReceiptType.FUND_CHIT_INTEREST_RECEIPT
    | ReceiptType.FUND_CHIT_PRINCIPAL_REPAYMENT_RECEIPT
    | ReceiptType.FUND_CHIT_PENALTY_RECEIPT
    | ReceiptType.FUND_CHIT_SETTLEMENT_VOUCHER
    | ReceiptType.FUND_CHIT_EXPENSE_VOUCHER;
  fundChitTransactionId: string;
  transactionCode: string;
  groupId: string;
  termId: string;
  groupCode: string;
  groupName: string;
  memberId: string | null;
  memberCode: string | null;
  memberName: string | null;
  memberPhoneNumber: string | null;
  amountPaise: number;
  transactionDate: string;
  paymentMethod: string;
  referenceNumber: string | null;
  ledgerTransactionId: string | null;
  allocationSnapshot?: ReceiptAllocationSnapshot[];
  voucherSnapshot: Record<string, unknown>;
  actorUserId: string;
  actorRole?: UserRole;
}

export interface SafeReceipt {
  id: string;
  receiptNumber: string;
  receiptType: ReceiptType;
  paymentId: string | null;
  payoutId: string | null;
  borrowingId: string | null;
  borrowingTransactionId: string | null;
  fundChitTransactionId: string | null;
  termId: string | null;
  memberId: string | null;
  groupId: string;
  receivedAmountPaise: number;
  paymentDate: string;
  paymentMethod: string;
  referenceNumber: string | null;
  memberCode: string | null;
  memberName: string | null;
  memberPhoneNumber: string | null;
  groupCode: string;
  groupName: string;
  allocationSnapshot: ReceiptAllocationSnapshot[];
  payoutSnapshot: Record<string, unknown> | null;
  voucherSnapshot: Record<string, unknown> | null;
  status: ReceiptStatus;
  issuedAt: Date;
  issuedBy: string;
  reversedAt: Date | null;
  reversalReason: string | null;
}

@Injectable()
export class ReceiptsService {
  private readonly clock: BusinessClockService;

  constructor(
    @InjectModel(Receipt.name) private readonly receiptModel: Model<ReceiptDocument>,
    @InjectModel(Member.name) private readonly memberModel: Model<MemberDocument>,
    @InjectModel(Counter.name) private readonly counterModel: Model<CounterDocument>,
    private readonly auditService: AuditService,
    @Optional() clock?: BusinessClockService,
  ) {
    this.clock = clock ?? new BusinessClockService();
  }

  async issueForPaymentInSession(
    input: IssueReceiptInput,
    session: ClientSession,
  ): Promise<SafeReceipt> {
    const receiptNumber = await generateNextFormattedCode(
      this.counterModel,
      'RECEIPT',
      'RCP',
      session,
    );

    const [created] = await this.receiptModel.create(
      [
        {
          receiptNumber,
          receiptType: ReceiptType.COLLECTION_RECEIPT,
          paymentId: new Types.ObjectId(input.paymentId),
          payoutId: null,
          memberId: new Types.ObjectId(input.memberId),
          groupId: new Types.ObjectId(input.groupId),
          receivedAmountPaise: input.receivedAmountPaise,
          paymentDate: input.paymentDate,
          paymentMethod: input.paymentMethod,
          referenceNumber: input.referenceNumber,
          memberCode: input.memberCode,
          memberName: input.memberName,
          memberPhoneNumber: input.memberPhoneNumber,
          groupCode: input.groupCode,
          groupName: input.groupName,
          allocationSnapshot: input.allocationSnapshot,
          payoutSnapshot: null,
          status: ReceiptStatus.ISSUED,
          issuedAt: new Date(),
          issuedBy: new Types.ObjectId(input.actorUserId),
          reversedAt: null,
          reversalReason: null,
        },
      ],
      { session },
    );

    if (!created) {
      throw new Error('Failed to generate receipt.');
    }

    await this.auditService.record(
      {
        action: AuditAction.RECEIPT_ISSUED,
        entityType: AuditEntityType.RECEIPT,
        entityId: created._id.toString(),
        actorUserId: input.actorUserId,
        groupId: input.groupId,
        afterState: {
          receiptNumber,
          receiptType: ReceiptType.COLLECTION_RECEIPT,
          paymentId: input.paymentId,
          receivedAmountPaise: input.receivedAmountPaise,
        },
      },
      session,
    );

    return this.toSafeReceipt(created);
  }

  async issueForPayoutInSession(
    input: IssuePayoutReceiptInput,
    session: ClientSession,
  ): Promise<SafeReceipt> {
    const receiptNumber = await generateNextFormattedCode(
      this.counterModel,
      'RECEIPT',
      'RCP',
      session,
    );

    const payoutSnapshot: Record<string, unknown> = {
      payoutCode: input.payoutCode,
      enrollmentId: input.enrollmentId,
      enrollmentCode: input.enrollmentCode,
      enrollmentNumber: input.enrollmentNumber,
      originalRequestedAt: input.originalRequestedAt,
      originalQuotedAmountPaise: input.originalQuotedAmountPaise,
      disbursementDate: input.disbursementDate,
      applicablePayoutGroupMonth: input.applicablePayoutGroupMonth,
      payoutAmountPaise: input.payoutAmountPaise,
      outstandingInstallmentsPaise: input.outstandingInstallmentsPaise,
      nextMonthInstallmentPaise: input.nextMonthInstallmentPaise,
    };

    const [created] = await this.receiptModel.create(
      [
        {
          receiptNumber,
          receiptType: input.receiptType,
          paymentId: null,
          payoutId: new Types.ObjectId(input.payoutId),
          borrowingId: null,
          borrowingTransactionId: null,
          memberId: new Types.ObjectId(input.memberId),
          groupId: new Types.ObjectId(input.groupId),
          receivedAmountPaise: input.payoutAmountPaise,
          paymentDate: input.disbursementDate,
          paymentMethod: input.paymentMethod,
          referenceNumber: input.referenceNumber,
          memberCode: input.memberCode,
          memberName: input.memberName,
          memberPhoneNumber: input.memberPhoneNumber,
          groupCode: input.groupCode,
          groupName: input.groupName,
          allocationSnapshot: [],
          payoutSnapshot,
          voucherSnapshot: null,
          status: ReceiptStatus.ISSUED,
          issuedAt: this.clock.getNow(),
          issuedBy: new Types.ObjectId(input.actorUserId),
          reversedAt: null,
          reversalReason: null,
        },
      ],
      { session },
    );

    if (!created) {
      throw new Error('Failed to generate payout receipt.');
    }

    await this.auditService.record(
      {
        action: AuditAction.RECEIPT_ISSUED,
        entityType: AuditEntityType.RECEIPT,
        entityId: created._id.toString(),
        actorUserId: input.actorUserId,
        actorRole: UserRole.ADMIN,
        groupId: input.groupId,
        afterState: {
          receiptNumber,
          receiptType: input.receiptType,
          payoutId: input.payoutId,
          payoutCode: input.payoutCode,
          payoutAmountPaise: input.payoutAmountPaise,
        },
      },
      session,
    );

    return this.toSafeReceipt(created);
  }

  async markReversedInSession(
    paymentId: string,
    reason: string,
    actorUserId: string,
    session: ClientSession,
  ): Promise<SafeReceipt> {
    const receipt = await this.receiptModel
      .findOne({ paymentId: new Types.ObjectId(paymentId) }, null, { session })
      .exec();
    if (!receipt) {
      throw new NotFoundException('Associated payment receipt not found.');
    }

    receipt.status = ReceiptStatus.REVERSED;
    receipt.reversedAt = new Date();
    receipt.reversalReason = reason;
    const saved = await receipt.save({ session });

    await this.auditService.record(
      {
        action: AuditAction.RECEIPT_REVERSED,
        entityType: AuditEntityType.RECEIPT,
        entityId: saved._id.toString(),
        actorUserId,
        groupId: saved.groupId.toString(),
        reason,
        beforeState: { status: ReceiptStatus.ISSUED },
        afterState: { status: ReceiptStatus.REVERSED },
      },
      session,
    );

    return this.toSafeReceipt(saved);
  }

  async findAll(query: ReceiptQueryDto): Promise<PaginatedResult<SafeReceipt>> {
    const { page, limit, skip } = normalizePagination(query.page, query.limit);
    const filter: FilterQuery<ReceiptDocument> = {};

    if (query.groupId) {
      filter.groupId = assertValidObjectId(query.groupId, 'group ID');
    }
    if (query.memberId) {
      filter.memberId = assertValidObjectId(query.memberId, 'member ID');
    }
    if (query.status) {
      filter.status = query.status;
    }
    if (query.search && query.search.trim().length > 0) {
      filter.receiptNumber = new RegExp(escapeRegex(query.search.trim()), 'i');
    }

    const [docs, total] = await Promise.all([
      this.receiptModel.find(filter).sort({ issuedAt: -1 }).skip(skip).limit(limit).exec(),
      this.receiptModel.countDocuments(filter).exec(),
    ]);

    return {
      items: docs.map((d) => this.toSafeReceipt(d)),
      meta: buildPaginationMeta(page, limit, total),
      message: 'Receipts retrieved successfully',
    };
  }

  async findMine(userId: string, query: ReceiptQueryDto): Promise<PaginatedResult<SafeReceipt>> {
    const member = await this.memberModel.findOne({ userId: new Types.ObjectId(userId) }).exec();
    if (!member) {
      throw new NotFoundException('No member profile is linked to your account.');
    }
    return this.findAll({ ...query, memberId: member._id.toString() });
  }

  async findById(id: string, actor: AuthenticatedUser): Promise<SafeReceipt> {
    const objectId = assertValidObjectId(id, 'receipt ID');
    const receipt = await this.receiptModel.findById(objectId).exec();
    if (!receipt) {
      throw new NotFoundException('Receipt not found.');
    }

    if (actor.role === UserRole.MEMBER) {
      const member = await this.memberModel
        .findOne({ userId: new Types.ObjectId(actor.userId) })
        .exec();
      if (!member || !receipt.memberId || !receipt.memberId.equals(member._id)) {
        throw new ForbiddenException('You can only view your own receipts.');
      }
    }

    return this.toSafeReceipt(receipt);
  }

  async issueBorrowingVoucherInSession(
    input: IssueBorrowingVoucherInput,
    session: ClientSession,
  ): Promise<SafeReceipt> {
    const receiptNumber = await generateNextFormattedCode(
      this.counterModel,
      'RECEIPT',
      'RCP',
      session,
    );

    const [created] = await this.receiptModel.create(
      [
        {
          receiptNumber,
          receiptType: input.receiptType,
          paymentId: null,
          payoutId: null,
          borrowingId: new Types.ObjectId(input.borrowingId),
          borrowingTransactionId: new Types.ObjectId(input.borrowingTransactionId),
          memberId: null,
          groupId: new Types.ObjectId(input.groupId),
          receivedAmountPaise: input.amountPaise,
          paymentDate: input.transactionDate,
          paymentMethod: input.paymentMethod,
          referenceNumber: input.referenceNumber,
          memberCode: input.borrowingCode,
          memberName: input.counterpartyLabel,
          memberPhoneNumber: null,
          groupCode: input.groupCode,
          groupName: input.groupName,
          allocationSnapshot: [],
          payoutSnapshot: null,
          voucherSnapshot: {
            borrowingCode: input.borrowingCode,
            ledgerTransactionId: input.ledgerTransactionId,
            counterpartyLabel: input.counterpartyLabel,
            ...input.voucherSnapshot,
          },
          status: ReceiptStatus.ISSUED,
          issuedAt: this.clock.getNow(),
          issuedBy: new Types.ObjectId(input.actorUserId),
          reversedAt: null,
          reversalReason: null,
        },
      ],
      { session },
    );

    if (!created) {
      throw new Error('Failed to generate borrowing voucher.');
    }

    await this.auditService.record(
      {
        action: AuditAction.RECEIPT_ISSUED,
        entityType: AuditEntityType.RECEIPT,
        entityId: created._id.toString(),
        actorUserId: input.actorUserId,
        actorRole: UserRole.ADMIN,
        groupId: input.groupId,
        afterState: {
          receiptNumber,
          receiptType: input.receiptType,
          borrowingId: input.borrowingId,
          borrowingCode: input.borrowingCode,
          amountPaise: input.amountPaise,
        },
      },
      session,
    );

    return this.toSafeReceipt(created);
  }

  async issueFundChitVoucherInSession(
    input: IssueFundChitVoucherInput,
    session: ClientSession,
  ): Promise<SafeReceipt> {
    const receiptNumber = await generateNextFormattedCode(
      this.counterModel,
      'RECEIPT',
      'RCP',
      session,
    );

    const [created] = await this.receiptModel.create(
      [
        {
          receiptNumber,
          receiptType: input.receiptType,
          paymentId: null,
          payoutId: null,
          borrowingId: null,
          borrowingTransactionId: null,
          fundChitTransactionId: new Types.ObjectId(input.fundChitTransactionId),
          termId: new Types.ObjectId(input.termId),
          memberId: input.memberId ? new Types.ObjectId(input.memberId) : null,
          groupId: new Types.ObjectId(input.groupId),
          receivedAmountPaise: input.amountPaise,
          paymentDate: input.transactionDate,
          paymentMethod: input.paymentMethod,
          referenceNumber: input.referenceNumber,
          memberCode: input.memberCode,
          memberName: input.memberName,
          memberPhoneNumber: input.memberPhoneNumber,
          groupCode: input.groupCode,
          groupName: input.groupName,
          allocationSnapshot: input.allocationSnapshot ?? [],
          payoutSnapshot: null,
          voucherSnapshot: {
            transactionCode: input.transactionCode,
            termId: input.termId,
            ledgerTransactionId: input.ledgerTransactionId,
            ...input.voucherSnapshot,
          },
          status: ReceiptStatus.ISSUED,
          issuedAt: this.clock.getNow(),
          issuedBy: new Types.ObjectId(input.actorUserId),
          reversedAt: null,
          reversalReason: null,
        },
      ],
      { session },
    );

    if (!created) {
      throw new Error('Failed to generate Fund Chit receipt/voucher.');
    }

    await this.auditService.record(
      {
        action: AuditAction.RECEIPT_ISSUED,
        entityType: AuditEntityType.RECEIPT,
        entityId: created._id.toString(),
        actorUserId: input.actorUserId,
        actorRole: input.actorRole ?? UserRole.ADMIN,
        groupId: input.groupId,
        termId: input.termId,
        afterState: {
          receiptNumber,
          receiptType: input.receiptType,
          fundChitTransactionId: input.fundChitTransactionId,
          transactionCode: input.transactionCode,
          amountPaise: input.amountPaise,
        },
      },
      session,
    );

    return this.toSafeReceipt(created);
  }

  private toSafeReceipt(doc: ReceiptDocument): SafeReceipt {
    return {
      id: doc._id.toString(),
      receiptNumber: doc.receiptNumber,
      receiptType: doc.receiptType ?? ReceiptType.COLLECTION_RECEIPT,
      paymentId: doc.paymentId ? doc.paymentId.toString() : null,
      payoutId: doc.payoutId ? doc.payoutId.toString() : null,
      borrowingId: doc.borrowingId ? doc.borrowingId.toString() : null,
      borrowingTransactionId: doc.borrowingTransactionId
        ? doc.borrowingTransactionId.toString()
        : null,
      fundChitTransactionId: doc.fundChitTransactionId
        ? doc.fundChitTransactionId.toString()
        : null,
      termId: doc.termId ? doc.termId.toString() : null,
      memberId: doc.memberId ? doc.memberId.toString() : null,
      groupId: doc.groupId.toString(),
      receivedAmountPaise: doc.receivedAmountPaise,
      paymentDate: doc.paymentDate,
      paymentMethod: doc.paymentMethod,
      referenceNumber: doc.referenceNumber ?? null,
      memberCode: doc.memberCode ?? null,
      memberName: doc.memberName ?? null,
      memberPhoneNumber: doc.memberPhoneNumber ?? null,
      groupCode: doc.groupCode,
      groupName: doc.groupName,
      allocationSnapshot: doc.allocationSnapshot ?? [],
      payoutSnapshot: doc.payoutSnapshot ?? null,
      voucherSnapshot: doc.voucherSnapshot ?? null,
      status: doc.status,
      issuedAt: doc.issuedAt,
      issuedBy: doc.issuedBy.toString(),
      reversedAt: doc.reversedAt ?? null,
      reversalReason: doc.reversalReason ?? null,
    };
  }
}
