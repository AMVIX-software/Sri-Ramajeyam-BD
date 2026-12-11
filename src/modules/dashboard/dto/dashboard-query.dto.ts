import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsMongoId, IsOptional, IsString, Matches, Max, Min } from 'class-validator';
import {
  DateRangePreset,
  ReportGroupTypeFilter,
  TrendGranularity,
} from '@/modules/reports/enums/report.enum';

export class DashboardQueryDto {
  @ApiPropertyOptional({ enum: ReportGroupTypeFilter, default: ReportGroupTypeFilter.ALL })
  @IsOptional()
  @IsEnum(ReportGroupTypeFilter)
  groupType?: ReportGroupTypeFilter;

  @ApiPropertyOptional({ description: 'Optional Group ObjectId filter' })
  @IsOptional()
  @IsMongoId()
  groupId?: string;

  @ApiPropertyOptional({ description: 'Optional Fund Chit Term ObjectId filter' })
  @IsOptional()
  @IsMongoId()
  termId?: string;

  @ApiPropertyOptional({ enum: DateRangePreset })
  @IsOptional()
  @IsEnum(DateRangePreset)
  datePreset?: DateRangePreset;

  @ApiPropertyOptional({ description: 'Indian financial year e.g. 2026-27' })
  @IsOptional()
  @IsString()
  financialYear?: string;

  @ApiPropertyOptional({ description: 'Start date YYYY-MM-DD (Asia/Kolkata)' })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  fromDate?: string;

  @ApiPropertyOptional({ description: 'End date YYYY-MM-DD (Asia/Kolkata)' })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  toDate?: string;

  @ApiPropertyOptional({ description: 'Cutoff date YYYY-MM-DD (Asia/Kolkata)' })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  asOfDate?: string;

  @ApiPropertyOptional({ enum: TrendGranularity, default: TrendGranularity.MONTHLY })
  @IsOptional()
  @IsEnum(TrendGranularity)
  granularity?: TrendGranularity = TrendGranularity.MONTHLY;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;
}
