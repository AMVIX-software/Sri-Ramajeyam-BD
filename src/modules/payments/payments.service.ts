import { createHash } from 'crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { Connection, FilterQuery, Model, Types } from 'mongoose';
import { PaginatedResult } from '@/common/interceptors/response.interceptor';
import {
  Counter,
  CounterDocument,
  generateNextFormattedCode,
} from '@/common/schemas/counter.schema';
import { AuthenticatedUser } from '@/common/types/authenticated-user.types';
import { assertSafeDerivedPaise, assertSafePositivePaise } from '@/common/utils/money.util';
import {
  assertValidObjectId,
  escapeRegex,
  isMongoDuplicateKeyError,
} from '@/common/utils/mongo-error.util';
import { buildPaginationMeta, normalizePagination } from '@/common/utils/pagination.util';
import { runInTransaction } from '@/common/utils/transaction.util';
import { AuditService } from '@/modules/audit/audit.service';
import { AuditAction, AuditEntityType } from '@/modules/audit/enums/audit-action.enum';
import { Enrollment, EnrollmentDocument } from '@/modules/enrollments/schemas/enrollment.schema';
import { GroupStatus } from '@/modules/groups/enums/group-status.enum';
import { Group, GroupDocument } from '@/modules/groups/schemas/group.schema';
import {
  AccountCode,
  LedgerReferenceType,
  LedgerTransactionType,
} from '@/modules/ledger/enums/ledger.enum';
import { LedgerService } from '@/modules/ledger/ledger.service';
import { MemberStatus } from '@/modules/members/enums/member-status.enum';
import { Member, MemberDocument } from '@/modules/members/schemas/member.schema';
import { ObligationPaymentStatus } from '@/modules/obligations/enums/obligation-payment-status.enum';
import {
  MonthlyObligation,
  MonthlyObligationDocument,
} from '@/modules/obligations/schemas/monthly-obligation.schema';
import { deriveObligationPaymentStatus } from '@/modules/obligations/utils/obligation.util';
import { CreatePaymentDto } from '@/modules/payments/dto/create-payment.dto';
import { PaymentQueryDto } from '@/modules/payments/dto/payment-query.dto';
import { ReversePaymentDto } from '@/modules/payments/dto/reverse-payment.dto';
import { PaymentMethod, PaymentStatus } from '@/modules/payments/enums/payment.enum';
import {
  PaymentAllocation,
  PaymentAllocationDocument,
} from '@/modules/payments/schemas/payment-allocation.schema';
import {
  PaymentIdempotency,
  PaymentIdempotencyDocument,
} from '@/modules/payments/schemas/payment-idempotency.schema';
import { Payment, PaymentDocument } from '@/modules/payments/schemas/payment.schema';
import {
  PaymentTransactionResult,
  SafePayment,
  SafePaymentAllocation,
  toSafePayment,
  toSafePaymentAllocation,
  UpdatedObligationSnapshot,
} from '@/modules/payments/types/payment.types';
import { ReceiptAllocationSnapshot } from '@/modules/receipts/schemas/receipt.schema';
import { ReceiptsService } from '@/modules/receipts/receipts.service';
import { UserRole } from '@/modules/users/enums/user-role.enum';

export interface PaymentDetailsView extends SafePayment {
  allocations: SafePaymentAllocation[];
}

