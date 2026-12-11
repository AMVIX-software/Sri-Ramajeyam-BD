import { ApiProperty } from '@nestjs/swagger';
import { IsInt, IsString, Matches, Max, Min } from 'class-validator';

export class PreviewScheduleDto {
  @ApiProperty({ example: 5000000, description: 'Initial Month 1 payout in integer paise' })
  @IsInt()
  @Min(100)
  initialPayoutPaise!: number;

  @ApiProperty({ example: 210000, description: 'Base monthly contribution in integer paise' })
  @IsInt()
  @Min(100)
  baseContributionPaise!: number;

  @ApiProperty({
    example: 35000,
    description: 'Monthly interest increment/add-on in integer paise',
  })
  @IsInt()
  @Min(0)
  monthlyInterestPaise!: number;

  @ApiProperty({ example: 25, minimum: 1, maximum: 120 })
  @IsInt()
  @Min(1)
  @Max(120)
  durationMonths!: number;

  @ApiProperty({ example: '2026-12' })
  @IsString()
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/, {
    message: 'startMonth must be in YYYY-MM format.',
  })
  startMonth!: string;

  @ApiProperty({ example: 5, minimum: 1, maximum: 28 })
  @IsInt()
  @Min(1)
  @Max(28)
  dueDay!: number;
}
