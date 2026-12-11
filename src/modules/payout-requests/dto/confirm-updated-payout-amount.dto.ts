import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsOptional, IsString, MaxLength, Min, MinLength } from 'class-validator';

export class ConfirmUpdatedPayoutAmountDto {
  @ApiProperty({
    example: 5090000,
    minimum: 1,
    description: 'Exact current server-calculated applicable payout amount in integer paise',
  })
  @IsInt()
  @Min(1)
  confirmedApplicableAmountPaise!: number;

  @ApiPropertyOptional({ example: 'Confirmed updated Month 4 payout amount and reviewed dues' })
  @IsOptional()
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  confirmationNotes?: string;
}
