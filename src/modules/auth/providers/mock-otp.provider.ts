import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OtpProvider } from '@/modules/auth/providers/otp-provider.interface';

/**
 * Development and automated-testing OTP provider.
 * Never logs OTPs in production and fails closed at startup if configured in production.
 */
@Injectable()
export class MockOtpProvider implements OtpProvider {
  private readonly logger = new Logger(MockOtpProvider.name);

  constructor(private readonly configService: ConfigService) {}

  async sendOtp(phoneNumber: string, otp: string): Promise<void> {
    const nodeEnv = this.configService.get<string>('app.nodeEnv', 'development');
    const devLogEnabled = this.configService.get<boolean>('app.otpDevLogEnabled', false);

    if (nodeEnv === 'production') {
      throw new Error('MockOtpProvider cannot execute in production.');
    }

    // Only emit OTP to local terminal when explicitly opted in via OTP_DEV_LOG_ENABLED=true
    if (devLogEnabled && nodeEnv === 'development') {
      this.logger.warn(`[DEV MOCK OTP] ${phoneNumber} -> ${otp}`);
    }

    await Promise.resolve();
  }
}
