import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { ElaCollectionFrequency } from '@/modules/groups/enums/group-type.enum';

export class ElaCycleDto {
  @ApiProperty({ example: 1, minimum: 1, maximum: 120 })
  @IsInt()
  @Min(1)
  @Max(120)
  cycleNumber!: number;

  @ApiPropertyOptional({ example: '2026-09-05', description: 'Optional ISO YYYY-MM-DD due date' })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, {
    message: 'dueDate must be in YYYY-MM-DD format.',
  })
  dueDate?: string;

  @ApiPropertyOptional({ example: 'Sep 2026' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  monthLabel?: string;

  @ApiProperty({ example: 500000, description: 'Contribution per cycle in integer paise' })
  @IsInt()
  @Min(100)
  @Max(1_000_000_000)
  contributionPaise!: number;

  @ApiProperty({ example: 4758000, description: 'Scheduled payout in integer paise' })
  @IsInt()
  @Min(100)
  @Max(1_000_000_000)
  scheduledPayoutPaise!: number;
}

export class PreviewElaScheduleDto {
  @ApiProperty({ example: 12, minimum: 1, maximum: 120 })
  @IsInt()
  @Min(1)
  @Max(120)
  durationCycles!: number;

  @ApiProperty({ example: '2026-09', description: 'Start month in YYYY-MM format' })
  @IsString()
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/, {
    message: 'startMonth must be in YYYY-MM format.',
  })
  startMonth!: string;

  @ApiPropertyOptional({ enum: ElaCollectionFrequency, default: ElaCollectionFrequency.MONTHLY })
  @IsOptional()
  @IsEnum(ElaCollectionFrequency)
  collectionFrequency?: ElaCollectionFrequency;

  @ApiProperty({ type: [ElaCycleDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ElaCycleDto)
  elaCycles!: ElaCycleDto[];
}
