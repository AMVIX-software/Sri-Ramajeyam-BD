import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  BorrowingInterestDue,
  BorrowingInterestDueDocument,
} from '@/modules/borrowing-interest/schemas/borrowing-interest-due.schema';
import {
  InterestPaymentAllocation,
  InterestPaymentAllocationDocument,
} from '@/modules/borrowing-interest/schemas/interest-payment-allocation.schema';
import {
  InterestPayment,
  InterestPaymentDocument,
} from '@/modules/borrowing-interest/schemas/interest-payment.schema';
import {
  PrincipalRepayment,
  PrincipalRepaymentDocument,
} from '@/modules/borrowing-repayments/schemas/principal-repayment.schema';
import {
  BorrowingReceipt,
  BorrowingReceiptDocument,
} from '@/modules/borrowings/schemas/borrowing-receipt.schema';
import { Borrowing, BorrowingDocument } from '@/modules/borrowings/schemas/borrowing.schema';
import {
  FundChitPaymentAllocation,
  FundChitPaymentAllocationDocument,
} from '@/modules/fund-chit/collections/schemas/fund-chit-payment-allocation.schema';
import {
  FundChitPayment,
  FundChitPaymentDocument,
} from '@/modules/fund-chit/collections/schemas/fund-chit-payment.schema';
import {
  FundAgreement,
  FundAgreementDocument,
} from '@/modules/fund-chit/fund-agreements/schemas/fund-agreement.schema';
import {
  FundDisbursement,
  FundDisbursementDocument,
} from '@/modules/fund-chit/fund-distributions/schemas/fund-disbursement.schema';
import {
  FundInterestDue,
  FundInterestDueDocument,
} from '@/modules/fund-chit/fund-interest/schemas/fund-interest-due.schema';
import {
  FundInterestPaymentAllocation,
  FundInterestPaymentAllocationDocument,
} from '@/modules/fund-chit/fund-interest/schemas/fund-interest-payment-allocation.schema';
import {
  FundInterestPayment,
  FundInterestPaymentDocument,
} from '@/modules/fund-chit/fund-interest/schemas/fund-interest-payment.schema';
import {
  FundChitObligation,
  FundChitObligationDocument,
} from '@/modules/fund-chit/obligations/schemas/fund-chit-obligation.schema';
import {
  FundChitPenaltyAdjustment,
  FundChitPenaltyAdjustmentDocument,
} from '@/modules/fund-chit/penalties/schemas/fund-chit-penalty-adjustment.schema';
import {
  FundChitPenalty,
  FundChitPenaltyDocument,
} from '@/modules/fund-chit/penalties/schemas/fund-chit-penalty.schema';
import {
  FundPrincipalRepayment,
  FundPrincipalRepaymentDocument,
} from '@/modules/fund-chit/principal-repayments/schemas/fund-principal-repayment.schema';
import {
  FundChitSettlementPayment,
  FundChitSettlementPaymentDocument,
} from '@/modules/fund-chit/settlements/schemas/fund-chit-settlement-payment.schema';
import {
  FundChitSettlement,
  FundChitSettlementDocument,
} from '@/modules/fund-chit/settlements/schemas/fund-chit-settlement.schema';
import { AccountCode, LedgerTransactionType } from '@/modules/ledger/enums/ledger.enum';
import {
  FinancialLedger,
  FinancialLedgerDocument,
} from '@/modules/ledger/schemas/financial-ledger.schema';
import {
  MonthlyObligation,
  MonthlyObligationDocument,
} from '@/modules/obligations/schemas/monthly-obligation.schema';
import { PaymentStatus } from '@/modules/payments/enums/payment.enum';
import {
  PaymentAllocation,
  PaymentAllocationDocument,
} from '@/modules/payments/schemas/payment-allocation.schema';
import { Payment, PaymentDocument } from '@/modules/payments/schemas/payment.schema';
import { Payout, PayoutDocument } from '@/modules/payouts/schemas/payout.schema';
import { Receipt, ReceiptDocument } from '@/modules/receipts/schemas/receipt.schema';
import { CommonReportQueryDto } from '@/modules/reports/dto/common-report-query.dto';
import { ReconciliationSeverity } from '@/modules/reports/enums/report.enum';
import { ReportingFoundationService } from '@/modules/reports/services/reporting-foundation.service';
import { ReportEnvelope } from '@/modules/reports/types/report-metadata.types';

export interface ReconciliationFinding {
  checkType: string;
  severity: ReconciliationSeverity;
  entityType: string;
  entityId: string;
  groupId: string | null;
  termId: string | null;
  expectedAmountPaise: number;
  actualAmountPaise: number;
  differencePaise: number;
  description: string;
  relatedTransactionReferences: string[];
  recommendedInvestigationAction: string;
}

