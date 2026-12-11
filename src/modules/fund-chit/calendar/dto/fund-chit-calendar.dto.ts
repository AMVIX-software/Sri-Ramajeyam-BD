import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsBoolean,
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
} from 'class-validator';
import { CollectionSchedule } from '@/modules/fund-chit/common/enums/fund-chit.enum';

export class PreviewFundChitCalendarDto {
  @ApiProperty({ enum: CollectionSchedule, example: CollectionSchedule.MONTHLY })
  @IsEnum(CollectionSchedule)
  collectionSchedule!: CollectionSchedule;

  @ApiProperty({ example: '2026-11-05' })
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  startDate!: string;

  @ApiProperty({ example: 25, minimum: 1, maximum: 120 })
  @IsInt()
  @Min(1)
  @Max(120)
  durationCycles!: number;

  @ApiPropertyOptional({ example: 5, minimum: 1, maximum: 31 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(31)
  monthlyCollectionDay?: number;

  @ApiPropertyOptional({ example: 5 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(30)
  normalPaymentWindowDays?: number;

  @ApiPropertyOptional({ example: 10 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(60)
  extendedPaymentWindowDays?: number;

  @ApiPropertyOptional({
    type: [String],
    description: 'Optional validated manual collection dates overriding automatic generation',
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { each: true })
  manualDates?: string[];
}

export class GenerateFundChitCalendarDto {
  @ApiPropertyOptional({
    type: [String],
    description: 'Optional validated manual collection dates overriding automatic generation',
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { each: true })
  manualDates?: string[];
}

export class CorrectCycleDateDto {
  @ApiProperty({ example: '2026-11-06' })
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  newCollectionDate!: string;

  @ApiProperty({ example: 'Adjusted due to local Panchangam sunrise tithi confirmation' })
  @IsString()
  @IsNotEmpty()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;

  @ApiPropertyOptional({
    default: false,
    description: 'Explicit admin confirmation required if cycle has posted financial records',
  })
  @IsOptional()
  @IsBoolean()
  confirmPostedImpact?: boolean;
}
