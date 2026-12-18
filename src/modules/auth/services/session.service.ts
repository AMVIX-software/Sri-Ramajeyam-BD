import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectModel } from '@nestjs/mongoose';
import * as crypto from 'crypto';
import { Model, Types } from 'mongoose';
import { DomainEventAction, publishDomainEvent } from '@/common/events/domain-events';
import { Session, SessionDocument } from '@/modules/auth/schemas/session.schema';
import { RefreshTokenPayload } from '@/modules/auth/types/auth.types';

export function parseDurationToSeconds(duration: string, fallbackSeconds: number): number {
  const match = /^(\d+)([smhd])$/.exec(duration.trim());
  if (!match) return fallbackSeconds;
  const value = Number(match[1]);
  const unit = match[2];
  switch (unit) {
    case 's':
      return value;
    case 'm':
      return value * 60;
    case 'h':
      return value * 3600;
    case 'd':
      return value * 86400;
    default:
      return fallbackSeconds;
  }
}

@Injectable()
export class SessionService {
  constructor(
    @InjectModel(Session.name) private readonly sessionModel: Model<SessionDocument>,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  private get refreshSecret(): string {
    return this.configService.get<string>('app.jwtRefreshSecret', '');
  }

  private get refreshExpiresIn(): string {
    return this.configService.get<string>('app.jwtRefreshExpiresIn', '7d');
  }

  getRefreshTtlMs(): number {
    return parseDurationToSeconds(this.refreshExpiresIn, 7 * 86400) * 1000;
  }

  private hashRefreshToken(token: string): string {
    return crypto.createHmac('sha256', this.refreshSecret).update(token).digest('hex');
  }

  private signRefreshJwt(userId: string, sessionId: string): string {
    const payload: RefreshTokenPayload = {
      sub: userId,
      sid: sessionId,
      jti: crypto.randomUUID(),
      type: 'refresh',
    };
    const expiresInSeconds = parseDurationToSeconds(this.refreshExpiresIn, 7 * 86400);
    return this.jwtService.sign(payload, {
      secret: this.refreshSecret,
      algorithm: 'HS256',
      expiresIn: expiresInSeconds,
      issuer: this.configService.get<string>('app.jwtIssuer', 'sri-ramajeyam-api'),
      audience: this.configService.get<string>('app.jwtAudience', 'sri-ramajeyam-app'),
    });
  }

  async createSession(userId: Types.ObjectId): Promise<{
    sessionId: string;
    refreshToken: string;
    expiresAt: Date;
  }> {
    const sessionId = new Types.ObjectId();
    const expiresAt = new Date(Date.now() + this.getRefreshTtlMs());
    const refreshToken = this.signRefreshJwt(userId.toString(), sessionId.toString());
    const refreshTokenHash = this.hashRefreshToken(refreshToken);

    await this.sessionModel.create({
      _id: sessionId,
      userId,
      refreshTokenHash,
      expiresAt,
      revokedAt: null,
      lastUsedAt: new Date(),
    });

    return {
      sessionId: sessionId.toString(),
      refreshToken,
      expiresAt,
    };
  }

  async verifyRefreshJwt(refreshToken: string): Promise<RefreshTokenPayload> {
    try {
      const payload = await this.jwtService.verifyAsync<RefreshTokenPayload>(refreshToken, {
        secret: this.refreshSecret,
        algorithms: ['HS256'],
        issuer: this.configService.get<string>('app.jwtIssuer', 'sri-ramajeyam-api'),
        audience: this.configService.get<string>('app.jwtAudience', 'sri-ramajeyam-app'),
      });
      if (payload.type !== 'refresh' || !payload.sub || !payload.sid || !payload.jti) {
        throw new UnauthorizedException('Invalid refresh token.');
      }
      return payload;
    } catch {
      throw new UnauthorizedException('Invalid or expired refresh token.');
    }
  }

  /**
   * Atomically rotates a refresh token.
   * If a valid, unrevoked session receives a mismatched/old token hash,
   * token reuse is detected and the entire session is immediately revoked.
   */
  async rotateRefreshToken(
    sessionId: string,
    userId: string,
    presentedRefreshToken: string,
  ): Promise<{ refreshToken: string; expiresAt: Date }> {
    if (!Types.ObjectId.isValid(sessionId) || !Types.ObjectId.isValid(userId)) {
      throw new UnauthorizedException('Invalid session.');
    }

    const now = new Date();
    const presentedHash = this.hashRefreshToken(presentedRefreshToken);
    const nextRefreshToken = this.signRefreshJwt(userId, sessionId);
    const nextHash = this.hashRefreshToken(nextRefreshToken);
    const nextExpiresAt = new Date(now.getTime() + this.getRefreshTtlMs());

    const rotated = await this.sessionModel
      .findOneAndUpdate(
        {
          _id: new Types.ObjectId(sessionId),
          userId: new Types.ObjectId(userId),
          refreshTokenHash: presentedHash,
          revokedAt: null,
          expiresAt: { $gt: now },
        },
        {
          $set: {
            refreshTokenHash: nextHash,
            expiresAt: nextExpiresAt,
            lastUsedAt: now,
          },
        },
        { new: true },
      )
      .exec();

    if (!rotated) {
      // Check whether the session exists & is unrevoked -> indicates token replay/reuse!
      const existing = await this.sessionModel
        .findOne({
          _id: new Types.ObjectId(sessionId),
          userId: new Types.ObjectId(userId),
          revokedAt: null,
          expiresAt: { $gt: now },
        })
        .exec();

      if (existing) {
        await this.revokeSession(sessionId);
      }

      throw new UnauthorizedException('Invalid or reused refresh token.');
    }

    return {
      refreshToken: nextRefreshToken,
      expiresAt: nextExpiresAt,
    };
  }

  async isSessionActive(sessionId: string, userId: string): Promise<boolean> {
    if (!Types.ObjectId.isValid(sessionId) || !Types.ObjectId.isValid(userId)) {
      return false;
    }
    const session = await this.sessionModel
      .findOne({
        _id: new Types.ObjectId(sessionId),
        userId: new Types.ObjectId(userId),
        revokedAt: null,
        expiresAt: { $gt: new Date() },
      })
      .exec();
    return Boolean(session);
  }

  async revokeSession(sessionId: string): Promise<void> {
    if (!Types.ObjectId.isValid(sessionId)) return;
    await this.sessionModel
      .updateOne(
        { _id: new Types.ObjectId(sessionId), revokedAt: null },
        { $set: { revokedAt: new Date() } },
      )
      .exec();
    publishDomainEvent(null, {
      action: DomainEventAction.AUTH_SESSION_REVOKED,
      entityType: 'SESSION',
      entityId: sessionId,
    });
  }

  async revokeAllUserSessions(userId: string): Promise<void> {
    if (!Types.ObjectId.isValid(userId)) return;
    await this.sessionModel
      .updateMany(
        { userId: new Types.ObjectId(userId), revokedAt: null },
        { $set: { revokedAt: new Date() } },
      )
      .exec();
    publishDomainEvent(null, {
      action: DomainEventAction.AUTH_USER_SESSIONS_REVOKED,
      entityType: 'USER',
      entityId: userId,
    });
  }
}
