import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { MongooseModule } from '@nestjs/mongoose';
import { PassportModule } from '@nestjs/passport';
import { AuthController } from '@/modules/auth/auth.controller';
import { AuthService } from '@/modules/auth/auth.service';
import { ConfigService } from '@nestjs/config';
import { DisabledOtpProvider } from '@/modules/auth/providers/disabled-otp.provider';
import { MockOtpProvider } from '@/modules/auth/providers/mock-otp.provider';
import { OTP_PROVIDER } from '@/modules/auth/providers/otp-provider.interface';
import { OtpRequest, OtpRequestSchema } from '@/modules/auth/schemas/otp.schema';
import { RateLimit, RateLimitSchema } from '@/modules/auth/schemas/rate-limit.schema';
import { Session, SessionSchema } from '@/modules/auth/schemas/session.schema';
import { AuthRateLimitService } from '@/modules/auth/services/auth-rate-limit.service';
import { OtpService } from '@/modules/auth/services/otp.service';
import { SessionService } from '@/modules/auth/services/session.service';
import { JwtStrategy } from '@/modules/auth/strategies/jwt.strategy';
import { UsersModule } from '@/modules/users/users.module';

@Module({
  imports: [
    UsersModule,
    PassportModule.register({ defaultStrategy: 'jwt' }),
    JwtModule.register({}),
    MongooseModule.forFeature([
      { name: Session.name, schema: SessionSchema },
      { name: OtpRequest.name, schema: OtpRequestSchema },
      { name: RateLimit.name, schema: RateLimitSchema },
    ]),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    SessionService,
    OtpService,
    AuthRateLimitService,
    JwtStrategy,
    {
      provide: OTP_PROVIDER,
      inject: [ConfigService],
      // Only "mock" (non-production, enforced by env validation) gets the mock provider;
      // every other value fails closed.
      useFactory: (configService: ConfigService) =>
        configService.get<string>('app.otpProvider', 'mock') === 'mock'
          ? new MockOtpProvider(configService)
          : new DisabledOtpProvider(),
    },
  ],
  exports: [AuthService, SessionService],
})
export class AuthModule {}
