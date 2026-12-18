import { registerAs } from '@nestjs/config';

export interface AppConfig {
  nodeEnv: string;
  port: number;
  apiPrefix: string;
  frontendUrl: string;
  timezone: string;
  currency: string;
  swaggerEnabled: boolean;
  jwtAccessSecret: string;
  jwtRefreshSecret: string;
  jwtAccessExpiresIn: string;
  jwtRefreshExpiresIn: string;
  jwtIssuer: string;
  jwtAudience: string;
  bcryptSaltRounds: number;
  otpProvider: string;
  otpHashSecret: string;
  otpExpirySeconds: number;
  otpMaxAttempts: number;
  otpResendCooldownSeconds: number;
  otpMaxRequestsPerHour: number;
  otpDevLogEnabled: boolean;
  loginMaxAttempts: number;
  loginRateLimitWindowSeconds: number;
  allowSyntheticInterGroupFunding: boolean;
  allowSyntheticFundChitOperations: boolean;
  realMoneyOperationsEnabled: boolean;
  businessDisplayName: string;
  businessTamilName: string;
  businessLogoPath: string | null;
  pdfChromeExecutablePath: string | null;
  reportExportMaxRows: number;
  trustProxy: string;
  bulkEnrollmentMaxMembers: number;
  bulkEnrollmentMaxChitsPerMember: number;
  bulkEnrollmentMaxTotalChits: number;
  socketIoEnabled: boolean;
}

export const appConfig = registerAs('app', (): AppConfig => {
  const nodeEnv = process.env.NODE_ENV ?? 'development';
  const rawInterGroup =
    process.env.ALLOW_SYNTHETIC_INTER_GROUP_FUNDING ??
    (nodeEnv === 'production' ? 'false' : 'true');
  const rawFundChitSynthetic =
    process.env.ALLOW_SYNTHETIC_FUND_CHIT_OPERATIONS ??
    (nodeEnv === 'production' ? 'false' : 'true');
  return {
    nodeEnv,
    port: Number(process.env.PORT ?? 5001),
    apiPrefix: process.env.API_PREFIX ?? 'api/v1',
    frontendUrl: process.env.FRONTEND_URL ?? 'http://localhost:3000',
    timezone: process.env.APP_TIMEZONE ?? 'Asia/Kolkata',
    currency: process.env.APP_CURRENCY ?? 'INR',
    swaggerEnabled: (process.env.SWAGGER_ENABLED ?? 'true') === 'true' && nodeEnv !== 'production',
    jwtAccessSecret: process.env.JWT_ACCESS_SECRET ?? '',
    jwtRefreshSecret: process.env.JWT_REFRESH_SECRET ?? '',
    jwtAccessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN ?? '15m',
    jwtRefreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN ?? '7d',
    jwtIssuer: process.env.JWT_ISSUER ?? 'sri-ramajeyam-api',
    jwtAudience: process.env.JWT_AUDIENCE ?? 'sri-ramajeyam-app',
    bcryptSaltRounds: Number(process.env.BCRYPT_SALT_ROUNDS ?? 12),
    otpProvider: process.env.OTP_PROVIDER ?? 'mock',
    otpHashSecret: process.env.OTP_HASH_SECRET ?? '',
    otpExpirySeconds: Number(process.env.OTP_EXPIRY_SECONDS ?? 300),
    otpMaxAttempts: Number(process.env.OTP_MAX_ATTEMPTS ?? 5),
    otpResendCooldownSeconds: Number(process.env.OTP_RESEND_COOLDOWN_SECONDS ?? 60),
    otpMaxRequestsPerHour: Number(process.env.OTP_MAX_REQUESTS_PER_HOUR ?? 5),
    otpDevLogEnabled: (process.env.OTP_DEV_LOG_ENABLED ?? 'false') === 'true',
    loginMaxAttempts: Number(process.env.LOGIN_MAX_ATTEMPTS ?? 5),
    loginRateLimitWindowSeconds: Number(process.env.LOGIN_RATE_LIMIT_WINDOW_SECONDS ?? 900),
    allowSyntheticInterGroupFunding: rawInterGroup === 'true' && nodeEnv !== 'production',
    allowSyntheticFundChitOperations: rawFundChitSynthetic === 'true' && nodeEnv !== 'production',
    realMoneyOperationsEnabled: (process.env.REAL_MONEY_OPERATIONS_ENABLED ?? 'false') === 'true',
    businessDisplayName:
      process.env.BUSINESS_DISPLAY_NAME ?? 'Sri Ramajeyam Chit & Savings Management System',
    businessTamilName: process.env.BUSINESS_TAMIL_NAME ?? 'ஶ்ரீ ராமஜெயம் சிறுசேமிப்பு சீட்டு',
    businessLogoPath: process.env.BUSINESS_LOGO_PATH?.trim() || null,
    pdfChromeExecutablePath: process.env.PDF_CHROME_EXECUTABLE_PATH?.trim() || null,
    reportExportMaxRows: Number(process.env.REPORT_EXPORT_MAX_ROWS ?? 5000),
    trustProxy: process.env.TRUST_PROXY ?? 'false',
    bulkEnrollmentMaxMembers: Number(process.env.BULK_ENROLLMENT_MAX_MEMBERS ?? 50),
    bulkEnrollmentMaxChitsPerMember: Number(process.env.BULK_ENROLLMENT_MAX_CHITS_PER_MEMBER ?? 10),
    bulkEnrollmentMaxTotalChits: Number(process.env.BULK_ENROLLMENT_MAX_TOTAL_CHITS ?? 200),
    socketIoEnabled: (process.env.SOCKET_IO_ENABLED ?? 'true') === 'true',
  };
});
