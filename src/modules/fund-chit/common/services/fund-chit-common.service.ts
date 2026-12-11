import { createHash } from 'crypto';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, Model, Types } from 'mongoose';
import { BusinessClockService } from '@/common/services/business-clock.service';
import { assertValidObjectId } from '@/common/utils/mongo-error.util';
import { AuthenticatedUser } from '@/common/types/authenticated-user.types';
import {
  FundChitGroup,
  FundChitGroupDocument,
} from '@/modules/fund-chit/groups/schemas/fund-chit-group.schema';
import {
  FundChitTerm,
  FundChitTermDocument,
} from '@/modules/fund-chit/terms/schemas/fund-chit-term.schema';
import { LedgerService } from '@/modules/ledger/ledger.service';
import { TermFundBalanceView } from '@/modules/ledger/types/ledger.types';
import { Member, MemberDocument } from '@/modules/members/schemas/member.schema';
import { PaymentMethod } from '@/modules/payments/enums/payment.enum';
import {
  PaymentIdempotency,
  PaymentIdempotencyDocument,
} from '@/modules/payments/schemas/payment-idempotency.schema';
import { UserRole } from '@/modules/users/enums/user-role.enum';

@Injectable()
export class FundChitCommonService {
  private readonly clock: BusinessClockService;

  constructor(
    @InjectModel(FundChitGroup.name)
    private readonly fcGroupModel: Model<FundChitGroupDocument>,
    @InjectModel(FundChitTerm.name)
    private readonly termModel: Model<FundChitTermDocument>,
    @InjectModel(Member.name)
    private readonly memberModel: Model<MemberDocument>,
    @InjectModel(PaymentIdempotency.name)
    private readonly idempotencyModel: Model<PaymentIdempotencyDocument>,
    private readonly ledgerService: LedgerService,
    @Optional() private readonly configService?: ConfigService,
    @Optional() clock?: BusinessClockService,
  ) {
    this.clock = clock ?? new BusinessClockService();
  }

  /**
   * Enforces compliance restriction: real-money operations are disabled unless
   * synthetic development/testing mode is explicitly active or legal/accounting sign-off is configured.
   */
  assertFundChitOperationsEnabled(): void {
    const nodeEnv =
      this.configService?.get<string>('app.nodeEnv') ?? process.env.NODE_ENV ?? 'development';
    const allowSynthetic =
      this.configService?.get<boolean>('app.allowSyntheticFundChitOperations') ??
      ((process.env.ALLOW_SYNTHETIC_FUND_CHIT_OPERATIONS ??
        (nodeEnv === 'production' ? 'false' : 'true')) === 'true' &&
        nodeEnv !== 'production');
    const realMoneyEnabled =
      this.configService?.get<boolean>('app.realMoneyOperationsEnabled') ??
      process.env.REAL_MONEY_OPERATIONS_ENABLED === 'true';

    if (!allowSynthetic && !realMoneyEnabled) {
      throw new ForbiddenException(
        'Fund Chit financial operations are disabled pending legal and accounting approval.',
      );
    }
  }

  requireIdempotencyKey(headerValue: string | undefined): string {
    const key = headerValue?.trim();
    if (!key || key.length < 4 || key.length > 128) {
      throw new BadRequestException(
        'Idempotency-Key header is required (4..128 characters) for financial posting.',
      );
    }
    return key;
  }

  computeHash(payload: unknown): string {
    return createHash('sha256').update(JSON.stringify(payload)).digest('hex');
  }

  assertClearedPaymentMethod(paymentMethod: PaymentMethod, chequeCleared?: boolean): void {
    if (paymentMethod === PaymentMethod.CHEQUE && chequeCleared !== true) {
      throw new BadRequestException(
        'Uncleared CHEQUE payments cannot be posted. Confirm chequeCleared=true for cleared cheques or use CASH, UPI, or BANK_TRANSFER.',
      );
    }
  }

  assertNotFutureBusinessDate(isoDate: string, fieldLabel = 'date'): void {
    const todayIst = this.clock.getTodayIstIsoDate();
    if (isoDate > todayIst) {
      throw new BadRequestException(
        `Future-dated ${fieldLabel} (${isoDate}) is rejected. Current business date is ${todayIst}.`,
      );
    }
  }

  /**
   * Acquires deterministic write locks on both the canonical Group and the FundChitTerm
   * inside an active MongoDB transaction to serialize cash and term-state mutations.
   */
  async acquireGroupAndTermLocksInSession(
    groupId: string,
    termId: string,
    session: ClientSession,
  ): Promise<FundChitTermDocument> {
    await this.ledgerService.acquireGroupLockInSession(groupId, session);
    const termObjectId = assertValidObjectId(termId, 'term ID');
    const term = await this.termModel
      .findOneAndUpdate(
        { _id: termObjectId, groupId: assertValidObjectId(groupId, 'group ID') },
        { $inc: { termLockVersion: 1 } },
        { new: true, session },
      )
      .exec();
    if (!term) {
      throw new NotFoundException('Fund Chit term not found for the specified group.');
    }
    return term;
  }

  /**
   * Checks strict term-level and group-level available cash inside a transaction,
   * preventing cash overspending or silent cross-term cash consumption.
   */
  async assertSufficientTermAvailableCash(
    groupId: string,
    termId: string,
    requiredPaise: number,
    operationLabel: string,
    session: ClientSession,
  ): Promise<TermFundBalanceView> {
    const balance = await this.ledgerService.getTermFundBalance(groupId, termId, session);
    if (balance.effectiveAvailableFundsPaise < requiredPaise) {
      throw new UnprocessableEntityException(
        `Insufficient available term cash for ${operationLabel}. Required: ₹${(requiredPaise / 100).toFixed(2)}, Term Available: ₹${(balance.termAvailableFundsPaise / 100).toFixed(2)}, Group Available: ₹${(balance.groupAvailableFundsPaise / 100).toFixed(2)}.`,
      );
    }
    return balance;
  }

  async resolveMemberForActorOrThrow(
    userId: string,
    session?: ClientSession,
  ): Promise<MemberDocument> {
    const member = await this.memberModel
      .findOne({ userId: new Types.ObjectId(userId) }, null, session ? { session } : undefined)
      .exec();
    if (!member) {
      throw new ForbiddenException('No member profile is linked to your account.');
    }
    return member;
  }

  async assertMemberOwnership(
    actor: AuthenticatedUser,
    ownerMemberId: Types.ObjectId | string,
    resourceLabel = 'resource',
  ): Promise<void> {
    if (actor.role === UserRole.ADMIN) {
      return;
    }
    const member = await this.resolveMemberForActorOrThrow(actor.userId);
    if (!member._id.equals(new Types.ObjectId(ownerMemberId.toString()))) {
      throw new ForbiddenException(`You can only access your own ${resourceLabel}.`);
    }
  }

  async getIdempotencyRecord(
    operationKey: string,
    session?: ClientSession,
  ): Promise<PaymentIdempotencyDocument | null> {
    return this.idempotencyModel
      .findOne({ operationKey }, null, session ? { session } : undefined)
      .exec();
  }

  async saveIdempotencyRecord(
    operationKey: string,
    requestHash: string,
    responseSnapshot: Record<string, unknown>,
    session: ClientSession,
  ): Promise<void> {
    await this.idempotencyModel.create(
      [
        {
          operationKey,
          requestHash,
          responseSnapshot,
        },
      ],
      { session },
    );
  }
}
