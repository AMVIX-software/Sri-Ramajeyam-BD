import { Module } from '@nestjs/common';
import { FundRequestsController } from '@/modules/fund-chit/fund-requests/fund-requests.controller';
import { FundRequestsService } from '@/modules/fund-chit/fund-requests/fund-requests.service';

@Module({
  controllers: [FundRequestsController],
  providers: [FundRequestsService],
  exports: [FundRequestsService],
})
export class FundRequestsModule {}
