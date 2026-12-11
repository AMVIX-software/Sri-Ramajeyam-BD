import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { SUPPORTED_LANGUAGES, SupportedLanguage } from '../schemas/user-preference.schema';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;
const emptyToNull = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' && value.trim() === '' ? null : trim({ value });

/** Display / branding fields only. No financial configuration can be changed here. */
export class UpdateOrganizationSettingsDto {
  @ApiPropertyOptional({ maxLength: 150 })
  @IsOptional()
  @Transform(emptyToNull)
  @ValidateIf((_o, v) => v !== null)
  @IsString()
  @MinLength(2)
  @MaxLength(150)
  organizationNameEn?: string | null;

  @ApiPropertyOptional({ maxLength: 150 })
  @IsOptional()
  @Transform(emptyToNull)
  @ValidateIf((_o, v) => v !== null)
  @IsString()
  @MinLength(2)
  @MaxLength(150)
  organizationNameTa?: string | null;

  @ApiPropertyOptional({ example: '+919876543210' })
  @IsOptional()
  @Transform(emptyToNull)
  @ValidateIf((_o, v) => v !== null)
  @IsString()
  @Matches(/^\+?[0-9 -]{8,20}$/, { message: 'contactNumber must be a valid phone number' })
  contactNumber?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(emptyToNull)
  @ValidateIf((_o, v) => v !== null)
  @IsEmail()
  @MaxLength(254)
  email?: string | null;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @Transform(emptyToNull)
  @ValidateIf((_o, v) => v !== null)
  @IsString()
  @MaxLength(500)
  address?: string | null;

  @ApiPropertyOptional({ enum: SUPPORTED_LANGUAGES })
  @IsOptional()
  @IsIn(SUPPORTED_LANGUAGES)
  defaultLanguage?: SupportedLanguage;

  @ApiPropertyOptional({ maxLength: 200 })
  @IsOptional()
  @Transform(emptyToNull)
  @ValidateIf((_o, v) => v !== null)
  @IsString()
  @MaxLength(200)
  receiptHeader?: string | null;

  @ApiPropertyOptional({ maxLength: 300 })
  @IsOptional()
  @Transform(emptyToNull)
  @ValidateIf((_o, v) => v !== null)
  @IsString()
  @MaxLength(300)
  receiptFooter?: string | null;
}

export class UpdateMyPreferencesDto {
  @ApiPropertyOptional({ enum: SUPPORTED_LANGUAGES })
  @IsOptional()
  @IsIn(SUPPORTED_LANGUAGES)
  language?: SupportedLanguage;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  notifyAnnouncements?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  notifyPaymentReminders?: boolean;
}

/**
 * Self-service profile edits. Phone number (login identity), role and status are never editable
 * here. Name is editable by admins only (a member's name is the financial party name managed by
 * the administrator on the member record).
 */
export class UpdateMyProfileDto {
  @ApiPropertyOptional({ description: 'Admins only' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name?: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Transform(emptyToNull)
  @ValidateIf((_o, v) => v !== null)
  @IsEmail()
  @MaxLength(254)
  email?: string | null;
}
