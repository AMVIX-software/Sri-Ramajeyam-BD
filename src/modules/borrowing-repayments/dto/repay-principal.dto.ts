import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
import { PaymentMethod } from '@/modules/payments/enums/payment.enum';

export class RepayPrincipalDto {
  @ApiProperty({
    example: 2000000,
    description: 'Principal repayment amount in integer paise (₹20,000 = 2000000)',
  })
  @IsInt()
  @Min(1)
  repaymentAmountPaise!: number;

  @ApiProperty({ example: '2027-03-15', description: 'Business repayment date (YYYY-MM-DD)' })
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'repaymentDate must be in YYYY-MM-DD format.' })
  repaymentDate!: string;

  @ApiProperty({ enum: PaymentMethod, example: PaymentMethod.BANK_TRANSFER })
  @IsEnum(PaymentMethod)
  paymentMethod!: PaymentMethod;

  @ApiPropertyOptional({ example: 'DEMO-PRINCIPAL-001' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  referenceNumber?: string;

  @ApiPropertyOptional({ example: 'Partial principal repayment from monthly collections' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class PrincipalRepaymentQueryDto {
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
