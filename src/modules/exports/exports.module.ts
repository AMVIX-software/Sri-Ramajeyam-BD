import { Module } from '@nestjs/common';
import { CsvExportService } from '@/modules/exports/csv/csv-export.service';
import { ExcelExportService } from '@/modules/exports/excel/excel-export.service';
import { ExportsController } from '@/modules/exports/exports.controller';
import { ExportsService } from '@/modules/exports/exports.service';
import { ReportPdfService } from '@/modules/exports/pdf/report-pdf.service';
import { ReportingFoundationModule } from '@/modules/reports/reporting-foundation.module';
import { ReportsModule } from '@/modules/reports/reports.module';
import { StatementsModule } from '@/modules/statements/statements.module';

@Module({
  imports: [ReportingFoundationModule, ReportsModule, StatementsModule],
  controllers: [ExportsController],
  providers: [ExportsService, ExcelExportService, CsvExportService, ReportPdfService],
  exports: [ExportsService],
})
export class ExportsModule {}
