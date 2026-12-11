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
import { Group, GroupSchema } from '@/modules/groups/schemas/group.schema';
import { LedgerModule } from '@/modules/ledger/ledger.module';
import { MaturitySettlementsController } from '@/modules/maturity-settlements/maturity-settlements.controller';
import { MaturitySettlementsService } from '@/modules/maturity-settlements/maturity-settlements.service';
import {
  MaturitySettlement,
  MaturitySettlementSchema,
} from '@/modules/maturity-settlements/schemas/maturity-settlement.schema';
import { Member, MemberSchema } from '@/modules/members/schemas/member.schema';
import { ObligationsModule } from '@/modules/obligations/obligations.module';
import {
  PaymentIdempotency,
  PaymentIdempotencySchema,
} from '@/modules/payments/schemas/payment-idempotency.schema';
import {
  PayoutRequest,
  PayoutRequestSchema,
} from '@/modules/payout-requests/schemas/payout-request.schema';
import { PayoutsModule } from '@/modules/payouts/payouts.module';

@Module({
  imports: [
    AuditModule,
    LedgerModule,
    FundReservationsModule,
    ObligationsModule,
    PayoutsModule,
    MongooseModule.forFeature([
      { name: MaturitySettlement.name, schema: MaturitySettlementSchema },
      { name: Group.name, schema: GroupSchema },
      { name: Enrollment.name, schema: EnrollmentSchema },
      { name: Member.name, schema: MemberSchema },
      { name: PayoutRequest.name, schema: PayoutRequestSchema },
      { name: FundReservation.name, schema: FundReservationSchema },
      { name: PaymentIdempotency.name, schema: PaymentIdempotencySchema },
      { name: Counter.name, schema: CounterSchema },
    ]),
  ],
  controllers: [MaturitySettlementsController],
  providers: [MaturitySettlementsService],
  exports: [MaturitySettlementsService],
})
export class MaturitySettlementsModule {}
