import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsMongoId,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import {
  FundChitSettlementStatus,
  PendingSavingsSettlementMethod,
} from '@/modules/fund-chit/common/enums/fund-chit.enum';
import { PaymentMethod } from '@/modules/payments/enums/payment.enum';

export class MaturityPreviewDto {
  @ApiProperty({ example: '675700000000000000000030' })
  @IsMongoId()
  enrollmentId!: string;

  @ApiPropertyOptional({
    enum: PendingSavingsSettlementMethod,
    default: PendingSavingsSettlementMethod.DEDUCT_UNPAID_SAVINGS,
  })
  @IsOptional()
  @IsEnum(PendingSavingsSettlementMethod)
  pendingSavingsSettlementMethod?: PendingSavingsSettlementMethod =
    PendingSavingsSettlementMethod.DEDUCT_UNPAID_SAVINGS;
}

export class GenerateMaturitySettlementDto {
  @ApiPropertyOptional({ description: 'Specific enrollmentId to generate maturity settlement for' })
  @IsOptional()
  @IsMongoId()
  enrollmentId?: string;

  @ApiPropertyOptional({ description: 'Or termId to generate for all matured enrollments in term' })
  @IsOptional()
  @IsMongoId()
  termId?: string;

  @ApiPropertyOptional({
    enum: PendingSavingsSettlementMethod,
    default: PendingSavingsSettlementMethod.DEDUCT_UNPAID_SAVINGS,
  })
  @IsOptional()
  @IsEnum(PendingSavingsSettlementMethod)
  pendingSavingsSettlementMethod?: PendingSavingsSettlementMethod =
    PendingSavingsSettlementMethod.DEDUCT_UNPAID_SAVINGS;
}

export class ReviewSettlementDto {
  @ApiProperty({ enum: PendingSavingsSettlementMethod })
  @IsEnum(PendingSavingsSettlementMethod)
  pendingSavingsSettlementMethod!: PendingSavingsSettlementMethod;

  @ApiProperty({ example: 'Verified paid savings, approved benefit, and actual fund liabilities' })
  @IsString()
  @IsNotEmpty()
  @MinLength(3)
  @MaxLength(500)
  reviewNotes!: string;
}

export class ApproveSettlementDto {
  @ApiPropertyOptional({
    description: 'Expected sourceDataVersion to protect against stale preview approval',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  expectedSourceDataVersion?: number;

  @ApiPropertyOptional({ example: 'Approved for settlement posting' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  approvalNotes?: string;
}

export class SettlementPaymentPreviewDto {
  @ApiProperty({ example: 6000000 })
  @IsInt()
  @Min(1)
  paidAmountPaise!: number;
}

export class RecordSettlementPaymentDto extends SettlementPaymentPreviewDto {
  @ApiProperty({ example: '2028-11-06' })
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  paymentDate!: string;

  @ApiProperty({ enum: PaymentMethod, example: PaymentMethod.BANK_TRANSFER })
  @IsEnum(PaymentMethod)
  paymentMethod!: PaymentMethod;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  chequeCleared?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  referenceNumber?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class ApproveAdditionalSettlementInterestDto {
  @ApiProperty({ example: 40000, description: 'Explicit additional interest in integer paise' })
  @IsInt()
  @Min(1)
  additionalInterestPaise!: number;

  @ApiProperty({ example: 'Admin-approved 1% compensation on ₹40,000 delayed maturity balance' })
  @IsString()
  @IsNotEmpty()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}

export class FundChitSettlementQueryDto {
  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;

  @ApiPropertyOptional()
  @IsOptional()
  @IsMongoId()
  groupId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsMongoId()
  termId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsMongoId()
  enrollmentId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsMongoId()
  memberId?: string;

  @ApiPropertyOptional({ enum: FundChitSettlementStatus })
  @IsOptional()
  @IsEnum(FundChitSettlementStatus)
  settlementStatus?: FundChitSettlementStatus;
}
