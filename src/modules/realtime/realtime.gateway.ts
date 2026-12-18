import { Logger, OnModuleDestroy, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectModel } from '@nestjs/mongoose';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Model, Types } from 'mongoose';
import { Server, Socket } from 'socket.io';
import { SessionService } from '@/modules/auth/services/session.service';
import { AccessTokenPayload } from '@/modules/auth/types/auth.types';
import { OCCUPIED_ENROLLMENT_STATUSES } from '@/modules/enrollments/enums/enrollment-status.enum';
import { Enrollment, EnrollmentDocument } from '@/modules/enrollments/schemas/enrollment.schema';
import { MemberStatus } from '@/modules/members/enums/member-status.enum';
import { Member, MemberDocument } from '@/modules/members/schemas/member.schema';
import {
  DashboardRealtimeEvent,
  groupRoom,
  memberRoom,
  REALTIME_ADMIN_ROOM,
  REALTIME_MEMBERS_BROADCAST_ROOM,
  SocketAuthenticatedContext,
  userRoom,
} from '@/modules/realtime/realtime.types';
import { DashboardSnapshotService } from '@/modules/reports/services/dashboard-snapshot.service';
import { UserRole } from '@/modules/users/enums/user-role.enum';
import { UserStatus } from '@/modules/users/enums/user-status.enum';
import { UsersService } from '@/modules/users/users.service';

const FORBIDDEN_QUERY_TOKEN_KEYS = ['token', 'accessToken', 'refreshToken', 'jwt', 'authorization'];

interface VerifiedSocket extends Socket {
  data: {
    auth?: SocketAuthenticatedContext;
    expiryTimer?: ReturnType<typeof setTimeout>;
  };
}

@WebSocketGateway({ namespace: '/realtime' })
export class RealtimeGateway implements OnGatewayConnection, OnGatewayDisconnect, OnModuleDestroy {
  @WebSocketServer()
  server?: Server;

  private readonly logger = new Logger(RealtimeGateway.name);

  constructor(
    private readonly configService: ConfigService,
    private readonly jwtService: JwtService,
    private readonly usersService: UsersService,
    private readonly sessionService: SessionService,
    @InjectModel(Member.name) private readonly memberModel: Model<MemberDocument>,
    @InjectModel(Enrollment.name) private readonly enrollmentModel: Model<EnrollmentDocument>,
    @Optional() private readonly snapshotService?: DashboardSnapshotService,
  ) {}

  onModuleDestroy(): void {
    for (const typed of this.getConnectedSockets()) {
      if (typed.data?.expiryTimer) {
        clearTimeout(typed.data.expiryTimer);
      }
    }
  }

  async handleConnection(client: VerifiedSocket): Promise<void> {
    const enabled = this.configService.get<boolean>('app.socketIoEnabled', true);
    if (!enabled) {
      client.disconnect(true);
      return;
    }

    // Security requirement: never allow JWT or refresh tokens in query strings.
    const query = client.handshake.query ?? {};
    for (const forbiddenKey of FORBIDDEN_QUERY_TOKEN_KEYS) {
      if (query[forbiddenKey] !== undefined) {
        this.logger.warn(`Rejected socket connection ${client.id} with token in query string.`);
        client.emit('realtime:error', { code: 'QUERY_TOKEN_FORBIDDEN' });
        client.disconnect(true);
        return;
      }
    }

    const token = this.extractHandshakeToken(client);
    if (!token) {
      client.emit('realtime:error', { code: 'UNAUTHORIZED' });
      client.disconnect(true);
      return;
    }

    try {
      const authContext = await this.verifyAccessTokenAndSession(token);
      client.data.auth = authContext;

      const rooms: string[] = [userRoom(authContext.userId)];
      if (authContext.role === UserRole.ADMIN) {
        rooms.push(REALTIME_ADMIN_ROOM);
      } else if (authContext.role === UserRole.MEMBER && authContext.memberId) {
        rooms.push(memberRoom(authContext.memberId));
        rooms.push(REALTIME_MEMBERS_BROADCAST_ROOM);
      }

      await client.join(rooms);
      this.scheduleTokenExpiryCheck(client, authContext.expMs);

      const snapshotVersion = this.snapshotService ? await this.snapshotService.getVersion() : 1;

      client.emit('realtime:ready', {
        role: authContext.role,
        memberId: authContext.memberId,
        rooms,
        snapshotVersion,
        serverTime: new Date().toISOString(),
      });
    } catch (error) {
      this.logger.debug(
        `Rejected unauthenticated socket ${client.id}: ${error instanceof Error ? error.message : 'unknown'}`,
      );
      client.emit('realtime:error', { code: 'UNAUTHORIZED' });
      client.disconnect(true);
    }
  }

