import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Counter, CounterSchema } from '@/common/schemas/counter.schema';
import { AuditModule } from '@/modules/audit/audit.module';
import {
  FundReservation,
  FundReservationSchema,
} from '@/modules/fund-reservations/schemas/fund-reservation.schema';
import { Group, GroupSchema } from '@/modules/groups/schemas/group.schema';
import { LedgerController } from '@/modules/ledger/ledger.controller';
import { LedgerService } from '@/modules/ledger/ledger.service';
import {
  FinancialLedger,
  FinancialLedgerSchema,
} from '@/modules/ledger/schemas/financial-ledger.schema';
import {
  MonthlyObligation,
  MonthlyObligationSchema,
} from '@/modules/obligations/schemas/monthly-obligation.schema';

@Module({
  imports: [
    AuditModule,
    MongooseModule.forFeature([
      { name: FinancialLedger.name, schema: FinancialLedgerSchema },
      { name: Group.name, schema: GroupSchema },
      { name: MonthlyObligation.name, schema: MonthlyObligationSchema },
      { name: FundReservation.name, schema: FundReservationSchema },
      { name: Counter.name, schema: CounterSchema },
    ]),
  ],
  controllers: [LedgerController],
  providers: [LedgerService],
  exports: [LedgerService],
})
export class LedgerModule {}