@Injectable()
export class ReconciliationService {
  constructor(
    private readonly foundation: ReportingFoundationService,
    @InjectModel(MonthlyObligation.name)
    private readonly regOblModel: Model<MonthlyObligationDocument>,
    @InjectModel(Payment.name) private readonly regPayModel: Model<PaymentDocument>,
    @InjectModel(PaymentAllocation.name)
    private readonly regAllocModel: Model<PaymentAllocationDocument>,
    @InjectModel(Payout.name) private readonly regPayoutModel: Model<PayoutDocument>,
    @InjectModel(FinancialLedger.name)
    private readonly ledgerModel: Model<FinancialLedgerDocument>,
    @InjectModel(Receipt.name) private readonly receiptModel: Model<ReceiptDocument>,
    @InjectModel(Borrowing.name) private readonly borrowingModel: Model<BorrowingDocument>,
    @InjectModel(BorrowingReceipt.name)
    private readonly borrowingReceiptModel: Model<BorrowingReceiptDocument>,
    @InjectModel(PrincipalRepayment.name)
    private readonly borrowingRepayModel: Model<PrincipalRepaymentDocument>,
    @InjectModel(BorrowingInterestDue.name)
    private readonly borrowingIntDueModel: Model<BorrowingInterestDueDocument>,
    @InjectModel(InterestPayment.name)
    private readonly borrowingIntPayModel: Model<InterestPaymentDocument>,
    @InjectModel(InterestPaymentAllocation.name)
    private readonly borrowingIntAllocModel: Model<InterestPaymentAllocationDocument>,
    @InjectModel(FundChitObligation.name)
    private readonly fcOblModel: Model<FundChitObligationDocument>,
    @InjectModel(FundChitPayment.name)
    private readonly fcPayModel: Model<FundChitPaymentDocument>,
    @InjectModel(FundChitPaymentAllocation.name)
    private readonly fcAllocModel: Model<FundChitPaymentAllocationDocument>,
    @InjectModel(FundAgreement.name)
    private readonly fcAgreementModel: Model<FundAgreementDocument>,
    @InjectModel(FundDisbursement.name)
    private readonly fcDisbModel: Model<FundDisbursementDocument>,
    @InjectModel(FundPrincipalRepayment.name)
    private readonly fcRepayModel: Model<FundPrincipalRepaymentDocument>,
    @InjectModel(FundInterestDue.name)
    private readonly fcIntDueModel: Model<FundInterestDueDocument>,
    @InjectModel(FundInterestPayment.name)
    private readonly fcIntPayModel: Model<FundInterestPaymentDocument>,
    @InjectModel(FundInterestPaymentAllocation.name)
    private readonly fcIntAllocModel: Model<FundInterestPaymentAllocationDocument>,
    @InjectModel(FundChitPenalty.name)
    private readonly fcPenaltyModel: Model<FundChitPenaltyDocument>,
    @InjectModel(FundChitPenaltyAdjustment.name)
    private readonly fcPenaltyAdjModel: Model<FundChitPenaltyAdjustmentDocument>,
    @InjectModel(FundChitSettlement.name)
    private readonly fcSettlementModel: Model<FundChitSettlementDocument>,
    @InjectModel(FundChitSettlementPayment.name)
    private readonly fcSettlementPayModel: Model<FundChitSettlementPaymentDocument>,
  ) {}

