import { Module } from '@nestjs/common';
import { FundChitReportsController } from '@/modules/fund-chit/reports/fund-chit-reports.controller';
import { FundChitReportsService } from '@/modules/fund-chit/reports/fund-chit-reports.service';

@Module({
  controllers: [FundChitReportsController],
  providers: [FundChitReportsService],
  exports: [FundChitReportsService],
})
export class FundChitReportsModule {}
