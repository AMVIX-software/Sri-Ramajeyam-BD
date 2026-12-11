import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, FilterQuery, Model, Types } from 'mongoose';
import {
  Counter,
  CounterDocument,
  generateNextFormattedCode,
} from '@/common/schemas/counter.schema';
import { assertSafePositivePaise } from '@/common/utils/money.util';
import { assertValidObjectId, isMongoDuplicateKeyError } from '@/common/utils/mongo-error.util';
import { AuditService } from '@/modules/audit/audit.service';
import { AuditAction, AuditEntityType } from '@/modules/audit/enums/audit-action.enum';
import {
  FundReservationReferenceType,
  FundReservationStatus,
} from '@/modules/fund-reservations/enums/fund-reservation.enum';
import {
  FundReservation,
  FundReservationDocument,
} from '@/modules/fund-reservations/schemas/fund-reservation.schema';
import {
  SafeFundReservation,
  toSafeFundReservation,
} from '@/modules/fund-reservations/types/fund-reservation.types';
import { LedgerService } from '@/modules/ledger/ledger.service';
import { UserRole } from '@/modules/users/enums/user-role.enum';

@Injectable()
export class FundReservationsService {
  constructor(
    @InjectModel(FundReservation.name)
    private readonly reservationModel: Model<FundReservationDocument>,
    @InjectModel(Counter.name)
    private readonly counterModel: Model<CounterDocument>,
    private readonly ledgerService: LedgerService,
    private readonly auditService: AuditService,
  ) {}

  async reserveFundsInSession(
    input: {
      groupId: string;
      enrollmentId: string;
      referenceType: FundReservationReferenceType;
      referenceId: string;
      amountPaise: number;
      actorUserId: string;
    },
    session: ClientSession,
  ): Promise<SafeFundReservation> {
    assertSafePositivePaise(input.amountPaise, 'reservedAmountPaise');

    // Serialize group balance mutations concurrently
    await this.ledgerService.acquireGroupLockInSession(input.groupId, session);

    const existing = await this.reservationModel
      .findOne(
        {
          referenceType: input.referenceType,
          referenceId: new Types.ObjectId(input.referenceId),
          status: FundReservationStatus.ACTIVE,
        },
        null,
        { session },
      )
      .exec();
    if (existing) {
      throw new ConflictException(
        `An active fund reservation (${existing.reservationCode}) already exists for this request.`,
      );
    }

    const balance = await this.ledgerService.getGroupFundBalance(input.groupId, session);
    if (balance.availableFundsPaise < input.amountPaise) {
      const shortfall = input.amountPaise - balance.availableFundsPaise;
      throw new UnprocessableEntityException(
        `Insufficient available funds to reserve ₹${(input.amountPaise / 100).toFixed(2)}. Available: ₹${(balance.availableFundsPaise / 100).toFixed(2)}, Shortfall: ₹${(shortfall / 100).toFixed(2)}.`,
      );
    }

    const reservationCode = await generateNextFormattedCode(
      this.counterModel,
      'RESERVATION',
      'RES',
      session,
    );

    try {
      const [created] = await this.reservationModel.create(
        [
          {
            reservationCode,
            groupId: new Types.ObjectId(input.groupId),
            enrollmentId: new Types.ObjectId(input.enrollmentId),
            referenceType: input.referenceType,
            referenceId: new Types.ObjectId(input.referenceId),
            reservedAmountPaise: input.amountPaise,
            status: FundReservationStatus.ACTIVE,
            reservedBy: new Types.ObjectId(input.actorUserId),
            reservedAt: new Date(),
          },
        ],
        { session },
      );

      if (!created) {
        throw new Error('Failed to create fund reservation.');
      }

      await this.auditService.record(
        {
          action: AuditAction.FUND_RESERVATION_CREATED,
          entityType: AuditEntityType.FUND_RESERVATION,
          entityId: created._id.toString(),
          actorUserId: input.actorUserId,
          actorRole: UserRole.ADMIN,
          groupId: input.groupId,
          afterState: {
            reservationCode,
            referenceType: input.referenceType,
            referenceId: input.referenceId,
            reservedAmountPaise: input.amountPaise,
          },
        },
        session,
      );

      return toSafeFundReservation(created);
    } catch (error: unknown) {
      if (isMongoDuplicateKeyError(error)) {
        throw new ConflictException('Active fund reservation already exists for this request.');
      }
      throw error;
    }
  }

