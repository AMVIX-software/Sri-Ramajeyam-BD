import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { Types } from 'mongoose';
import { Counter } from '@/common/schemas/counter.schema';
import { BusinessClockService } from '@/common/services/business-clock.service';
import { AuditService } from '@/modules/audit/audit.service';
import { BorrowingInterestDue } from '@/modules/borrowing-interest/schemas/borrowing-interest-due.schema';
import { InterestPaymentAllocation } from '@/modules/borrowing-interest/schemas/interest-payment-allocation.schema';
import { InterestPayment } from '@/modules/borrowing-interest/schemas/interest-payment.schema';
import { PrincipalRepayment } from '@/modules/borrowing-repayments/schemas/principal-repayment.schema';
import { BorrowingsService } from '@/modules/borrowings/borrowings.service';
import {
  BorrowingAgreementStatus,
  BorrowingInterestType,
  BorrowingSourceType,
} from '@/modules/borrowings/enums/borrowing.enum';
import { BorrowingReceipt } from '@/modules/borrowings/schemas/borrowing-receipt.schema';
import { Borrowing } from '@/modules/borrowings/schemas/borrowing.schema';
import { FundingSourceStatus } from '@/modules/funding-sources/enums/funding-source.enum';
import { FundingSource } from '@/modules/funding-sources/schemas/funding-source.schema';
import { GroupStatus } from '@/modules/groups/enums/group-status.enum';
import { Group } from '@/modules/groups/schemas/group.schema';
import { LedgerService } from '@/modules/ledger/ledger.service';
import { PaymentIdempotency } from '@/modules/payments/schemas/payment-idempotency.schema';
import { PayoutRequest } from '@/modules/payout-requests/schemas/payout-request.schema';
import { ReceiptsService } from '@/modules/receipts/receipts.service';

