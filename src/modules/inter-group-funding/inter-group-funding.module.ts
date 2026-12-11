import { Module } from '@nestjs/common';
import { BorrowingsModule } from '@/modules/borrowings/borrowings.module';
import { InterGroupFundingController } from '@/modules/inter-group-funding/inter-group-funding.controller';

@Module({
  imports: [BorrowingsModule],
  controllers: [InterGroupFundingController],
})
export class InterGroupFundingModule {}
