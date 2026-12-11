import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { CollectionsController } from '@/modules/collections/collections.controller';
import { CollectionsService } from '@/modules/collections/collections.service';
import { Enrollment, EnrollmentSchema } from '@/modules/enrollments/schemas/enrollment.schema';
import { Group, GroupSchema } from '@/modules/groups/schemas/group.schema';
import { Member, MemberSchema } from '@/modules/members/schemas/member.schema';
import {
  MonthlyObligation,
  MonthlyObligationSchema,
} from '@/modules/obligations/schemas/monthly-obligation.schema';
import { Payment, PaymentSchema } from '@/modules/payments/schemas/payment.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: MonthlyObligation.name, schema: MonthlyObligationSchema },
      { name: Payment.name, schema: PaymentSchema },
      { name: Member.name, schema: MemberSchema },
      { name: Group.name, schema: GroupSchema },
      { name: Enrollment.name, schema: EnrollmentSchema },
    ]),
  ],
  controllers: [CollectionsController],
  providers: [CollectionsService],
  exports: [CollectionsService],
})
export class CollectionsModule {}
