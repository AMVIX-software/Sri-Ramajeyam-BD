import { BadRequestException, ConflictException } from '@nestjs/common';
import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { Types } from 'mongoose';
import { Counter } from '@/common/schemas/counter.schema';
import { BusinessClockService } from '@/common/services/business-clock.service';
import { AuditService } from '@/modules/audit/audit.service';
import { BorrowingInterestService } from '@/modules/borrowing-interest/borrowing-interest.service';
import { BorrowingInterestDue } from '@/modules/borrowing-interest/schemas/borrowing-interest-due.schema';
import { InterestPaymentAllocation } from '@/modules/borrowing-interest/schemas/interest-payment-allocation.schema';
import { InterestPayment } from '@/modules/borrowing-interest/schemas/interest-payment.schema';
import { PrincipalRepayment } from '@/modules/borrowing-repayments/schemas/principal-repayment.schema';
import { BorrowingsService } from '@/modules/borrowings/borrowings.service';
import {
  BorrowingAgreementStatus,
  BorrowingSourceType,
} from '@/modules/borrowings/enums/borrowing.enum';
import { BorrowingReceipt } from '@/modules/borrowings/schemas/borrowing-receipt.schema';
import { Borrowing } from '@/modules/borrowings/schemas/borrowing.schema';
import { FundingSource } from '@/modules/funding-sources/schemas/funding-source.schema';
import { Group } from '@/modules/groups/schemas/group.schema';
import { LedgerService } from '@/modules/ledger/ledger.service';
import { PaymentMethod } from '@/modules/payments/enums/payment.enum';
import { PaymentIdempotency } from '@/modules/payments/schemas/payment-idempotency.schema';
import { ReceiptsService } from '@/modules/receipts/receipts.service';

