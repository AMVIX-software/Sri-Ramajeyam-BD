import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Counter, CounterSchema } from '@/common/schemas/counter.schema';
import { AuditModule } from '@/modules/audit/audit.module';
import { Enrollment, EnrollmentSchema } from '@/modules/enrollments/schemas/enrollment.schema';
import { FundReservationsModule } from '@/modules/fund-reservations/fund-reservations.module';
import {
  FundReservation,
  FundReservationSchema,
} from '@/modules/fund-reservations/schemas/fund-reservation.schema';
import { LedgerModule } from '@/modules/ledger/ledger.module';
import { Member, MemberSchema } from '@/modules/members/schemas/member.schema';
import { ObligationsModule } from '@/modules/obligations/obligations.module';
import { PayoutsController } from '@/modules/payouts/payouts.controller';
import { PayoutsService } from '@/modules/payouts/payouts.service';
import { Payout, PayoutSchema } from '@/modules/payouts/schemas/payout.schema';
import { ReceiptsModule } from '@/modules/receipts/receipts.module';

@Module({
  imports: [
    AuditModule,
    LedgerModule,
    FundReservationsModule,
    ObligationsModule,
    ReceiptsModule,
    MongooseModule.forFeature([
      { name: Payout.name, schema: PayoutSchema },
      { name: Enrollment.name, schema: EnrollmentSchema },
      { name: Member.name, schema: MemberSchema },
      { name: FundReservation.name, schema: FundReservationSchema },
      { name: Counter.name, schema: CounterSchema },
    ]),
  ],
  controllers: [PayoutsController],
  providers: [PayoutsService],
  exports: [PayoutsService],
})
export class PayoutsModule {}
