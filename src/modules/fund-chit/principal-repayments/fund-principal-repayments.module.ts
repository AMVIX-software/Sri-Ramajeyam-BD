import { Module } from '@nestjs/common';
import { FundChitCalendarModule } from '@/modules/fund-chit/calendar/fund-chit-calendar.module';
import { FundPrincipalRepaymentsController } from '@/modules/fund-chit/principal-repayments/fund-principal-repayments.controller';
import { FundPrincipalRepaymentsService } from '@/modules/fund-chit/principal-repayments/fund-principal-repayments.service';

@Module({
  imports: [FundChitCalendarModule],
  controllers: [FundPrincipalRepaymentsController],
  providers: [FundPrincipalRepaymentsService],
  exports: [FundPrincipalRepaymentsService],
})
export class FundPrincipalRepaymentsModule {}
