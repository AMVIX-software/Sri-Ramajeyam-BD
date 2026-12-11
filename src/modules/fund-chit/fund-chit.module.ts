import { Module } from '@nestjs/common';
import { BenefitApprovalsModule } from '@/modules/fund-chit/benefit-approvals/benefit-approvals.module';
import { FundChitCalendarModule } from '@/modules/fund-chit/calendar/fund-chit-calendar.module';
import { FundChitCollectionsModule } from '@/modules/fund-chit/collections/fund-chit-collections.module';
import { FundChitCommonModule } from '@/modules/fund-chit/common/fund-chit-common.module';
import { EarlyExitModule } from '@/modules/fund-chit/early-exit/early-exit.module';
import { FundChitEnrollmentsModule } from '@/modules/fund-chit/enrollments/fund-chit-enrollments.module';
import { FundChitExpensesModule } from '@/modules/fund-chit/expenses/fund-chit-expenses.module';
import { FundAgreementsModule } from '@/modules/fund-chit/fund-agreements/fund-agreements.module';
import { FundDistributionsModule } from '@/modules/fund-chit/fund-distributions/fund-distributions.module';
import { FundInterestModule } from '@/modules/fund-chit/fund-interest/fund-interest.module';
import { FundRequestsModule } from '@/modules/fund-chit/fund-requests/fund-requests.module';
import { FundChitGroupsModule } from '@/modules/fund-chit/groups/fund-chit-groups.module';
import { FundChitObligationsModule } from '@/modules/fund-chit/obligations/fund-chit-obligations.module';
import { FundChitPenaltiesModule } from '@/modules/fund-chit/penalties/fund-chit-penalties.module';
import { FundPrincipalRepaymentsModule } from '@/modules/fund-chit/principal-repayments/fund-principal-repayments.module';
import { FundChitReportsModule } from '@/modules/fund-chit/reports/fund-chit-reports.module';
import { SavingsInterestModule } from '@/modules/fund-chit/savings-interest/savings-interest.module';
import { FundChitSettlementsModule } from '@/modules/fund-chit/settlements/fund-chit-settlements.module';
import { FundChitTermsModule } from '@/modules/fund-chit/terms/fund-chit-terms.module';

@Module({
  imports: [
    FundChitCommonModule,
    FundChitGroupsModule,
    FundChitCalendarModule,
    FundChitTermsModule,
    FundChitEnrollmentsModule,
    FundChitObligationsModule,
    FundChitCollectionsModule,
    FundChitPenaltiesModule,
    FundRequestsModule,
    FundAgreementsModule,
    FundDistributionsModule,
    FundInterestModule,
    FundPrincipalRepaymentsModule,
    SavingsInterestModule,
    BenefitApprovalsModule,
    FundChitSettlementsModule,
    EarlyExitModule,
    FundChitExpensesModule,
    FundChitReportsModule,
  ],
  exports: [FundChitCommonModule, FundChitReportsModule],
})
export class FundChitModule {}