  async runReconciliation(query: CommonReportQueryDto): Promise<ReportEnvelope> {
    const window = this.foundation.resolveWindow(query);
    const gidFilter = query.groupId ? new Types.ObjectId(query.groupId) : null;
    const tidFilter = query.termId ? new Types.ObjectId(query.termId) : null;

    const groupScope = gidFilter ? { groupId: gidFilter } : {};
    const termScope = {
      ...(gidFilter ? { groupId: gidFilter } : {}),
      ...(tidFilter ? { termId: tidFilter } : {}),
    };
    const borrowGroupScope = gidFilter ? { borrowingGroupId: gidFilter } : {};

    const [
      regObls,
      regPays,
      regAllocs,
      regPayouts,
      ledgerTxs,
      receipts,
      borrowings,
      borrowingReceipts,
      borrowingRepays,
      borrowingIntDues,
      borrowingIntPays,
      borrowingIntAllocs,
      fcObls,
      fcPays,
      fcAllocs,
      fcAgreements,
      fcDisbs,
      fcRepays,
      fcIntDues,
      fcIntPays,
      fcIntAllocs,
      fcPenalties,
      fcPenaltyAdjs,
      fcSettlements,
      fcSettlementPays,
    ] = await Promise.all([
      this.regOblModel.find(groupScope).exec(),
      this.regPayModel.find(groupScope).exec(),
      this.regAllocModel.find(groupScope).exec(),
      this.regPayoutModel.find(groupScope).exec(),
      this.ledgerModel
        .find({
          ...(gidFilter ? { 'entries.groupId': gidFilter } : {}),
          ...(tidFilter ? { 'entries.termId': tidFilter } : {}),
        })
        .exec(),
      this.receiptModel.find(groupScope).exec(),
      this.borrowingModel.find(borrowGroupScope).exec(),
      this.borrowingReceiptModel.find(borrowGroupScope).exec(),
      this.borrowingRepayModel.find(borrowGroupScope).exec(),
      this.borrowingIntDueModel.find(borrowGroupScope).exec(),
      this.borrowingIntPayModel.find(borrowGroupScope).exec(),
      this.borrowingIntAllocModel.find(borrowGroupScope).exec(),
      this.fcOblModel.find(termScope).exec(),
      this.fcPayModel.find(termScope).exec(),
      this.fcAllocModel.find({}).exec(),
      this.fcAgreementModel.find(termScope).exec(),
      this.fcDisbModel.find(termScope).exec(),
      this.fcRepayModel.find(termScope).exec(),
      this.fcIntDueModel.find(termScope).exec(),
      this.fcIntPayModel.find(termScope).exec(),
      this.fcIntAllocModel.find({}).exec(),
      this.fcPenaltyModel.find(termScope).exec(),
      this.fcPenaltyAdjModel.find(termScope).exec(),
      this.fcSettlementModel.find(termScope).exec(),
      this.fcSettlementPayModel.find(termScope).exec(),
    ]);

    const findings: ReconciliationFinding[] = [];
    let executedChecks = 0;

    const ledgerById = new Map(ledgerTxs.map((l) => [l._id.toString(), l]));
    const receiptById = new Map(receipts.map((r) => [r._id.toString(), r]));
    const receiptByPaymentId = new Map(
      receipts.filter((r) => r.paymentId).map((r) => [r.paymentId!.toString(), r]),
    );

    // 1. Regular Chit payment vs allocation sum & ledger & receipt
    executedChecks += 1;
    const regAllocSumByPay = new Map<string, number>();
    const regAllocSumByObl = new Map<string, number>();
    for (const a of regAllocs) {
      const pid = a.paymentId.toString();
      regAllocSumByPay.set(pid, (regAllocSumByPay.get(pid) ?? 0) + a.allocatedAmountPaise);
      if (!a.isReversed) {
        const oid = a.obligationId.toString();
        regAllocSumByObl.set(oid, (regAllocSumByObl.get(oid) ?? 0) + a.allocatedAmountPaise);
      }
    }
    for (const p of regPays) {
      const allocSum = regAllocSumByPay.get(p._id.toString()) ?? 0;
      if (allocSum !== p.receivedAmountPaise) {
        findings.push({
          checkType: 'REGULAR_PAYMENT_VS_ALLOCATION',
          severity: ReconciliationSeverity.CRITICAL,
          entityType: 'PAYMENT',
          entityId: p._id.toString(),
          groupId: p.groupId.toString(),
          termId: null,
          expectedAmountPaise: p.receivedAmountPaise,
          actualAmountPaise: allocSum,
          differencePaise: p.receivedAmountPaise - allocSum,
          description: `Payment ${p.paymentCode} receivedAmount (${p.receivedAmountPaise}) != allocation sum (${allocSum}).`,
          relatedTransactionReferences: [p.paymentCode],
          recommendedInvestigationAction: 'Inspect payment_allocations for missing/corrupt lines.',
        });
      }
      const ltx = ledgerById.get(p.ledgerTransactionId.toString());
      if (!ltx) {
        findings.push({
          checkType: 'PAYMENT_MISSING_LEDGER',
          severity: ReconciliationSeverity.CRITICAL,
          entityType: 'PAYMENT',
          entityId: p._id.toString(),
          groupId: p.groupId.toString(),
          termId: null,
          expectedAmountPaise: p.receivedAmountPaise,
          actualAmountPaise: 0,
          differencePaise: p.receivedAmountPaise,
          description: `Payment ${p.paymentCode} references missing ledger transaction ${p.ledgerTransactionId.toString()}.`,
          relatedTransactionReferences: [p.paymentCode],
          recommendedInvestigationAction: 'Verify financial_ledger collection integrity.',
        });
      } else {
        const cashDebit = ltx.entries
          .filter((e) => e.accountCode === AccountCode.CASH_BANK)
          .reduce((s, e) => s + e.debitPaise, 0);
        if (cashDebit !== p.receivedAmountPaise) {
          findings.push({
            checkType: 'PAYMENT_VS_LEDGER_CASH',
            severity: ReconciliationSeverity.CRITICAL,
            entityType: 'PAYMENT',
            entityId: p._id.toString(),
            groupId: p.groupId.toString(),
            termId: null,
            expectedAmountPaise: p.receivedAmountPaise,
            actualAmountPaise: cashDebit,
            differencePaise: p.receivedAmountPaise - cashDebit,
            description: `Payment ${p.paymentCode} amount (${p.receivedAmountPaise}) != ledger CASH_BANK debit (${cashDebit}).`,
            relatedTransactionReferences: [p.paymentCode, ltx.transactionCode],
            recommendedInvestigationAction: 'Compare payment record and ledger journal.',
          });
        }
      }
      if (!receiptByPaymentId.has(p._id.toString())) {
        findings.push({
          checkType: 'PAYMENT_MISSING_RECEIPT',
          severity: ReconciliationSeverity.ERROR,
          entityType: 'PAYMENT',
          entityId: p._id.toString(),
          groupId: p.groupId.toString(),
          termId: null,
          expectedAmountPaise: p.receivedAmountPaise,
          actualAmountPaise: 0,
          differencePaise: p.receivedAmountPaise,
          description: `Payment ${p.paymentCode} has no corresponding receipt record.`,
          relatedTransactionReferences: [p.paymentCode],
          recommendedInvestigationAction: 'Inspect receipts collection for paymentId.',
        });
      }
    }

    // 2. Regular Chit obligation paidAmount vs active allocations
    executedChecks += 1;
    for (const o of regObls) {
      const allocPaid = regAllocSumByObl.get(o._id.toString()) ?? 0;
      if (o.paidAmountPaise !== allocPaid) {
        findings.push({
          checkType: 'REGULAR_OBLIGATION_VS_ALLOCATIONS',
          severity: ReconciliationSeverity.ERROR,
          entityType: 'MONTHLY_OBLIGATION',
          entityId: o._id.toString(),
          groupId: o.groupId.toString(),
          termId: null,
          expectedAmountPaise: allocPaid,
          actualAmountPaise: o.paidAmountPaise,
          differencePaise: o.paidAmountPaise - allocPaid,
          description: `Obligation ${o.obligationCode} paidAmountPaise (${o.paidAmountPaise}) != active allocations (${allocPaid}).`,
          relatedTransactionReferences: [o.obligationCode],
          recommendedInvestigationAction:
            'Verify payment allocations and reversals for this obligation.',
        });
      }
      if (o.paidAmountPaise < 0 || o.totalDuePaise < 0) {
        findings.push({
          checkType: 'NEGATIVE_OBLIGATION_BALANCE',
          severity: ReconciliationSeverity.CRITICAL,
          entityType: 'MONTHLY_OBLIGATION',
          entityId: o._id.toString(),
          groupId: o.groupId.toString(),
          termId: null,
          expectedAmountPaise: 0,
          actualAmountPaise: o.paidAmountPaise,
          differencePaise: o.paidAmountPaise,
          description: `Obligation ${o.obligationCode} has negative balance.`,
          relatedTransactionReferences: [o.obligationCode],
          recommendedInvestigationAction: 'Audit obligation mutations.',
        });
      }
    }

    // 3. Regular Chit payouts vs ledger cash outflows & receipts
    executedChecks += 1;
    for (const po of regPayouts) {
      const ltx = ledgerById.get(po.ledgerTransactionId.toString());
      if (!ltx) {
        findings.push({
          checkType: 'PAYOUT_MISSING_LEDGER',
          severity: ReconciliationSeverity.CRITICAL,
          entityType: 'PAYOUT',
          entityId: po._id.toString(),
          groupId: po.groupId.toString(),
          termId: null,
          expectedAmountPaise: po.payoutAmountPaise,
          actualAmountPaise: 0,
          differencePaise: po.payoutAmountPaise,
          description: `Payout ${po.payoutCode} references missing ledger transaction.`,
          relatedTransactionReferences: [po.payoutCode],
          recommendedInvestigationAction: 'Verify financial_ledger for payout.',
        });
      } else {
        const cashCredit = ltx.entries
          .filter((e) => e.accountCode === AccountCode.CASH_BANK)
          .reduce((s, e) => s + e.creditPaise, 0);
        if (cashCredit !== po.payoutAmountPaise) {
          findings.push({
            checkType: 'PAYOUT_VS_LEDGER_CASH',
            severity: ReconciliationSeverity.CRITICAL,
            entityType: 'PAYOUT',
            entityId: po._id.toString(),
            groupId: po.groupId.toString(),
            termId: null,
            expectedAmountPaise: po.payoutAmountPaise,
            actualAmountPaise: cashCredit,
            differencePaise: po.payoutAmountPaise - cashCredit,
            description: `Payout ${po.payoutCode} amount (${po.payoutAmountPaise}) != ledger CASH_BANK credit (${cashCredit}).`,
            relatedTransactionReferences: [po.payoutCode, ltx.transactionCode],
            recommendedInvestigationAction: 'Reconcile payout record against ledger.',
          });
        }
      }
      if (!receiptById.has(po.receiptId.toString())) {
        findings.push({
          checkType: 'PAYOUT_MISSING_RECEIPT',
          severity: ReconciliationSeverity.ERROR,
          entityType: 'PAYOUT',
          entityId: po._id.toString(),
          groupId: po.groupId.toString(),
          termId: null,
          expectedAmountPaise: po.payoutAmountPaise,
          actualAmountPaise: 0,
          differencePaise: po.payoutAmountPaise,
          description: `Payout ${po.payoutCode} references missing receipt ${po.receiptId.toString()}.`,
          relatedTransactionReferences: [po.payoutCode],
          recommendedInvestigationAction: 'Inspect receipts collection.',
        });
      }
    }

    // 4. Fund Chit savings payments vs allocations, obligations & receipts
    executedChecks += 1;
    const fcAllocByPay = new Map<string, number>();
    for (const a of fcAllocs) {
      const pid = a.paymentId.toString();
      fcAllocByPay.set(pid, (fcAllocByPay.get(pid) ?? 0) + a.allocatedAmountPaise);
    }
    for (const p of fcPays) {
      if (p.status !== PaymentStatus.CONFIRMED) continue;
      const allocSum = fcAllocByPay.get(p._id.toString()) ?? 0;
      if (allocSum !== p.receivedAmountPaise) {
        findings.push({
          checkType: 'FUND_CHIT_PAYMENT_VS_ALLOCATION',
          severity: ReconciliationSeverity.CRITICAL,
          entityType: 'FUND_CHIT_PAYMENT',
          entityId: p._id.toString(),
          groupId: p.groupId.toString(),
          termId: p.termId.toString(),
          expectedAmountPaise: p.receivedAmountPaise,
          actualAmountPaise: allocSum,
          differencePaise: p.receivedAmountPaise - allocSum,
          description: `Fund Chit payment ${p.paymentCode} received (${p.receivedAmountPaise}) != allocations (${allocSum}).`,
          relatedTransactionReferences: [p.paymentCode],
          recommendedInvestigationAction: 'Inspect fund_chit_payment_allocations.',
        });
      }
      if (!receiptById.has(p.receiptId.toString())) {
        findings.push({
          checkType: 'FUND_CHIT_PAYMENT_MISSING_RECEIPT',
          severity: ReconciliationSeverity.ERROR,
          entityType: 'FUND_CHIT_PAYMENT',
          entityId: p._id.toString(),
          groupId: p.groupId.toString(),
          termId: p.termId.toString(),
          expectedAmountPaise: p.receivedAmountPaise,
          actualAmountPaise: 0,
          differencePaise: p.receivedAmountPaise,
          description: `Fund Chit payment ${p.paymentCode} missing receipt ${p.receiptId.toString()}.`,
          relatedTransactionReferences: [p.paymentCode],
          recommendedInvestigationAction: 'Inspect receipts collection.',
        });
      }
    }

    executedChecks += 1;
    for (const o of fcObls) {
      const sum = o.paidAmountPaise + o.settlementAdjustmentPaise + o.outstandingAmountPaise;
      if (sum !== o.scheduledAmountPaise) {
        findings.push({
          checkType: 'FUND_CHIT_OBLIGATION_BALANCE',
          severity: ReconciliationSeverity.ERROR,
          entityType: 'FUND_CHIT_OBLIGATION',
          entityId: o._id.toString(),
          groupId: o.groupId.toString(),
          termId: o.termId.toString(),
          expectedAmountPaise: o.scheduledAmountPaise,
          actualAmountPaise: sum,
          differencePaise: o.scheduledAmountPaise - sum,
          description: `Obligation ${o.obligationCode}: paid+adj+outstanding (${sum}) != scheduled (${o.scheduledAmountPaise}).`,
          relatedTransactionReferences: [o.obligationCode],
          recommendedInvestigationAction: 'Review obligation payments and settlement offsets.',
        });
      }
    }

    // 5. Fund distributions, principal repayments & agreements
    executedChecks += 1;
    const disbByAg = new Map<string, number>();
    for (const d of fcDisbs) {
      const aid = d.fundAgreementId.toString();
      disbByAg.set(aid, (disbByAg.get(aid) ?? 0) + d.distributedAmountPaise);
    }
    const repayByAg = new Map<string, number>();
    for (const r of fcRepays) {
      const aid = r.fundAgreementId.toString();
      repayByAg.set(aid, (repayByAg.get(aid) ?? 0) + r.repaymentAmountPaise);
    }
    for (const ag of fcAgreements) {
      const distSum = disbByAg.get(ag._id.toString()) ?? 0;
      if (distSum !== ag.totalDistributedPrincipalPaise) {
        findings.push({
          checkType: 'FUND_DISTRIBUTION_TOTAL',
          severity: ReconciliationSeverity.CRITICAL,
          entityType: 'FUND_AGREEMENT',
          entityId: ag._id.toString(),
          groupId: ag.groupId.toString(),
          termId: ag.termId.toString(),
          expectedAmountPaise: distSum,
          actualAmountPaise: ag.totalDistributedPrincipalPaise,
          differencePaise: ag.totalDistributedPrincipalPaise - distSum,
          description: `Agreement ${ag.agreementCode} totalDistributedPrincipalPaise (${ag.totalDistributedPrincipalPaise}) != disbursements sum (${distSum}).`,
          relatedTransactionReferences: [ag.agreementCode],
          recommendedInvestigationAction: 'Inspect fund_disbursements for this agreement.',
        });
      }
      const expectedOut = ag.totalDistributedPrincipalPaise - ag.totalPrincipalRepaidPaise;
      if (expectedOut !== ag.outstandingPrincipalPaise) {
        findings.push({
          checkType: 'FUND_OUTSTANDING_PRINCIPAL',
          severity: ReconciliationSeverity.CRITICAL,
          entityType: 'FUND_AGREEMENT',
          entityId: ag._id.toString(),
          groupId: ag.groupId.toString(),
          termId: ag.termId.toString(),
          expectedAmountPaise: expectedOut,
          actualAmountPaise: ag.outstandingPrincipalPaise,
          differencePaise: ag.outstandingPrincipalPaise - expectedOut,
          description: `Agreement ${ag.agreementCode} outstanding (${ag.outstandingPrincipalPaise}) != distributed - repaid (${expectedOut}).`,
          relatedTransactionReferences: [ag.agreementCode],
          recommendedInvestigationAction:
            'Inspect fund_principal_repayments and settlement offsets.',
        });
      }
    }

    // 6. Fund interest dues & payments vs allocations
    executedChecks += 1;
    const fcIntAllocByPay = new Map<string, number>();
    for (const a of fcIntAllocs) {
      const pid = a.interestPaymentId.toString();
      fcIntAllocByPay.set(pid, (fcIntAllocByPay.get(pid) ?? 0) + a.allocatedAmountPaise);
    }
    for (const ip of fcIntPays) {
      const sum = fcIntAllocByPay.get(ip._id.toString()) ?? 0;
      if (sum !== ip.paidAmountPaise) {
        findings.push({
          checkType: 'FUND_INTEREST_PAYMENT_ALLOCATION',
          severity: ReconciliationSeverity.ERROR,
          entityType: 'FUND_INTEREST_PAYMENT',
          entityId: ip._id.toString(),
          groupId: ip.groupId.toString(),
          termId: ip.termId.toString(),
          expectedAmountPaise: ip.paidAmountPaise,
          actualAmountPaise: sum,
          differencePaise: ip.paidAmountPaise - sum,
          description: `Fund interest payment ${ip.paymentCode} paid (${ip.paidAmountPaise}) != allocations (${sum}).`,
          relatedTransactionReferences: [ip.paymentCode],
          recommendedInvestigationAction: 'Inspect fund_interest_payment_allocations.',
        });
      }
    }
    for (const d of fcIntDues) {
      const sum = d.paidInterestPaise + d.settlementAdjustmentPaise + d.outstandingInterestPaise;
      if (sum !== d.roundedInterestPaise) {
        findings.push({
          checkType: 'FUND_INTEREST_DUE_BALANCE',
          severity: ReconciliationSeverity.ERROR,
          entityType: 'FUND_INTEREST_DUE',
          entityId: d._id.toString(),
          groupId: d.groupId.toString(),
          termId: d.termId.toString(),
          expectedAmountPaise: d.roundedInterestPaise,
          actualAmountPaise: sum,
          differencePaise: d.roundedInterestPaise - sum,
          description: `Interest due ${d.interestDueCode} balance (${sum}) != roundedInterest (${d.roundedInterestPaise}).`,
          relatedTransactionReferences: [d.interestDueCode],
          recommendedInvestigationAction:
            'Inspect interest allocations and settlement adjustments.',
        });
      }
    }

    // 7. Penalties & penalty adjustments
    executedChecks += 1;
    for (const pen of fcPenalties) {
      const sum =
        pen.paidPenaltyAmountPaise +
        pen.waivedPenaltyAmountPaise +
        pen.settlementOffsetAmountPaise +
        pen.outstandingPenaltyAmountPaise;
      if (sum !== pen.assessedPenaltyAmountPaise) {
        findings.push({
          checkType: 'PENALTY_BALANCE_INVARIANT',
          severity: ReconciliationSeverity.ERROR,
          entityType: 'FUND_CHIT_PENALTY',
          entityId: pen._id.toString(),
          groupId: pen.groupId.toString(),
          termId: pen.termId.toString(),
          expectedAmountPaise: pen.assessedPenaltyAmountPaise,
          actualAmountPaise: sum,
          differencePaise: pen.assessedPenaltyAmountPaise - sum,
          description: `Penalty ${pen.penaltyCode} sum (${sum}) != assessed (${pen.assessedPenaltyAmountPaise}).`,
          relatedTransactionReferences: [pen.penaltyCode],
          recommendedInvestigationAction: 'Inspect penalty payments and adjustments.',
        });
      }
    }
    for (const adj of fcPenaltyAdjs) {
      if (adj.ledgerTransactionId && !ledgerById.has(adj.ledgerTransactionId.toString())) {
        findings.push({
          checkType: 'PENALTY_ADJUSTMENT_MISSING_LEDGER',
          severity: ReconciliationSeverity.ERROR,
          entityType: 'FUND_CHIT_PENALTY_ADJUSTMENT',
          entityId: adj._id.toString(),
          groupId: adj.groupId.toString(),
          termId: adj.termId.toString(),
          expectedAmountPaise: adj.adjustmentAmountPaise,
          actualAmountPaise: 0,
          differencePaise: adj.adjustmentAmountPaise,
          description: `Penalty adjustment ${adj._id.toString()} references missing ledger entry.`,
          relatedTransactionReferences: [adj._id.toString()],
          recommendedInvestigationAction: 'Verify financial_ledger record.',
        });
      }
    }

    // 8. Maturity offsets & settlement payments
    executedChecks += 1;
    const settlePayById = new Map<string, number>();
    for (const sp of fcSettlementPays) {
      const sid = sp.settlementId.toString();
      settlePayById.set(sid, (settlePayById.get(sid) ?? 0) + sp.paidAmountPaise);
    }
    for (const st of fcSettlements) {
      const spSum = settlePayById.get(st._id.toString()) ?? 0;
      if (spSum !== st.totalSettlementPaidPaise) {
        findings.push({
          checkType: 'SETTLEMENT_PAYMENT_TOTAL',
          severity: ReconciliationSeverity.CRITICAL,
          entityType: 'FUND_CHIT_SETTLEMENT',
          entityId: st._id.toString(),
          groupId: st.groupId.toString(),
          termId: st.termId.toString(),
          expectedAmountPaise: spSum,
          actualAmountPaise: st.totalSettlementPaidPaise,
          differencePaise: st.totalSettlementPaidPaise - spSum,
          description: `Settlement ${st.settlementCode} totalPaid (${st.totalSettlementPaidPaise}) != payments sum (${spSum}).`,
          relatedTransactionReferences: [st.settlementCode],
          recommendedInvestigationAction: 'Inspect fund_chit_settlement_payments.',
        });
      }
      if (st.offsetsPosted) {
        const allocOffsetSum = st.offsetAllocations.reduce((s, o) => s + o.offsetAmountPaise, 0);
        const deductionSum =
          st.fundPrincipalDeductionPaise + st.fundInterestDeductionPaise + st.penaltyDeductionPaise;
        if (allocOffsetSum !== deductionSum) {
          findings.push({
            checkType: 'MATURITY_OFFSET_MISMATCH',
            severity: ReconciliationSeverity.ERROR,
            entityType: 'FUND_CHIT_SETTLEMENT',
            entityId: st._id.toString(),
            groupId: st.groupId.toString(),
            termId: st.termId.toString(),
            expectedAmountPaise: deductionSum,
            actualAmountPaise: allocOffsetSum,
            differencePaise: deductionSum - allocOffsetSum,
            description: `Settlement ${st.settlementCode} offsetAllocations (${allocOffsetSum}) != total liability deductions (${deductionSum}).`,
            relatedTransactionReferences: [st.settlementCode],
            recommendedInvestigationAction: 'Inspect settlement offset allocations.',
          });
        }
      }
    }

    // 9. Borrowings receipts, repayments & interest
    executedChecks += 1;
    for (const b of borrowings) {
      const recSum = borrowingReceipts
        .filter((r) => r.borrowingId.equals(b._id))
        .reduce((s, r) => s + r.receivedAmountPaise, 0);
      const repSum = borrowingRepays
        .filter((r) => r.borrowingId.equals(b._id))
        .reduce((s, r) => s + r.repaymentAmountPaise, 0);
      if (recSum !== b.totalReceivedPrincipalPaise) {
        findings.push({
          checkType: 'BORROWING_RECEIPTS_TOTAL',
          severity: ReconciliationSeverity.CRITICAL,
          entityType: 'BORROWING',
          entityId: b._id.toString(),
          groupId: b.borrowingGroupId.toString(),
          termId: b.termId ? b.termId.toString() : null,
          expectedAmountPaise: recSum,
          actualAmountPaise: b.totalReceivedPrincipalPaise,
          differencePaise: b.totalReceivedPrincipalPaise - recSum,
          description: `Borrowing ${b.borrowingCode} totalReceived (${b.totalReceivedPrincipalPaise}) != receipts sum (${recSum}).`,
          relatedTransactionReferences: [b.borrowingCode],
          recommendedInvestigationAction: 'Inspect borrowing_receipts.',
        });
      }
      if (repSum !== b.totalPrincipalRepaidPaise) {
        findings.push({
          checkType: 'BORROWING_REPAYMENTS_TOTAL',
          severity: ReconciliationSeverity.CRITICAL,
          entityType: 'BORROWING',
          entityId: b._id.toString(),
          groupId: b.borrowingGroupId.toString(),
          termId: b.termId ? b.termId.toString() : null,
          expectedAmountPaise: repSum,
          actualAmountPaise: b.totalPrincipalRepaidPaise,
          differencePaise: b.totalPrincipalRepaidPaise - repSum,
          description: `Borrowing ${b.borrowingCode} totalRepaid (${b.totalPrincipalRepaidPaise}) != repayments sum (${repSum}).`,
          relatedTransactionReferences: [b.borrowingCode],
          recommendedInvestigationAction: 'Inspect principal_repayments.',
        });
      }
      if (b.outstandingPrincipalPaise !== recSum - repSum || b.outstandingPrincipalPaise < 0) {
        findings.push({
          checkType: 'BORROWING_OUTSTANDING_PRINCIPAL',
          severity: ReconciliationSeverity.CRITICAL,
          entityType: 'BORROWING',
          entityId: b._id.toString(),
          groupId: b.borrowingGroupId.toString(),
          termId: b.termId ? b.termId.toString() : null,
          expectedAmountPaise: recSum - repSum,
          actualAmountPaise: b.outstandingPrincipalPaise,
          differencePaise: b.outstandingPrincipalPaise - (recSum - repSum),
          description: `Borrowing ${b.borrowingCode} outstandingPrincipal (${b.outstandingPrincipalPaise}) != received - repaid (${recSum - repSum}).`,
          relatedTransactionReferences: [b.borrowingCode],
          recommendedInvestigationAction: 'Audit borrowing balance mutations.',
        });
      }
    }

    executedChecks += 1;
    for (const d of borrowingIntDues) {
      const allocSum = borrowingIntAllocs
        .filter((a) => a.interestObligationId.equals(d._id))
        .reduce((s, a) => s + a.allocatedAmountPaise, 0);
      if (allocSum !== d.interestPaidPaise) {
        findings.push({
          checkType: 'BORROWING_INTEREST_ALLOCATIONS',
          severity: ReconciliationSeverity.ERROR,
          entityType: 'BORROWING_INTEREST_DUE',
          entityId: d._id.toString(),
          groupId: d.borrowingGroupId.toString(),
          termId: null,
          expectedAmountPaise: allocSum,
          actualAmountPaise: d.interestPaidPaise,
          differencePaise: d.interestPaidPaise - allocSum,
          description: `Borrowing interest due ${d.interestDueCode} paid (${d.interestPaidPaise}) != allocations (${allocSum}).`,
          relatedTransactionReferences: [d.interestDueCode],
          recommendedInvestigationAction: 'Inspect interest_payment_allocations.',
        });
      }
    }
    for (const ip of borrowingIntPays) {
      const allocSum = borrowingIntAllocs
        .filter((a) => a.interestPaymentId.equals(ip._id))
        .reduce((s, a) => s + a.allocatedAmountPaise, 0);
      if (allocSum !== ip.paidAmountPaise) {
        findings.push({
          checkType: 'BORROWING_INTEREST_PAYMENT_VS_ALLOC',
          severity: ReconciliationSeverity.ERROR,
          entityType: 'INTEREST_PAYMENT',
          entityId: ip._id.toString(),
          groupId: ip.borrowingGroupId.toString(),
          termId: null,
          expectedAmountPaise: ip.paidAmountPaise,
          actualAmountPaise: allocSum,
          differencePaise: ip.paidAmountPaise - allocSum,
          description: `Borrowing interest payment ${ip.interestPaymentCode} paid (${ip.paidAmountPaise}) != allocations (${allocSum}).`,
          relatedTransactionReferences: [ip.interestPaymentCode],
          recommendedInvestigationAction: 'Inspect interest_payment_allocations.',
        });
      }
    }

    // 10. Ledger double-entry equality, term attribution & reciprocal inter-group elimination
    executedChecks += 1;
    let igRec = 0;
    let igPay = 0;
    let igIntRec = 0;
    let igIntPay = 0;
    let igIntInc = 0;
    let igFinExp = 0;
    let igCashNet = 0;

    for (const tx of ledgerTxs) {
      const deb = tx.entries.reduce((s, e) => s + e.debitPaise, 0);
      const cred = tx.entries.reduce((s, e) => s + e.creditPaise, 0);
      if (deb !== cred || deb <= 0) {
        findings.push({
          checkType: 'LEDGER_JOURNAL_UNBALANCED',
          severity: ReconciliationSeverity.CRITICAL,
          entityType: 'FINANCIAL_LEDGER',
          entityId: tx._id.toString(),
          groupId: tx.entries[0]?.groupId?.toString() ?? null,
          termId: tx.termId ? tx.termId.toString() : null,
          expectedAmountPaise: deb,
          actualAmountPaise: cred,
          differencePaise: deb - cred,
          description: `Ledger ${tx.transactionCode} debits (${deb}) != credits (${cred}).`,
          relatedTransactionReferences: [tx.transactionCode],
          recommendedInvestigationAction: 'Investigate journal posting atomicity immediately.',
        });
      }
      for (const e of tx.entries) {
        if (e.accountCode === AccountCode.INTER_GROUP_RECEIVABLE) {
          igRec += e.debitPaise - e.creditPaise;
        } else if (e.accountCode === AccountCode.INTER_GROUP_PAYABLE) {
          igPay += e.creditPaise - e.debitPaise;
        } else if (e.accountCode === AccountCode.INTER_GROUP_INTEREST_RECEIVABLE) {
          igIntRec += e.debitPaise - e.creditPaise;
        } else if (e.accountCode === AccountCode.INTER_GROUP_INTEREST_PAYABLE) {
          igIntPay += e.creditPaise - e.debitPaise;
        } else if (e.accountCode === AccountCode.INTER_GROUP_INTEREST_INCOME) {
          igIntInc += e.creditPaise - e.debitPaise;
        } else if (e.accountCode === AccountCode.INTER_GROUP_FINANCING_EXPENSE) {
          igFinExp += e.debitPaise - e.creditPaise;
        } else if (
          e.accountCode === AccountCode.CASH_BANK &&
          tx.transactionType === LedgerTransactionType.INTER_GROUP_BORROWING_TRANSFER
        ) {
          igCashNet += e.debitPaise - e.creditPaise;
        }
      }
    }

    // Only check reciprocal inter-group equality when evaluating all groups (unfiltered by groupId)
    if (!gidFilter && !tidFilter) {
      executedChecks += 1;
      if (igRec !== igPay) {
        findings.push({
          checkType: 'INTER_GROUP_PRINCIPAL_RECIPROCAL',
          severity: ReconciliationSeverity.CRITICAL,
          entityType: 'LEDGER_CONSOLIDATION',
          entityId: 'INTER_GROUP_PRINCIPAL',
          groupId: null,
          termId: null,
          expectedAmountPaise: igRec,
          actualAmountPaise: igPay,
          differencePaise: igRec - igPay,
          description: `Inter-group receivable (${igRec}) != payable (${igPay}).`,
          relatedTransactionReferences: [],
          recommendedInvestigationAction: 'Inspect inter-group transfer and repayment postings.',
        });
      }
      if (igIntRec !== igIntPay) {
        findings.push({
          checkType: 'INTER_GROUP_INTEREST_RECIPROCAL',
          severity: ReconciliationSeverity.ERROR,
          entityType: 'LEDGER_CONSOLIDATION',
          entityId: 'INTER_GROUP_INTEREST',
          groupId: null,
          termId: null,
          expectedAmountPaise: igIntRec,
          actualAmountPaise: igIntPay,
          differencePaise: igIntRec - igIntPay,
          description: `Inter-group interest receivable (${igIntRec}) != payable (${igIntPay}).`,
          relatedTransactionReferences: [],
          recommendedInvestigationAction:
            'Inspect inter-group interest accrual and payment postings.',
        });
      }
      if (igIntInc !== igFinExp) {
        findings.push({
          checkType: 'INTER_GROUP_INCOME_VS_EXPENSE',
          severity: ReconciliationSeverity.ERROR,
          entityType: 'LEDGER_CONSOLIDATION',
          entityId: 'INTER_GROUP_INCOME_EXPENSE',
          groupId: null,
          termId: null,
          expectedAmountPaise: igIntInc,
          actualAmountPaise: igFinExp,
          differencePaise: igIntInc - igFinExp,
          description: `Inter-group interest income (${igIntInc}) != financing expense (${igFinExp}).`,
          relatedTransactionReferences: [],
          recommendedInvestigationAction: 'Inspect inter-group accrual journal entries.',
        });
      }
      if (igCashNet !== 0) {
        findings.push({
          checkType: 'INTER_GROUP_TRANSFER_NET_CASH',
          severity: ReconciliationSeverity.CRITICAL,
          entityType: 'LEDGER_CONSOLIDATION',
          entityId: 'INTER_GROUP_TRANSFER_CASH',
          groupId: null,
          termId: null,
          expectedAmountPaise: 0,
          actualAmountPaise: igCashNet,
          differencePaise: igCashNet,
          description: `Net consolidated cash from inter-group transfers is non-zero (${igCashNet}).`,
          relatedTransactionReferences: [],
          recommendedInvestigationAction: 'Inspect inter-group cash transfer entries.',
        });
      }
    }

    // 11. Duplicate reference checks across receipts
    executedChecks += 1;
    const seenReceiptNumbers = new Set<string>();
    for (const r of receipts) {
      if (seenReceiptNumbers.has(r.receiptNumber)) {
        findings.push({
          checkType: 'DUPLICATE_RECEIPT_NUMBER',
          severity: ReconciliationSeverity.CRITICAL,
          entityType: 'RECEIPT',
          entityId: r._id.toString(),
          groupId: r.groupId.toString(),
          termId: r.termId ? r.termId.toString() : null,
          expectedAmountPaise: 1,
          actualAmountPaise: 2,
          differencePaise: 1,
          description: `Duplicate receipt number ${r.receiptNumber} detected.`,
          relatedTransactionReferences: [r.receiptNumber],
          recommendedInvestigationAction: 'Audit receipt counter and indexes.',
        });
      }
      seenReceiptNumbers.add(r.receiptNumber);
    }

    const criticalCount = findings.filter(
      (f) => f.severity === ReconciliationSeverity.CRITICAL,
    ).length;
    const errorCount = findings.filter((f) => f.severity === ReconciliationSeverity.ERROR).length;
    const warningCount = findings.filter(
      (f) => f.severity === ReconciliationSeverity.WARNING,
    ).length;
    const infoCount = findings.filter((f) => f.severity === ReconciliationSeverity.INFO).length;
    const failedChecks = new Set(findings.map((f) => f.checkType)).size;
    const passedChecks = Math.max(0, executedChecks - failedChecks);

    return this.foundation.envelope({
      reportType: 'FINANCIAL_RECONCILIATION',
      asOfDate: window.asOfDate,
      filters: { groupId: query.groupId ?? null, termId: query.termId ?? null },
      summary: {
        isHealthy: findings.length === 0,
        totalChecks: executedChecks,
        passedChecks,
        failedChecks,
        discrepancyCount: findings.length,
        criticalDiscrepancies: criticalCount,
        errorDiscrepancies: errorCount,
        warningDiscrepancies: warningCount,
        infoDiscrepancies: infoCount,
        generatedAt: this.foundation.clock.getNow().toISOString(),
        cutoffDate: window.asOfDate,
      },
      data: findings as unknown as Array<Record<string, unknown>>,
    });
  }
}