@Injectable()
export class PaymentsService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(Payment.name) private readonly paymentModel: Model<PaymentDocument>,
    @InjectModel(PaymentAllocation.name)
    private readonly allocationModel: Model<PaymentAllocationDocument>,
    @InjectModel(PaymentIdempotency.name)
    private readonly idempotencyModel: Model<PaymentIdempotencyDocument>,
    @InjectModel(Member.name) private readonly memberModel: Model<MemberDocument>,
    @InjectModel(Group.name) private readonly groupModel: Model<GroupDocument>,
    @InjectModel(Enrollment.name) private readonly enrollmentModel: Model<EnrollmentDocument>,
    @InjectModel(MonthlyObligation.name)
    private readonly obligationModel: Model<MonthlyObligationDocument>,
    @InjectModel(Counter.name) private readonly counterModel: Model<CounterDocument>,
    private readonly ledgerService: LedgerService,
    private readonly receiptsService: ReceiptsService,
    private readonly auditService: AuditService,
  ) {}

  async create(
    dto: CreatePaymentDto,
    idempotencyKeyHeader: string | undefined,
    actorUserId: string,
  ): Promise<PaymentTransactionResult> {
    const idempotencyKey = this.requireIdempotencyKey(idempotencyKeyHeader);
    this.validateCreatePaymentInputs(dto);

    const memberObjectId = assertValidObjectId(dto.memberId, 'member ID');
    const groupObjectId = assertValidObjectId(dto.groupId, 'group ID');
    const requestHash = this.computeCreatePaymentHash(dto);
    const operationKey = `CREATE:${idempotencyKey}`;

    try {
      return await runInTransaction(this.connection, async (session) => {
        const existingRecord = await this.idempotencyModel
          .findOne({ operationKey }, null, { session })
          .exec();
        if (existingRecord) {
          if (existingRecord.requestHash !== requestHash) {
            throw new ConflictException(
              'Idempotency-Key was already used with a different payment request payload.',
            );
          }
          return existingRecord.responseSnapshot as unknown as PaymentTransactionResult;
        }

        const [member, group] = await Promise.all([
          this.memberModel.findById(memberObjectId, null, { session }).exec(),
          this.groupModel.findById(groupObjectId, null, { session }).exec(),
        ]);

        if (!member) {
          throw new NotFoundException('Member not found.');
        }
        if (member.status !== MemberStatus.ACTIVE) {
          throw new BadRequestException('Cannot record payment for an inactive member.');
        }
        if (!group) {
          throw new NotFoundException('Group not found.');
        }
        if (group.status !== GroupStatus.ACTIVE) {
          throw new BadRequestException(
            `Payments can only be recorded for ACTIVE groups (current status: ${group.status}).`,
          );
        }

        // Pre-validate all obligations deterministically before mutating
        const sortedAllocations = [...dto.allocations].sort((a, b) =>
          a.obligationId.localeCompare(b.obligationId),
        );
        const obligationIds = sortedAllocations.map((a) =>
          assertValidObjectId(a.obligationId, 'obligation ID'),
        );
        const obligationDocs = await this.obligationModel
          .find({ _id: { $in: obligationIds } }, null, { session })
          .exec();
        const obligationMap = new Map(obligationDocs.map((o) => [o._id.toString(), o]));

        for (const item of sortedAllocations) {
          const obl = obligationMap.get(item.obligationId);
          if (!obl) {
            throw new NotFoundException(`Monthly obligation "${item.obligationId}" not found.`);
          }
          if (!obl.memberId.equals(memberObjectId)) {
            throw new BadRequestException(
              `Cross-member allocation rejected: obligation ${obl.obligationCode} does not belong to member ${member.memberCode}.`,
            );
          }
          if (!obl.groupId.equals(groupObjectId)) {
            throw new BadRequestException(
              `Cross-group allocation rejected: obligation ${obl.obligationCode} does not belong to group ${group.groupCode}.`,
            );
          }
        }

        const updatedObligations: UpdatedObligationSnapshot[] = [];
        const enrollmentIdsForReceipt = new Set<string>();

        // Conditional atomic update per obligation prevents concurrent over-allocation
        for (const item of sortedAllocations) {
          const oblId = new Types.ObjectId(item.obligationId);
          const updatedObl = await this.obligationModel
            .findOneAndUpdate(
              {
                _id: oblId,
                memberId: memberObjectId,
                groupId: groupObjectId,
                $expr: {
                  $gte: [
                    { $subtract: ['$totalDuePaise', '$paidAmountPaise'] },
                    item.allocatedAmountPaise,
                  ],
                },
              },
              [
                {
                  $set: {
                    paidAmountPaise: { $add: ['$paidAmountPaise', item.allocatedAmountPaise] },
                    paymentStatus: {
                      $cond: [
                        {
                          $eq: [
                            { $add: ['$paidAmountPaise', item.allocatedAmountPaise] },
                            '$totalDuePaise',
                          ],
                        },
                        ObligationPaymentStatus.PAID,
                        ObligationPaymentStatus.PARTIALLY_PAID,
                      ],
                    },
                  },
                },
              ],
              { new: true, session },
            )
            .exec();

          if (!updatedObl) {
            throw new ConflictException(
              `Allocation exceeds current outstanding balance for obligation "${item.obligationId}".`,
            );
          }

          enrollmentIdsForReceipt.add(updatedObl.enrollmentId.toString());
          updatedObligations.push({
            obligationId: updatedObl._id.toString(),
            obligationCode: updatedObl.obligationCode,
            enrollmentId: updatedObl.enrollmentId.toString(),
            monthNumber: updatedObl.monthNumber,
            obligationMonth: updatedObl.obligationMonth,
            totalDuePaise: updatedObl.totalDuePaise,
            paidAmountPaise: updatedObl.paidAmountPaise,
            outstandingAmountPaise: Math.max(
              0,
              updatedObl.totalDuePaise - updatedObl.paidAmountPaise,
            ),
            paymentStatus: updatedObl.paymentStatus,
          });
        }

        const paymentCode = await generateNextFormattedCode(
          this.counterModel,
          'PAYMENT',
          'PAY',
          session,
        );
        const paymentObjectId = new Types.ObjectId();

        // Operational Cash-Clearing double-entry journal: Cash DEBIT, Member Contribution Pool Liability CREDIT
        const ledgerTx = await this.ledgerService.postTransaction(
          {
            transactionType: LedgerTransactionType.MEMBER_PAYMENT_COLLECTION,
            effectiveDate: dto.paymentDate,
            referenceType: LedgerReferenceType.PAYMENT,
            referenceId: paymentObjectId.toString(),
            idempotencyKey: `LEDGER_PAYMENT:${idempotencyKey}`,
            entries: [
              {
                groupId: groupObjectId.toString(),
                accountCode: AccountCode.CASH_BANK,
                debitPaise: dto.receivedAmountPaise,
                creditPaise: 0,
              },
              {
                groupId: groupObjectId.toString(),
                accountCode: AccountCode.MEMBER_CONTRIBUTION_LIABILITY,
                debitPaise: 0,
                creditPaise: dto.receivedAmountPaise,
              },
            ],
            actorUserId,
          },
          session,
        );

        const [paymentDoc] = await this.paymentModel.create(
          [
            {
              _id: paymentObjectId,
              paymentCode,
              memberId: memberObjectId,
              groupId: groupObjectId,
              receivedAmountPaise: dto.receivedAmountPaise,
              paymentDate: dto.paymentDate,
              paymentMethod: dto.paymentMethod,
              referenceNumber: dto.referenceNumber ? dto.referenceNumber.trim() : null,
              notes: dto.notes ? dto.notes.trim() : null,
              status: PaymentStatus.CONFIRMED,
              idempotencyKey,
              requestHash,
              ledgerTransactionId: new Types.ObjectId(ledgerTx.id),
              recordedBy: new Types.ObjectId(actorUserId),
              recordedAt: new Date(),
            },
          ],
          { session },
        );

        if (!paymentDoc) {
          throw new Error('Failed to persist payment record.');
        }

        const allocationPayloads = sortedAllocations.map((item) => {
          const obl = updatedObligations.find((u) => u.obligationId === item.obligationId);
          return {
            paymentId: paymentDoc._id,
            obligationId: new Types.ObjectId(item.obligationId),
            memberId: memberObjectId,
            groupId: groupObjectId,
            enrollmentId: new Types.ObjectId(obl?.enrollmentId ?? ''),
            allocatedAmountPaise: item.allocatedAmountPaise,
            isReversed: false,
            reversedAt: null,
          };
        });

        const createdAllocations = await this.allocationModel.create(allocationPayloads, {
          session,
          ordered: true,
        });

        const enrollmentDocs = await this.enrollmentModel
          .find(
            {
              _id: {
                $in: Array.from(enrollmentIdsForReceipt).map((eid) => new Types.ObjectId(eid)),
              },
            },
            null,
            { session },
          )
          .exec();
        const enrollmentMap = new Map(enrollmentDocs.map((e) => [e._id.toString(), e]));

        const receiptAllocations: ReceiptAllocationSnapshot[] = sortedAllocations.map((item) => {
          const updated = updatedObligations.find((u) => u.obligationId === item.obligationId);
          const enrollment = updated ? enrollmentMap.get(updated.enrollmentId) : undefined;
          return {
            obligationId: item.obligationId,
            obligationCode: updated?.obligationCode ?? '',
            enrollmentId: updated?.enrollmentId ?? '',
            enrollmentCode: enrollment?.enrollmentCode ?? '',
            enrollmentNumber: enrollment?.enrollmentNumber ?? 0,
            monthNumber: updated?.monthNumber ?? 0,
            obligationMonth: updated?.obligationMonth ?? '',
            allocatedAmountPaise: item.allocatedAmountPaise,
          };
        });

        const receipt = await this.receiptsService.issueForPaymentInSession(
          {
            paymentId: paymentDoc._id.toString(),
            memberId: memberObjectId.toString(),
            groupId: groupObjectId.toString(),
            receivedAmountPaise: dto.receivedAmountPaise,
            paymentDate: dto.paymentDate,
            paymentMethod: dto.paymentMethod,
            referenceNumber: paymentDoc.referenceNumber ?? null,
            memberCode: member.memberCode,
            memberName: member.name,
            memberPhoneNumber: member.phoneNumber,
            groupCode: group.groupCode,
            groupName: group.name,
            allocationSnapshot: receiptAllocations,
            actorUserId,
          },
          session,
        );

        await this.auditService.record(
          {
            action: AuditAction.PAYMENT_CREATED,
            entityType: AuditEntityType.PAYMENT,
            entityId: paymentDoc._id.toString(),
            actorUserId,
            groupId: groupObjectId.toString(),
            afterState: {
              paymentCode,
              memberCode: member.memberCode,
              receivedAmountPaise: dto.receivedAmountPaise,
              paymentMethod: dto.paymentMethod,
              receiptNumber: receipt.receiptNumber,
              ledgerTransactionCode: ledgerTx.transactionCode,
            },
          },
          session,
        );

        const result: PaymentTransactionResult = {
          payment: toSafePayment(paymentDoc),
          allocations: createdAllocations.map(toSafePaymentAllocation),
          updatedObligations,
          ledgerTransaction: {
            id: ledgerTx.id,
            transactionCode: ledgerTx.transactionCode,
          },
          receipt: {
            id: receipt.id,
            receiptNumber: receipt.receiptNumber,
            status: receipt.status,
          },
        };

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
              'Idempotency-Key was already used with a different payment request payload.',
            );
          }
          return persisted.responseSnapshot as unknown as PaymentTransactionResult;
        }
        throw new ConflictException('Duplicate payment submission blocked by idempotency lock.');
      }
      throw error;
    }
  }

  async reverse(
    id: string,
    dto: ReversePaymentDto,
    idempotencyKeyHeader: string | undefined,
    actorUserId: string,
  ): Promise<PaymentTransactionResult> {
    const idempotencyKey = this.requireIdempotencyKey(idempotencyKeyHeader);
    const paymentObjectId = assertValidObjectId(id, 'payment ID');
    const requestHash = createHash('sha256')
      .update(JSON.stringify({ paymentId: paymentObjectId.toString(), reason: dto.reason.trim() }))
      .digest('hex');
    const operationKey = `REVERSE:${paymentObjectId.toString()}:${idempotencyKey}`;

    try {
      return await runInTransaction(this.connection, async (session) => {
        const existingRecord = await this.idempotencyModel
          .findOne({ operationKey }, null, { session })
          .exec();
        if (existingRecord) {
          if (existingRecord.requestHash !== requestHash) {
            throw new ConflictException(
              'Idempotency-Key was already used with a different reversal payload.',
            );
          }
          return existingRecord.responseSnapshot as unknown as PaymentTransactionResult;
        }

        const payment = await this.paymentModel.findById(paymentObjectId, null, { session }).exec();
        if (!payment) {
          throw new NotFoundException('Payment not found.');
        }
        if (payment.status === PaymentStatus.REVERSED) {
          throw new ConflictException(`Payment ${payment.paymentCode} has already been reversed.`);
        }

        await this.ledgerService.acquireGroupLockInSession(payment.groupId.toString(), session);
        const fundBalance = await this.ledgerService.getGroupFundBalance(
          payment.groupId.toString(),
          session,
        );
        if (fundBalance.availableFundsPaise < payment.receivedAmountPaise) {
          throw new UnprocessableEntityException(
            `Cannot reverse payment ${payment.paymentCode}: reversing ₹${(payment.receivedAmountPaise / 100).toFixed(2)} would breach actual cash or active fund reservations (available: ₹${(fundBalance.availableFundsPaise / 100).toFixed(2)}).`,
          );
        }

        const activeAllocations = await this.allocationModel
          .find({ paymentId: paymentObjectId, isReversed: false }, null, { session })
          .exec();

        const updatedObligations: UpdatedObligationSnapshot[] = [];
        for (const allocation of activeAllocations) {
          const obligation = await this.obligationModel
            .findById(allocation.obligationId, null, { session })
            .exec();
          if (!obligation) {
            throw new NotFoundException(
              `Allocated obligation "${allocation.obligationId.toString()}" was not found.`,
            );
          }

          const nextPaidPaise = Math.max(
            0,
            obligation.paidAmountPaise - allocation.allocatedAmountPaise,
          );
          obligation.paidAmountPaise = nextPaidPaise;
          obligation.paymentStatus = deriveObligationPaymentStatus(
            obligation.totalDuePaise,
            nextPaidPaise,
          );
          const savedObl = await obligation.save({ session });

          allocation.isReversed = true;
          allocation.reversedAt = new Date();
          await allocation.save({ session });

          updatedObligations.push({
            obligationId: savedObl._id.toString(),
            obligationCode: savedObl.obligationCode,
            enrollmentId: savedObl.enrollmentId.toString(),
            monthNumber: savedObl.monthNumber,
            obligationMonth: savedObl.obligationMonth,
            totalDuePaise: savedObl.totalDuePaise,
            paidAmountPaise: savedObl.paidAmountPaise,
            outstandingAmountPaise: Math.max(0, savedObl.totalDuePaise - savedObl.paidAmountPaise),
            paymentStatus: savedObl.paymentStatus,
          });
        }

        const reversalLedger = await this.ledgerService.postTransaction(
          {
            transactionType: LedgerTransactionType.MEMBER_PAYMENT_REVERSAL,
            effectiveDate: payment.paymentDate,
            referenceType: LedgerReferenceType.PAYMENT_REVERSAL,
            referenceId: payment._id.toString(),
            idempotencyKey: `LEDGER_REVERSAL:${payment._id.toString()}:${idempotencyKey}`,
            entries: [
              {
                groupId: payment.groupId.toString(),
                accountCode: AccountCode.MEMBER_CONTRIBUTION_LIABILITY,
                debitPaise: payment.receivedAmountPaise,
                creditPaise: 0,
              },
              {
                groupId: payment.groupId.toString(),
                accountCode: AccountCode.CASH_BANK,
                debitPaise: 0,
                creditPaise: payment.receivedAmountPaise,
              },
            ],
            reversalOfTransactionId: payment.ledgerTransactionId.toString(),
            actorUserId,
          },
          session,
        );

        payment.status = PaymentStatus.REVERSED;
        payment.reversalLedgerTransactionId = new Types.ObjectId(reversalLedger.id);
        payment.reversalIdempotencyKey = idempotencyKey;
        payment.reversalReason = dto.reason.trim();
        payment.reversedAt = new Date();
        payment.reversedBy = new Types.ObjectId(actorUserId);
        const savedPayment = await payment.save({ session });

        const updatedReceipt = await this.receiptsService.markReversedInSession(
          payment._id.toString(),
          dto.reason.trim(),
          actorUserId,
          session,
        );

        await this.auditService.record(
          {
            action: AuditAction.PAYMENT_REVERSED,
            entityType: AuditEntityType.PAYMENT,
            entityId: payment._id.toString(),
            actorUserId,
            groupId: payment.groupId.toString(),
            reason: dto.reason.trim(),
            beforeState: { status: PaymentStatus.CONFIRMED },
            afterState: {
              status: PaymentStatus.REVERSED,
              reversalLedgerTransactionCode: reversalLedger.transactionCode,
            },
          },
          session,
        );

        const result: PaymentTransactionResult = {
          payment: toSafePayment(savedPayment),
          allocations: activeAllocations.map(toSafePaymentAllocation),
          updatedObligations,
          ledgerTransaction: {
            id: reversalLedger.id,
            transactionCode: reversalLedger.transactionCode,
          },
          receipt: {
            id: updatedReceipt.id,
            receiptNumber: updatedReceipt.receiptNumber,
            status: updatedReceipt.status,
          },
        };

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
              'Idempotency-Key was already used with a different reversal payload.',
            );
          }
          return persisted.responseSnapshot as unknown as PaymentTransactionResult;
        }
        throw new ConflictException('Duplicate reversal submission blocked by idempotency lock.');
      }
      throw error;
    }
  }

  async findAll(query: PaymentQueryDto): Promise<PaginatedResult<SafePayment>> {
    const { page, limit, skip } = normalizePagination(query.page, query.limit);
    const filter: FilterQuery<PaymentDocument> = {};

    if (query.groupId) {
      filter.groupId = assertValidObjectId(query.groupId, 'group ID');
    }
    if (query.memberId) {
      filter.memberId = assertValidObjectId(query.memberId, 'member ID');
    }
    if (query.status) {
      filter.status = query.status;
    }
    if (query.paymentMethod) {
      filter.paymentMethod = query.paymentMethod;
    }
    if (query.fromDate || query.toDate) {
      const range: Record<string, string> = {};
      if (query.fromDate) {
        range.$gte = query.fromDate.slice(0, 10);
      }
      if (query.toDate) {
        range.$lte = query.toDate.slice(0, 10);
      }
      filter.paymentDate = range;
    }
    if (query.search && query.search.trim().length > 0) {
      const pattern = new RegExp(escapeRegex(query.search.trim()), 'i');
      filter.$or = [{ paymentCode: pattern }, { referenceNumber: pattern }];
    }

    const [docs, total] = await Promise.all([
      this.paymentModel.find(filter).sort({ recordedAt: -1 }).skip(skip).limit(limit).exec(),
      this.paymentModel.countDocuments(filter).exec(),
    ]);

    return {
      items: docs.map(toSafePayment),
      meta: buildPaginationMeta(page, limit, total),
      message: 'Payments retrieved successfully',
    };
  }

  async findMine(userId: string, query: PaymentQueryDto): Promise<PaginatedResult<SafePayment>> {
    const member = await this.memberModel.findOne({ userId: new Types.ObjectId(userId) }).exec();
    if (!member) {
      throw new NotFoundException('No member profile is linked to your account.');
    }
    return this.findAll({ ...query, memberId: member._id.toString() });
  }

  async findById(id: string, actor: AuthenticatedUser): Promise<PaymentDetailsView> {
    const objectId = assertValidObjectId(id, 'payment ID');
    const payment = await this.paymentModel.findById(objectId).exec();
    if (!payment) {
      throw new NotFoundException('Payment not found.');
    }

    if (actor.role === UserRole.MEMBER) {
      const member = await this.memberModel
        .findOne({ userId: new Types.ObjectId(actor.userId) })
        .exec();
      if (!member || !payment.memberId.equals(member._id)) {
        throw new ForbiddenException('You can only view your own payment records.');
      }
    }

    const allocations = await this.allocationModel.find({ paymentId: objectId }).exec();
    return {
      ...toSafePayment(payment),
      allocations: allocations.map(toSafePaymentAllocation),
    };
  }

  private requireIdempotencyKey(raw: string | undefined): string {
    if (!raw || raw.trim().length < 4 || raw.trim().length > 128) {
      throw new BadRequestException(
        'A valid Idempotency-Key header (4–128 characters) is required for payment operations.',
      );
    }
    return raw.trim();
  }

  private validateCreatePaymentInputs(dto: CreatePaymentDto): void {
    assertSafePositivePaise(dto.receivedAmountPaise, 'receivedAmountPaise');

    if (dto.paymentMethod === PaymentMethod.CHEQUE) {
      throw new BadRequestException(
        'Uncleared CHEQUE workflow is not enabled in Phase 4. Use CASH, UPI, or BANK_TRANSFER for confirmed receipts.',
      );
    }

    const seenObligations = new Set<string>();
    let totalAllocatedPaise = 0;

    for (const item of dto.allocations) {
      assertSafePositivePaise(item.allocatedAmountPaise, 'allocatedAmountPaise');
      if (seenObligations.has(item.obligationId)) {
        throw new BadRequestException(
          `Duplicate obligationId "${item.obligationId}" in allocations array.`,
        );
      }
      seenObligations.add(item.obligationId);
      totalAllocatedPaise = assertSafeDerivedPaise(
        totalAllocatedPaise + item.allocatedAmountPaise,
        'totalAllocatedPaise',
      );
    }

    if (totalAllocatedPaise !== dto.receivedAmountPaise) {
      throw new BadRequestException(
        `Sum of allocated amounts (${totalAllocatedPaise} paise) must equal receivedAmountPaise (${dto.receivedAmountPaise} paise). Excess unallocated or automatic allocation is disabled.`,
      );
    }
  }

  private computeCreatePaymentHash(dto: CreatePaymentDto): string {
    const normalized = {
      memberId: dto.memberId,
      groupId: dto.groupId,
      receivedAmountPaise: dto.receivedAmountPaise,
      paymentDate: dto.paymentDate,
      paymentMethod: dto.paymentMethod,
      referenceNumber: dto.referenceNumber ? dto.referenceNumber.trim() : null,
      notes: dto.notes ? dto.notes.trim() : null,
      allocations: [...dto.allocations]
        .sort((a, b) => a.obligationId.localeCompare(b.obligationId))
        .map((a) => ({
          obligationId: a.obligationId,
          allocatedAmountPaise: a.allocatedAmountPaise,
        })),
    };
    return createHash('sha256').update(JSON.stringify(normalized)).digest('hex');
  }
}
