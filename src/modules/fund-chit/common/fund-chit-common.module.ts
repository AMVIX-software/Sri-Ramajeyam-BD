import { Global, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Counter, CounterSchema } from '@/common/schemas/counter.schema';
import { BusinessClockModule } from '@/common/services/business-clock.module';
import { AuditModule } from '@/modules/audit/audit.module';
import { Borrowing, BorrowingSchema } from '@/modules/borrowings/schemas/borrowing.schema';
import {
  FundChitBenefitApproval,
  FundChitBenefitApprovalSchema,
} from '@/modules/fund-chit/benefit-approvals/schemas/fund-chit-benefit-approval.schema';
import {
  FundChitCycle,
  FundChitCycleSchema,
} from '@/modules/fund-chit/calendar/schemas/fund-chit-cycle.schema';
import {
  FundChitPaymentAllocation,
  FundChitPaymentAllocationSchema,
} from '@/modules/fund-chit/collections/schemas/fund-chit-payment-allocation.schema';
import {
  FundChitPayment,
  FundChitPaymentSchema,
} from '@/modules/fund-chit/collections/schemas/fund-chit-payment.schema';
import { FundChitCommonService } from '@/modules/fund-chit/common/services/fund-chit-common.service';
import {
  FundChitEarlyExitRequest,
  FundChitEarlyExitRequestSchema,
} from '@/modules/fund-chit/early-exit/schemas/fund-chit-early-exit-request.schema';
import {
  FundChitEnrollment,
  FundChitEnrollmentSchema,
} from '@/modules/fund-chit/enrollments/schemas/fund-chit-enrollment.schema';
import {
  FundChitExpense,
  FundChitExpenseSchema,
} from '@/modules/fund-chit/expenses/schemas/fund-chit-expense.schema';
import {
  FundAgreementVersion,
  FundAgreementVersionSchema,
} from '@/modules/fund-chit/fund-agreements/schemas/fund-agreement-version.schema';
import {
  FundAgreement,
  FundAgreementSchema,
} from '@/modules/fund-chit/fund-agreements/schemas/fund-agreement.schema';
import {
  FundDisbursement,
  FundDisbursementSchema,
} from '@/modules/fund-chit/fund-distributions/schemas/fund-disbursement.schema';
import {
  FundInterestDue,
  FundInterestDueSchema,
} from '@/modules/fund-chit/fund-interest/schemas/fund-interest-due.schema';
import {
  FundInterestPaymentAllocation,
  FundInterestPaymentAllocationSchema,
} from '@/modules/fund-chit/fund-interest/schemas/fund-interest-payment-allocation.schema';
import {
  FundInterestPayment,
  FundInterestPaymentSchema,
} from '@/modules/fund-chit/fund-interest/schemas/fund-interest-payment.schema';
import {
  FundRequest,
  FundRequestSchema,
} from '@/modules/fund-chit/fund-requests/schemas/fund-request.schema';
import {
  FundChitGroup,
  FundChitGroupSchema,
} from '@/modules/fund-chit/groups/schemas/fund-chit-group.schema';
import {
  FundChitObligation,
  FundChitObligationSchema,
} from '@/modules/fund-chit/obligations/schemas/fund-chit-obligation.schema';
import {
  FundChitPenaltyAdjustment,
  FundChitPenaltyAdjustmentSchema,
} from '@/modules/fund-chit/penalties/schemas/fund-chit-penalty-adjustment.schema';
import {
  FundChitPenaltyConfiguration,
  FundChitPenaltyConfigurationSchema,
} from '@/modules/fund-chit/penalties/schemas/fund-chit-penalty-configuration.schema';
import {
  FundChitPenaltyPayment,
  FundChitPenaltyPaymentSchema,
} from '@/modules/fund-chit/penalties/schemas/fund-chit-penalty-payment.schema';
import {
  FundChitPenalty,
  FundChitPenaltySchema,
} from '@/modules/fund-chit/penalties/schemas/fund-chit-penalty.schema';
import {
  FundPrincipalRepayment,
  FundPrincipalRepaymentSchema,
} from '@/modules/fund-chit/principal-repayments/schemas/fund-principal-repayment.schema';
import {
  FundChitMaturityCalculation,
  FundChitMaturityCalculationSchema,
} from '@/modules/fund-chit/savings-interest/schemas/fund-chit-maturity-calculation.schema';
import {
  FundChitSettlementPayment,
  FundChitSettlementPaymentSchema,
} from '@/modules/fund-chit/settlements/schemas/fund-chit-settlement-payment.schema';
import {
  FundChitSettlement,
  FundChitSettlementSchema,
} from '@/modules/fund-chit/settlements/schemas/fund-chit-settlement.schema';
import {
  FundChitTerm,
  FundChitTermSchema,
} from '@/modules/fund-chit/terms/schemas/fund-chit-term.schema';
import {
  FundReservation,
  FundReservationSchema,
} from '@/modules/fund-reservations/schemas/fund-reservation.schema';
import { Group, GroupSchema } from '@/modules/groups/schemas/group.schema';
import { LedgerModule } from '@/modules/ledger/ledger.module';
import {
  FinancialLedger,
  FinancialLedgerSchema,
} from '@/modules/ledger/schemas/financial-ledger.schema';
import { Member, MemberSchema } from '@/modules/members/schemas/member.schema';
import {
  PaymentIdempotency,
  PaymentIdempotencySchema,
} from '@/modules/payments/schemas/payment-idempotency.schema';
import { ReceiptsModule } from '@/modules/receipts/receipts.module';
import { Receipt, ReceiptSchema } from '@/modules/receipts/schemas/receipt.schema';

