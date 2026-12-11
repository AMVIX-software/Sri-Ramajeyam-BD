import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import {
  AccountCode,
  LedgerReferenceType,
  LedgerTransactionType,
} from '@/modules/ledger/enums/ledger.enum';

export type FinancialLedgerDocument = HydratedDocument<FinancialLedger>;

@Schema({ _id: false })
export class LedgerJournalEntry {
  @Prop({ type: Types.ObjectId, ref: 'Group', required: true })
  groupId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, default: null })
  termId!: Types.ObjectId | null;

  @Prop({ type: String, enum: AccountCode, required: true })
  accountCode!: AccountCode;

  @Prop({ type: Number, required: true, min: 0 })
  debitPaise!: number;

  @Prop({ type: Number, required: true, min: 0 })
  creditPaise!: number;
}

export const LedgerJournalEntrySchema = SchemaFactory.createForClass(LedgerJournalEntry);

/**
 * Immutable double-entry financial ledger journal.
 * Every posted transaction strictly enforces sum(debitPaise) === sum(creditPaise).
 * Direct editing/deletion is prohibited; reversals post compensating transactions referencing the original.
 */
@Schema({ timestamps: { createdAt: true, updatedAt: false }, collection: 'financial_ledger' })
export class FinancialLedger {
  @Prop({ type: String, required: true, unique: true, trim: true, uppercase: true })
  transactionCode!: string;

  @Prop({ type: String, enum: LedgerTransactionType, required: true })
  transactionType!: LedgerTransactionType;

  @Prop({ type: String, required: true, trim: true })
  effectiveDate!: string;

  @Prop({ type: Date, required: true, default: () => new Date() })
  postedAt!: Date;

  @Prop({ type: String, enum: LedgerReferenceType, required: true })
  referenceType!: LedgerReferenceType;

  @Prop({ type: String, required: true, trim: true })
  referenceId!: string;

  @Prop({ type: String, required: true, trim: true })
  idempotencyKey!: string;

  @Prop({ type: [LedgerJournalEntrySchema], required: true })
  entries!: LedgerJournalEntry[];

  @Prop({ type: Types.ObjectId, ref: 'FinancialLedger', default: null })
  reversalOfTransactionId!: Types.ObjectId | null;

  @Prop({ type: Types.ObjectId, default: null })
  termId!: Types.ObjectId | null;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  createdBy!: Types.ObjectId;

  createdAt!: Date;
}

export const FinancialLedgerSchema = SchemaFactory.createForClass(FinancialLedger);

FinancialLedgerSchema.index({ idempotencyKey: 1 }, { unique: true });
FinancialLedgerSchema.index({ 'entries.groupId': 1, effectiveDate: -1, createdAt: -1 });
FinancialLedgerSchema.index({ 'entries.groupId': 1, 'entries.termId': 1, effectiveDate: -1 });
FinancialLedgerSchema.index({ termId: 1, effectiveDate: -1, createdAt: -1 });
FinancialLedgerSchema.index({ referenceType: 1, referenceId: 1 });
FinancialLedgerSchema.index({ transactionType: 1, createdAt: -1 });
FinancialLedgerSchema.index({ effectiveDate: -1, transactionType: 1 });
