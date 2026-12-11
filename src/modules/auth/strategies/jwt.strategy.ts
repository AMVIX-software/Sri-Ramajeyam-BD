import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { AuthenticatedUser } from '@/common/types/authenticated-user.types';
import { SessionService } from '@/modules/auth/services/session.service';
import { AccessTokenPayload } from '@/modules/auth/types/auth.types';
import { UserStatus } from '@/modules/users/enums/user-status.enum';
import { UsersService } from '@/modules/users/users.service';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(
    configService: ConfigService,
    private readonly usersService: UsersService,
    private readonly sessionService: SessionService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.get<string>('app.jwtAccessSecret', ''),
      algorithms: ['HS256'],
      issuer: configService.get<string>('app.jwtIssuer', 'sri-ramajeyam-api'),
      audience: configService.get<string>('app.jwtAudience', 'sri-ramajeyam-app'),
    });
  }

  /**
   * Validates that the token is an access token, the user is still ACTIVE in MongoDB,
   * and the session has not been revoked or expired. Uses current DB role for authorization.
   */
  async validate(payload: AccessTokenPayload): Promise<AuthenticatedUser> {
    if (payload.type !== 'access' || !payload.sub || !payload.sid) {
      throw new UnauthorizedException('Invalid access token.');
    }

    const [user, sessionActive] = await Promise.all([
      this.usersService.findUserByIdRaw(payload.sub),
      this.sessionService.isSessionActive(payload.sid, payload.sub),
    ]);

    if (!user || user.status !== UserStatus.ACTIVE) {
      throw new UnauthorizedException('Account is inactive or no longer exists.');
    }

    if (!sessionActive) {
      throw new UnauthorizedException('Session has been revoked or expired.');
    }

    return {
      userId: user._id.toString(),
      name: user.name,
      phoneNumber: user.phoneNumber,
      role: user.role,
      sessionId: payload.sid,
    };
  }
}
