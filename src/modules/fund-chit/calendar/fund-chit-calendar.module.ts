import { Module } from '@nestjs/common';
import { FundChitCalendarController } from '@/modules/fund-chit/calendar/fund-chit-calendar.controller';
import { FundChitCalendarService } from '@/modules/fund-chit/calendar/fund-chit-calendar.service';

@Module({
  controllers: [FundChitCalendarController],
  providers: [FundChitCalendarService],
  exports: [FundChitCalendarService],
})
export class FundChitCalendarModule {}
