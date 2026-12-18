import { plainToInstance, Type } from 'class-transformer';
import {
  IsBooleanString,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  Min,
  MinLength,
  validateSync,
} from 'class-validator';

export enum NodeEnvironment {
  Development = 'development',
  Test = 'test',
  Production = 'production',
}

export enum OtpProviderMode {
  Disabled = 'disabled',
  Mock = 'mock',
}

export class EnvironmentVariables {
  @IsEnum(NodeEnvironment)
  NODE_ENV: NodeEnvironment = NodeEnvironment.Development;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  PORT = 5001;

  @IsString()
  @IsNotEmpty()
  API_PREFIX = 'api/v1';

  @IsString()
  @IsNotEmpty()
  MONGODB_URI!: string;

  @IsString()
  @IsNotEmpty()
  FRONTEND_URL = 'http://localhost:3000';

  @IsString()
  @MinLength(16)
  JWT_ACCESS_SECRET!: string;

  @IsString()
  @MinLength(16)
  JWT_REFRESH_SECRET!: string;

  @IsString()
  @IsNotEmpty()
  JWT_ACCESS_EXPIRES_IN = '15m';

  @IsString()
  @IsNotEmpty()
  JWT_REFRESH_EXPIRES_IN = '7d';

  @IsString()
  @IsNotEmpty()
  JWT_ISSUER = 'sri-ramajeyam-api';

  @IsString()
  @IsNotEmpty()
  JWT_AUDIENCE = 'sri-ramajeyam-app';

  @Type(() => Number)
  @IsInt()
  @Min(10)
  @Max(14)
  BCRYPT_SALT_ROUNDS = 12;

  @IsEnum(OtpProviderMode)
  OTP_PROVIDER: OtpProviderMode = OtpProviderMode.Mock;

  @IsString()
  @MinLength(16)
  OTP_HASH_SECRET!: string;

  @Type(() => Number)
  @IsInt()
  @Min(30)
  OTP_EXPIRY_SECONDS = 300;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  OTP_MAX_ATTEMPTS = 5;

  @Type(() => Number)
  @IsInt()
  @Min(10)
  OTP_RESEND_COOLDOWN_SECONDS = 60;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  OTP_MAX_REQUESTS_PER_HOUR = 5;

  @IsOptional()
  @IsBooleanString()
  OTP_DEV_LOG_ENABLED = 'false';

  @Type(() => Number)
  @IsInt()
  @Min(1)
  LOGIN_MAX_ATTEMPTS = 5;

  @Type(() => Number)
  @IsInt()
  @Min(60)
  LOGIN_RATE_LIMIT_WINDOW_SECONDS = 900;

  @IsOptional()
  @IsString()
  ADMIN_SEED_NAME?: string;

  @IsOptional()
  @IsString()
  ADMIN_SEED_PHONE?: string;

  @IsOptional()
  @IsString()
  ADMIN_SEED_PASSWORD?: string;

  @IsString()
  @IsNotEmpty()
  APP_TIMEZONE = 'Asia/Kolkata';

  @IsString()
  @IsNotEmpty()
  APP_CURRENCY = 'INR';

  @IsOptional()
  @IsBooleanString()
  SWAGGER_ENABLED = 'true';

  @IsOptional()
  @IsBooleanString()
  ALLOW_SYNTHETIC_INTER_GROUP_FUNDING?: string;

  @IsOptional()
  @IsBooleanString()
  ALLOW_SYNTHETIC_FUND_CHIT_OPERATIONS?: string;

  @IsOptional()
  @IsBooleanString()
  REAL_MONEY_OPERATIONS_ENABLED = 'false';

  /**
   * Express "trust proxy" setting. Leave unset/false when the API is reached directly.
   * Set to the number of trusted reverse-proxy hops (e.g. "1") only when deployed behind a
   * proxy/load balancer that overwrites X-Forwarded-For; otherwise clients could spoof their IP
   * and bypass per-IP login/OTP rate limits.
   */
  @IsOptional()
  @IsString()
  TRUST_PROXY = 'false';

  @IsOptional()
  @IsString()
  BUSINESS_DISPLAY_NAME?: string;

  @IsOptional()
  @IsString()
  BUSINESS_TAMIL_NAME?: string;

  @IsOptional()
  @IsString()
  BUSINESS_LOGO_PATH?: string;

  @IsOptional()
  @IsString()
  PDF_CHROME_EXECUTABLE_PATH?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(100)
  @Max(50000)
  REPORT_EXPORT_MAX_ROWS = 5000;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  BULK_ENROLLMENT_MAX_MEMBERS = 50;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  BULK_ENROLLMENT_MAX_CHITS_PER_MEMBER = 10;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000)
  BULK_ENROLLMENT_MAX_TOTAL_CHITS = 200;

  @IsOptional()
  @IsBooleanString()
  SOCKET_IO_ENABLED = 'true';
}

const PRODUCTION_MIN_SECRET_LENGTH = 32;

const PLACEHOLDER_SECRET_PATTERN =
  /change[-_ ]?me|replace[-_ ]?(me|with)|placeholder|example|your[-_ ]|dev[-_]?secret|test[-_]?secret|^secret$|^password$|^x+$/i;

export function parseAllowedOrigins(raw: string): string[] {
  return raw
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
}

