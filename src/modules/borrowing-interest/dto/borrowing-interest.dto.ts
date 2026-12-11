import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMinSize,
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
import { InterestPaymentStatus } from '@/modules/borrowings/enums/borrowing.enum';
import { PaymentMethod } from '@/modules/payments/enums/payment.enum';

export class InterestPreviewRequestDto {
  @ApiProperty({ example: '675700000000000000000100' })
  @IsMongoId()
  borrowingId!: string;

  @ApiProperty({ example: '2027-01', description: 'Target YYYY-MM calendar period' })
  @IsString()
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/)
  interestPeriod!: string;
}

export class GenerateInterestDto {
  @ApiPropertyOptional({
    example: '675700000000000000000100',
    description: 'Omit to catch up all ACTIVE / PRINCIPAL_REPAID borrowings up to interestPeriod',
  })
  @IsOptional()
  @IsMongoId()
  borrowingId?: string;

  @ApiPropertyOptional({
    example: '2027-01',
    description: 'Target YYYY-MM period (defaults to current IST calendar month)',
  })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/)
  interestPeriod?: string;
}

export class InterestPaymentAllocationItemDto {
  @ApiProperty({ example: '675700000000000000000201' })
  @IsMongoId()
  interestObligationId!: string;

  @ApiProperty({
    example: 30000,
    description: 'Positive integer allocation in paise (₹300 = 30000)',
  })
  @IsInt()
  @Min(1)
  allocatedAmountPaise!: number;
}

export class PayInterestDto {
  @ApiProperty({
    example: 100000,
    description: 'Total interest payment in integer paise (₹1,000 = 100000)',
  })
  @IsInt()
  @Min(1)
  paidAmountPaise!: number;

  @ApiProperty({ example: '2027-03-09', description: 'Business payment date (YYYY-MM-DD)' })
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'paymentDate must be in YYYY-MM-DD format.' })
  paymentDate!: string;

  @ApiProperty({ enum: PaymentMethod, example: PaymentMethod.BANK_TRANSFER })
  @IsEnum(PaymentMethod)
  paymentMethod!: PaymentMethod;

  @ApiPropertyOptional({ example: 'DEMO-INT-001' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  referenceNumber?: string;

  @ApiPropertyOptional({ example: 'Manual allocation across January and March interest' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;

  @ApiProperty({ type: [InterestPaymentAllocationItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => InterestPaymentAllocationItemDto)
  allocations!: InterestPaymentAllocationItemDto[];
}

export class InterestQueryDto {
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
  borrowingId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsMongoId()
  borrowingGroupId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsMongoId()
  lendingGroupId?: string;

  @ApiPropertyOptional({ example: '2027-01' })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/)
  interestPeriod?: string;

  @ApiPropertyOptional({ enum: InterestPaymentStatus })
  @IsOptional()
  @IsEnum(InterestPaymentStatus)
  status?: InterestPaymentStatus;

  @ApiPropertyOptional({ description: 'Filter only obligations overdue as of today IST' })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  overdueOnly?: boolean;
}

export class InterestPaymentQueryDto {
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
}
