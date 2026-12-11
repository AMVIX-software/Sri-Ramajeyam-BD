import { Module } from '@nestjs/common';
import { ReportingFoundationModule } from '@/modules/reports/reporting-foundation.module';
import { StatementsController } from '@/modules/statements/statements.controller';
import { StatementsService } from '@/modules/statements/statements.service';

@Module({
  imports: [ReportingFoundationModule],
  controllers: [StatementsController],
  providers: [StatementsService],
  exports: [StatementsService],
})
export class StatementsModule {}
