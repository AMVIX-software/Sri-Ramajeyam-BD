import { Module } from '@nestjs/common';
import { EarlyExitController } from '@/modules/fund-chit/early-exit/early-exit.controller';
import { EarlyExitService } from '@/modules/fund-chit/early-exit/early-exit.service';

@Module({
  controllers: [EarlyExitController],
  providers: [EarlyExitService],
  exports: [EarlyExitService],
})
export class EarlyExitModule {}
