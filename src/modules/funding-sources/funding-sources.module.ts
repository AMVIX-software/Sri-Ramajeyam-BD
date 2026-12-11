import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Counter, CounterSchema } from '@/common/schemas/counter.schema';
import { AuditModule } from '@/modules/audit/audit.module';
import {
  BorrowingInterestDue,
  BorrowingInterestDueSchema,
} from '@/modules/borrowing-interest/schemas/borrowing-interest-due.schema';
import { Borrowing, BorrowingSchema } from '@/modules/borrowings/schemas/borrowing.schema';
import { FundingSourcesController } from '@/modules/funding-sources/funding-sources.controller';
import { FundingSourcesService } from '@/modules/funding-sources/funding-sources.service';
import {
  FundingSource,
  FundingSourceSchema,
} from '@/modules/funding-sources/schemas/funding-source.schema';

@Module({
  imports: [
    AuditModule,
    MongooseModule.forFeature([
      { name: FundingSource.name, schema: FundingSourceSchema },
      { name: Borrowing.name, schema: BorrowingSchema },
      { name: BorrowingInterestDue.name, schema: BorrowingInterestDueSchema },
      { name: Counter.name, schema: CounterSchema },
    ]),
  ],
  controllers: [FundingSourcesController],
  providers: [FundingSourcesService],
  exports: [FundingSourcesService],
})
export class FundingSourcesModule {}
