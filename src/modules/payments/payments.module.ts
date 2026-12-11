import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Counter, CounterSchema } from '@/common/schemas/counter.schema';
import { AuditModule } from '@/modules/audit/audit.module';
import { Enrollment, EnrollmentSchema } from '@/modules/enrollments/schemas/enrollment.schema';
import { Group, GroupSchema } from '@/modules/groups/schemas/group.schema';
import { LedgerModule } from '@/modules/ledger/ledger.module';
import { Member, MemberSchema } from '@/modules/members/schemas/member.schema';
import {
  MonthlyObligation,
  MonthlyObligationSchema,
} from '@/modules/obligations/schemas/monthly-obligation.schema';
import { PaymentsController } from '@/modules/payments/payments.controller';
import { PaymentsService } from '@/modules/payments/payments.service';
import {
  PaymentAllocation,
  PaymentAllocationSchema,
} from '@/modules/payments/schemas/payment-allocation.schema';
import {
  PaymentIdempotency,
  PaymentIdempotencySchema,
} from '@/modules/payments/schemas/payment-idempotency.schema';
import { Payment, PaymentSchema } from '@/modules/payments/schemas/payment.schema';
import { ReceiptsModule } from '@/modules/receipts/receipts.module';

@Module({
  imports: [
    AuditModule,
    LedgerModule,
    ReceiptsModule,
    MongooseModule.forFeature([
      { name: Payment.name, schema: PaymentSchema },
      { name: PaymentAllocation.name, schema: PaymentAllocationSchema },
      { name: PaymentIdempotency.name, schema: PaymentIdempotencySchema },
      { name: Member.name, schema: MemberSchema },
      { name: Group.name, schema: GroupSchema },
      { name: Enrollment.name, schema: EnrollmentSchema },
      { name: MonthlyObligation.name, schema: MonthlyObligationSchema },
      { name: Counter.name, schema: CounterSchema },
    ]),
  ],
  controllers: [PaymentsController],
  providers: [PaymentsService],
  exports: [PaymentsService],
})
export class PaymentsModule {}
