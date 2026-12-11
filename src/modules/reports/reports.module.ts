import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import {
  BorrowingInterestDue,
  BorrowingInterestDueSchema,
} from '@/modules/borrowing-interest/schemas/borrowing-interest-due.schema';
import {
  InterestPaymentAllocation,
  InterestPaymentAllocationSchema,
} from '@/modules/borrowing-interest/schemas/interest-payment-allocation.schema';
import {
  InterestPayment,
  InterestPaymentSchema,
} from '@/modules/borrowing-interest/schemas/interest-payment.schema';
import {
  PrincipalRepayment,
  PrincipalRepaymentSchema,
} from '@/modules/borrowing-repayments/schemas/principal-repayment.schema';
import {
  BorrowingReceipt,
  BorrowingReceiptSchema,
} from '@/modules/borrowings/schemas/borrowing-receipt.schema';
import { Borrowing, BorrowingSchema } from '@/modules/borrowings/schemas/borrowing.schema';
import { FundChitModule } from '@/modules/fund-chit/fund-chit.module';
import {
  FundingSource,
  FundingSourceSchema,
} from '@/modules/funding-sources/schemas/funding-source.schema';
import { Group, GroupSchema } from '@/modules/groups/schemas/group.schema';
import { LedgerModule } from '@/modules/ledger/ledger.module';
import {
  FinancialLedger,
  FinancialLedgerSchema,
} from '@/modules/ledger/schemas/financial-ledger.schema';
import { Receipt, ReceiptSchema } from '@/modules/receipts/schemas/receipt.schema';
import { FinancialReportsService } from '@/modules/reports/financial/financial-reports.service';
import { FundChitReportsFacadeService } from '@/modules/reports/fund-chit/fund-chit-reports-facade.service';
import { ReconciliationService } from '@/modules/reports/reconciliation/reconciliation.service';
import { RegularChitReportsService } from '@/modules/reports/regular-chit/regular-chit-reports.service';
import { ReportingFoundationModule } from '@/modules/reports/reporting-foundation.module';
import { ReportsController } from '@/modules/reports/reports.controller';
import { ReportsService } from '@/modules/reports/reports.service';

@Module({
  imports: [
    LedgerModule,
    FundChitModule,
    ReportingFoundationModule,
    MongooseModule.forFeature([
      { name: Borrowing.name, schema: BorrowingSchema },
      { name: BorrowingReceipt.name, schema: BorrowingReceiptSchema },
      { name: BorrowingInterestDue.name, schema: BorrowingInterestDueSchema },
      { name: InterestPayment.name, schema: InterestPaymentSchema },
      { name: InterestPaymentAllocation.name, schema: InterestPaymentAllocationSchema },
      { name: PrincipalRepayment.name, schema: PrincipalRepaymentSchema },
      { name: FundingSource.name, schema: FundingSourceSchema },
      { name: Group.name, schema: GroupSchema },
      { name: FinancialLedger.name, schema: FinancialLedgerSchema },
      { name: Receipt.name, schema: ReceiptSchema },
    ]),
  ],
  controllers: [ReportsController],
  providers: [
    ReportsService,
    RegularChitReportsService,
    FundChitReportsFacadeService,
    FinancialReportsService,
    ReconciliationService,
  ],
  exports: [
    ReportsService,
    RegularChitReportsService,
    FundChitReportsFacadeService,
    FinancialReportsService,
    ReconciliationService,
  ],
})
export class ReportsModule {}
