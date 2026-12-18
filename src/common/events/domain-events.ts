import { Logger } from '@nestjs/common';
import { ClientSession } from 'mongoose';
import { afterCommit } from '@/common/utils/transaction.util';

/** Events for workflows that do not write an audit record of their own. */
export enum DomainEventAction {
  REGULAR_ENROLLMENT_CREATED = 'REGULAR_ENROLLMENT_CREATED',
  REGULAR_ENROLLMENTS_BULK_CREATED = 'REGULAR_ENROLLMENTS_BULK_CREATED',
  REGULAR_GROUP_ACTIVATED = 'REGULAR_GROUP_ACTIVATED',
  MEMBER_CREATED = 'MEMBER_CREATED',
  MEMBER_UPDATED = 'MEMBER_UPDATED',
  AUTH_SESSION_REVOKED = 'AUTH_SESSION_REVOKED',
  AUTH_USER_SESSIONS_REVOKED = 'AUTH_USER_SESSIONS_REVOKED',
}

/**
 * Committed business event. Published from audit records (and a few un-audited workflows)
 * and consumed by non-financial side effects such as in-app notifications.
 */
export interface DomainEvent {
  action: string;
  entityType?: string | null;
  entityId: string;
  actorUserId?: string | null;
  actorRole?: string | null;
  groupId?: string | null;
  termId?: string | null;
  enrollmentId?: string | null;
  memberId?: string | null;
  affectedMemberIds?: string[];
  afterState?: Record<string, unknown> | null;
}

type DomainEventListener = (event: DomainEvent) => void | Promise<void>;

const listeners = new Set<DomainEventListener>();
const logger = new Logger('DomainEvents');

export function subscribeDomainEvents(listener: DomainEventListener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Publishes the event only after the session's transaction commits (never before). */
export function publishDomainEvent(
  session: ClientSession | null | undefined,
  event: DomainEvent,
): void {
  if (listeners.size === 0) {
    return;
  }
  afterCommit(session, async () => {
    for (const listener of listeners) {
      try {
        await listener(event);
      } catch (error) {
        logger.warn(
          `Domain event listener failed for ${event.action}: ${error instanceof Error ? error.message : 'unknown error'}`,
        );
      }
    }
  });
}
