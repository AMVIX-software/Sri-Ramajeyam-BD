import { BadRequestException } from '@nestjs/common';
import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { Types } from 'mongoose';
import { Counter } from '@/common/schemas/counter.schema';
import { BusinessClockService } from '@/common/services/business-clock.service';
import { AuditService } from '@/modules/audit/audit.service';
import { EnrollmentPayoutStatus } from '@/modules/enrollments/enums/enrollment-status.enum';
import { Enrollment } from '@/modules/enrollments/schemas/enrollment.schema';
import {
  FundReservationReferenceType,
  FundReservationStatus,
} from '@/modules/fund-reservations/enums/fund-reservation.enum';
import { FundReservationsService } from '@/modules/fund-reservations/fund-reservations.service';
import { FundReservation } from '@/modules/fund-reservations/schemas/fund-reservation.schema';
import { GroupStatus } from '@/modules/groups/enums/group-status.enum';
import { GroupType } from '@/modules/groups/enums/group-type.enum';
import { Group } from '@/modules/groups/schemas/group.schema';
import { LedgerService } from '@/modules/ledger/ledger.service';
import {
  MaturityDisbursementStatus,
  MaturityReviewStatus,
} from '@/modules/maturity-settlements/enums/maturity-settlement.enum';
import { MaturitySettlementsService } from '@/modules/maturity-settlements/maturity-settlements.service';
import { MaturitySettlement } from '@/modules/maturity-settlements/schemas/maturity-settlement.schema';
import { Member } from '@/modules/members/schemas/member.schema';
import { ObligationsService } from '@/modules/obligations/obligations.service';
import { PaymentIdempotency } from '@/modules/payments/schemas/payment-idempotency.schema';
import { PaymentMethod } from '@/modules/payments/enums/payment.enum';
import { PayoutRequestStatus } from '@/modules/payout-requests/enums/payout-request-status.enum';
import { PayoutRequest } from '@/modules/payout-requests/schemas/payout-request.schema';
import { PayoutsService } from '@/modules/payouts/payouts.service';

