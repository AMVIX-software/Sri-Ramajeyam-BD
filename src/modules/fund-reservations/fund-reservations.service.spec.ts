import { ConflictException, UnprocessableEntityException } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { Types } from 'mongoose';
import { Counter } from '@/common/schemas/counter.schema';
import { AuditService } from '@/modules/audit/audit.service';
import {
  FundReservationReferenceType,
  FundReservationStatus,
} from '@/modules/fund-reservations/enums/fund-reservation.enum';
import { FundReservationsService } from '@/modules/fund-reservations/fund-reservations.service';
import { FundReservation } from '@/modules/fund-reservations/schemas/fund-reservation.schema';
import { LedgerService } from '@/modules/ledger/ledger.service';

describe('FundReservationsService', () => {
  let service: FundReservationsService;
  const actorId = new Types.ObjectId().toString();
  const groupId = new Types.ObjectId();
  const enrollmentId = new Types.ObjectId();
  const requestId = new Types.ObjectId();
  const mockSession = {} as never;

  const mockReservationModel = {
    findOne: jest.fn(),
    findById: jest.fn(),
    findOneAndUpdate: jest.fn(),
    create: jest.fn(),
    find: jest.fn(),
  };
  const mockCounterModel = { findOneAndUpdate: jest.fn() };
  const mockLedgerService = {
    acquireGroupLockInSession: jest.fn().mockResolvedValue(undefined),
    getGroupFundBalance: jest.fn(),
  };
  const mockAuditService = { record: jest.fn().mockResolvedValue(undefined) };

  beforeEach(async () => {
    jest.clearAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        FundReservationsService,
        { provide: getModelToken(FundReservation.name), useValue: mockReservationModel },
        { provide: getModelToken(Counter.name), useValue: mockCounterModel },
        { provide: LedgerService, useValue: mockLedgerService },
        { provide: AuditService, useValue: mockAuditService },
      ],
    }).compile();

    service = moduleRef.get(FundReservationsService);
  });

  it('reserves available funds without creating a cash ledger entry and rejects duplicate active reservations', async () => {
    mockReservationModel.findOne.mockReturnValueOnce({ exec: jest.fn().mockResolvedValue(null) });
    mockLedgerService.getGroupFundBalance.mockResolvedValueOnce({ availableFundsPaise: 20000000 });
    mockCounterModel.findOneAndUpdate.mockReturnValueOnce({
      exec: jest.fn().mockResolvedValue({ _id: 'RESERVATION', seq: 1 }),
    });
    mockReservationModel.create.mockResolvedValueOnce([
      {
        _id: new Types.ObjectId(),
        reservationCode: 'RES-0001',
        groupId,
        enrollmentId,
        referenceType: FundReservationReferenceType.PAYOUT_REQUEST,
        referenceId: requestId,
        reservedAmountPaise: 5090000,
        status: FundReservationStatus.ACTIVE,
        reservedBy: new Types.ObjectId(actorId),
        reservedAt: new Date(),
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ]);

    const res = await service.reserveFundsInSession(
      {
        groupId: groupId.toString(),
        enrollmentId: enrollmentId.toString(),
        referenceType: FundReservationReferenceType.PAYOUT_REQUEST,
        referenceId: requestId.toString(),
        amountPaise: 5090000,
        actorUserId: actorId,
      },
      mockSession,
    );

    expect(res.reservationCode).toBe('RES-0001');
    expect(res.reservedAmountPaise).toBe(5090000);
    expect(res.status).toBe(FundReservationStatus.ACTIVE);

    // Reject duplicate active reservation
    mockReservationModel.findOne.mockReturnValueOnce({
      exec: jest.fn().mockResolvedValue({ reservationCode: 'RES-0001' }),
    });
    await expect(
      service.reserveFundsInSession(
        {
          groupId: groupId.toString(),
          enrollmentId: enrollmentId.toString(),
          referenceType: FundReservationReferenceType.PAYOUT_REQUEST,
          referenceId: requestId.toString(),
          amountPaise: 5090000,
          actorUserId: actorId,
        },
        mockSession,
      ),
    ).rejects.toThrow(ConflictException);
  });

  it('rejects cross-month reservation increase when unreserved funds are insufficient', async () => {
    const resId = new Types.ObjectId();
    mockReservationModel.findById.mockReturnValueOnce({
      exec: jest.fn().mockResolvedValue({
        _id: resId,
        reservationCode: 'RES-0001',
        groupId,
        status: FundReservationStatus.ACTIVE,
        reservedAmountPaise: 5000000, // Month 1 ₹50,000
      }),
    });
    // Month 2 requires +₹300 (30000 paise), only ₹100 (10000 paise) unreserved available
    mockLedgerService.getGroupFundBalance.mockResolvedValueOnce({ availableFundsPaise: 10000 });

    await expect(
      service.adjustReservationInSession(
        {
          reservationId: resId.toString(),
          newTargetAmountPaise: 5030000,
          actorUserId: actorId,
        },
        mockSession,
      ),
    ).rejects.toThrow(UnprocessableEntityException);
  });

  it('releases reservation cleanly and prevents double consumption', async () => {
    const resId = new Types.ObjectId();
    const activeDoc = {
      _id: resId,
      reservationCode: 'RES-0002',
      groupId,
      enrollmentId,
      referenceType: FundReservationReferenceType.PAYOUT_REQUEST,
      referenceId: requestId,
      reservedAmountPaise: 5000000,
      status: FundReservationStatus.ACTIVE,
      reservedBy: new Types.ObjectId(actorId),
      reservedAt: new Date(),
      createdAt: new Date(),
      updatedAt: new Date(),
      save: jest.fn().mockImplementation(function (this: unknown) {
        return Promise.resolve(this);
      }),
    };
    mockReservationModel.findById.mockReturnValueOnce({
      exec: jest.fn().mockResolvedValue(activeDoc),
    });

    const released = await service.releaseReservationInSession(
      { reservationId: resId.toString(), reason: 'Cancelled', actorUserId: actorId },
      mockSession,
    );
    expect(released.status).toBe(FundReservationStatus.RELEASED);

    // Concurrent second consumption returns null from conditional update -> ConflictException
    mockReservationModel.findOneAndUpdate.mockReturnValueOnce({
      exec: jest.fn().mockResolvedValue(null),
    });
    await expect(
      service.consumeReservationInSession(resId.toString(), actorId, mockSession),
    ).rejects.toThrow(ConflictException);
  });
});
