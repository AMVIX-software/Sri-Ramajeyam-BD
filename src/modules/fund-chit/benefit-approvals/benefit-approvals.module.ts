import { Module } from '@nestjs/common';
import { BenefitApprovalsController } from '@/modules/fund-chit/benefit-approvals/benefit-approvals.controller';
import { BenefitApprovalsService } from '@/modules/fund-chit/benefit-approvals/benefit-approvals.service';

@Module({
  controllers: [BenefitApprovalsController],
  providers: [BenefitApprovalsService],
  exports: [BenefitApprovalsService],
})
export class BenefitApprovalsModule {}
