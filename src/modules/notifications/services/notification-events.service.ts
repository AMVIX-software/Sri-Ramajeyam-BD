import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  DomainEvent,
  DomainEventAction,
  subscribeDomainEvents,
} from '@/common/events/domain-events';
import { formatPaiseToInr } from '@/common/utils/currency.util';
import { AuditAction } from '@/modules/audit/enums/audit-action.enum';
import { Enrollment, EnrollmentDocument } from '@/modules/enrollments/schemas/enrollment.schema';
import { EnrollmentStatus } from '@/modules/enrollments/enums/enrollment-status.enum';
import {
  FundChitEnrollment,
  FundChitEnrollmentDocument,
} from '@/modules/fund-chit/enrollments/schemas/fund-chit-enrollment.schema';
import {
  FundInterestDue,
  FundInterestDueDocument,
} from '@/modules/fund-chit/fund-interest/schemas/fund-interest-due.schema';
import {
  FundChitPenalty,
  FundChitPenaltyDocument,
} from '@/modules/fund-chit/penalties/schemas/fund-chit-penalty.schema';
import {
  MaturitySettlement,
  MaturitySettlementDocument,
} from '@/modules/maturity-settlements/schemas/maturity-settlement.schema';
import { FundChitEnrollmentStatus } from '@/modules/fund-chit/common/enums/fund-chit.enum';
import { MemberStatus } from '@/modules/members/enums/member-status.enum';
import { Member, MemberDocument } from '@/modules/members/schemas/member.schema';
import { NotificationType } from '@/modules/notifications/enums/notification-type.enum';
import { NotificationsService } from '@/modules/notifications/notifications.service';
import { Payment, PaymentDocument } from '@/modules/payments/schemas/payment.schema';
import {
  PayoutRequest,
  PayoutRequestDocument,
} from '@/modules/payout-requests/schemas/payout-request.schema';
import { Payout, PayoutDocument } from '@/modules/payouts/schemas/payout.schema';

type Params = Record<string, string | number>;

function str(value: unknown): string {
  return typeof value === 'string' || typeof value === 'number' ? String(value) : '';
}

function money(value: unknown): Params {
  const paise = typeof value === 'number' && Number.isFinite(value) ? value : null;
  return paise === null ? { amount: '' } : { amount: formatPaiseToInr(paise), amountPaise: paise };
}

/**
 * Maps committed business events (published after transaction commit) to in-app notifications.
 * Runs detached from the request: any failure here is logged and never affects the financial
 * operation that produced the event. dedupeKey = action + entity id, so idempotent replays and
 * transaction retries cannot create duplicates.
 */
