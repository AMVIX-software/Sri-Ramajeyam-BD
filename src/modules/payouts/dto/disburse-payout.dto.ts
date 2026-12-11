import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsInt, IsOptional, IsString, Matches, MaxLength, Min } from 'class-validator';
import { PaymentMethod } from '@/modules/payments/enums/payment.enum';

export class DisbursePayoutDto {
  @ApiProperty({
    example: '2027-03-09',
    description: 'Actual disbursement date (YYYY-MM-DD, not future-dated)',
  })
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'disbursementDate must be in YYYY-MM-DD format.',
  })
  disbursementDate!: string;

  @ApiProperty({ enum: PaymentMethod, example: PaymentMethod.BANK_TRANSFER })
  @IsEnum(PaymentMethod)
  paymentMethod!: PaymentMethod;

  @ApiPropertyOptional({ example: 'IMPS-PAYOUT-001' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  referenceNumber?: string;

  @ApiProperty({
    example: 5090000,
    minimum: 1,
    description:
      'Administrator confirmation of exact server-calculated applicable payout amount in integer paise (detected if stale)',
  })
  @IsInt()
  @Min(1)
  confirmedApplicableAmountPaise!: number;

  @ApiPropertyOptional({ example: 'Full chit payout recorded after review' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}
