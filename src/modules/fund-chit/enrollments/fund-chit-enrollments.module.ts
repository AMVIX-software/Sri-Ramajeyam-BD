import { Module } from '@nestjs/common';
import { FundChitEnrollmentsController } from '@/modules/fund-chit/enrollments/fund-chit-enrollments.controller';
import { FundChitEnrollmentsService } from '@/modules/fund-chit/enrollments/fund-chit-enrollments.service';

@Module({
  controllers: [FundChitEnrollmentsController],
  providers: [FundChitEnrollmentsService],
  exports: [FundChitEnrollmentsService],
})
export class FundChitEnrollmentsModule {}
