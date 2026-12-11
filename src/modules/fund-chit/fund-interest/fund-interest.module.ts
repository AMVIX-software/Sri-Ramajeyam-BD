import { Module } from '@nestjs/common';
import { FundChitCalendarModule } from '@/modules/fund-chit/calendar/fund-chit-calendar.module';
import { FundInterestController } from '@/modules/fund-chit/fund-interest/fund-interest.controller';
import { FundInterestService } from '@/modules/fund-chit/fund-interest/fund-interest.service';

@Module({
  imports: [FundChitCalendarModule],
  controllers: [FundInterestController],
  providers: [FundInterestService],
  exports: [FundInterestService],
})
export class FundInterestModule {}
