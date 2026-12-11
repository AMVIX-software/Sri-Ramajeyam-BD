import { Module } from '@nestjs/common';
import { SavingsInterestController } from '@/modules/fund-chit/savings-interest/savings-interest.controller';
import { SavingsInterestService } from '@/modules/fund-chit/savings-interest/savings-interest.service';

@Module({
  controllers: [SavingsInterestController],
  providers: [SavingsInterestService],
  exports: [SavingsInterestService],
})
export class SavingsInterestModule {}