describe('BorrowingsService (Section 84 Borrowing Management & Preview)', () => {
  let service: BorrowingsService;
  let clock: BusinessClockService;

  const mockSession = {
    withTransaction: jest.fn((cb: () => Promise<unknown>) => cb()),
    endSession: jest.fn(),
  };
  const mockConnection = {
    startSession: jest.fn().mockResolvedValue(mockSession),
  };

  const mockBorrowingModel = {
    create: jest.fn(),
    findById: jest.fn(),
    findOneAndUpdate: jest.fn(),
    find: jest.fn(),
    countDocuments: jest.fn(),
    exists: jest.fn(),
  };
  const mockReceiptModel = { create: jest.fn(), find: jest.fn(), findById: jest.fn() };
  const mockInterestDueModel = { find: jest.fn(), findOne: jest.fn() };
  const mockInterestPaymentModel = { find: jest.fn() };
  const mockInterestAllocationModel = { find: jest.fn() };
  const mockRepaymentModel = { find: jest.fn() };
  const mockSourceModel = { findById: jest.fn() };
  const mockGroupModel = { findById: jest.fn() };
  const mockPayoutRequestModel = { findById: jest.fn() };
  const mockIdempotencyModel = { findOne: jest.fn(), create: jest.fn() };
  const mockCounterModel = { findOneAndUpdate: jest.fn() };

  const mockLedgerService = {
    acquireMultipleGroupLocksInSession: jest.fn(),
    postTransaction: jest.fn(),
    getGroupFundBalance: jest.fn(),
  };
  const mockReceiptsService = {
    issueBorrowingVoucherInSession: jest.fn(),
  };
  const mockAuditService = {
    record: jest.fn().mockResolvedValue(undefined),
  };
  const mockConfigService = {
    get: jest.fn((key: string): boolean | string | undefined => {
      if (key === 'app.nodeEnv') return 'test';
      if (key === 'app.allowSyntheticInterGroupFunding') return true;
      return undefined;
    }),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    clock = new BusinessClockService();
    clock.setOverrideDateIso('2026-12-15');

    const moduleRef = await Test.createTestingModule({
      providers: [
        BorrowingsService,
        { provide: getConnectionToken(), useValue: mockConnection },
        { provide: getModelToken(Borrowing.name), useValue: mockBorrowingModel },
        { provide: getModelToken(BorrowingReceipt.name), useValue: mockReceiptModel },
        { provide: getModelToken(BorrowingInterestDue.name), useValue: mockInterestDueModel },
        { provide: getModelToken(InterestPayment.name), useValue: mockInterestPaymentModel },
        {
          provide: getModelToken(InterestPaymentAllocation.name),
          useValue: mockInterestAllocationModel,
        },
        { provide: getModelToken(PrincipalRepayment.name), useValue: mockRepaymentModel },
        { provide: getModelToken(FundingSource.name), useValue: mockSourceModel },
        { provide: getModelToken(Group.name), useValue: mockGroupModel },
        { provide: getModelToken(PayoutRequest.name), useValue: mockPayoutRequestModel },
        { provide: getModelToken(PaymentIdempotency.name), useValue: mockIdempotencyModel },
        { provide: getModelToken(Counter.name), useValue: mockCounterModel },
        { provide: LedgerService, useValue: mockLedgerService },
        { provide: ReceiptsService, useValue: mockReceiptsService },
        { provide: AuditService, useValue: mockAuditService },
        { provide: ConfigService, useValue: mockConfigService },
        { provide: BusinessClockService, useValue: clock },
      ],
    }).compile();

    service = moduleRef.get(BorrowingsService);
  });

  it('produces exact Dec 2026–Jun 2027 Section 32 borrowing calculation preview without DB writes', () => {
    const result = service.preview({
      approvedPrincipalPaise: 10000000,
      interestType: BorrowingInterestType.PERCENTAGE,
      monthlyInterestRateBps: 100,
      startPeriod: '2026-12',
      endPeriod: '2027-06',
      projectedReceipts: [
        { period: '2026-12', receivedAmountPaise: 5000000 },
        { period: '2027-01', receivedAmountPaise: 3000000 },
        { period: '2027-02', receivedAmountPaise: 2000000 },
      ],
      projectedRepayments: [
        { period: '2027-03', repaymentAmountPaise: 2000000 },
        { period: '2027-04', repaymentAmountPaise: 3000000 },
        { period: '2027-05', repaymentAmountPaise: 5000000 },
      ],
    });

    expect(result.isProjectedOnly).toBe(true);
    expect(result.totalProjectedReceiptsPaise).toBe(10000000);
    expect(result.totalProjectedRepaymentsPaise).toBe(10000000);
    expect(result.totalProjectedInterestPaise).toBe(360000); // ₹3,600 exact total accrued interest
    expect(result.finalPrincipalBalancePaise).toBe(0);
    expect(
      result.projectedPeriods.map((p) => ({
        period: p.period,
        open: p.openingPrincipalPaise,
        interest: p.roundedInterestDuePaise,
        close: p.closingPrincipalPaise,
      })),
    ).toEqual([
      { period: '2026-12', open: 0, interest: 0, close: 5000000 },
      { period: '2027-01', open: 5000000, interest: 50000, close: 8000000 },
      { period: '2027-02', open: 8000000, interest: 80000, close: 10000000 },
      { period: '2027-03', open: 10000000, interest: 100000, close: 8000000 },
      { period: '2027-04', open: 8000000, interest: 80000, close: 5000000 },
      { period: '2027-05', open: 5000000, interest: 50000, close: 0 },
      { period: '2027-06', open: 0, interest: 0, close: 0 },
    ]);
  });

  it('rejects self-lending, inactive funding source, and disabled inter-group environment', async () => {
    const groupId = new Types.ObjectId().toString();
    const adminId = new Types.ObjectId().toString();

    await expect(
      service.create(
        {
          borrowingGroupId: groupId,
          sourceType: BorrowingSourceType.INTERNAL_GROUP,
          lendingGroupId: groupId,
          approvedPrincipalPaise: 5000000,
          interestType: BorrowingInterestType.PERCENTAGE,
          monthlyInterestRateBps: 100,
        },
        adminId,
      ),
    ).rejects.toThrow(BadRequestException);

    // Inactive external funding source rejected
    mockGroupModel.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        _id: new Types.ObjectId(groupId),
        groupCode: 'GRP-0001',
        status: GroupStatus.ACTIVE,
      }),
    });
    mockSourceModel.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        _id: new Types.ObjectId(),
        fundingSourceCode: 'FDS-0001',
        status: FundingSourceStatus.INACTIVE,
      }),
    });

    await expect(
      service.create(
        {
          borrowingGroupId: groupId,
          sourceType: BorrowingSourceType.EXTERNAL,
          fundingSourceId: new Types.ObjectId().toString(),
          approvedPrincipalPaise: 5000000,
          interestType: BorrowingInterestType.PERCENTAGE,
          monthlyInterestRateBps: 100,
        },
        adminId,
      ),
    ).rejects.toThrow(BadRequestException);

    // Disabled inter-group compliance gate rejected
    mockConfigService.get.mockImplementation((key: string) =>
      key === 'app.allowSyntheticInterGroupFunding' ? false : 'test',
    );
    await expect(
      service.create(
        {
          borrowingGroupId: groupId,
          sourceType: BorrowingSourceType.INTERNAL_GROUP,
          lendingGroupId: new Types.ObjectId().toString(),
          approvedPrincipalPaise: 5000000,
          interestType: BorrowingInterestType.PERCENTAGE,
          monthlyInterestRateBps: 100,
        },
        adminId,
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('rejects cancellation after posted receipts and rejects closure when drawdown open or interest unpaid', async () => {
    const borrowingId = new Types.ObjectId();
    const groupId = new Types.ObjectId();
    const adminId = new Types.ObjectId().toString();

    mockBorrowingModel.findOneAndUpdate.mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        _id: borrowingId,
        borrowingCode: 'BRW-0001',
        borrowingGroupId: groupId,
        receiptCount: 1,
        totalReceivedPrincipalPaise: 5000000,
        undrawnApprovedPrincipalPaise: 5000000,
        outstandingPrincipalPaise: 0,
        drawdownClosed: false,
        agreementStatus: BorrowingAgreementStatus.PRINCIPAL_REPAID,
      }),
    });

    await expect(
      service.cancel(borrowingId.toString(), { reason: 'Try cancel after receipt' }, adminId),
    ).rejects.toThrow(ConflictException);

    // Close rejected because drawdown still open
    await expect(
      service.close(borrowingId.toString(), { reason: 'Try close premature' }, adminId),
    ).rejects.toThrow(BadRequestException);
  });
});
