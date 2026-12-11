import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional } from 'class-validator';
import {
  ReceiptLanguage,
  ReceiptPaperSize,
  ReceiptTheme,
} from '@/modules/reports/enums/report.enum';

export class ReceiptDocumentQueryDto {
  @ApiPropertyOptional({ enum: ReceiptLanguage, default: ReceiptLanguage.EN })
  @IsOptional()
  @IsEnum(ReceiptLanguage)
  language?: ReceiptLanguage = ReceiptLanguage.EN;

  @ApiPropertyOptional({ enum: ReceiptPaperSize, default: ReceiptPaperSize.A5 })
  @IsOptional()
  @IsEnum(ReceiptPaperSize)
  paperSize?: ReceiptPaperSize = ReceiptPaperSize.A5;

  @ApiPropertyOptional({ enum: ReceiptTheme, default: ReceiptTheme.COLOR })
  @IsOptional()
  @IsEnum(ReceiptTheme)
  theme?: ReceiptTheme = ReceiptTheme.COLOR;
}
