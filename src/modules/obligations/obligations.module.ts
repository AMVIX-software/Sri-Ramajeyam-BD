import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Counter, CounterSchema } from '@/common/schemas/counter.schema';
import { AuditModule } from '@/modules/audit/audit.module';
import { Enrollment, EnrollmentSchema } from '@/modules/enrollments/schemas/enrollment.schema';
import { Group, GroupSchema } from '@/modules/groups/schemas/group.schema';
import { Member, MemberSchema } from '@/modules/members/schemas/member.schema';
import { ObligationsController } from '@/modules/obligations/obligations.controller';
import { ObligationsService } from '@/modules/obligations/obligations.service';
import {
  MonthlyObligation,
  MonthlyObligationSchema,
} from '@/modules/obligations/schemas/monthly-obligation.schema';

@Module({
  imports: [
    AuditModule,
    MongooseModule.forFeature([
      { name: MonthlyObligation.name, schema: MonthlyObligationSchema },
      { name: Group.name, schema: GroupSchema },
      { name: Enrollment.name, schema: EnrollmentSchema },
      { name: Member.name, schema: MemberSchema },
      { name: Counter.name, schema: CounterSchema },
    ]),
  ],
  controllers: [ObligationsController],
  providers: [ObligationsService],
  exports: [ObligationsService],
})
export class ObligationsModule {}
