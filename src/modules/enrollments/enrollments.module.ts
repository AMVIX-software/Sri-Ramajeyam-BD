import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Counter, CounterSchema } from '@/common/schemas/counter.schema';
import { AuditModule } from '@/modules/audit/audit.module';
import { EnrollmentsController } from '@/modules/enrollments/enrollments.controller';
import { EnrollmentsService } from '@/modules/enrollments/enrollments.service';
import { Enrollment, EnrollmentSchema } from '@/modules/enrollments/schemas/enrollment.schema';
import { Group, GroupSchema } from '@/modules/groups/schemas/group.schema';
import { Member, MemberSchema } from '@/modules/members/schemas/member.schema';
import { ObligationsModule } from '@/modules/obligations/obligations.module';
import {
  PaymentIdempotency,
  PaymentIdempotencySchema,
} from '@/modules/payments/schemas/payment-idempotency.schema';

@Module({
  imports: [
    AuditModule,
    ObligationsModule,
    MongooseModule.forFeature([
      { name: Enrollment.name, schema: EnrollmentSchema },
      { name: Member.name, schema: MemberSchema },
      { name: Group.name, schema: GroupSchema },
      { name: Counter.name, schema: CounterSchema },
      { name: PaymentIdempotency.name, schema: PaymentIdempotencySchema },
    ]),
  ],
  controllers: [EnrollmentsController],
  providers: [EnrollmentsService],
  exports: [EnrollmentsService],
})
export class EnrollmentsModule {}