function assertValidOrigins(origins: string[], requireHttps: boolean): void {
  if (origins.length === 0) {
    throw new Error('Security error: FRONTEND_URL must list at least one allowed origin.');
  }
  for (const origin of origins) {
    if (origin === '*' || origin.includes('*')) {
      throw new Error('Security error: wildcard origins are not allowed in FRONTEND_URL.');
    }
    let parsed: URL;
    try {
      parsed = new URL(origin);
    } catch {
      throw new Error(`Security error: FRONTEND_URL entry "${origin}" is not a valid origin.`);
    }
    if (parsed.origin !== origin) {
      throw new Error(
        `Security error: FRONTEND_URL entry "${origin}" must be a bare origin (scheme://host[:port]) without path or trailing slash.`,
      );
    }
    if (requireHttps && parsed.protocol !== 'https:') {
      throw new Error(
        `Security error: FRONTEND_URL entry "${origin}" must use https:// when NODE_ENV=production.`,
      );
    }
  }
}

export function validateTrustProxy(raw: string | undefined): boolean | number {
  const value = (raw ?? 'false').trim().toLowerCase();
  if (value === '' || value === 'false' || value === '0') return false;
  if (/^[1-9]$/.test(value)) return Number(value);
  // "true" (trust every hop) lets any client forge X-Forwarded-For; require an explicit hop count.
  throw new Error(
    'Security error: TRUST_PROXY must be "false" or the number of trusted proxy hops (1-9).',
  );
}

function assertProductionSecret(name: string, value: string): void {
  if (value.length < PRODUCTION_MIN_SECRET_LENGTH) {
    throw new Error(
      `Security error: ${name} must be at least ${PRODUCTION_MIN_SECRET_LENGTH} characters when NODE_ENV=production.`,
    );
  }
  if (PLACEHOLDER_SECRET_PATTERN.test(value)) {
    throw new Error(`Security error: ${name} looks like a placeholder value.`);
  }
}

export function validateEnv(config: Record<string, unknown>): EnvironmentVariables {
  const validated = plainToInstance(EnvironmentVariables, config, {
    enableImplicitConversion: true,
  });
  const errors = validateSync(validated, { skipMissingProperties: false });

  if (errors.length > 0) {
    const details = errors.map((err) => Object.values(err.constraints ?? {}).join(', ')).join('; ');
    throw new Error(`Environment validation failed: ${details}`);
  }

  if (validated.JWT_ACCESS_SECRET === validated.JWT_REFRESH_SECRET) {
    throw new Error(
      'Security error: JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be distinct secrets.',
    );
  }

  const isProduction = validated.NODE_ENV === NodeEnvironment.Production;

  if (
    validated.OTP_HASH_SECRET === validated.JWT_ACCESS_SECRET ||
    validated.OTP_HASH_SECRET === validated.JWT_REFRESH_SECRET
  ) {
    throw new Error('Security error: OTP_HASH_SECRET must be distinct from the JWT secrets.');
  }

  assertValidOrigins(parseAllowedOrigins(validated.FRONTEND_URL), isProduction);
  validateTrustProxy(validated.TRUST_PROXY);

  // Fail closed if mock OTP provider or OTP terminal logging is enabled in production
  if (isProduction) {
    assertProductionSecret('JWT_ACCESS_SECRET', validated.JWT_ACCESS_SECRET);
    assertProductionSecret('JWT_REFRESH_SECRET', validated.JWT_REFRESH_SECRET);
    assertProductionSecret('OTP_HASH_SECRET', validated.OTP_HASH_SECRET);

    if (/[?&](tls|ssl)=false\b/i.test(validated.MONGODB_URI)) {
      throw new Error('Security error: MONGODB_URI must not disable TLS when NODE_ENV=production.');
    }
    if (
      /[?&]tls(AllowInvalidCertificates|AllowInvalidHostnames|Insecure)=true\b/i.test(
        validated.MONGODB_URI,
      )
    ) {
      throw new Error(
        'Security error: MONGODB_URI must not accept invalid TLS certificates when NODE_ENV=production.',
      );
    }

    if (validated.OTP_PROVIDER === OtpProviderMode.Mock) {
      throw new Error(
        'Security error: OTP_PROVIDER=mock is strictly forbidden when NODE_ENV=production.',
      );
    }
    if (validated.OTP_DEV_LOG_ENABLED === 'true') {
      throw new Error(
        'Security error: OTP_DEV_LOG_ENABLED=true is strictly forbidden when NODE_ENV=production.',
      );
    }
    if (validated.ALLOW_SYNTHETIC_INTER_GROUP_FUNDING === 'true') {
      throw new Error(
        'Compliance error: ALLOW_SYNTHETIC_INTER_GROUP_FUNDING=true is strictly forbidden in production.',
      );
    }
    if (validated.ALLOW_SYNTHETIC_FUND_CHIT_OPERATIONS === 'true') {
      throw new Error(
        'Compliance error: ALLOW_SYNTHETIC_FUND_CHIT_OPERATIONS=true is strictly forbidden in production.',
      );
    }
    if (validated.REAL_MONEY_OPERATIONS_ENABLED === 'true') {
      throw new Error(
        'Compliance error: REAL_MONEY_OPERATIONS_ENABLED=true requires legal & accounting sign-off.',
      );
    }
  }

  return validated;
}
