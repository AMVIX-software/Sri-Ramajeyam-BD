import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { MongooseModule } from '@nestjs/mongoose';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { JwtAuthGuard } from '@/common/guards/jwt-auth.guard';
import { RolesGuard } from '@/common/guards/roles.guard';
import { BusinessClockModule } from '@/common/services/business-clock.module';
import { appConfig } from '@/config/app.config';
import { databaseConfig } from '@/config/database.config';
import { validateEnv } from '@/config/env.validation';
import { AnnouncementsModule } from '@/modules/announcements/announcements.module';
import { AuditModule } from '@/modules/audit/audit.module';
import { AuthModule } from '@/modules/auth/auth.module';
import { BorrowingInterestModule } from '@/modules/borrowing-interest/borrowing-interest.module';
import { BorrowingRepaymentsModule } from '@/modules/borrowing-repayments/borrowing-repayments.module';
import { BorrowingsModule } from '@/modules/borrowings/borrowings.module';
import { CollectionsModule } from '@/modules/collections/collections.module';
import { DashboardModule } from '@/modules/dashboard/dashboard.module';
import { EnrollmentsModule } from '@/modules/enrollments/enrollments.module';
import { ExportsModule } from '@/modules/exports/exports.module';
import { FundChitModule } from '@/modules/fund-chit/fund-chit.module';
import { FundReservationsModule } from '@/modules/fund-reservations/fund-reservations.module';
import { FundingSourcesModule } from '@/modules/funding-sources/funding-sources.module';
import { GroupsModule } from '@/modules/groups/groups.module';
import { HealthModule } from '@/modules/health/health.module';
import { InterGroupFundingModule } from '@/modules/inter-group-funding/inter-group-funding.module';
import { LedgerModule } from '@/modules/ledger/ledger.module';
import { MaturitySettlementsModule } from '@/modules/maturity-settlements/maturity-settlements.module';
import { MembersModule } from '@/modules/members/members.module';
import { NotificationsModule } from '@/modules/notifications/notifications.module';
import { ObligationsModule } from '@/modules/obligations/obligations.module';
import { PaymentsModule } from '@/modules/payments/payments.module';
import { PayoutRequestsModule } from '@/modules/payout-requests/payout-requests.module';
import { PayoutsModule } from '@/modules/payouts/payouts.module';
import { RealtimeModule } from '@/modules/realtime/realtime.module';
import { ReceiptsModule } from '@/modules/receipts/receipts.module';
import { ReportsModule } from '@/modules/reports/reports.module';
import { ReportingFoundationModule } from '@/modules/reports/reporting-foundation.module';
import { SettingsModule } from '@/modules/settings/settings.module';
import { StatementsModule } from '@/modules/statements/statements.module';
import { UsersModule } from '@/modules/users/users.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [appConfig, databaseConfig],
      validate: validateEnv,
    }),
    MongooseModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        uri: configService.get<string>('database.uri'),
        lazyConnection: configService.get<string>('app.nodeEnv') !== 'production',
        serverSelectionTimeoutMS: 5000,
        connectTimeoutMS: 10000,
        socketTimeoutMS: 45000,
        maxPoolSize: 20,
        // Never accept invalid TLS certificates (also enforced for production URIs in env validation).
        tlsAllowInvalidCertificates: false,
      }),
    }),
    ThrottlerModule.forRoot([
      {
        ttl: 60000,
        limit: 100,
      },
    ]),
    BusinessClockModule,
    HealthModule,
    UsersModule,
    AuthModule,
    MembersModule,
    GroupsModule,
    EnrollmentsModule,
    AuditModule,
    LedgerModule,
    ObligationsModule,
    ReceiptsModule,
    PaymentsModule,
    CollectionsModule,
    FundReservationsModule,
    PayoutsModule,
    PayoutRequestsModule,
    MaturitySettlementsModule,
    FundingSourcesModule,
    BorrowingsModule,
    BorrowingInterestModule,
    BorrowingRepaymentsModule,
    InterGroupFundingModule,
    FundChitModule,
    ReportingFoundationModule,
    DashboardModule,
    ReportsModule,
    StatementsModule,
    ExportsModule,
    SettingsModule,
    NotificationsModule,
    AnnouncementsModule,
    RealtimeModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: RolesGuard,
    },
  ],
})
export class AppModule {}
