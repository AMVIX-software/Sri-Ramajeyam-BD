import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Counter, CounterSchema } from '@/common/schemas/counter.schema';
import { AuditModule } from '@/modules/audit/audit.module';
import { BorrowingsModule } from '@/modules/borrowings/borrowings.module';
import { EnrollmentsModule } from '@/modules/enrollments/enrollments.module';
import { Enrollment, EnrollmentSchema } from '@/modules/enrollments/schemas/enrollment.schema';
import { FundReservationsModule } from '@/modules/fund-reservations/fund-reservations.module';
import { GroupsController } from '@/modules/groups/groups.controller';
import { GroupsService } from '@/modules/groups/groups.service';
import { Group, GroupSchema } from '@/modules/groups/schemas/group.schema';
import { LedgerModule } from '@/modules/ledger/ledger.module';
import { Member, MemberSchema } from '@/modules/members/schemas/member.schema';

@Module({
  imports: [
    AuditModule,
    LedgerModule,
    FundReservationsModule,
    BorrowingsModule,
    EnrollmentsModule,
    MongooseModule.forFeature([
      { name: Group.name, schema: GroupSchema },
      { name: Enrollment.name, schema: EnrollmentSchema },
      { name: Member.name, schema: MemberSchema },
      { name: Counter.name, schema: CounterSchema },
    ]),
  ],
  controllers: [GroupsController],
  providers: [GroupsService],
  exports: [GroupsService],
})
export class GroupsModule {}