  handleDisconnect(client: VerifiedSocket): void {
    if (client.data?.expiryTimer) {
      clearTimeout(client.data.expiryTimer);
      client.data.expiryTimer = undefined;
    }
  }

  @SubscribeMessage('auth:refresh')
  async handleAuthRefresh(
    @ConnectedSocket() client: VerifiedSocket,
    @MessageBody() body: { token?: unknown } | undefined,
  ): Promise<{ ok: boolean; error?: string }> {
    const existing = client.data?.auth;
    if (!existing) {
      client.disconnect(true);
      return { ok: false, error: 'Unauthenticated' };
    }
    const token = typeof body?.token === 'string' ? body.token.trim() : '';
    if (!token) {
      client.disconnect(true);
      return { ok: false, error: 'Missing token' };
    }

    try {
      const refreshed = await this.verifyAccessTokenAndSession(token);
      if (refreshed.userId !== existing.userId || refreshed.sessionId !== existing.sessionId) {
        client.disconnect(true);
        return { ok: false, error: 'Session mismatch' };
      }
      client.data.auth = refreshed;
      this.scheduleTokenExpiryCheck(client, refreshed.expMs);
      return { ok: true };
    } catch {
      client.emit('realtime:error', { code: 'SESSION_EXPIRED' });
      client.disconnect(true);
      return { ok: false, error: 'Invalid or expired token' };
    }
  }

  @SubscribeMessage('group:subscribe')
  async handleSubscribeGroup(
    @ConnectedSocket() client: VerifiedSocket,
    @MessageBody() body: { groupId?: unknown } | undefined,
  ): Promise<{ ok: boolean; error?: string }> {
    const auth = client.data?.auth;
    if (!auth) {
      return { ok: false, error: 'Unauthenticated' };
    }
    const groupId = typeof body?.groupId === 'string' ? body.groupId.trim() : '';
    if (!Types.ObjectId.isValid(groupId)) {
      return { ok: false, error: 'Invalid groupId' };
    }

    if (auth.role !== UserRole.ADMIN) {
      if (!auth.memberId) {
        return { ok: false, error: 'Forbidden' };
      }
      const enrolled = await this.enrollmentModel
        .exists({
          memberId: new Types.ObjectId(auth.memberId),
          groupId: new Types.ObjectId(groupId),
          status: { $in: OCCUPIED_ENROLLMENT_STATUSES },
        })
        .exec();
      if (!enrolled) {
        return { ok: false, error: 'Forbidden' };
      }
    }

    await client.join(groupRoom(groupId));
    return { ok: true };
  }

  @SubscribeMessage('group:unsubscribe')
  async handleUnsubscribeGroup(
    @ConnectedSocket() client: VerifiedSocket,
    @MessageBody() body: { groupId?: unknown } | undefined,
  ): Promise<{ ok: boolean }> {
    const groupId = typeof body?.groupId === 'string' ? body.groupId.trim() : '';
    if (Types.ObjectId.isValid(groupId)) {
      await client.leave(groupRoom(groupId));
    }
    return { ok: true };
  }

  emitDashboardEvent(
    event: DashboardRealtimeEvent,
    options?: { broadcastAnnouncements?: boolean },
  ): void {
    if (!this.server) return;

    this.server.to(REALTIME_ADMIN_ROOM).emit('dashboard:event', event);

    for (const memberId of event.affectedMemberIds) {
      this.server.to(memberRoom(memberId)).emit('dashboard:event', event);
    }

    if (options?.broadcastAnnouncements) {
      this.server.to(REALTIME_MEMBERS_BROADCAST_ROOM).emit('dashboard:event', event);
    }
  }

  disconnectSession(sessionId: string): void {
    for (const typed of this.getConnectedSockets()) {
      if (typed.data?.auth?.sessionId === sessionId) {
        typed.emit('realtime:error', { code: 'SESSION_REVOKED' });
        typed.disconnect(true);
      }
    }
  }

