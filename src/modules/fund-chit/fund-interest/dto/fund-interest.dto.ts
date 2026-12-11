import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsMongoId,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import {
  AllocationMethod,
  SavingsObligationPaymentStatus,
} from '@/modules/fund-chit/common/enums/fund-chit.enum';
import { PaymentMethod } from '@/modules/payments/enums/payment.enum';

export class GenerateFundInterestDto {
  @ApiProperty({ example: '675700000000000000000020' })
  @IsMongoId()
  termId!: string;

  @ApiPropertyOptional({ description: 'Optional specific fundAgreementId' })
  @IsOptional()
  @IsMongoId()
  fundAgreementId?: string;

  @ApiPropertyOptional({
    description:
      'Generate interest dues up to this cycle number (supports continuation cycles > durationCycles)',
    minimum: 1,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  upToCycleNumber?: number;
}

export class FundInterestDueQueryDto {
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
  fundAgreementId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsMongoId()
  memberId?: string;

  @ApiPropertyOptional({ enum: SavingsObligationPaymentStatus })
  @IsOptional()
  @IsEnum(SavingsObligationPaymentStatus)
  status?: SavingsObligationPaymentStatus;
}

export class FundInterestAllocationItemDto {
  @ApiProperty({ example: '675700000000000000000070' })
  @IsMongoId()
  interestDueId!: string;

  @ApiProperty({ example: 50000 })
  @IsInt()
  @Min(1)
  allocatedAmountPaise!: number;
}

export class PreviewFundInterestPaymentDto {
  @ApiProperty({ example: '675700000000000000000040' })
  @IsMongoId()
  fundAgreementId!: string;

  @ApiProperty({ example: 50000 })
  @IsInt()
  @Min(1)
  paidAmountPaise!: number;

  @ApiProperty({ example: '2026-12-05' })
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  paymentDate!: string;

  @ApiPropertyOptional({
    enum: [AllocationMethod.MANUAL, AllocationMethod.OLDEST_FIRST],
    default: AllocationMethod.OLDEST_FIRST,
  })
  @IsOptional()
  @IsEnum(AllocationMethod)
  allocationMethod?: AllocationMethod = AllocationMethod.OLDEST_FIRST;

  @ApiPropertyOptional({ type: [FundInterestAllocationItemDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => FundInterestAllocationItemDto)
  allocations?: FundInterestAllocationItemDto[];
}

export class RecordFundInterestPaymentDto extends PreviewFundInterestPaymentDto {
  @ApiProperty({ enum: PaymentMethod, example: PaymentMethod.UPI })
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
