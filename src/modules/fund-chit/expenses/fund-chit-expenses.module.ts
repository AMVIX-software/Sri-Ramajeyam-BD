import { Module } from '@nestjs/common';
import { FundChitExpensesController } from '@/modules/fund-chit/expenses/fund-chit-expenses.controller';
import { FundChitExpensesService } from '@/modules/fund-chit/expenses/fund-chit-expenses.service';

@Module({
  controllers: [FundChitExpensesController],
  providers: [FundChitExpensesService],
  exports: [FundChitExpensesService],
})
export class FundChitExpensesModule {}