  async adjustReservationInSession(
    input: {
      reservationId: string;
      newTargetAmountPaise: number;
      actorUserId: string;
      reason?: string;
    },
    session: ClientSession,
  ): Promise<SafeFundReservation> {
    assertSafePositivePaise(input.newTargetAmountPaise, 'newTargetAmountPaise');
    const resObjectId = assertValidObjectId(input.reservationId, 'reservation ID');

    const reservation = await this.reservationModel.findById(resObjectId, null, { session }).exec();
    if (!reservation) {
      throw new NotFoundException('Fund reservation not found.');
    }
    if (reservation.status !== FundReservationStatus.ACTIVE) {
      throw new BadRequestException(
        `Only ACTIVE fund reservations can be adjusted (current status: ${reservation.status}).`,
      );
    }

    await this.ledgerService.acquireGroupLockInSession(reservation.groupId.toString(), session);

    const previousAmountPaise = reservation.reservedAmountPaise;
    const deltaPaise = input.newTargetAmountPaise - previousAmountPaise;

    if (deltaPaise > 0) {
      const balance = await this.ledgerService.getGroupFundBalance(
        reservation.groupId.toString(),
        session,
      );
      if (balance.availableFundsPaise < deltaPaise) {
        const shortfall = deltaPaise - balance.availableFundsPaise;
        throw new UnprocessableEntityException(
          `Insufficient unreserved available funds for reservation increase. Additional required: ₹${(deltaPaise / 100).toFixed(2)}, Available: ₹${(balance.availableFundsPaise / 100).toFixed(2)}, Shortfall: ₹${(shortfall / 100).toFixed(2)}.`,
        );
      }
    }

    reservation.reservedAmountPaise = input.newTargetAmountPaise;
    reservation.lastAdjustedBy = new Types.ObjectId(input.actorUserId);
    reservation.lastAdjustedAt = new Date();
    const saved = await reservation.save({ session });

    await this.auditService.record(
      {
        action: AuditAction.FUND_RESERVATION_ADJUSTED,
        entityType: AuditEntityType.FUND_RESERVATION,
        entityId: saved._id.toString(),
        actorUserId: input.actorUserId,
        actorRole: UserRole.ADMIN,
        groupId: saved.groupId.toString(),
        reason: input.reason ?? 'Cross-month payout amount reservation adjustment',
        beforeState: { reservedAmountPaise: previousAmountPaise },
        afterState: { reservedAmountPaise: input.newTargetAmountPaise, deltaPaise },
      },
      session,
    );

    return toSafeFundReservation(saved);
  }