@Injectable()
export class NotificationEventsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(NotificationEventsService.name);
  private unsubscribe: (() => void) | null = null;

  constructor(
    private readonly notifications: NotificationsService,
    @InjectModel(Payment.name) private readonly paymentModel: Model<PaymentDocument>,
    @InjectModel(PayoutRequest.name)
    private readonly payoutRequestModel: Model<PayoutRequestDocument>,
    @InjectModel(Payout.name) private readonly payoutModel: Model<PayoutDocument>,
    @InjectModel(MaturitySettlement.name)
    private readonly maturityModel: Model<MaturitySettlementDocument>,
    @InjectModel(Enrollment.name) private readonly enrollmentModel: Model<EnrollmentDocument>,
    @InjectModel(FundChitEnrollment.name)
    private readonly fcEnrollmentModel: Model<FundChitEnrollmentDocument>,
    @InjectModel(FundInterestDue.name)
    private readonly fundInterestDueModel: Model<FundInterestDueDocument>,
    @InjectModel(FundChitPenalty.name)
    private readonly penaltyModel: Model<FundChitPenaltyDocument>,
    @InjectModel(Member.name) private readonly memberModel: Model<MemberDocument>,
  ) {}

  onModuleInit(): void {
    this.unsubscribe = subscribeDomainEvents((event) => this.handle(event));
  }

  onModuleDestroy(): void {
    this.unsubscribe?.();
  }

  async handle(event: DomainEvent): Promise<void> {
    try {
      await this.dispatch(event);
    } catch (error) {
      this.logger.warn(
        `Notification mapping failed for ${event.action}: ${error instanceof Error ? error.message : 'unknown'}`,
      );
    }
  }

  private async dispatch(e: DomainEvent): Promise<void> {
    const after = e.afterState ?? {};
    const key = `${e.action}:${e.entityId}`;
    const actor = e.actorUserId ?? null;
    const base = { dedupeKey: key, groupId: e.groupId ?? null, referenceId: e.entityId };

    const action = e.action as AuditAction | DomainEventAction;
    switch (action) {
      // ---------------- Regular Chit ----------------
      case DomainEventAction.REGULAR_ENROLLMENT_CREATED:
        if (e.memberId) {
          await this.notifications.notifyMember(e.memberId, {
            ...base,
            type: NotificationType.ENROLLMENT_CREATED,
            params: { code: str(after.enrollmentCode), group: str(after.groupName) },
            referenceType: 'ENROLLMENT',
            actionUrl: '/member/groups',
          });
        }
        return;

      case AuditAction.BULK_ENROLLMENT_CREATED:
      case DomainEventAction.REGULAR_ENROLLMENTS_BULK_CREATED: {
        const breakdown = Array.isArray(after.memberBreakdown)
          ? (after.memberBreakdown as Array<{ memberId?: string; chitCount?: number }>)
          : [];
        const groupName = str(after.groupName);
        for (const item of breakdown) {
          if (!item.memberId) continue;
          const countLabel =
            item.chitCount && item.chitCount > 1 ? `${item.chitCount} chits` : '1 chit';
          await this.notifications.notifyMember(item.memberId, {
            ...base,
            dedupeKey: `${e.action}:${e.entityId}:${item.memberId}:${str(after.enrollmentsCreated)}`,
            type: NotificationType.ENROLLMENT_CREATED,
            params: { code: countLabel, group: groupName },
            referenceType: 'GROUP',
            actionUrl: '/member/groups',
          });
        }
        return;
      }

      case DomainEventAction.REGULAR_GROUP_ACTIVATED: {
        const rows = await this.enrollmentModel
          .find(
            { groupId: new Types.ObjectId(e.entityId), status: EnrollmentStatus.ACTIVE },
            { memberId: 1 },
          )
          .lean()
          .exec();
        const userIds = await this.notifications.resolveMemberUserIds(rows.map((r) => r.memberId));
        await this.notifications.notifyUsers(userIds, {
          ...base,
          type: NotificationType.GROUP_ACTIVATED,
          params: { group: str(after.groupName), code: str(after.groupCode) },
          referenceType: 'GROUP',
          actionUrl: '/member/groups',
        });
        return;
      }

      case AuditAction.PAYMENT_CREATED:
      case AuditAction.PAYMENT_REVERSED: {
        const p = await this.paymentModel
          .findById(e.entityId, { memberId: 1, paymentCode: 1, receivedAmountPaise: 1 })
          .lean()
          .exec();
        if (!p) return;
        await this.notifications.notifyMember(p.memberId, {
          ...base,
          type:
            action === AuditAction.PAYMENT_CREATED
              ? NotificationType.PAYMENT_RECORDED
              : NotificationType.PAYMENT_REVERSED,
          params: { code: p.paymentCode, ...money(p.receivedAmountPaise) },
          referenceType: 'PAYMENT',
          actionUrl: '/member/payments',
        });
        return;
      }

      case AuditAction.PAYOUT_REQUEST_CREATED:
      case AuditAction.PAYOUT_REQUEST_APPROVED:
      case AuditAction.PAYOUT_REQUEST_REJECTED: {
        const r = await this.payoutRequestModel
          .findById(e.entityId, { memberId: 1, requestCode: 1 })
          .lean()
          .exec();
        if (!r) return;
        const params = { code: r.requestCode };
        if (action === AuditAction.PAYOUT_REQUEST_CREATED) {
          await this.notifications.notifyAdmins(
            {
              ...base,
              type: NotificationType.PAYOUT_REQUEST_SUBMITTED,
              params,
              referenceType: 'PAYOUT_REQUEST',
              actionUrl: '/admin/payouts',
            },
            actor,
          );
          await this.notifications.notifyMember(
            r.memberId,
            {
              ...base,
              type: NotificationType.PAYOUT_REQUEST_SUBMITTED,
              params,
              referenceType: 'PAYOUT_REQUEST',
              actionUrl: '/member/payouts',
            },
            actor,
          );
          return;
        }
        await this.notifications.notifyMember(r.memberId, {
          ...base,
          type:
            action === AuditAction.PAYOUT_REQUEST_APPROVED
              ? NotificationType.PAYOUT_REQUEST_APPROVED
              : NotificationType.PAYOUT_REQUEST_REJECTED,
          params,
          referenceType: 'PAYOUT_REQUEST',
          actionUrl: '/member/payouts',
        });
        return;
      }

      case AuditAction.PAYOUT_DISBURSED:
      case AuditAction.MATURITY_DISBURSED: {
        const p = await this.payoutModel
          .findById(e.entityId, { memberId: 1, payoutCode: 1, payoutAmountPaise: 1 })
          .lean()
          .exec();
        if (!p) return;
        await this.notifications.notifyMember(p.memberId, {
          ...base,
          type:
            action === AuditAction.MATURITY_DISBURSED
              ? NotificationType.MATURITY_PAYMENT_RECORDED
              : NotificationType.PAYOUT_DISBURSED,
          params: { code: p.payoutCode, ...money(p.payoutAmountPaise) },
          referenceType: 'PAYOUT',
          actionUrl: '/member/payouts',
        });
        return;
      }

      case AuditAction.MATURITY_SETTLEMENT_REVIEWED: {
        if (str(after.reviewStatus) !== 'APPROVED') return;
        const m = await this.maturityModel
          .findById(e.entityId, { memberId: 1, settlementCode: 1 })
          .lean()
          .exec();
        if (!m) return;
        await this.notifications.notifyMember(m.memberId, {
          ...base,
          type: NotificationType.MATURITY_SETTLEMENT_APPROVED,
          params: { code: m.settlementCode },
          referenceType: 'MATURITY_SETTLEMENT',
          actionUrl: '/member/payouts',
        });
        return;
      }

      // ---------------- Fund Chit ----------------
      case AuditAction.FUND_CHIT_ENROLLMENT_CREATED:
        await this.notifyFundChitMember(e, NotificationType.ENROLLMENT_CREATED, {
          code: str(after.enrollmentCode),
          group: '',
        });
        return;

      case AuditAction.FUND_CHIT_TERM_ACTIVATED: {
        const rows = await this.fcEnrollmentModel
          .find({ termId: new Types.ObjectId(e.entityId) }, { memberId: 1 })
          .lean()
          .exec();
        const userIds = await this.notifications.resolveMemberUserIds(rows.map((r) => r.memberId));
        await this.notifications.notifyUsers(userIds, {
          ...base,
          type: NotificationType.GROUP_ACTIVATED,
          params: { group: '', code: '' },
          referenceType: 'FUND_CHIT_TERM',
          actionUrl: '/member/savings',
        });
        return;
      }

      case AuditAction.FUND_CHIT_PAYMENT_RECORDED:
      case AuditAction.FUND_INTEREST_PAYMENT_RECORDED:
      case AuditAction.FUND_PRINCIPAL_REPAYMENT_RECORDED:
      case AuditAction.FUND_CHIT_PENALTY_PAID:
        await this.notifyFundChitMember(e, NotificationType.PAYMENT_RECORDED, {
          code: str(after.paymentCode) || str(after.repaymentCode),
          ...money(
            after.receivedAmountPaise ?? after.paidAmountPaise ?? after.repaymentAmountPaise,
          ),
        });
        return;

      case AuditAction.FUND_REQUEST_CREATED: {
        const params = { code: str(after.requestCode), ...money(after.requestedAmountPaise) };
        await this.notifications.notifyAdmins(
          {
            ...base,
            type: NotificationType.FUND_REQUEST_SUBMITTED,
            params,
            referenceType: 'FUND_REQUEST',
            actionUrl: '/admin/savings',
          },
          actor,
        );
        await this.notifyFundChitMember(e, NotificationType.FUND_REQUEST_SUBMITTED, params);
        return;
      }

      case AuditAction.FUND_REQUEST_PROPOSED:
        await this.notifyFundChitMember(e, NotificationType.FUND_ACCEPTANCE_REQUIRED, {
          code: e.entityId.slice(-6),
          ...money(after.proposedAmountPaise),
        });
        return;

      case AuditAction.FUND_REQUEST_APPROVED:
      case AuditAction.FUND_REQUEST_REJECTED:
        await this.notifyFundChitMember(
          e,
          action === AuditAction.FUND_REQUEST_APPROVED
            ? NotificationType.FUND_REQUEST_APPROVED
            : NotificationType.FUND_REQUEST_REJECTED,
          { code: str(after.requestCode) || e.entityId.slice(-6) },
        );
        return;

      case AuditAction.FUND_AGREEMENT_CREATED:
        await this.notifyFundChitMember(e, NotificationType.FUND_AGREEMENT_APPROVED, {
          code: str(after.agreementCode),
          ...money(after.approvedPrincipalPaise),
        });
        return;

      case AuditAction.FUND_DISTRIBUTION_RECORDED:
        await this.notifyFundChitMember(e, NotificationType.FUND_DISTRIBUTION_RECORDED, {
          code: str(after.distributionCode),
          ...money(after.distributedAmountPaise),
        });
        return;

      case AuditAction.FUND_INTEREST_GENERATED: {
        const due = await this.fundInterestDueModel
          .findById(e.entityId, {
            interestDueCode: 1,
            outstandingInterestPaise: 1,
            effectivePaymentDeadline: 1,
          })
          .lean()
          .exec();
        if (!due || due.outstandingInterestPaise <= 0) return;
        await this.notifyFundChitMember(e, NotificationType.FUND_INTEREST_DUE, {
          code: due.interestDueCode,
          date: due.effectivePaymentDeadline,
          ...money(due.outstandingInterestPaise),
        });
        return;
      }

      case AuditAction.FUND_CHIT_PENALTY_ASSESSED:
      case AuditAction.FUND_CHIT_PENALTY_WAIVED: {
        const p = await this.penaltyModel
          .findById(e.entityId, { penaltyCode: 1, assessedPenaltyAmountPaise: 1 })
          .lean()
          .exec();
        if (!p) return;
        const amount =
          action === AuditAction.FUND_CHIT_PENALTY_WAIVED
            ? after.adjustmentAmountPaise
            : p.assessedPenaltyAmountPaise;
        await this.notifyFundChitMember(
          e,
          action === AuditAction.FUND_CHIT_PENALTY_WAIVED
            ? NotificationType.PENALTY_WAIVED
            : NotificationType.PENALTY_ASSESSED,
          { code: p.penaltyCode, ...money(amount) },
          // Waivers can be recorded more than once on the same penalty (partial adjustments).
          action === AuditAction.FUND_CHIT_PENALTY_WAIVED
            ? `${key}:${str(after.waivedPenaltyAmountPaise)}`
            : undefined,
        );
        return;
      }

      case AuditAction.FUND_CHIT_SETTLEMENT_APPROVED:
        await this.notifyFundChitMember(e, NotificationType.MATURITY_SETTLEMENT_APPROVED, {
          code: e.entityId.slice(-6),
        });
        return;

      case AuditAction.FUND_CHIT_SETTLEMENT_PAYMENT_RECORDED:
        await this.notifyFundChitMember(e, NotificationType.MATURITY_PAYMENT_RECORDED, {
          code: str(after.paymentCode),
          ...money(after.paidAmountPaise),
        });
        return;

      case AuditAction.ANNOUNCEMENT_PUBLISHED: {
        const userIds = await this.announcementRecipients(after);
        await this.notifications.notifyUsers(userIds, {
          ...base,
          type: NotificationType.ANNOUNCEMENT_PUBLISHED,
          params: { title: str(after.title), code: str(after.announcementCode) },
          referenceType: 'ANNOUNCEMENT',
          actionUrl: `/member/announcements?id=${e.entityId}`,
        });
        return;
      }

      default:
        return;
    }
  }

  /** Members with a login who are addressed by the announcement (all, or enrolled in a target group). */
  private async announcementRecipients(after: Record<string, unknown>): Promise<Types.ObjectId[]> {
    if (str(after.audienceType) === 'ALL_MEMBERS') {
      const members = await this.memberModel
        .find({ status: MemberStatus.ACTIVE, userId: { $ne: null } }, { userId: 1 })
        .lean()
        .exec();
      return members.map((m) => m.userId).filter((id): id is Types.ObjectId => !!id);
    }
    const groupIds = (Array.isArray(after.targetGroupIds) ? after.targetGroupIds : [])
      .map((g) => String(g))
      .filter((g) => Types.ObjectId.isValid(g))
      .map((g) => new Types.ObjectId(g));
    if (groupIds.length === 0) return [];
    const [regular, fundChit] = await Promise.all([
      this.enrollmentModel.distinct('memberId', {
        groupId: { $in: groupIds },
        status: { $ne: EnrollmentStatus.CANCELLED },
      }),
      this.fcEnrollmentModel.distinct('memberId', {
        groupId: { $in: groupIds },
        status: { $ne: FundChitEnrollmentStatus.CANCELLED },
      }),
    ]);
    return this.notifications.resolveMemberUserIds([...regular, ...fundChit]);
  }

  private async notifyFundChitMember(
    e: DomainEvent,
    type: NotificationType,
    params: Params,
    dedupeKey?: string,
  ): Promise<void> {
    let memberId: Types.ObjectId | null = null;
    if (e.enrollmentId && Types.ObjectId.isValid(e.enrollmentId)) {
      const enr = await this.fcEnrollmentModel
        .findById(e.enrollmentId, { memberId: 1 })
        .lean()
        .exec();
      memberId = enr?.memberId ?? null;
    }
    if (!memberId) return;
    await this.notifications.notifyMember(
      memberId,
      {
        type,
        dedupeKey: dedupeKey ?? `${e.action}:${e.entityId}`,
        groupId: e.groupId ?? null,
        params,
        referenceType: e.entityType ?? null,
        referenceId: e.entityId,
        actionUrl: '/member/savings',
      },
      // Members never get a notification for an action they performed themselves.
      e.actorRole === 'MEMBER' ? (e.actorUserId ?? null) : null,
    );
  }
}