describe('MaturitySettlementsService', () => {
  let service: MaturitySettlementsService;
  let clock: BusinessClockService;
  const adminId = new Types.ObjectId().toString();
  const groupId = new Types.ObjectId();

  const mockSession = {
    withTransaction: jest.fn(async (cb: () => Promise<unknown>) => cb()),
    endSession: jest.fn().mockResolvedValue(undefined),
  };
  const mockConnection = { startSession: jest.fn().mockResolvedValue(mockSession) };
  const mockSettlementModel = {
    findOne: jest.fn(),
    findById: jest.fn(),
    find: jest.fn(),
    countDocuments: jest.fn(),
    create: jest.fn(),
  };
  const mockGroupModel = { findById: jest.fn() };
  const mockEnrollmentModel = { find: jest.fn(), findById: jest.fn() };
  const mockMemberModel = { findOne: jest.fn(), findById: jest.fn() };
  const mockRequestModel = { findOne: jest.fn(), findById: jest.fn() };
  const mockReservationModel = { findById: jest.fn() };
  const mockIdempotencyModel = { findOne: jest.fn(), create: jest.fn() };
  const mockCounterModel = { findOneAndUpdate: jest.fn() };
  const mockLedgerService = { getGroupFundBalance: jest.fn() };
  const mockReservationsService = {
    reattachReferenceInSession: jest.fn().mockResolvedValue({}),
    reserveFundsInSession: jest.fn(),
    adjustReservationInSession: jest.fn(),
    releaseReservationInSession: jest.fn(),
  };
  const mockObligationsService = { getEnrollmentOutstandingSummary: jest.fn() };
  const mockPayoutsService = { executeDisbursementInSession: jest.fn() };
  const mockAuditService = { record: jest.fn().mockResolvedValue(undefined) };

  beforeEach(async () => {
    jest.clearAllMocks();
    clock = new BusinessClockService();
    clock.setOverrideDateIso('2029-01-10'); // Post-25-month term (group started 2026-12)

    const moduleRef = await Test.createTestingModule({
      providers: [
        MaturitySettlementsService,
        { provide: getConnectionToken(), useValue: mockConnection },
        { provide: getModelToken(MaturitySettlement.name), useValue: mockSettlementModel },
        { provide: getModelToken(Group.name), useValue: mockGroupModel },
        { provide: getModelToken(Enrollment.name), useValue: mockEnrollmentModel },
        { provide: getModelToken(Member.name), useValue: mockMemberModel },
        { provide: getModelToken(PayoutRequest.name), useValue: mockRequestModel },
        { provide: getModelToken(FundReservation.name), useValue: mockReservationModel },
        { provide: getModelToken(PaymentIdempotency.name), useValue: mockIdempotencyModel },
        { provide: getModelToken(Counter.name), useValue: mockCounterModel },
        { provide: LedgerService, useValue: mockLedgerService },
        { provide: FundReservationsService, useValue: mockReservationsService },
        { provide: ObligationsService, useValue: mockObligationsService },
        { provide: PayoutsService, useValue: mockPayoutsService },
        { provide: AuditService, useValue: mockAuditService },
        { provide: BusinessClockService, useValue: clock },
      ],
    }).compile();

    service = moduleRef.get(MaturitySettlementsService);
  });

  it('transitions pending requests to TRANSFERRED_TO_MATURITY, reconciles reservation, and sets ₹57,200 gross entitlement', async () => {
    const enrId = new Types.ObjectId();
    const memberId = new Types.ObjectId();
    const reqId = new Types.ObjectId();
    const resId = new Types.ObjectId();

    mockGroupModel.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        _id: groupId,
        groupCode: 'GRP-0001',
        type: GroupType.FIXED_CHIT,
        status: GroupStatus.ACTIVE,
        initialPayoutPaise: 5000000,
        baseContributionPaise: 210000,
        monthlyInterestPaise: 30000,
        durationMonths: 25,
        startMonth: '2026-12',
        dueDay: 5,
      }),
    });

    mockEnrollmentModel.find.mockReturnValue({
      sort: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue([
          {
            _id: enrId,
            enrollmentCode: 'ENR-0001',
            memberId,
            groupId,
            confirmedPayoutMonth: null,
            payoutStatus: EnrollmentPayoutStatus.NOT_RECEIVED,
          },
        ]),
      }),
    });
    mockSettlementModel.findOne.mockReturnValue({ exec: jest.fn().mockResolvedValue(null) });
    mockObligationsService.getEnrollmentOutstandingSummary.mockResolvedValue({
      totalDuePaise: 5250000,
      totalPaidPaise: 4830000,
      totalOutstandingPaise: 420000, // ₹4,200 due -> REVIEW_REQUIRED
    });

    const activeReq = {
      _id: reqId,
      requestCode: 'PRQ-0001',
      status: PayoutRequestStatus.RESERVED,
      fundReservationId: resId,
      maturitySettlementId: null as Types.ObjectId | null,
      save: jest.fn().mockImplementation(function (this: unknown) {
        return Promise.resolve(this);
      }),
    };
    mockRequestModel.findOne.mockReturnValue({ exec: jest.fn().mockResolvedValue(activeReq) });
    mockCounterModel.findOneAndUpdate.mockReturnValue({
      exec: jest.fn().mockResolvedValue({ _id: 'MATURITY_SETTLEMENT', seq: 1 }),
    });
    mockReservationModel.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        _id: resId,
        status: FundReservationStatus.ACTIVE,
        reservedAmountPaise: 5570000,
      }),
    });

    const createdSettlements: Array<Record<string, unknown>> = [];
    mockSettlementModel.create.mockImplementation((docs: Array<Record<string, unknown>>) => {
      const savedDoc = {
        ...docs[0],
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      createdSettlements.push(savedDoc);
      return Promise.resolve([savedDoc]);
    });
    mockSettlementModel.find.mockReturnValue({
      exec: jest.fn().mockImplementation(() => Promise.resolve(createdSettlements)),
    });
    mockLedgerService.getGroupFundBalance.mockResolvedValue({
      actualCashBalancePaise: 10000000,
      reservedFundsPaise: 5570000,
      availableFundsPaise: 4430000,
    });

    const res = await service.generateForGroup({ groupId: groupId.toString() }, undefined, adminId);

    expect(res.generatedCount).toBe(1);
    expect(res.transferredRequestsCount).toBe(1);
    expect(res.reconciledReservationsCount).toBe(1);
    expect(activeReq.status).toBe(PayoutRequestStatus.TRANSFERRED_TO_MATURITY);
    expect(mockReservationsService.reattachReferenceInSession).toHaveBeenCalledWith(
      expect.objectContaining({
        reservationId: resId.toString(),
        newReferenceType: FundReservationReferenceType.MATURITY_SETTLEMENT,
      }),
      mockSession,
    );

    const createdView = res.settlements[0]!;
    expect(createdView.grossEntitlementPaise).toBe(5720000); // ₹57,200 fixed (no Month 26 increment)
    expect(createdView.outstandingDuesAtReviewPaise).toBe(420000);
    expect(createdView.reviewStatus).toBe(MaturityReviewStatus.REVIEW_REQUIRED);
    expect(createdView.disbursementStatus).toBe(MaturityDisbursementStatus.RESERVED);
  });

  it('requires administrator review approval when outstanding dues exist before maturity disbursement', async () => {
    const settlementId = new Types.ObjectId();
    mockIdempotencyModel.findOne.mockReturnValue({ exec: jest.fn().mockResolvedValue(null) });
    mockSettlementModel.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        _id: settlementId,
        settlementCode: 'MAT-0001',
        enrollmentId: new Types.ObjectId(),
        applicablePayoutGroupMonth: 25,
        grossEntitlementPaise: 5720000,
        reviewStatus: MaturityReviewStatus.REVIEW_REQUIRED,
        disbursementStatus: MaturityDisbursementStatus.NOT_DISBURSED,
      }),
    });
    mockObligationsService.getEnrollmentOutstandingSummary.mockResolvedValue({
      totalOutstandingPaise: 420000,
    });

    await expect(
      service.disburse(
        settlementId.toString(),
        {
          disbursementDate: '2029-01-10',
          paymentMethod: PaymentMethod.BANK_TRANSFER,
          confirmedApplicableAmountPaise: 5720000,
        },
        'mat-disb-1',
        adminId,
      ),
    ).rejects.toThrow(BadRequestException);
  });
});
