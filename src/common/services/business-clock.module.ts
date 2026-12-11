import { Global, Module } from '@nestjs/common';
import { BusinessClockService } from '@/common/services/business-clock.service';

@Global()
@Module({
  providers: [BusinessClockService],
  exports: [BusinessClockService],
})
export class BusinessClockModule {}
