import { Module } from '@nestjs/common';
import { FundChitGroupsController } from '@/modules/fund-chit/groups/fund-chit-groups.controller';
import { FundChitGroupsService } from '@/modules/fund-chit/groups/fund-chit-groups.service';

@Module({
  controllers: [FundChitGroupsController],
  providers: [FundChitGroupsService],
  exports: [FundChitGroupsService],
})
export class FundChitGroupsModule {}
