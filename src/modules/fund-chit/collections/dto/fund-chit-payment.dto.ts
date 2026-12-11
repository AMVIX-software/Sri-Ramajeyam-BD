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
import { AllocationMethod } from '@/modules/fund-chit/common/enums/fund-chit.enum';
import { PaymentMethod } from '@/modules/payments/enums/payment.enum';

export class FundChitManualAllocationItemDto {
  @ApiPropertyOptional({ description: 'Existing obligation ID' })
  @IsOptional()
  @IsMongoId()
  obligationId?: string;

  @ApiPropertyOptional({
    description:
      'Target cycle number (1..durationCycles); materializes future obligation for advance payment',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  cycleNumber?: number;

  @ApiProperty({ example: 400000 })
  @IsInt()
  @Min(1)
  allocatedAmountPaise!: number;
}

export class PreviewFundChitPaymentDto {
  @ApiProperty({ example: '675700000000000000000030' })
  @IsMongoId()
  enrollmentId!: string;

  @ApiProperty({ example: 400000 })
  @IsInt()
  @Min(1)
  receivedAmountPaise!: number;

  @ApiProperty({ example: '2026-11-05' })
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  paymentDate!: string;

  @ApiPropertyOptional({ enum: AllocationMethod })
  @IsOptional()
  @IsEnum(AllocationMethod)
  allocationMethod?: AllocationMethod;

  @ApiPropertyOptional({ type: [FundChitManualAllocationItemDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => FundChitManualAllocationItemDto)
  allocations?: FundChitManualAllocationItemDto[];
}

export class RecordFundChitPaymentDto extends PreviewFundChitPaymentDto {
  @ApiProperty({ enum: PaymentMethod, example: PaymentMethod.UPI })
  @IsEnum(PaymentMethod)
  paymentMethod!: PaymentMethod;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  chequeCleared?: boolean;

  @ApiPropertyOptional({ example: 'UPI-20261105-001' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  referenceNumber?: string;

  @ApiPropertyOptional({ example: 'Cycle 1 savings payment' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class FundChitPaymentQueryDto {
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
}
