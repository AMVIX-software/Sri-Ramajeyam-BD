import { Module } from '@nestjs/common';
import { DashboardController } from '@/modules/dashboard/dashboard.controller';
import { AdminDashboardService } from '@/modules/dashboard/services/admin-dashboard.service';
import { MemberDashboardService } from '@/modules/dashboard/services/member-dashboard.service';
import { ReportingFoundationModule } from '@/modules/reports/reporting-foundation.module';

@Module({
  imports: [ReportingFoundationModule],
  controllers: [DashboardController],
  providers: [AdminDashboardService, MemberDashboardService],
  exports: [AdminDashboardService, MemberDashboardService],
})
export class DashboardModule {}
