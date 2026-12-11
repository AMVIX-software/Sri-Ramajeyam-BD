import { Module } from '@nestjs/common';
import { FundChitSettlementsController } from '@/modules/fund-chit/settlements/fund-chit-settlements.controller';
import { FundChitSettlementsService } from '@/modules/fund-chit/settlements/fund-chit-settlements.service';

@Module({
  controllers: [FundChitSettlementsController],
  providers: [FundChitSettlementsService],
  exports: [FundChitSettlementsService],
})
export class FundChitSettlementsModule {}
