import { Module } from '@nestjs/common';
import { FundDistributionsController } from '@/modules/fund-chit/fund-distributions/fund-distributions.controller';
import { FundDistributionsService } from '@/modules/fund-chit/fund-distributions/fund-distributions.service';

@Module({
  controllers: [FundDistributionsController],
  providers: [FundDistributionsService],
  exports: [FundDistributionsService],
})
export class FundDistributionsModule {}
