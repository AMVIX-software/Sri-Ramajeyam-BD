import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional } from 'class-validator';
import { CommonReportQueryDto } from '@/modules/reports/dto/common-report-query.dto';
import {
  ReceiptLanguage,
  ReceiptPaperSize,
  ReceiptTheme,
  ReportExportFormat,
} from '@/modules/reports/enums/report.enum';

export class ReportExportQueryDto extends CommonReportQueryDto {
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
