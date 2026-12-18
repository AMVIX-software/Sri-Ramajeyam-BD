import { Global, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Counter, CounterSchema } from '@/common/schemas/counter.schema';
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
import { Enrollment, EnrollmentSchema } from '@/modules/enrollments/schemas/enrollment.schema';
import {
  FundingSource,
  FundingSourceSchema,
} from '@/modules/funding-sources/schemas/funding-source.schema';
import {
  MaturitySettlement,
  MaturitySettlementSchema,
} from '@/modules/maturity-settlements/schemas/maturity-settlement.schema';
import {
  MonthlyObligation,
  MonthlyObligationSchema,
} from '@/modules/obligations/schemas/monthly-obligation.schema';
import {
  PaymentAllocation,
  PaymentAllocationSchema,
} from '@/modules/payments/schemas/payment-allocation.schema';
import { Payment, PaymentSchema } from '@/modules/payments/schemas/payment.schema';
import {
  PayoutRequest,
  PayoutRequestSchema,
} from '@/modules/payout-requests/schemas/payout-request.schema';
import { Payout, PayoutSchema } from '@/modules/payouts/schemas/payout.schema';
import { PdfRendererService } from '@/modules/exports/pdf/pdf-renderer.service';
import { DashboardSnapshotService } from '@/modules/reports/services/dashboard-snapshot.service';
import { ReportingFoundationService } from '@/modules/reports/services/reporting-foundation.service';

const REPORTING_MODELS = MongooseModule.forFeature([
  { name: Counter.name, schema: CounterSchema },
  { name: Enrollment.name, schema: EnrollmentSchema },
  { name: MonthlyObligation.name, schema: MonthlyObligationSchema },
  { name: Payment.name, schema: PaymentSchema },
  { name: PaymentAllocation.name, schema: PaymentAllocationSchema },
  { name: PayoutRequest.name, schema: PayoutRequestSchema },
  { name: Payout.name, schema: PayoutSchema },
  { name: MaturitySettlement.name, schema: MaturitySettlementSchema },
  { name: FundingSource.name, schema: FundingSourceSchema },
  { name: BorrowingReceipt.name, schema: BorrowingReceiptSchema },
  { name: BorrowingInterestDue.name, schema: BorrowingInterestDueSchema },
  { name: InterestPayment.name, schema: InterestPaymentSchema },
  { name: InterestPaymentAllocation.name, schema: InterestPaymentAllocationSchema },
  { name: PrincipalRepayment.name, schema: PrincipalRepaymentSchema },
]);

@Global()
@Module({
  imports: [REPORTING_MODELS],
  providers: [ReportingFoundationService, DashboardSnapshotService, PdfRendererService],
  exports: [
    REPORTING_MODELS,
    ReportingFoundationService,
    DashboardSnapshotService,
    PdfRendererService,
  ],
})
export class ReportingFoundationModule {}
