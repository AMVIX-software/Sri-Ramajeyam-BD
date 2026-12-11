import { BadRequestException } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { Types } from 'mongoose';
import { Counter } from '@/common/schemas/counter.schema';
import { AuditService } from '@/modules/audit/audit.service';
import { FundReservation } from '@/modules/fund-reservations/schemas/fund-reservation.schema';
import { Group } from '@/modules/groups/schemas/group.schema';
import { AccountCode, LedgerTransactionType } from '@/modules/ledger/enums/ledger.enum';
import { LedgerService } from '@/modules/ledger/ledger.service';
import { FinancialLedger } from '@/modules/ledger/schemas/financial-ledger.schema';
import { validateBalancedJournalEntries } from '@/modules/ledger/types/ledger.types';
import { MonthlyObligation } from '@/modules/obligations/schemas/monthly-obligation.schema';

describe('LedgerService & Double-Entry Journal Validation', () => {
  let service: LedgerService;
  const groupId = new Types.ObjectId().toString();

  const mockLedgerModel = {
    create: jest.fn(),
    find: jest.fn(),
    findById: jest.fn(),
    countDocuments: jest.fn(),
    aggregate: jest.fn(),
  };
  const mockGroupModel = {
    exists: jest.fn(),
    findById: jest.fn(),
    findOneAndUpdate: jest.fn(),
  };
  const mockObligationModel = {
    aggregate: jest.fn(),
  };
  const mockReservationModel = {
    aggregate: jest.fn(),
  };
  const mockCounterModel = {
    findOneAndUpdate: jest.fn(),
  };
  const mockAuditService = {
    record: jest.fn().mockResolvedValue(undefined),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        LedgerService,
        { provide: getModelToken(FinancialLedger.name), useValue: mockLedgerModel },
        { provide: getModelToken(Group.name), useValue: mockGroupModel },
        { provide: getModelToken(MonthlyObligation.name), useValue: mockObligationModel },
        { provide: getModelToken(FundReservation.name), useValue: mockReservationModel },
        { provide: getModelToken(Counter.name), useValue: mockCounterModel },
        { provide: AuditService, useValue: mockAuditService },
      ],
    }).compile();

    service = moduleRef.get(LedgerService);
  });

  it('validates balanced double-entry journals and rejects unbalanced or malformed entries', () => {
    expect(
      validateBalancedJournalEntries([
        { groupId, accountCode: AccountCode.CASH_BANK, debitPaise: 500000, creditPaise: 0 },
        {
          groupId,
          accountCode: AccountCode.MEMBER_CONTRIBUTION_LIABILITY,
          debitPaise: 0,
          creditPaise: 500000,
        },
      ]),
    ).toEqual({ totalDebitPaise: 500000, totalCreditPaise: 500000 });

    expect(() =>
      validateBalancedJournalEntries([
        { groupId, accountCode: AccountCode.CASH_BANK, debitPaise: 500000, creditPaise: 0 },
        {
          groupId,
          accountCode: AccountCode.MEMBER_CONTRIBUTION_LIABILITY,
          debitPaise: 0,
          creditPaise: 400000,
        },
      ]),
    ).toThrow(BadRequestException);

    expect(() =>
      validateBalancedJournalEntries([
        { groupId, accountCode: AccountCode.CASH_BANK, debitPaise: 100, creditPaise: 100 },
        {
          groupId,
          accountCode: AccountCode.MEMBER_CONTRIBUTION_LIABILITY,
          debitPaise: 0,
          creditPaise: 0,
        },
      ]),
    ).toThrow(BadRequestException);
  });

  it('computes group actual cash minus active reservations (and excludes unpaid obligations from cash)', async () => {
    const groupObjectId = new Types.ObjectId(groupId);
    mockGroupModel.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        _id: groupObjectId,
        groupCode: 'GRP-0001',
        name: 'Chit Group A',
        currency: 'INR',
      }),
    });

    mockLedgerModel.aggregate.mockReturnValue({
      exec: jest.fn().mockResolvedValue([
        {
          _id: {
            accountCode: AccountCode.CASH_BANK,
            transactionType: LedgerTransactionType.MEMBER_PAYMENT_COLLECTION,
          },
          totalDebits: 20000000,
          totalCredits: 0,
        },
        {
          _id: {
            accountCode: AccountCode.MEMBER_CONTRIBUTION_LIABILITY,
            transactionType: LedgerTransactionType.MEMBER_PAYMENT_COLLECTION,
          },
          totalDebits: 0,
          totalCredits: 20000000,
        },
      ]),
    });

    mockObligationModel.aggregate.mockReturnValue({
      exec: jest.fn().mockResolvedValue([{ _id: null, outstanding: 5000000 }]),
    });
    mockReservationModel.aggregate.mockReturnValue({
      exec: jest.fn().mockResolvedValue([{ _id: null, reserved: 5090000 }]),
    });

    const balance = await service.getGroupFundBalance(groupId);
    expect(balance.actualCashBalancePaise).toBe(20000000); // ₹2,00,000
    expect(balance.reservedFundsPaise).toBe(5090000); // ₹50,900 reserved
    expect(balance.availableFundsPaise).toBe(14910000); // ₹1,49,100 available
    expect(balance.outstandingMemberInstallmentsPaise).toBe(5000000);
  });
});