  private getConnectedSockets(): Iterable<VerifiedSocket> {
    if (!this.server) return [];
    const socketsOrNsp = this.server.sockets as unknown;
    if (socketsOrNsp instanceof Map) {
      return (socketsOrNsp as Map<string, VerifiedSocket>).values();
    }
    const maybeMainNsp = socketsOrNsp as { sockets?: Map<string, VerifiedSocket> } | undefined;
    if (maybeMainNsp?.sockets instanceof Map) {
      return maybeMainNsp.sockets.values();
    }
    return [];
  }

  disconnectUser(userId: string): void {
    if (!this.server) return;
    this.server.to(userRoom(userId)).emit('realtime:error', { code: 'SESSION_REVOKED' });
    this.server.in(userRoom(userId)).disconnectSockets(true);
  }

  private extractHandshakeToken(client: Socket): string | null {
    const authPayload = client.handshake.auth as Record<string, unknown> | undefined;
    const authToken = authPayload?.token;
    if (typeof authToken === 'string' && authToken.trim().length > 0) {
      return authToken.trim().replace(/^Bearer\s+/i, '');
    }
    const authHeader = client.handshake.headers?.authorization;
    if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
      return authHeader.slice(7).trim();
    }
    return null;
  }

  private async verifyAccessTokenAndSession(token: string): Promise<SocketAuthenticatedContext> {
    const payload = await this.jwtService.verifyAsync<AccessTokenPayload & { exp?: number }>(
      token,
      {
        secret: this.configService.get<string>('app.jwtAccessSecret', ''),
        algorithms: ['HS256'],
        issuer: this.configService.get<string>('app.jwtIssuer', 'sri-ramajeyam-api'),
        audience: this.configService.get<string>('app.jwtAudience', 'sri-ramajeyam-app'),
      },
    );

    if (payload.type !== 'access' || !payload.sub || !payload.sid) {
      throw new Error('Invalid access token payload.');
    }

    const [user, sessionActive] = await Promise.all([
      this.usersService.findUserByIdRaw(payload.sub),
      this.sessionService.isSessionActive(payload.sid, payload.sub),
    ]);

    if (!user || user.status !== UserStatus.ACTIVE) {
      throw new Error('Inactive or missing user.');
    }
    if (!sessionActive) {
      throw new Error('Revoked or expired session.');
    }

    let memberId: string | null = null;
    if (user.role === UserRole.MEMBER) {
      const member = await this.memberModel
        .findOne({ userId: user._id, status: MemberStatus.ACTIVE }, { _id: 1 })
        .lean()
        .exec();
      if (!member) {
        throw new Error('No active member profile linked.');
      }
      memberId = member._id.toString();
    }

    return {
      userId: user._id.toString(),
      role: user.role,
      sessionId: payload.sid,
      memberId,
      expMs: typeof payload.exp === 'number' ? payload.exp * 1000 : null,
    };
  }

  private scheduleTokenExpiryCheck(client: VerifiedSocket, expMs: number | null): void {
    if (client.data?.expiryTimer) {
      clearTimeout(client.data.expiryTimer);
      client.data.expiryTimer = undefined;
    }
    if (!expMs) return;

    // Give a small 2s grace window so the client can push auth:refresh before disconnecting.
    const delayMs = Math.max(1000, expMs - Date.now() + 2000);
    // Avoid Node.js 32-bit setTimeout overflow (>24.8 days)
    const boundedDelayMs = Math.min(delayMs, 2_147_483_647);

    client.data.expiryTimer = setTimeout(() => {
      void (async () => {
        const auth = client.data?.auth;
        if (!auth) {
          client.disconnect(true);
          return;
        }
        if (auth.expMs && Date.now() >= auth.expMs + 1500) {
          client.emit('realtime:error', { code: 'TOKEN_EXPIRED' });
          client.disconnect(true);
          return;
        }
        const stillActive = await this.sessionService.isSessionActive(auth.sessionId, auth.userId);
        if (!stillActive) {
          client.emit('realtime:error', { code: 'SESSION_REVOKED' });
          client.disconnect(true);
        }
      })();
    }, boundedDelayMs);
  }
}
