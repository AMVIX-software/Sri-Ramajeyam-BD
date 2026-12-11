import { Module } from '@nestjs/common';
import { FundChitPenaltiesController } from '@/modules/fund-chit/penalties/fund-chit-penalties.controller';
import { FundChitPenaltiesService } from '@/modules/fund-chit/penalties/fund-chit-penalties.service';

@Module({
  controllers: [FundChitPenaltiesController],
  providers: [FundChitPenaltiesService],
  exports: [FundChitPenaltiesService],
})
export class FundChitPenaltiesModule {}
