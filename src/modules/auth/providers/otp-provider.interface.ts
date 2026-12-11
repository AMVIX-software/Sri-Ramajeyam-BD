export const OTP_PROVIDER = Symbol('OTP_PROVIDER');

export interface OtpProvider {
  sendOtp(phoneNumber: string, otp: string): Promise<void>;
}