  async releaseReservationInSession(
    input: {
      reservationId: string;
      reason: string;
      actorUserId: string;
      actorRole?: string;
    },
    session: ClientSession,
  ): Promise<SafeFundReservation> {
    const resObjectId = assertValidObjectId(input.reservationId, 'reservation ID');
    const reservation = await this.reservationModel.findById(resObjectId, null, { session }).exec();
    if (!reservation) {
      throw new NotFoundException('Fund reservation not found.');
    }
    if (reservation.status !== FundReservationStatus.ACTIVE) {
      throw new BadRequestException(
        `Reservation ${reservation.reservationCode} is already ${reservation.status}.`,
      );
    }

    await this.ledgerService.acquireGroupLockInSession(reservation.groupId.toString(), session);

    reservation.status = FundReservationStatus.RELEASED;
    reservation.releasedBy = new Types.ObjectId(input.actorUserId);
    reservation.releasedAt = new Date();
    reservation.releaseReason = input.reason.trim();
    const saved = await reservation.save({ session });

    await this.auditService.record(
      {
        action: AuditAction.FUND_RESERVATION_RELEASED,
        entityType: AuditEntityType.FUND_RESERVATION,
        entityId: saved._id.toString(),
        actorUserId: input.actorUserId,
        actorRole: input.actorRole ?? UserRole.ADMIN,
        groupId: saved.groupId.toString(),
        reason: input.reason.trim(),
        beforeState: {
          status: FundReservationStatus.ACTIVE,
          reservedAmountPaise: saved.reservedAmountPaise,
        },
        afterState: { status: FundReservationStatus.RELEASED },
      },
      session,
    );

    return toSafeFundReservation(saved);
  }

  async consumeReservationInSession(
    reservationId: string,
    actorUserId: string,
    session: ClientSession,
  ): Promise<SafeFundReservation> {
    const resObjectId = assertValidObjectId(reservationId, 'reservation ID');
    const consumed = await this.reservationModel
      .findOneAndUpdate(
        { _id: resObjectId, status: FundReservationStatus.ACTIVE },
        { $set: { status: FundReservationStatus.CONSUMED, consumedAt: new Date() } },
        { new: true, session },
      )
      .exec();

    if (!consumed) {
      throw new ConflictException(
        `Fund reservation "${reservationId}" is not active or was already consumed.`,
      );
    }

    await this.auditService.record(
      {
        action: AuditAction.FUND_RESERVATION_CONSUMED,
        entityType: AuditEntityType.FUND_RESERVATION,
        entityId: consumed._id.toString(),
        actorUserId,
        actorRole: UserRole.ADMIN,
        groupId: consumed.groupId.toString(),
        beforeState: { status: FundReservationStatus.ACTIVE },
        afterState: {
          status: FundReservationStatus.CONSUMED,
          reservedAmountPaise: consumed.reservedAmountPaise,
        },
      },
      session,
    );

    return toSafeFundReservation(consumed);
  }

  async reattachReferenceInSession(
    input: {
      reservationId: string;
      newReferenceType: FundReservationReferenceType;
      newReferenceId: string;
    },
    session: ClientSession,
  ): Promise<SafeFundReservation> {
    const resObjectId = assertValidObjectId(input.reservationId, 'reservation ID');
    const updated = await this.reservationModel
      .findOneAndUpdate(
        { _id: resObjectId, status: FundReservationStatus.ACTIVE },
        {
          $set: {
            referenceType: input.newReferenceType,
            referenceId: new Types.ObjectId(input.newReferenceId),
          },
        },
        { new: true, session },
      )
      .exec();

    if (!updated) {
      throw new ConflictException(
        'Active reservation could not be re-linked to maturity settlement.',
      );
    }
    return toSafeFundReservation(updated);
  }

  async findActiveByReference(
    referenceType: FundReservationReferenceType,
    referenceId: string,
    session?: ClientSession,
  ): Promise<FundReservationDocument | null> {
    return this.reservationModel
      .findOne(
        {
          referenceType,
          referenceId: new Types.ObjectId(referenceId),
          status: FundReservationStatus.ACTIVE,
        },
        null,
        session ? { session } : undefined,
      )
      .exec();
  }

  async findByGroup(
    groupId: string,
    status?: FundReservationStatus,
  ): Promise<SafeFundReservation[]> {
    const groupObjectId = assertValidObjectId(groupId, 'group ID');
    const filter: FilterQuery<FundReservationDocument> = { groupId: groupObjectId };
    if (status) {
      filter.status = status;
    }

    const docs = await this.reservationModel.find(filter).sort({ reservedAt: -1 }).exec();
    return docs.map(toSafeFundReservation);
  }
}
