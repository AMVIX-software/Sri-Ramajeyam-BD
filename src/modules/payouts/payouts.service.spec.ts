import {
  BadRequestException,
  ConflictException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { Types } from 'mongoose';
import { Counter } from '@/common/schemas/counter.schema';
import { BusinessClockService } from '@/common/services/business-clock.service';
import { AuditService } from '@/modules/audit/audit.service';
import { EnrollmentPayoutStatus } from '@/modules/enrollments/enums/enrollment-status.enum';
import { Enrollment } from '@/modules/enrollments/schemas/enrollment.schema';
import { FundReservationsService } from '@/modules/fund-reservations/fund-reservations.service';
import { FundReservation } from '@/modules/fund-reservations/schemas/fund-reservation.schema';
import { LedgerService } from '@/modules/ledger/ledger.service';
import { Member } from '@/modules/members/schemas/member.schema';
import { ObligationsService } from '@/modules/obligations/obligations.service';
import { PaymentMethod } from '@/modules/payments/enums/payment.enum';
import { PayoutType } from '@/modules/payouts/enums/payout.enum';
import { PayoutsService } from '@/modules/payouts/payouts.service';
import { Payout } from '@/modules/payouts/schemas/payout.schema';
import { ReceiptsService } from '@/modules/receipts/receipts.service';

describe('PayoutsService (Shared Full Disbursement Executor)', () => {
  let service: PayoutsService;
  let clock: BusinessClockService;
  const actorId = new Types.ObjectId().toString();
  const mockSession = {} as never;

  const mockPayoutModel = { findOne: jest.fn(), create: jest.fn() };
  const mockEnrollmentModel = { findOneAndUpdate: jest.fn(), findById: jest.fn() };
  const mockMemberModel = { findOne: jest.fn() };
  const mockReservationModel = { findById: jest.fn() };
  const mockCounterModel = { findOneAndUpdate: jest.fn() };
  const mockLedgerService = {
    acquireGroupLockInSession: jest.fn().mockResolvedValue(undefined),
    getGroupFundBalance: jest.fn(),
    postTransaction: jest.fn(),
  };
  const mockReservationsService = { consumeReservationInSession: jest.fn() };
  const mockObligationsService = {
    adjustFutureObligationsAfterPayoutInSession: jest.fn().mockResolvedValue({ adjustedCount: 0 }),
  };
  const mockReceiptsService = { issueForPayoutInSession: jest.fn() };
  const mockAuditService = { record: jest.fn().mockResolvedValue(undefined) };

  beforeEach(async () => {
    jest.clearAllMocks();
    clock = new BusinessClockService();
    clock.setOverrideDateIso('2027-03-09');

    const moduleRef = await Test.createTestingModule({
      providers: [
        PayoutsService,
        { provide: getModelToken(Payout.name), useValue: mockPayoutModel },
        { provide: getModelToken(Enrollment.name), useValue: mockEnrollmentModel },
        { provide: getModelToken(Member.name), useValue: mockMemberModel },
        { provide: getModelToken(FundReservation.name), useValue: mockReservationModel },
        { provide: getModelToken(Counter.name), useValue: mockCounterModel },
        { provide: LedgerService, useValue: mockLedgerService },
        { provide: FundReservationsService, useValue: mockReservationsService },
        { provide: ObligationsService, useValue: mockObligationsService },
        { provide: ReceiptsService, useValue: mockReceiptsService },
        { provide: AuditService, useValue: mockAuditService },
        { provide: BusinessClockService, useValue: clock },
      ],
    }).compile();

    service = moduleRef.get(PayoutsService);
  });

  const makeEntities = (): {
    group: Record<string, unknown>;
    member: Record<string, unknown>;
    enrollment: Record<string, unknown>;
  } => {
    const groupId = new Types.ObjectId();
    const memberId = new Types.ObjectId();
    const enrollmentId = new Types.ObjectId();
    return {
      group: {
        _id: groupId,
        groupCode: 'GRP-0001',
        name: 'Chit Group A',
        initialPayoutPaise: 5000000,
        baseContributionPaise: 210000,
        monthlyInterestPaise: 30000,
        durationMonths: 25,
        startMonth: '2026-12',
        dueDay: 5,
        calculationVersion: 1,
      },
      member: {
        _id: memberId,
        memberCode: 'MEM-0001',
        name: 'Kumar',
        phoneNumber: '+919876543210',
      },
      enrollment: {
        _id: enrollmentId,
        enrollmentCode: 'ENR-0001',
        enrollmentNumber: 1,
        payoutStatus: EnrollmentPayoutStatus.NOT_RECEIVED,
        confirmedPayoutMonth: null,
      },
    };
  };

  it('rejects future-dated payout, arbitrary partial/mismatched payout amount, and duplicate payouts', async () => {
    const { group, member, enrollment } = makeEntities();

    // Future-dated disbursement rejected
    await expect(
      service.executeDisbursementInSession(
        {
          payoutType: PayoutType.REGULAR,
          enrollment: enrollment as never,
          member: member as never,
          group: group as never,
          requestedGroupMonth: 1,
          originalRequestedAt: new Date(),
          originalQuotedAmountPaise: 5000000,
          actualDisbursementGroupMonth: 4,
          applicablePayoutGroupMonth: 4,
          payoutAmountPaise: 5090000,
          confirmedApplicableAmountPaise: 5090000,
          disbursementDate: '2027-03-10', // > 2027-03-09
          paymentMethod: PaymentMethod.BANK_TRANSFER,
          referenceNumber: 'REF-1',
          notes: null,
          outstandingInstallmentsPaise: 0,
          fundReservationId: null,
          idempotencyKey: 'fut-1',
          actorUserId: actorId,
        },
        mockSession,
      ),
    ).rejects.toThrow(BadRequestException);

    // Arbitrary partial or unconfirmed amount rejected
    await expect(
      service.executeDisbursementInSession(
        {
          payoutType: PayoutType.REGULAR,
          enrollment: enrollment as never,
          member: member as never,
          group: group as never,
          requestedGroupMonth: 1,
          originalRequestedAt: new Date(),
          originalQuotedAmountPaise: 5000000,
          actualDisbursementGroupMonth: 4,
          applicablePayoutGroupMonth: 4,
          payoutAmountPaise: 5090000,
          confirmedApplicableAmountPaise: 5000000, // Partial / stale!
          disbursementDate: '2027-03-09',
          paymentMethod: PaymentMethod.BANK_TRANSFER,
          referenceNumber: 'REF-1',
          notes: null,
          outstandingInstallmentsPaise: 0,
          fundReservationId: null,
          idempotencyKey: 'partial-1',
          actorUserId: actorId,
        },
        mockSession,
      ),
    ).rejects.toThrow(BadRequestException);

    // Duplicate completed payout rejected
    mockPayoutModel.findOne.mockReturnValueOnce({
      exec: jest.fn().mockResolvedValue({ payoutCode: 'PO-0001' }),
    });
    await expect(
      service.executeDisbursementInSession(
        {
          payoutType: PayoutType.REGULAR,
          enrollment: enrollment as never,
          member: member as never,
          group: group as never,
          requestedGroupMonth: 1,
          originalRequestedAt: new Date(),
          originalQuotedAmountPaise: 5000000,
          actualDisbursementGroupMonth: 4,
          applicablePayoutGroupMonth: 4,
          payoutAmountPaise: 5090000,
          confirmedApplicableAmountPaise: 5090000,
          disbursementDate: '2027-03-09',
          paymentMethod: PaymentMethod.BANK_TRANSFER,
          referenceNumber: 'REF-1',
          notes: null,
          outstandingInstallmentsPaise: 0,
          fundReservationId: null,
          idempotencyKey: 'dup-1',
          actorUserId: actorId,
        },
        mockSession,
      ),
    ).rejects.toThrow(ConflictException);
  });

  it('rejects insufficient usable funds (e.g. ₹50,500 available vs ₹50,900 required => ₹400 shortfall)', async () => {
    const { group, member, enrollment } = makeEntities();
    mockPayoutModel.findOne.mockReturnValueOnce({ exec: jest.fn().mockResolvedValue(null) });
    mockLedgerService.getGroupFundBalance.mockResolvedValueOnce({ availableFundsPaise: 5050000 });

    await expect(
      service.executeDisbursementInSession(
        {
          payoutType: PayoutType.REGULAR,
          enrollment: enrollment as never,
          member: member as never,
          group: group as never,
          requestedGroupMonth: 1,
          originalRequestedAt: new Date(),
          originalQuotedAmountPaise: 5000000,
          actualDisbursementGroupMonth: 4,
          applicablePayoutGroupMonth: 4,
          payoutAmountPaise: 5090000,
          confirmedApplicableAmountPaise: 5090000,
          disbursementDate: '2027-03-09',
          paymentMethod: PaymentMethod.BANK_TRANSFER,
          referenceNumber: 'REF-1',
          notes: null,
          outstandingInstallmentsPaise: 0,
          fundReservationId: null,
          idempotencyKey: 'short-1',
          actorUserId: actorId,
        },
        mockSession,
      ),
    ).rejects.toThrow(UnprocessableEntityException);
  });
});
