import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { ClientSession, HydratedDocument, Model } from 'mongoose';

export type CounterDocument = HydratedDocument<Counter>;

export type EntityCounterKey =
  | 'MEMBER'
  | 'GROUP'
  | 'ENROLLMENT'
  | 'OBLIGATION'
  | 'PAYMENT'
  | 'LEDGER'
  | 'RECEIPT'
  | 'RESERVATION'
  | 'PAYOUT_REQUEST'
  | 'PAYOUT'
  | 'MATURITY_SETTLEMENT'
  | 'FUNDING_SOURCE'
  | 'BORROWING'
  | 'BORROWING_RECEIPT'
  | 'INTEREST_DUE'
  | 'INTEREST_PAYMENT'
  | 'PRINCIPAL_REPAYMENT'
  | 'FUND_CHIT_GROUP'
  | 'FUND_CHIT_TERM'
  | 'FUND_CHIT_ENROLLMENT'
  | 'FUND_CHIT_OBLIGATION'
  | 'FUND_CHIT_PAYMENT'
  | 'FUND_CHIT_PENALTY'
  | 'FUND_CHIT_PENALTY_PAYMENT'
  | 'FUND_REQUEST'
  | 'FUND_AGREEMENT'
  | 'FUND_DISBURSEMENT'
  | 'FUND_INTEREST_DUE'
  | 'FUND_INTEREST_PAYMENT'
  | 'FUND_PRINCIPAL_REPAYMENT'
  | 'FUND_CHIT_SAVINGS_CALC'
  | 'FUND_CHIT_BENEFIT_APPROVAL'
  | 'FUND_CHIT_SETTLEMENT'
  | 'FUND_CHIT_SETTLEMENT_PAYMENT'
  | 'FUND_CHIT_EARLY_EXIT'
  | 'FUND_CHIT_EXPENSE'
  | 'ANNOUNCEMENT'
  | 'DASHBOARD_SNAPSHOT';

export type EntityCodePrefix =
  | 'MEM'
  | 'GRP'
  | 'ENR'
  | 'OBL'
  | 'PAY'
  | 'TXN'
  | 'RCP'
  | 'RES'
  | 'PRQ'
  | 'PO'
  | 'MAT'
  | 'FDS'
  | 'BRW'
  | 'BRC'
  | 'IND'
  | 'INP'
  | 'PRP'
  | 'FCG'
  | 'FCT'
  | 'FCE'
  | 'FCO'
  | 'FCP'
  | 'FPN'
  | 'FPP'
  | 'FRQ'
  | 'FAG'
  | 'FDB'
  | 'FID'
  | 'FIP'
  | 'FPR'
  | 'FSC'
  | 'FBA'
  | 'FST'
  | 'FSP'
  | 'FEE'
  | 'FEX'
  | 'ANN';

/**
 * Atomic sequence counter document stored in MongoDB to prevent
 * code and sequence collisions under concurrent transactions.
 */
@Schema({ collection: 'counters', versionKey: false })
export class Counter {
  @Prop({ type: String, required: true })
  _id!: string;

  @Prop({ type: Number, required: true, default: 0 })
  seq!: number;
}

export const CounterSchema = SchemaFactory.createForClass(Counter);

export async function generateNextFormattedCode(
  counterModel: Model<CounterDocument>,
  counterKey: EntityCounterKey,
  prefix: EntityCodePrefix,
  session?: ClientSession,
): Promise<string> {
  const updated = await counterModel
    .findOneAndUpdate(
      { _id: counterKey },
      { $inc: { seq: 1 } },
      { upsert: true, new: true, session },
    )
    .exec();

  const sequence = updated?.seq ?? 1;
  return `${prefix}-${String(sequence).padStart(4, '0')}`;
}

export async function generateNextGroupEnrollmentNumber(
  counterModel: Model<CounterDocument>,
  groupId: string,
  session?: ClientSession,
): Promise<number> {
  const updated = await counterModel
    .findOneAndUpdate(
      { _id: `GROUP_ENROLLMENT_${groupId}` },
      { $inc: { seq: 1 } },
      { upsert: true, new: true, session },
    )
    .exec();

  return updated?.seq ?? 1;
}

/**
 * Atomically reserves a contiguous block of formatted codes in ONE MongoDB $inc round-trip.
 */
export async function reserveFormattedCodeRange(
  counterModel: Model<CounterDocument>,
  counterKey: EntityCounterKey,
  prefix: EntityCodePrefix,
  count: number,
  session?: ClientSession,
): Promise<string[]> {
  if (count <= 0) return [];
  const updated = await counterModel
    .findOneAndUpdate(
      { _id: counterKey },
      { $inc: { seq: count } },
      { upsert: true, new: true, session },
    )
    .exec();

  const endSeq = updated?.seq ?? count;
  const startSeq = endSeq - count + 1;
  const codes: string[] = [];
  for (let seq = startSeq; seq <= endSeq; seq += 1) {
    codes.push(`${prefix}-${String(seq).padStart(4, '0')}`);
  }
  return codes;
}

/**
 * Atomically reserves a contiguous range of per-group sequential enrollment numbers.
 */
export async function reserveGroupEnrollmentNumberRange(
  counterModel: Model<CounterDocument>,
  groupId: string,
  count: number,
  session?: ClientSession,
): Promise<number[]> {
  if (count <= 0) return [];
  const updated = await counterModel
    .findOneAndUpdate(
      { _id: `GROUP_ENROLLMENT_${groupId}` },
      { $inc: { seq: count } },
      { upsert: true, new: true, session },
    )
    .exec();

  const endSeq = updated?.seq ?? count;
  const startSeq = endSeq - count + 1;
  const nums: number[] = [];
  for (let seq = startSeq; seq <= endSeq; seq += 1) {
    nums.push(seq);
  }
  return nums;
}

export async function generateNextTermEnrollmentNumber(
  counterModel: Model<CounterDocument>,
  termId: string,
  session?: ClientSession,
): Promise<number> {
  const updated = await counterModel
    .findOneAndUpdate(
      { _id: `TERM_ENROLLMENT_${termId}` },
      { $inc: { seq: 1 } },
      { upsert: true, new: true, session },
    )
    .exec();

  return updated?.seq ?? 1;
}

export async function generateNextGroupTermNumber(
  counterModel: Model<CounterDocument>,
  groupId: string,
  session?: ClientSession,
): Promise<number> {
  const updated = await counterModel
    .findOneAndUpdate(
      { _id: `GROUP_TERM_${groupId}` },
      { $inc: { seq: 1 } },
      { upsert: true, new: true, session },
    )
    .exec();

  return updated?.seq ?? 1;
}
