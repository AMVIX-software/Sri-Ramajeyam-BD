import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsEnum,
  IsInt,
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
import { ElaCollectionFrequency, ElaScheduleMode } from '@/modules/groups/enums/group-type.enum';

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

  @ApiPropertyOptional({ enum: ElaCollectionFrequency, description: 'Editable only while DRAFT' })
  @IsOptional()
  @IsEnum(ElaCollectionFrequency)
  collectionFrequency?: ElaCollectionFrequency;

  @ApiPropertyOptional({ enum: ElaScheduleMode, description: 'Editable only while DRAFT' })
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
    description: 'Editable only while ELA_CHIT is DRAFT',
  })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ElaCycleDto)
  elaCycles?: ElaCycleDto[];
}
