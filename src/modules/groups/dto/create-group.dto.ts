import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { ElaCycleDto } from '@/modules/groups/dto/preview-ela-schedule.dto';
import {
  ElaCollectionFrequency,
  ElaScheduleMode,
  GroupType,
} from '@/modules/groups/enums/group-type.enum';

export class CreateGroupDto {
  @ApiPropertyOptional({
    example: 'SRJ-CHIT-2026-A',
    description:
      'Optional custom group code (uppercase alphanumeric & hyphens). Auto-generated GRP-XXXX if omitted.',
  })
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(30)
  @Matches(/^[A-Za-z0-9-]+$/, {
    message: 'groupCode may only contain letters, numbers, and hyphens.',
  })
  groupCode?: string;

  @ApiProperty({ example: 'Sri Ramajeyam Fixed Chit Group A' })
  @IsString()
  @IsNotEmpty()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @ApiPropertyOptional({ example: '25-month fixed monthly chit starting December 2026' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiProperty({ enum: GroupType, example: GroupType.FIXED_CHIT })
  @IsEnum(GroupType)
  type!: GroupType;

  @ApiPropertyOptional({
    example: 5000000,
    description:
      'Initial Month 1 payout in integer paise (₹50,000 = 5000000). Required for FIXED_CHIT.',
  })
  @IsOptional()
  @IsInt()
  @Min(100)
  initialPayoutPaise?: number;

  @ApiPropertyOptional({
    example: 210000,
    description:
      'Base monthly contribution in integer paise (₹2,100 = 210000). Required for FIXED_CHIT.',
  })
  @IsOptional()
  @IsInt()
  @Min(100)
  baseContributionPaise?: number;

  @ApiPropertyOptional({
    example: 30000,
    description:
      'Monthly payout increment and post-payout additional contribution in integer paise (₹300 = 30000). Required for FIXED_CHIT.',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  monthlyInterestPaise?: number;

  @ApiProperty({
    example: 25,
    minimum: 1,
    maximum: 120,
    description: 'Group term in months (does not cap total enrollments)',
  })
  @IsInt()
  @Min(1)
  @Max(120)
  durationMonths!: number;

  @ApiProperty({ example: '2026-12', description: 'Start calendar month in YYYY-MM format' })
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

  @ApiPropertyOptional({ enum: ElaCollectionFrequency })
  @IsOptional()
  @IsEnum(ElaCollectionFrequency)
  collectionFrequency?: ElaCollectionFrequency;

  @ApiPropertyOptional({ enum: ElaScheduleMode })
  @IsOptional()
  @IsEnum(ElaScheduleMode)
  scheduleMode?: ElaScheduleMode;

  @ApiPropertyOptional({ example: 'PLAN_A_12M_5000' })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  templateKey?: string;

  @ApiPropertyOptional({
    type: [ElaCycleDto],
    description: 'Required per-cycle contribution and payout schedule for ELA_CHIT drafts.',
  })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ElaCycleDto)
  elaCycles?: ElaCycleDto[];
}
