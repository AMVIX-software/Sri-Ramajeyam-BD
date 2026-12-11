import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsMongoId, IsOptional, IsString, Matches } from 'class-validator';
import {
  DateRangePreset,
  ReportExportFormat,
  ReceiptLanguage,
  ReceiptPaperSize,
  ReceiptTheme,
} from '@/modules/reports/enums/report.enum';

export class StatementQueryDto {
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

  @ApiPropertyOptional({ description: 'Optional Group ObjectId filter' })
  @IsOptional()
  @IsMongoId()
  groupId?: string;

  @ApiPropertyOptional({ description: 'Optional Term ObjectId filter' })
  @IsOptional()
  @IsMongoId()
  termId?: string;
}

export class StatementExportQueryDto extends StatementQueryDto {
  @ApiPropertyOptional({ enum: ReportExportFormat, default: ReportExportFormat.PDF })
  @IsOptional()
  @IsEnum(ReportExportFormat)
  format?: ReportExportFormat = ReportExportFormat.PDF;

  @ApiPropertyOptional({ enum: ReceiptLanguage, default: ReceiptLanguage.EN })
  @IsOptional()
  @IsEnum(ReceiptLanguage)
  language?: ReceiptLanguage = ReceiptLanguage.EN;

  @ApiPropertyOptional({ enum: ReceiptPaperSize, default: ReceiptPaperSize.A4 })
  @IsOptional()
  @IsEnum(ReceiptPaperSize)
  paperSize?: ReceiptPaperSize = ReceiptPaperSize.A4;

  @ApiPropertyOptional({ enum: ReceiptTheme, default: ReceiptTheme.COLOR })
  @IsOptional()
  @IsEnum(ReceiptTheme)
  theme?: ReceiptTheme = ReceiptTheme.COLOR;
}
