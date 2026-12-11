import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class UpdateGroupDto {
  @ApiPropertyOptional({ example: 'Sri Ramajeyam Fixed Chit Group A' })
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name?: string;

  @ApiPropertyOptional({ example: 'Updated group notes' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiPropertyOptional({ example: 5000000, description: 'Editable only while group is DRAFT' })
  @IsOptional()
  @IsInt()
  @Min(100)
  initialPayoutPaise?: number;

  @ApiPropertyOptional({ example: 210000, description: 'Editable only while group is DRAFT' })
  @IsOptional()
  @IsInt()
  @Min(100)
  baseContributionPaise?: number;

  @ApiPropertyOptional({ example: 35000, description: 'Editable only while group is DRAFT' })
  @IsOptional()
  @IsInt()
  @Min(0)
  monthlyInterestPaise?: number;

  @ApiPropertyOptional({
    example: 25,
    minimum: 1,
    maximum: 120,
    description: 'Editable only while DRAFT',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(120)
  durationMonths?: number;

  @ApiPropertyOptional({ example: '2026-12', description: 'Editable only while DRAFT' })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/, {
    message: 'startMonth must be in YYYY-MM format.',
  })
  startMonth?: string;

  @ApiPropertyOptional({
    example: 5,
    minimum: 1,
    maximum: 28,
    description: 'Editable only while DRAFT',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(28)
  dueDay?: number;
}
