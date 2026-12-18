import { Injectable, Logger, OnModuleDestroy, OnModuleInit, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import * as crypto from 'crypto';
import { Model, Types } from 'mongoose';
import {
  DomainEvent,
  DomainEventAction,
  subscribeDomainEvents,
} from '@/common/events/domain-events';
import { AuditAction } from '@/modules/audit/enums/audit-action.enum';
import { EnrollmentStatus } from '@/modules/enrollments/enums/enrollment-status.enum';
import { Enrollment, EnrollmentDocument } from '@/modules/enrollments/schemas/enrollment.schema';
import {
  FundChitEnrollment,
  FundChitEnrollmentDocument,
} from '@/modules/fund-chit/enrollments/schemas/fund-chit-enrollment.schema';
import {
  MaturitySettlement,
  MaturitySettlementDocument,
} from '@/modules/maturity-settlements/schemas/maturity-settlement.schema';
import { Payment, PaymentDocument } from '@/modules/payments/schemas/payment.schema';
import {
  PayoutRequest,
  PayoutRequestDocument,
} from '@/modules/payout-requests/schemas/payout-request.schema';
import { Payout, PayoutDocument } from '@/modules/payouts/schemas/payout.schema';
import { RealtimeGateway } from '@/modules/realtime/realtime.gateway';
import { DashboardRealtimeEvent } from '@/modules/realtime/realtime.types';
import { DashboardSnapshotService } from '@/modules/reports/services/dashboard-snapshot.service';

const EVENT_TYPE_MAP: Partial<Record<string, string>> = {
  [DomainEventAction.MEMBER_CREATED]: 'member.created',
  [DomainEventAction.MEMBER_UPDATED]: 'member.updated',
  [DomainEventAction.REGULAR_ENROLLMENT_CREATED]: 'enrollment.created',
  [DomainEventAction.REGULAR_ENROLLMENTS_BULK_CREATED]: 'enrollment.bulk_created',
  [AuditAction.BULK_ENROLLMENT_CREATED]: 'enrollment.bulk_created',
  [DomainEventAction.REGULAR_GROUP_ACTIVATED]: 'group.activated',
  [AuditAction.FUND_CHIT_TERM_ACTIVATED]: 'group.activated',
  [AuditAction.OBLIGATIONS_GENERATED]: 'obligation.generated',
  [AuditAction.FUND_CHIT_OBLIGATIONS_GENERATED]: 'obligation.generated',
  [AuditAction.PAYMENT_CREATED]: 'collection.posted',
  [AuditAction.PAYMENT_REVERSED]: 'collection.reversed',
  [AuditAction.FUND_CHIT_PAYMENT_RECORDED]: 'collection.posted',
  [AuditAction.FUND_CHIT_PENALTY_PAID]: 'collection.posted',
  [AuditAction.PAYOUT_REQUEST_CREATED]: 'payout.requested',
  [AuditAction.PAYOUT_REQUEST_APPROVED]: 'payout.approved',
  [AuditAction.PAYOUT_REQUEST_REJECTED]: 'payout.rejected',
  [AuditAction.PAYOUT_REQUEST_CANCELLED]: 'payout.cancelled',
  [AuditAction.FUND_RESERVATION_CREATED]: 'payout.reserved',
  [AuditAction.FUND_RESERVATION_ADJUSTED]: 'payout.reserved',
  [AuditAction.FUND_RESERVATION_RELEASED]: 'payout.reservation_released',
  [AuditAction.PAYOUT_DISBURSED]: 'payout.disbursed',
  [AuditAction.MATURITY_DISBURSED]: 'maturity.settled',
  [AuditAction.MATURITY_SETTLEMENT_REVIEWED]: 'maturity.reviewed',
  [AuditAction.BORROWING_RECEIPT_RECORDED]: 'borrowing.received',
  [AuditAction.INTEREST_PAYMENT_RECORDED]: 'borrowing.interest_paid',
  [AuditAction.PRINCIPAL_REPAYMENT_RECORDED]: 'borrowing.principal_repaid',
  [AuditAction.FUND_CHIT_ENROLLMENT_CREATED]: 'enrollment.created',
  [AuditAction.FUND_DISTRIBUTION_RECORDED]: 'fund_chit.distribution_posted',
  [AuditAction.FUND_INTEREST_PAYMENT_RECORDED]: 'fund_chit.interest_paid',
  [AuditAction.FUND_PRINCIPAL_REPAYMENT_RECORDED]: 'fund_chit.principal_repaid',
  [AuditAction.FUND_CHIT_SETTLEMENT_PAYMENT_RECORDED]: 'maturity.settled',
  [AuditAction.FUND_CHIT_EXPENSE_POSTED]: 'fund_chit.expense_posted',
  [AuditAction.ANNOUNCEMENT_PUBLISHED]: 'announcement.published',
};

/**
 * Listens ONLY to post-commit DomainEvents and pushes compact, sanitized Socket.IO
 * invalidation events to authorized rooms. Failures here are logged and never affect
 * financial transactions.
 */
@Injectable()
export class RealtimeEventsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RealtimeEventsService.name);
  private unsubscribe: (() => void) | null = null;

  constructor(
    private readonly gateway: RealtimeGateway,
    @InjectModel(Payment.name) private readonly paymentModel: Model<PaymentDocument>,
    @InjectModel(PayoutRequest.name)
    private readonly payoutRequestModel: Model<PayoutRequestDocument>,
    @InjectModel(Payout.name) private readonly payoutModel: Model<PayoutDocument>,
    @InjectModel(MaturitySettlement.name)
    private readonly maturityModel: Model<MaturitySettlementDocument>,
    @InjectModel(Enrollment.name) private readonly enrollmentModel: Model<EnrollmentDocument>,
    @InjectModel(FundChitEnrollment.name)
    private readonly fcEnrollmentModel: Model<FundChitEnrollmentDocument>,
    @Optional() private readonly snapshotService?: DashboardSnapshotService,
  ) {}

  onModuleInit(): void {
    this.unsubscribe = subscribeDomainEvents((event) => this.handle(event));
  }

  onModuleDestroy(): void {
    this.unsubscribe?.();
  }

  async handle(event: DomainEvent): Promise<void> {
    try {
      const actionStr = String(event.action);
      if (actionStr === String(DomainEventAction.AUTH_SESSION_REVOKED)) {
        this.gateway.disconnectSession(event.entityId);
        return;
      }
      if (actionStr === String(DomainEventAction.AUTH_USER_SESSIONS_REVOKED)) {
        this.gateway.disconnectUser(event.entityId);
        return;
      }

      const mappedType = EVENT_TYPE_MAP[actionStr];
      if (!mappedType) {
        return;
      }

      const [snapshotVersion, affectedMemberIds] = await Promise.all([
        this.snapshotService ? this.snapshotService.bumpVersion() : Promise.resolve(Date.now()),
        this.resolveAffectedMemberIds(event),
      ]);

      const payload: DashboardRealtimeEvent = {
        eventId: crypto.randomUUID(),
        type: mappedType,
        groupId: event.groupId ?? null,
        affectedMemberIds,
        snapshotVersion,
        occurredAt: new Date().toISOString(),
      };

      const isAllMembersAnnouncement =
        actionStr === String(AuditAction.ANNOUNCEMENT_PUBLISHED) &&
        event.afterState?.audienceType === 'ALL_MEMBERS';

      this.gateway.emitDashboardEvent(payload, {
        broadcastAnnouncements: isAllMembersAnnouncement,
      });
    } catch (error) {
      this.logger.warn(
        `Realtime event dispatch failed for ${event.action}: ${error instanceof Error ? error.message : 'unknown'}`,
      );
    }
  }

  private async resolveAffectedMemberIds(event: DomainEvent): Promise<string[]> {
    const ids = new Set<string>();
    if (event.memberId) {
      ids.add(event.memberId);
    }
    if (Array.isArray(event.affectedMemberIds)) {
      for (const mid of event.affectedMemberIds) {
        if (mid) ids.add(mid);
      }
    }
    if (ids.size > 0) {
      return Array.from(ids);
    }

    const action = event.action as AuditAction | DomainEventAction;
    switch (action) {
      case AuditAction.PAYMENT_CREATED:
      case AuditAction.PAYMENT_REVERSED: {
        if (Types.ObjectId.isValid(event.entityId)) {
          const doc = await this.paymentModel
            .findById(event.entityId, { memberId: 1 })
            .lean()
            .exec();
          if (doc?.memberId) ids.add(doc.memberId.toString());
        }
        break;
      }
      case AuditAction.PAYOUT_REQUEST_CREATED:
      case AuditAction.PAYOUT_REQUEST_APPROVED:
      case AuditAction.PAYOUT_REQUEST_REJECTED:
      case AuditAction.PAYOUT_REQUEST_CANCELLED: {
        if (Types.ObjectId.isValid(event.entityId)) {
          const doc = await this.payoutRequestModel
            .findById(event.entityId, { memberId: 1 })
            .lean()
            .exec();
          if (doc?.memberId) ids.add(doc.memberId.toString());
        }
        break;
      }
      case AuditAction.PAYOUT_DISBURSED:
      case AuditAction.MATURITY_DISBURSED: {
        if (Types.ObjectId.isValid(event.entityId)) {
          const doc = await this.payoutModel
            .findById(event.entityId, { memberId: 1 })
            .lean()
            .exec();
          if (doc?.memberId) ids.add(doc.memberId.toString());
        }
        break;
      }
      case AuditAction.MATURITY_SETTLEMENT_REVIEWED: {
        if (Types.ObjectId.isValid(event.entityId)) {
          const doc = await this.maturityModel
            .findById(event.entityId, { memberId: 1 })
            .lean()
            .exec();
          if (doc?.memberId) ids.add(doc.memberId.toString());
        }
        break;
      }
      case DomainEventAction.REGULAR_GROUP_ACTIVATED: {
        if (Types.ObjectId.isValid(event.entityId)) {
          const memberIds = await this.enrollmentModel.distinct('memberId', {
            groupId: new Types.ObjectId(event.entityId),
            status: EnrollmentStatus.ACTIVE,
          });
          for (const mid of memberIds) ids.add(mid.toString());
        }
        break;
      }
      case AuditAction.FUND_CHIT_TERM_ACTIVATED: {
        if (Types.ObjectId.isValid(event.entityId)) {
          const memberIds = await this.fcEnrollmentModel.distinct('memberId', {
            termId: new Types.ObjectId(event.entityId),
          });
          for (const mid of memberIds) ids.add(mid.toString());
        }
        break;
      }
      case AuditAction.FUND_CHIT_ENROLLMENT_CREATED:
      case AuditAction.FUND_CHIT_PAYMENT_RECORDED:
      case AuditAction.FUND_CHIT_PENALTY_PAID:
      case AuditAction.FUND_DISTRIBUTION_RECORDED:
      case AuditAction.FUND_INTEREST_PAYMENT_RECORDED:
      case AuditAction.FUND_PRINCIPAL_REPAYMENT_RECORDED:
      case AuditAction.FUND_CHIT_SETTLEMENT_PAYMENT_RECORDED: {
        if (event.enrollmentId && Types.ObjectId.isValid(event.enrollmentId)) {
          const enr = await this.fcEnrollmentModel
            .findById(event.enrollmentId, { memberId: 1 })
            .lean()
            .exec();
          if (enr?.memberId) ids.add(enr.memberId.toString());
        }
        break;
      }
      case AuditAction.ANNOUNCEMENT_PUBLISHED: {
        const targetGroupIds = (
          Array.isArray(event.afterState?.targetGroupIds) ? event.afterState.targetGroupIds : []
        )
          .map((g) => String(g))
          .filter((g) => Types.ObjectId.isValid(g))
          .map((g) => new Types.ObjectId(g));
        if (targetGroupIds.length > 0) {
          const [reg, fc] = await Promise.all([
            this.enrollmentModel.distinct('memberId', {
              groupId: { $in: targetGroupIds },
              status: { $ne: EnrollmentStatus.CANCELLED },
            }),
            this.fcEnrollmentModel.distinct('memberId', {
              groupId: { $in: targetGroupIds },
            }),
          ]);
          for (const mid of [...reg, ...fc]) ids.add(mid.toString());
        }
        break;
      }
      default:
        break;
    }

    return Array.from(ids);
  }
}
