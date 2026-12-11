import { BadRequestException } from '@nestjs/common';
import { Types } from 'mongoose';
import { assertSafeNonNegativePaise } from '@/common/utils/money.util';
import {
  AccountCode,
  LedgerReferenceType,
  LedgerTransactionType,
} from '@/modules/ledger/enums/ledger.enum';
import { FinancialLedgerDocument } from '@/modules/ledger/schemas/financial-ledger.schema';

export interface JournalEntryInput {
  groupId: string;
  termId?: string | null;
  accountCode: AccountCode;
  debitPaise: number;
  creditPaise: number;
}

export interface PostLedgerTransactionInput {
  transactionType: LedgerTransactionType;
  effectiveDate: string;
  referenceType: LedgerReferenceType;
  referenceId: string;
  idempotencyKey: string;
  termId?: string | null;
  entries: JournalEntryInput[];
  reversalOfTransactionId?: string | null;
  actorUserId: string;
}

export interface SafeLedgerEntry {
  groupId: string;
  termId: string | null;
  accountCode: AccountCode;
  debitPaise: number;
  creditPaise: number;
}

export interface SafeFinancialLedger {
  id: string;
  transactionCode: string;
  transactionType: LedgerTransactionType;
  effectiveDate: string;
  postedAt: Date;
  referenceType: LedgerReferenceType;
  referenceId: string;
  termId: string | null;
  entries: SafeLedgerEntry[];
  totalDebitPaise: number;
  totalCreditPaise: number;
  reversalOfTransactionId: string | null;
  createdBy: string;
  createdAt: Date;
}

export interface GroupFundBalanceView {
  groupId: string;
  groupCode: string;
  groupName: string;
  currency: string;
  accountingModel: 'OPERATIONAL_CASH_CLEARING';
  actualCashBalancePaise: number;
  reservedFundsPaise: number;
  availableFundsPaise: number;
  totalCollectionsPaise: number;
  totalPayoutsDisbursedPaise: number;
  cashInflowsPaise: number;
  cashOutflowsPaise: number;
  externalBorrowingsReceivedPaise: number;
  interGroupBorrowingsReceivedPaise: number;
  interGroupLendingOutflowsPaise: number;
  externalPrincipalRepaidPaise: number;
  interGroupPrincipalRepaidPaise: number;
  externalInterestPaidPaise: number;
  interGroupInterestPaidPaise: number;
  outstandingExternalPrincipalPaise: number;
  outstandingInterGroupPayablePaise: number;
  interGroupPrincipalReceivablePaise: number;
  outstandingInterestPayablePaise: number;
  interGroupInterestReceivablePaise: number;
  outstandingMemberInstallmentsPaise: number;
  asOfTimestamp: Date;
}

export interface TermFundBalanceView {
  groupId: string;
  termId: string;
  actualTermCashBalancePaise: number;
  termReservedFundsPaise: number;
  termAvailableFundsPaise: number;
  groupActualCashBalancePaise: number;
  groupReservedFundsPaise: number;
  groupAvailableFundsPaise: number;
  effectiveAvailableFundsPaise: number;
  termCashInflowsPaise: number;
  termCashOutflowsPaise: number;
  asOfTimestamp: Date;
}

export function validateBalancedJournalEntries(entries: JournalEntryInput[]): {
  totalDebitPaise: number;
  totalCreditPaise: number;
} {
  if (!Array.isArray(entries) || entries.length < 2) {
    throw new BadRequestException(
      'Double-entry journal transactions must contain at least 2 entries.',
    );
  }

  let totalDebitPaise = 0;
  let totalCreditPaise = 0;

  for (const entry of entries) {
    if (!entry.groupId || !Types.ObjectId.isValid(entry.groupId)) {
      throw new BadRequestException('Every journal entry must reference a valid groupId.');
    }
    if (!Object.values(AccountCode).includes(entry.accountCode)) {
      throw new BadRequestException(`Invalid ledger accountCode "${entry.accountCode}".`);
    }

    assertSafeNonNegativePaise(entry.debitPaise, 'debitPaise');
    assertSafeNonNegativePaise(entry.creditPaise, 'creditPaise');

    if (entry.debitPaise > 0 && entry.creditPaise > 0) {
      throw new BadRequestException(
        'A single journal entry line cannot have both positive debitPaise and positive creditPaise.',
      );
    }
    if (entry.debitPaise === 0 && entry.creditPaise === 0) {
      throw new BadRequestException(
        'A journal entry line must have either positive debitPaise or positive creditPaise.',
      );
    }

    totalDebitPaise += entry.debitPaise;
    totalCreditPaise += entry.creditPaise;

    if (!Number.isSafeInteger(totalDebitPaise) || !Number.isSafeInteger(totalCreditPaise)) {
      throw new BadRequestException('Ledger total exceeds safe integer paise bounds.');
    }
  }

  if (totalDebitPaise <= 0 || totalDebitPaise !== totalCreditPaise) {
    throw new BadRequestException(
      `Unbalanced financial journal transaction: total debits (${totalDebitPaise}) must equal total credits (${totalCreditPaise}).`,
    );
  }

  return { totalDebitPaise, totalCreditPaise };
}

export function toSafeFinancialLedger(doc: FinancialLedgerDocument): SafeFinancialLedger {
  const entries: SafeLedgerEntry[] = doc.entries.map((entry) => ({
    groupId: entry.groupId.toString(),
    termId: entry.termId ? entry.termId.toString() : null,
    accountCode: entry.accountCode,
    debitPaise: entry.debitPaise,
    creditPaise: entry.creditPaise,
  }));

  const totalDebitPaise = entries.reduce((sum, e) => sum + e.debitPaise, 0);
  const totalCreditPaise = entries.reduce((sum, e) => sum + e.creditPaise, 0);

  return {
    id: doc._id.toString(),
    transactionCode: doc.transactionCode,
    transactionType: doc.transactionType,
    effectiveDate: doc.effectiveDate,
    postedAt: doc.postedAt,
    referenceType: doc.referenceType,
    referenceId: doc.referenceId,
    termId: doc.termId ? doc.termId.toString() : null,
    entries,
    totalDebitPaise,
    totalCreditPaise,
    reversalOfTransactionId: doc.reversalOfTransactionId
      ? doc.reversalOfTransactionId.toString()
      : null,
    createdBy: doc.createdBy.toString(),
    createdAt: doc.createdAt,
  };
}
