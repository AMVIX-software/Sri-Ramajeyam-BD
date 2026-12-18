import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '@/modules/auth/auth.module';
import { Enrollment, EnrollmentSchema } from '@/modules/enrollments/schemas/enrollment.schema';
import {
  FundChitEnrollment,
  FundChitEnrollmentSchema,
} from '@/modules/fund-chit/enrollments/schemas/fund-chit-enrollment.schema';
import {
  MaturitySettlement,
  MaturitySettlementSchema,
} from '@/modules/maturity-settlements/schemas/maturity-settlement.schema';
import { Member, MemberSchema } from '@/modules/members/schemas/member.schema';
import { Payment, PaymentSchema } from '@/modules/payments/schemas/payment.schema';
import {
  PayoutRequest,
  PayoutRequestSchema,
} from '@/modules/payout-requests/schemas/payout-request.schema';
import { Payout, PayoutSchema } from '@/modules/payouts/schemas/payout.schema';
import { RealtimeEventsService } from '@/modules/realtime/realtime-events.service';
import { RealtimeGateway } from '@/modules/realtime/realtime.gateway';
import { UsersModule } from '@/modules/users/users.module';

@Module({
  imports: [
    AuthModule,
    UsersModule,
    JwtModule.register({}),
    MongooseModule.forFeature([
      { name: Member.name, schema: MemberSchema },
      { name: Enrollment.name, schema: EnrollmentSchema },
      { name: FundChitEnrollment.name, schema: FundChitEnrollmentSchema },
      { name: Payment.name, schema: PaymentSchema },
      { name: PayoutRequest.name, schema: PayoutRequestSchema },
      { name: Payout.name, schema: PayoutSchema },
      { name: MaturitySettlement.name, schema: MaturitySettlementSchema },
    ]),
  ],
  providers: [RealtimeGateway, RealtimeEventsService],
  exports: [RealtimeGateway],
})
export class RealtimeModule {}
