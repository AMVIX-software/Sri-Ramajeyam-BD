import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Counter, CounterSchema } from '@/common/schemas/counter.schema';
import { AuditModule } from '@/modules/audit/audit.module';
import {
  BorrowingInterestDue,
  BorrowingInterestDueSchema,
} from '@/modules/borrowing-interest/schemas/borrowing-interest-due.schema';
import { BorrowingRepaymentsController } from '@/modules/borrowing-repayments/borrowing-repayments.controller';
import { BorrowingRepaymentsService } from '@/modules/borrowing-repayments/borrowing-repayments.service';
import {
  PrincipalRepayment,
  PrincipalRepaymentSchema,
} from '@/modules/borrowing-repayments/schemas/principal-repayment.schema';
import { BorrowingsModule } from '@/modules/borrowings/borrowings.module';
import {
  BorrowingReceipt,
  BorrowingReceiptSchema,
} from '@/modules/borrowings/schemas/borrowing-receipt.schema';
import { Borrowing, BorrowingSchema } from '@/modules/borrowings/schemas/borrowing.schema';
import {
  FundingSource,
  FundingSourceSchema,
} from '@/modules/funding-sources/schemas/funding-source.schema';
import { Group, GroupSchema } from '@/modules/groups/schemas/group.schema';
import { LedgerModule } from '@/modules/ledger/ledger.module';
import {
  PaymentIdempotency,
  PaymentIdempotencySchema,
} from '@/modules/payments/schemas/payment-idempotency.schema';
import { ReceiptsModule } from '@/modules/receipts/receipts.module';

@Module({
  imports: [
    AuditModule,
    LedgerModule,
    ReceiptsModule,
    BorrowingsModule,
    MongooseModule.forFeature([
      { name: Borrowing.name, schema: BorrowingSchema },
      { name: BorrowingReceipt.name, schema: BorrowingReceiptSchema },
      { name: BorrowingInterestDue.name, schema: BorrowingInterestDueSchema },
      { name: PrincipalRepayment.name, schema: PrincipalRepaymentSchema },
      { name: FundingSource.name, schema: FundingSourceSchema },
      { name: Group.name, schema: GroupSchema },
      { name: PaymentIdempotency.name, schema: PaymentIdempotencySchema },
      { name: Counter.name, schema: CounterSchema },
    ]),
  ],
  controllers: [BorrowingRepaymentsController],
  providers: [BorrowingRepaymentsService],
  exports: [BorrowingRepaymentsService],
})
export class BorrowingRepaymentsModule {}
