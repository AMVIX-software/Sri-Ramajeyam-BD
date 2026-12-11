import { Module } from '@nestjs/common';
import { FundChitCalendarModule } from '@/modules/fund-chit/calendar/fund-chit-calendar.module';
import { FundChitTermsController } from '@/modules/fund-chit/terms/fund-chit-terms.controller';
import { FundChitTermsService } from '@/modules/fund-chit/terms/fund-chit-terms.service';

@Module({
  imports: [FundChitCalendarModule],
  controllers: [FundChitTermsController],
  providers: [FundChitTermsService],
  exports: [FundChitTermsService],
})
export class FundChitTermsModule {}
