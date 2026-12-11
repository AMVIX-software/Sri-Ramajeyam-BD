import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Enrollment, EnrollmentSchema } from '@/modules/enrollments/schemas/enrollment.schema';
import {
  FundChitEnrollment,
  FundChitEnrollmentSchema,
} from '@/modules/fund-chit/enrollments/schemas/fund-chit-enrollment.schema';
import {
  FundInterestDue,
  FundInterestDueSchema,
} from '@/modules/fund-chit/fund-interest/schemas/fund-interest-due.schema';
import {
  FundChitObligation,
  FundChitObligationSchema,
} from '@/modules/fund-chit/obligations/schemas/fund-chit-obligation.schema';
import {
  FundChitPenalty,
  FundChitPenaltySchema,
} from '@/modules/fund-chit/penalties/schemas/fund-chit-penalty.schema';
import {
  MaturitySettlement,
  MaturitySettlementSchema,
} from '@/modules/maturity-settlements/schemas/maturity-settlement.schema';
import { Member, MemberSchema } from '@/modules/members/schemas/member.schema';
import { NotificationsController } from '@/modules/notifications/notifications.controller';
import { NotificationsService } from '@/modules/notifications/notifications.service';
import {
  Notification,
  NotificationSchema,
} from '@/modules/notifications/schemas/notification.schema';
import { NotificationEventsService } from '@/modules/notifications/services/notification-events.service';
import {
  MonthlyObligation,
  MonthlyObligationSchema,
} from '@/modules/obligations/schemas/monthly-obligation.schema';
import { Payment, PaymentSchema } from '@/modules/payments/schemas/payment.schema';
import {
  PayoutRequest,
  PayoutRequestSchema,
} from '@/modules/payout-requests/schemas/payout-request.schema';
import { Payout, PayoutSchema } from '@/modules/payouts/schemas/payout.schema';
import {
  UserPreference,
  UserPreferenceSchema,
} from '@/modules/settings/schemas/user-preference.schema';
import { User, UserSchema } from '@/modules/users/schemas/user.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Notification.name, schema: NotificationSchema },
      { name: UserPreference.name, schema: UserPreferenceSchema },
      { name: User.name, schema: UserSchema },
      { name: Member.name, schema: MemberSchema },
      { name: Enrollment.name, schema: EnrollmentSchema },
      { name: FundChitEnrollment.name, schema: FundChitEnrollmentSchema },
      { name: MonthlyObligation.name, schema: MonthlyObligationSchema },
      { name: FundChitObligation.name, schema: FundChitObligationSchema },
      { name: FundInterestDue.name, schema: FundInterestDueSchema },
      { name: FundChitPenalty.name, schema: FundChitPenaltySchema },
      { name: Payment.name, schema: PaymentSchema },
      { name: PayoutRequest.name, schema: PayoutRequestSchema },
      { name: Payout.name, schema: PayoutSchema },
      { name: MaturitySettlement.name, schema: MaturitySettlementSchema },
    ]),
  ],
  controllers: [NotificationsController],
  providers: [NotificationsService, NotificationEventsService],
  exports: [NotificationsService],
})
export class NotificationsModule {}
