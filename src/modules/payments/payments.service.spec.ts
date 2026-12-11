import {
  BadRequestException,
  ConflictException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { Types } from 'mongoose';
import { Counter } from '@/common/schemas/counter.schema';
import { AuditService } from '@/modules/audit/audit.service';
import { Enrollment } from '@/modules/enrollments/schemas/enrollment.schema';
import { GroupStatus } from '@/modules/groups/enums/group-status.enum';
import { Group } from '@/modules/groups/schemas/group.schema';
import { LedgerService } from '@/modules/ledger/ledger.service';
import { MemberStatus } from '@/modules/members/enums/member-status.enum';
import { Member } from '@/modules/members/schemas/member.schema';
import { ObligationPaymentStatus } from '@/modules/obligations/enums/obligation-payment-status.enum';
import { MonthlyObligation } from '@/modules/obligations/schemas/monthly-obligation.schema';
import { CreatePaymentDto } from '@/modules/payments/dto/create-payment.dto';
import { PaymentMethod, PaymentStatus } from '@/modules/payments/enums/payment.enum';
import { PaymentsService } from '@/modules/payments/payments.service';
import { PaymentAllocation } from '@/modules/payments/schemas/payment-allocation.schema';
import { PaymentIdempotency } from '@/modules/payments/schemas/payment-idempotency.schema';
import { Payment } from '@/modules/payments/schemas/payment.schema';
import { ReceiptsService } from '@/modules/receipts/receipts.service';

describe('PaymentsService & Idempotency / Allocation Validation', () => {
  let service: PaymentsService;
  const actorId = new Types.ObjectId().toString();
  const memberId = new Types.ObjectId();
  const groupId = new Types.ObjectId();
  const enrollmentId = new Types.ObjectId();
  const obligationId = new Types.ObjectId();

  const mockSession = {
    withTransaction: jest.fn(async (cb: () => Promise<unknown>) => cb()),
    endSession: jest.fn().mockResolvedValue(undefined),
  };
  const mockConnection = { startSession: jest.fn().mockResolvedValue(mockSession) };

  const mockPaymentModel = {
    create: jest.fn(),
    findById: jest.fn(),
    find: jest.fn(),
    countDocuments: jest.fn(),
  };
  const mockAllocationModel = { create: jest.fn(), find: jest.fn() };
  const mockIdempotencyModel = { findOne: jest.fn(), create: jest.fn() };
  const mockMemberModel = { findById: jest.fn(), findOne: jest.fn() };
  const mockGroupModel = { findById: jest.fn() };
  const mockEnrollmentModel = { find: jest.fn() };
  const mockObligationModel = { find: jest.fn(), findOneAndUpdate: jest.fn(), findById: jest.fn() };
  const mockCounterModel = { findOneAndUpdate: jest.fn() };
  const mockLedgerService = {
    postTransaction: jest.fn(),
    getGroupFundBalance: jest.fn(),
    acquireGroupLockInSession: jest.fn().mockResolvedValue(undefined),
  };
  const mockReceiptsService = {
    issueForPaymentInSession: jest.fn(),
    markReversedInSession: jest.fn(),
  };
  const mockAuditService = { record: jest.fn().mockResolvedValue(undefined) };

  beforeEach(async () => {
    jest.clearAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        PaymentsService,
        { provide: getConnectionToken(), useValue: mockConnection },
        { provide: getModelToken(Payment.name), useValue: mockPaymentModel },
        { provide: getModelToken(PaymentAllocation.name), useValue: mockAllocationModel },
        { provide: getModelToken(PaymentIdempotency.name), useValue: mockIdempotencyModel },
        { provide: getModelToken(Member.name), useValue: mockMemberModel },
        { provide: getModelToken(Group.name), useValue: mockGroupModel },
        { provide: getModelToken(Enrollment.name), useValue: mockEnrollmentModel },
        { provide: getModelToken(MonthlyObligation.name), useValue: mockObligationModel },
        { provide: getModelToken(Counter.name), useValue: mockCounterModel },
        { provide: LedgerService, useValue: mockLedgerService },
        { provide: ReceiptsService, useValue: mockReceiptsService },
        { provide: AuditService, useValue: mockAuditService },
      ],
    }).compile();

    service = moduleRef.get(PaymentsService);
  });

  const baseDto = (amountPaise = 100000): CreatePaymentDto => ({
    memberId: memberId.toString(),
    groupId: groupId.toString(),
    receivedAmountPaise: amountPaise,
    paymentDate: '2026-12-09',
    paymentMethod: PaymentMethod.UPI,
    referenceNumber: 'UPI-001',
    allocations: [{ obligationId: obligationId.toString(), allocatedAmountPaise: amountPaise }],
  });

  it('rejects negative, zero, unsafe integer, duplicate allocations, CHEQUE, and allocation sum mismatch', async () => {
    // 17. Negative payment rejection
    await expect(service.create(baseDto(-100), 'idem-neg', actorId)).rejects.toThrow(
      BadRequestException,
    );
    // 18. Zero payment rejection
    await expect(service.create(baseDto(0), 'idem-zero', actorId)).rejects.toThrow(
      BadRequestException,
    );
    // 19. Unsafe integer / decimal rejection
    await expect(service.create(baseDto(1000.5), 'idem-float', actorId)).rejects.toThrow(
      BadRequestException,
    );
    await expect(
      service.create(baseDto(Number.MAX_SAFE_INTEGER + 10), 'idem-overflow', actorId),
    ).rejects.toThrow(BadRequestException);

    // 13. Allocation sum mismatch
    await expect(
      service.create(
        {
          ...baseDto(210000),
          allocations: [{ obligationId: obligationId.toString(), allocatedAmountPaise: 100000 }],
        },
        'idem-mismatch',
        actorId,
      ),
    ).rejects.toThrow(BadRequestException);

    // 16. Duplicate allocation handling
    await expect(
      service.create(
        {
          ...baseDto(200000),
          allocations: [
            { obligationId: obligationId.toString(), allocatedAmountPaise: 100000 },
            { obligationId: obligationId.toString(), allocatedAmountPaise: 100000 },
          ],
        },
        'idem-dup',
        actorId,
      ),
    ).rejects.toThrow(BadRequestException);

    // Unsupported uncleared CHEQUE workflow
    await expect(
      service.create(
        { ...baseDto(100000), paymentMethod: PaymentMethod.CHEQUE },
        'idem-chq',
        actorId,
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects cross-member, cross-group, and excess allocations over outstanding obligation amount', async () => {
    mockIdempotencyModel.findOne.mockReturnValue({ exec: jest.fn().mockResolvedValue(null) });
    mockMemberModel.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        _id: memberId,
        memberCode: 'MEM-0001',
        name: 'Kumar',
        phoneNumber: '+919876543210',
        status: MemberStatus.ACTIVE,
      }),
    });
    mockGroupModel.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        _id: groupId,
        groupCode: 'GRP-0001',
        name: 'Chit A',
        status: GroupStatus.ACTIVE,
      }),
    });

    // 14. Cross-member allocation rejection
    mockObligationModel.find.mockReturnValueOnce({
      exec: jest.fn().mockResolvedValue([
        {
          _id: obligationId,
          obligationCode: 'OBL-0001',
          memberId: { equals: () => false },
          groupId: { equals: () => true },
        },
      ]),
    });
    await expect(service.create(baseDto(100000), 'idem-xm', actorId)).rejects.toThrow(
      BadRequestException,
    );

    // 15. Cross-group allocation rejection
    mockObligationModel.find.mockReturnValueOnce({
      exec: jest.fn().mockResolvedValue([
        {
          _id: obligationId,
          obligationCode: 'OBL-0001',
          memberId: { equals: () => true },
          groupId: { equals: () => false },
        },
      ]),
    });
    await expect(service.create(baseDto(100000), 'idem-xg', actorId)).rejects.toThrow(
      BadRequestException,
    );

    // 12. Allocation exceeding outstanding amount (atomic findOneAndUpdate returns null)
    mockObligationModel.find.mockReturnValueOnce({
      exec: jest.fn().mockResolvedValue([
        {
          _id: obligationId,
          obligationCode: 'OBL-0001',
          memberId: { equals: () => true },
          groupId: { equals: () => true },
        },
      ]),
    });
    mockObligationModel.findOneAndUpdate.mockReturnValueOnce({
      exec: jest.fn().mockResolvedValue(null),
    });
    await expect(service.create(baseDto(250000), 'idem-over', actorId)).rejects.toThrow(
      ConflictException,
    );
  });

  it('posts full/partial payments with sequential receipt, ledger, audit, and idempotency reuse/conflict', async () => {
    // 6, 7, 8, 11, 25, 26, 27
    mockIdempotencyModel.findOne.mockReturnValueOnce({ exec: jest.fn().mockResolvedValue(null) });
    mockMemberModel.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        _id: memberId,
        memberCode: 'MEM-0001',
        name: 'Kumar',
        phoneNumber: '+919876543210',
        status: MemberStatus.ACTIVE,
      }),
    });
    mockGroupModel.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        _id: groupId,
        groupCode: 'GRP-0001',
        name: 'Chit A',
        status: GroupStatus.ACTIVE,
      }),
    });
    mockObligationModel.find.mockReturnValue({
      exec: jest.fn().mockResolvedValue([
        {
          _id: obligationId,
          obligationCode: 'OBL-0001',
          memberId: { equals: () => true },
          groupId: { equals: () => true },
        },
      ]),
    });
    mockObligationModel.findOneAndUpdate.mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        _id: obligationId,
        obligationCode: 'OBL-0001',
        enrollmentId,
        monthNumber: 1,
        obligationMonth: '2026-12',
        totalDuePaise: 210000,
        paidAmountPaise: 100000,
        paymentStatus: ObligationPaymentStatus.PARTIALLY_PAID,
      }),
    });
    mockCounterModel.findOneAndUpdate.mockReturnValue({
      exec: jest.fn().mockResolvedValue({ _id: 'PAYMENT', seq: 1 }),
    });
    const ledgerId = new Types.ObjectId().toString();
    mockLedgerService.postTransaction.mockResolvedValue({
      id: ledgerId,
      transactionCode: 'TXN-0001',
    });
    mockPaymentModel.create.mockImplementation((docs: Array<Record<string, unknown>>) =>
      Promise.resolve([
        {
          ...docs[0],
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ]),
    );
    mockAllocationModel.create.mockImplementation((docs: Array<Record<string, unknown>>) =>
      Promise.resolve(docs.map((d) => ({ _id: new Types.ObjectId(), ...d }))),
    );
    mockEnrollmentModel.find.mockReturnValue({
      exec: jest
        .fn()
        .mockResolvedValue([
          { _id: enrollmentId, enrollmentCode: 'ENR-0001', enrollmentNumber: 1 },
        ]),
    });
    mockReceiptsService.issueForPaymentInSession.mockResolvedValue({
      id: new Types.ObjectId().toString(),
      receiptNumber: 'RCP-0001',
      status: 'ISSUED',
    });

    let savedIdempotencyRecord: {
      requestHash: string;
      responseSnapshot: Record<string, unknown>;
    } | null = null;
    mockIdempotencyModel.create.mockImplementation(
      (docs: Array<{ requestHash: string; responseSnapshot: Record<string, unknown> }>) => {
        savedIdempotencyRecord = docs[0] ?? null;
        return Promise.resolve(docs);
      },
    );

    const dto = baseDto(100000);
    const created = await service.create(dto, 'idem-partial-1', actorId);
    expect(created.payment.paymentCode).toBe('PAY-0001');
    expect(created.updatedObligations[0]?.paymentStatus).toBe(
      ObligationPaymentStatus.PARTIALLY_PAID,
    );
    expect(created.updatedObligations[0]?.outstandingAmountPaise).toBe(110000);
    expect(created.receipt.receiptNumber).toBe('RCP-0001');
    expect(mockLedgerService.postTransaction).toHaveBeenCalledTimes(1);
    expect(mockAuditService.record).toHaveBeenCalledTimes(1);

    // 25. Idempotency key reuse with same payload returns cached snapshot without double-posting
    mockIdempotencyModel.findOne.mockReturnValueOnce({
      exec: jest.fn().mockResolvedValue(savedIdempotencyRecord),
    });
    const replay = await service.create(dto, 'idem-partial-1', actorId);
    expect(replay.payment.paymentCode).toBe('PAY-0001');
    expect(mockPaymentModel.create).toHaveBeenCalledTimes(1); // No second write!

    // 26. Idempotency key reuse with DIFFERENT payload returns 409 Conflict
    mockIdempotencyModel.findOne.mockReturnValueOnce({
      exec: jest.fn().mockResolvedValue(savedIdempotencyRecord),
    });
    await expect(service.create(baseDto(150000), 'idem-partial-1', actorId)).rejects.toThrow(
      ConflictException,
    );
  });

  it('reverses confirmed payments safely and rejects duplicate or negative-cash reversals', async () => {
    const paymentId = new Types.ObjectId();
    // 24. Duplicate reversal rejection
    mockIdempotencyModel.findOne.mockReturnValueOnce({ exec: jest.fn().mockResolvedValue(null) });
    mockPaymentModel.findById.mockReturnValueOnce({
      exec: jest.fn().mockResolvedValue({
        _id: paymentId,
        paymentCode: 'PAY-0001',
        status: PaymentStatus.REVERSED,
      }),
    });
    await expect(
      service.reverse(paymentId.toString(), { reason: 'Duplicate check' }, 'rev-1', actorId),
    ).rejects.toThrow(ConflictException);

    // Reject reversal if group cash insufficient
    mockIdempotencyModel.findOne.mockReturnValueOnce({ exec: jest.fn().mockResolvedValue(null) });
    mockPaymentModel.findById.mockReturnValueOnce({
      exec: jest.fn().mockResolvedValue({
        _id: paymentId,
        paymentCode: 'PAY-0001',
        groupId,
        receivedAmountPaise: 100000,
        status: PaymentStatus.CONFIRMED,
      }),
    });
    mockLedgerService.getGroupFundBalance.mockResolvedValueOnce({
      actualCashBalancePaise: 50000,
      availableFundsPaise: 50000,
    });
    await expect(
      service.reverse(
        paymentId.toString(),
        { reason: 'Insufficient cash check' },
        'rev-2',
        actorId,
      ),
    ).rejects.toThrow(UnprocessableEntityException);
  });
});