const FUND_CHIT_MODELS = MongooseModule.forFeature([
  { name: FundChitGroup.name, schema: FundChitGroupSchema },
  { name: FundChitTerm.name, schema: FundChitTermSchema },
  { name: FundChitCycle.name, schema: FundChitCycleSchema },
  { name: FundChitEnrollment.name, schema: FundChitEnrollmentSchema },
  { name: FundChitObligation.name, schema: FundChitObligationSchema },
  { name: FundChitPayment.name, schema: FundChitPaymentSchema },
  { name: FundChitPaymentAllocation.name, schema: FundChitPaymentAllocationSchema },
  { name: FundChitPenalty.name, schema: FundChitPenaltySchema },
  { name: FundChitPenaltyAdjustment.name, schema: FundChitPenaltyAdjustmentSchema },
  { name: FundChitPenaltyConfiguration.name, schema: FundChitPenaltyConfigurationSchema },
  { name: FundChitPenaltyPayment.name, schema: FundChitPenaltyPaymentSchema },
  { name: FundRequest.name, schema: FundRequestSchema },
  { name: FundAgreement.name, schema: FundAgreementSchema },
  { name: FundAgreementVersion.name, schema: FundAgreementVersionSchema },
  { name: FundDisbursement.name, schema: FundDisbursementSchema },
  { name: FundInterestDue.name, schema: FundInterestDueSchema },
  { name: FundInterestPayment.name, schema: FundInterestPaymentSchema },
  { name: FundInterestPaymentAllocation.name, schema: FundInterestPaymentAllocationSchema },
  { name: FundPrincipalRepayment.name, schema: FundPrincipalRepaymentSchema },
  { name: FundChitMaturityCalculation.name, schema: FundChitMaturityCalculationSchema },
  { name: FundChitBenefitApproval.name, schema: FundChitBenefitApprovalSchema },
  { name: FundChitSettlement.name, schema: FundChitSettlementSchema },
  { name: FundChitSettlementPayment.name, schema: FundChitSettlementPaymentSchema },
  { name: FundChitEarlyExitRequest.name, schema: FundChitEarlyExitRequestSchema },
  { name: FundChitExpense.name, schema: FundChitExpenseSchema },
  { name: Group.name, schema: GroupSchema },
  { name: Member.name, schema: MemberSchema },
  { name: Counter.name, schema: CounterSchema },
  { name: PaymentIdempotency.name, schema: PaymentIdempotencySchema },
  { name: Borrowing.name, schema: BorrowingSchema },
  { name: FinancialLedger.name, schema: FinancialLedgerSchema },
  { name: Receipt.name, schema: ReceiptSchema },
  { name: FundReservation.name, schema: FundReservationSchema },
]);

@Global()
@Module({
  imports: [FUND_CHIT_MODELS, BusinessClockModule, AuditModule, LedgerModule, ReceiptsModule],
  providers: [FundChitCommonService],
  exports: [
    FUND_CHIT_MODELS,
    BusinessClockModule,
    AuditModule,
    LedgerModule,
    ReceiptsModule,
    FundChitCommonService,
  ],
})
export class FundChitCommonModule {}
