import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsInt,
  IsMongoId,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { PaymentMethod } from '@/modules/payments/enums/payment.enum';

export class PaymentAllocationDto {
  @ApiProperty({ example: '675700000000000000000010' })
  @IsMongoId()
  obligationId!: string;

  @ApiProperty({
    example: 100000,
    minimum: 1,
    description: 'Positive amount allocated in integer paise (₹1,000 = 100000)',
  })
  @IsInt()
  @Min(1)
  allocatedAmountPaise!: number;
}

export class CreatePaymentDto {
  @ApiProperty({ example: '675700000000000000000001' })
  @IsMongoId()
  memberId!: string;

  @ApiProperty({ example: '675700000000000000000002' })
  @IsMongoId()
  groupId!: string;

  @ApiProperty({
    example: 500000,
    minimum: 1,
    description: 'Total received amount in integer paise (must equal sum of allocations)',
  })
  @IsInt()
  @Min(1)
  receivedAmountPaise!: number;

  @ApiProperty({ example: '2026-12-09', description: 'Actual payment receipt date in YYYY-MM-DD' })
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'paymentDate must be in YYYY-MM-DD format.',
  })
  paymentDate!: string;

  @ApiProperty({ enum: PaymentMethod, example: PaymentMethod.UPI })
  @IsEnum(PaymentMethod)
  paymentMethod!: PaymentMethod;

  @ApiPropertyOptional({ example: 'UPI-DEMO-001' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  referenceNumber?: string;

  @ApiPropertyOptional({ example: 'Monthly collection installment' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;

  @ApiProperty({ type: [PaymentAllocationDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => PaymentAllocationDto)
  allocations!: PaymentAllocationDto[];
}
