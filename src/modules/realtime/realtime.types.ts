import { UserRole } from '@/modules/users/enums/user-role.enum';

export interface SocketAuthenticatedContext {
  userId: string;
  role: UserRole;
  sessionId: string;
  memberId: string | null;
  expMs: number | null;
}

export interface DashboardRealtimeEvent {
  eventId: string;
  type: string;
  groupId: string | null;
  affectedMemberIds: string[];
  snapshotVersion: number;
  occurredAt: string;
}

export const REALTIME_ADMIN_ROOM = 'admin:dashboard';
export const REALTIME_MEMBERS_BROADCAST_ROOM = 'members:announcements';

export function memberRoom(memberId: string): string {
  return `member:${memberId}`;
}

export function userRoom(userId: string): string {
  return `user:${userId}`;
}

export function groupRoom(groupId: string): string {
  return `group:${groupId}`;
}
