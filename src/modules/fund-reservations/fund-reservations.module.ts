import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Counter, CounterSchema } from '@/common/schemas/counter.schema';
import { AuditModule } from '@/modules/audit/audit.module';
import { FundReservationsService } from '@/modules/fund-reservations/fund-reservations.service';
import {
  FundReservation,
  FundReservationSchema,
} from '@/modules/fund-reservations/schemas/fund-reservation.schema';
import { LedgerModule } from '@/modules/ledger/ledger.module';

@Module({
  imports: [
    AuditModule,
    LedgerModule,
    MongooseModule.forFeature([
      { name: FundReservation.name, schema: FundReservationSchema },
      { name: Counter.name, schema: CounterSchema },
    ]),
  ],
  providers: [FundReservationsService],
  exports: [FundReservationsService],
})
export class FundReservationsModule {}
