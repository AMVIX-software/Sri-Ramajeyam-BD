import { Module } from '@nestjs/common';
import { FundChitObligationsController } from '@/modules/fund-chit/obligations/fund-chit-obligations.controller';
import { FundChitObligationsService } from '@/modules/fund-chit/obligations/fund-chit-obligations.service';

@Module({
  controllers: [FundChitObligationsController],
  providers: [FundChitObligationsService],
  exports: [FundChitObligationsService],
})
export class FundChitObligationsModule {}
