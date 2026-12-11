import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { PaymentMethod } from '@/modules/payments/enums/payment.enum';

export class PreviewFundDistributionDto {
  @ApiProperty({ example: 5000000, description: 'Amount to distribute in integer paise' })
  @IsInt()
  @Min(1)
  distributedAmountPaise!: number;

  @ApiProperty({ example: '2026-11-05' })
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  distributionDate!: string;
}

export class RecordFundDistributionDto extends PreviewFundDistributionDto {
  @ApiProperty({ enum: PaymentMethod, example: PaymentMethod.BANK_TRANSFER })
  @IsEnum(PaymentMethod)
  paymentMethod!: PaymentMethod;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  chequeCleared?: boolean;

  @ApiPropertyOptional({ example: 'NEFT-20261105-001' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  referenceNumber?: string;

  @ApiPropertyOptional({ example: 'First tranche fund distribution' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class FundDistributionQueryDto {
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
