import { Module } from '@nestjs/common';
import { FundChitCollectionsController } from '@/modules/fund-chit/collections/fund-chit-collections.controller';
import { FundChitCollectionsService } from '@/modules/fund-chit/collections/fund-chit-collections.service';
import { FundChitObligationsModule } from '@/modules/fund-chit/obligations/fund-chit-obligations.module';

@Module({
  imports: [FundChitObligationsModule],
  controllers: [FundChitCollectionsController],
  providers: [FundChitCollectionsService],
  exports: [FundChitCollectionsService],
})
export class FundChitCollectionsModule {}