describe('BorrowingInterestService (Section 85 Manual Interest Payment & Validation Unit Tests)', () => {
  let service: BorrowingInterestService;
  let clock: BusinessClockService;

  const mockSession = {
    withTransaction: jest.fn((cb: () => Promise<unknown>) => cb()),
    endSession: jest.fn(),
  };
  const mockConnection = { startSession: jest.fn().mockResolvedValue(mockSession) };
  const mockBorrowingModel = { findById: jest.fn(), find: jest.fn() };
  const mockReceiptModel = { find: jest.fn() };
  const mockRepaymentModel = { find: jest.fn() };
  const mockDueModel = {
    findById: jest.fn(),
    findOne: jest.fn(),
    create: jest.fn(),
    find: jest.fn(),
  };
  const mockIntPaymentModel = { create: jest.fn(), find: jest.fn() };
  const mockAllocationModel = { create: jest.fn(), find: jest.fn() };
  const mockSourceModel = { findById: jest.fn() };
  const mockGroupModel = { findById: jest.fn() };
  const mockIdempotencyModel = { findOne: jest.fn(), create: jest.fn() };
  const mockCounterModel = { findOneAndUpdate: jest.fn() };

  const mockBorrowingsService = {
    acquireBorrowingLockInSession: jest.fn(),
    assertInterGroupFundingEnabled: jest.fn(),
  };
  const mockLedgerService = {
    acquireMultipleGroupLocksInSession: jest.fn(),
    getGroupFundBalance: jest.fn(),
    postTransaction: jest.fn(),
  };
  const mockReceiptsService = {
    issueBorrowingVoucherInSession: jest.fn(),
  };
  const mockAuditService = {
    record: jest.fn().mockResolvedValue(undefined),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    clock = new BusinessClockService();
    clock.setOverrideDateIso('2027-03-09');

    const moduleRef = await Test.createTestingModule({
      providers: [
        BorrowingInterestService,
        { provide: getConnectionToken(), useValue: mockConnection },
        { provide: getModelToken(Borrowing.name), useValue: mockBorrowingModel },
        { provide: getModelToken(BorrowingReceipt.name), useValue: mockReceiptModel },
        { provide: getModelToken(PrincipalRepayment.name), useValue: mockRepaymentModel },
        { provide: getModelToken(BorrowingInterestDue.name), useValue: mockDueModel },
        { provide: getModelToken(InterestPayment.name), useValue: mockIntPaymentModel },
        { provide: getModelToken(InterestPaymentAllocation.name), useValue: mockAllocationModel },
        { provide: getModelToken(FundingSource.name), useValue: mockSourceModel },
        { provide: getModelToken(Group.name), useValue: mockGroupModel },
        { provide: getModelToken(PaymentIdempotency.name), useValue: mockIdempotencyModel },
        { provide: getModelToken(Counter.name), useValue: mockCounterModel },
        { provide: BorrowingsService, useValue: mockBorrowingsService },
        { provide: LedgerService, useValue: mockLedgerService },
        { provide: ReceiptsService, useValue: mockReceiptsService },
        { provide: AuditService, useValue: mockAuditService },
        { provide: BusinessClockService, useValue: clock },
      ],
    }).compile();

    service = moduleRef.get(BorrowingInterestService);
  });

  it('rejects duplicate obligation allocations, mismatched sums, unallocated funds, and cross-borrowing obligations', async () => {
    const borrowingId = new Types.ObjectId();
    const otherBorrowingId = new Types.ObjectId();
    const oblId = new Types.ObjectId();
    const groupId = new Types.ObjectId();
    const adminId = new Types.ObjectId().toString();

    // 1. Mismatched allocation total vs paidAmountPaise (unallocated/excess rejected)
    await expect(
      service.payInterest(
        borrowingId.toString(),
        {
          paidAmountPaise: 50000,
          paymentDate: '2027-03-09',
          paymentMethod: PaymentMethod.BANK_TRANSFER,
          allocations: [{ interestObligationId: oblId.toString(), allocatedAmountPaise: 30000 }],
        },
        'int-unit-001',
        adminId,
      ),
    ).rejects.toThrow(BadRequestException);

    // 2. Duplicate allocation ID in single payment rejected
    await expect(
      service.payInterest(
        borrowingId.toString(),
        {
          paidAmountPaise: 60000,
          paymentDate: '2027-03-09',
          paymentMethod: PaymentMethod.BANK_TRANSFER,
          allocations: [
            { interestObligationId: oblId.toString(), allocatedAmountPaise: 30000 },
            { interestObligationId: oblId.toString(), allocatedAmountPaise: 30000 },
          ],
        },
        'int-unit-002',
        adminId,
      ),
    ).rejects.toThrow(BadRequestException);

    // 3. Obligation belonging to another borrowing rejected & over-allocation rejected
    mockIdempotencyModel.findOne.mockReturnValue({ exec: jest.fn().mockResolvedValue(null) });
    mockBorrowingModel.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        _id: borrowingId,
        borrowingGroupId: groupId,
        lendingGroupId: null,
      }),
    });
    mockBorrowingsService.acquireBorrowingLockInSession.mockResolvedValue({
      _id: borrowingId,
      borrowingGroupId: groupId,
      lendingGroupId: null,
      sourceType: BorrowingSourceType.EXTERNAL,
      agreementStatus: BorrowingAgreementStatus.ACTIVE,
    });
    mockLedgerService.getGroupFundBalance.mockResolvedValue({ availableFundsPaise: 1000000 });
    mockGroupModel.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue({ _id: groupId, groupCode: 'GRP-0001', name: 'Test' }),
    });

    mockDueModel.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        _id: oblId,
        interestDueCode: 'IND-0001',
        borrowingId: otherBorrowingId,
        interestPeriod: '2027-01',
        interestOutstandingPaise: 50000,
      }),
    });

    await expect(
      service.payInterest(
        borrowingId.toString(),
        {
          paidAmountPaise: 50000,
          paymentDate: '2027-03-09',
          paymentMethod: PaymentMethod.BANK_TRANSFER,
          allocations: [{ interestObligationId: oblId.toString(), allocatedAmountPaise: 50000 }],
        },
        'int-unit-003',
        adminId,
      ),
    ).rejects.toThrow(BadRequestException);

    // 4. Advance/over-allocation above interestOutstandingPaise rejected
    mockDueModel.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        _id: oblId,
        interestDueCode: 'IND-0001',
        borrowingId,
        interestPeriod: '2027-01',
        interestOutstandingPaise: 20000,
      }),
    });

    await expect(
      service.payInterest(
        borrowingId.toString(),
        {
          paidAmountPaise: 50000,
          paymentDate: '2027-03-09',
          paymentMethod: PaymentMethod.BANK_TRANSFER,
          allocations: [{ interestObligationId: oblId.toString(), allocatedAmountPaise: 50000 }],
        },
        'int-unit-004',
        adminId,
      ),
    ).rejects.toThrow(ConflictException);
  });
});
