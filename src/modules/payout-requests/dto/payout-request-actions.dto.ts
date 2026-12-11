import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class RejectPayoutRequestDto {
  @ApiProperty({ example: 'Member requested deferment to later month' })
  @IsString()
  @IsNotEmpty()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}

export class CancelPayoutRequestDto {
  @ApiProperty({ example: 'No longer needed this month' })
  @IsString()
  @IsNotEmpty()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}

export class ReservePayoutFundsDto {
  @ApiPropertyOptional({
    example: 5090000,
    description: 'Optional server-match confirmation amount in integer paise',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  expectedApplicableAmountPaise?: number;
}

export class AdjustReservationDto {
  @ApiProperty({
    example: 5030000,
    minimum: 1,
    description: 'Expected updated server-calculated applicable payout amount in integer paise',
  })
  @IsInt()
  @Min(1)
  expectedTargetAmountPaise!: number;

  @ApiPropertyOptional({ example: 'Month 2 cross-month payout adjustment' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class ReleaseReservationDto {
  @ApiProperty({ example: 'Reallocating funds to higher-priority urgent request' })
  @IsString()
  @IsNotEmpty()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}
