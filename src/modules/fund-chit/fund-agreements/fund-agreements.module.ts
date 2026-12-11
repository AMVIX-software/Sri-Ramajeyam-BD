import { Module } from '@nestjs/common';
import { FundAgreementsController } from '@/modules/fund-chit/fund-agreements/fund-agreements.controller';
import { FundAgreementsService } from '@/modules/fund-chit/fund-agreements/fund-agreements.service';

@Module({
  controllers: [FundAgreementsController],
  providers: [FundAgreementsService],
  exports: [FundAgreementsService],
})
export class FundAgreementsModule {}
