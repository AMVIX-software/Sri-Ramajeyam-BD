import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { OtpProvider } from '@/modules/auth/providers/otp-provider.interface';

/**
 * Used when OTP_PROVIDER=disabled (the only OTP mode permitted in production until an approved
 * delivery channel, e.g. WhatsApp Business, is integrated). It never delivers or logs an OTP.
 * AuthService rejects OTP requests up-front in this mode; this provider is a fail-closed backstop.
 */
@Injectable()
export class DisabledOtpProvider implements OtpProvider {
  async sendOtp(): Promise<void> {
    await Promise.resolve();
    throw new ServiceUnavailableException('Member OTP login is not available.');
  }
}
