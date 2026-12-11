import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { Connection, FilterQuery, Model, Types } from 'mongoose';
import { PaginatedResult } from '@/common/interceptors/response.interceptor';
import { BusinessClockService } from '@/common/services/business-clock.service';
import { AuthenticatedUser } from '@/common/types/authenticated-user.types';
import { assertValidObjectId } from '@/common/utils/mongo-error.util';
import { buildPaginationMeta, normalizePagination } from '@/common/utils/pagination.util';
import { runInTransaction } from '@/common/utils/transaction.util';
import { AuditService } from '@/modules/audit/audit.service';
import { AuditAction, AuditEntityType } from '@/modules/audit/enums/audit-action.enum';
import {
  FundAgreementStatus,
  FundDistributionStatus,
  FundInterestType,
  FundRepaymentStatus,
  PenaltySourceType,
  PenaltyStatus,
} from '@/modules/fund-chit/common/enums/fund-chit.enum';
import { FundChitCommonService } from '@/modules/fund-chit/common/services/fund-chit-common.service';
import {
  AcceptCloseDrawdownDto,
  ChangeFundInterestRateDto,
  CloseFundAgreementDto,
  FundAgreementQueryDto,
  RequestCloseDrawdownDto,
} from '@/modules/fund-chit/fund-agreements/dto/fund-agreement.dto';
import {
  FundAgreementVersion,
  FundAgreementVersionDocument,
} from '@/modules/fund-chit/fund-agreements/schemas/fund-agreement-version.schema';
import {
  FundAgreement,
  FundAgreementDocument,
} from '@/modules/fund-chit/fund-agreements/schemas/fund-agreement.schema';
import {
  FundInterestDue,
  FundInterestDueDocument,
} from '@/modules/fund-chit/fund-interest/schemas/fund-interest-due.schema';
import {
  FundChitPenalty,
  FundChitPenaltyDocument,
} from '@/modules/fund-chit/penalties/schemas/fund-chit-penalty.schema';
import { UserRole } from '@/modules/users/enums/user-role.enum';

export interface SafeFundAgreement {
  id: string;
  agreementCode: string;
  fundRequestId: string;
  groupId: string;
  termId: string;
  enrollmentId: string;
  memberId: string;
  approvedPrincipalPaise: number;
  totalDistributedPrincipalPaise: number;
  undistributedPrincipalPaise: number;
  availableDrawdownPaise: number;
  totalPrincipalRepaidPaise: number;
  outstandingPrincipalPaise: number;
  interestType: FundInterestType;
  interestCalculationMethod: string;
  interestRateBps: number | null;
  originalFixedInterestPaise: number | null;
  fixedInterestReferencePrincipalPaise: number | null;
  currentTermsVersion: number;
  distributionStatus: FundDistributionStatus;
  repaymentStatus: FundRepaymentStatus;
  agreementStatus: FundAgreementStatus;
  drawdownClosed: boolean;
  drawdownCloseRequested: boolean;
  approvedAt: Date;
  firstDistributedAt: Date | null;
  lastDistributedAt: Date | null;
  drawdownClosedAt: Date | null;
  closedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

@Injectable()
export class FundAgreementsService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(FundAgreement.name)
    private readonly agreementModel: Model<FundAgreementDocument>,
    @InjectModel(FundAgreementVersion.name)
    private readonly versionModel: Model<FundAgreementVersionDocument>,
    @InjectModel(FundInterestDue.name)
    private readonly interestDueModel: Model<FundInterestDueDocument>,
    @InjectModel(FundChitPenalty.name)
    private readonly penaltyModel: Model<FundChitPenaltyDocument>,
    private readonly commonService: FundChitCommonService,
    private readonly auditService: AuditService,
    private readonly clock: BusinessClockService,
  ) {}

  async findAll(query: FundAgreementQueryDto): Promise<PaginatedResult<SafeFundAgreement>> {
    const { page, limit, skip } = normalizePagination(query.page, query.limit);
    const filter: FilterQuery<FundAgreementDocument> = {};
    if (query.groupId) {
      filter.groupId = assertValidObjectId(query.groupId, 'group ID');
    }
    if (query.termId) {
      filter.termId = assertValidObjectId(query.termId, 'term ID');
    }
    if (query.enrollmentId) {
      filter.enrollmentId = assertValidObjectId(query.enrollmentId, 'enrollment ID');
    }
    if (query.memberId) {
      filter.memberId = assertValidObjectId(query.memberId, 'member ID');
    }
    if (query.agreementStatus) {
      filter.agreementStatus = query.agreementStatus;
    }
    if (query.distributionStatus) {
      filter.distributionStatus = query.distributionStatus;
    }

    const [docs, total] = await Promise.all([
      this.agreementModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).exec(),
      this.agreementModel.countDocuments(filter).exec(),
    ]);

    return {
      items: docs.map((d) => this.toSafeAgreement(d)),
      meta: buildPaginationMeta(page, limit, total),
      message: 'Fund agreements retrieved successfully',
    };
  }

  async findMine(
    userId: string,
    query: FundAgreementQueryDto,
  ): Promise<PaginatedResult<SafeFundAgreement>> {
    const member = await this.commonService.resolveMemberForActorOrThrow(userId);
    return this.findAll({ ...query, memberId: member._id.toString() });
  }

  async findById(agreementId: string, actor: AuthenticatedUser): Promise<SafeFundAgreement> {
    const objId = assertValidObjectId(agreementId, 'fund agreement ID');
    const doc = await this.agreementModel.findById(objId).exec();
    if (!doc) {
      throw new NotFoundException('Fund agreement not found.');
    }
    await this.commonService.assertMemberOwnership(actor, doc.memberId, 'fund agreements');
    return this.toSafeAgreement(doc);
  }

  async getTermsHistory(
    agreementId: string,
    actor: AuthenticatedUser,
  ): Promise<Array<Record<string, unknown>>> {
    const objId = assertValidObjectId(agreementId, 'fund agreement ID');
    const agreement = await this.agreementModel.findById(objId).exec();
    if (!agreement) {
      throw new NotFoundException('Fund agreement not found.');
    }
    await this.commonService.assertMemberOwnership(actor, agreement.memberId, 'fund agreements');

    const versions = await this.versionModel
      .find({ fundAgreementId: agreement._id })
      .sort({ termsVersion: -1 })
      .exec();

    return versions.map((v) => ({
      id: v._id.toString(),
      termsVersion: v.termsVersion,
      interestType: v.interestType,
      interestRateBps: v.interestRateBps ?? null,
      fixedInterestPaise: v.fixedInterestPaise ?? null,
      referencePrincipalPaise: v.referencePrincipalPaise ?? null,
      effectiveFromCycleNumber: v.effectiveFromCycleNumber,
      reason: v.reason,
      approvedBy: v.approvedBy.toString(),
      approvedAt: v.approvedAt,
    }));
  }

  async changeInterestRate(
    agreementId: string,
    dto: ChangeFundInterestRateDto,
    actorUserId: string,
  ): Promise<SafeFundAgreement> {
    this.commonService.assertFundChitOperationsEnabled();
    const objId = assertValidObjectId(agreementId, 'fund agreement ID');

    if (dto.interestType === FundInterestType.PERCENTAGE && dto.interestRateBps === undefined) {
      throw new BadRequestException('interestRateBps is required for PERCENTAGE interest.');
    }
    if (
      dto.interestType === FundInterestType.FIXED_AMOUNT &&
      dto.fixedInterestPaise === undefined
    ) {
      throw new BadRequestException('fixedInterestPaise is required for FIXED_AMOUNT interest.');
    }

    return runInTransaction(this.connection, async (session) => {
      const agreement = await this.agreementModel
        .findOneAndUpdate(
          { _id: objId },
          { $inc: { agreementLockVersion: 1 } },
          { new: true, session },
        )
        .exec();
      if (!agreement) {
        throw new NotFoundException('Fund agreement not found.');
      }

      if (
        agreement.agreementStatus === FundAgreementStatus.CLOSED ||
        agreement.agreementStatus === FundAgreementStatus.CANCELLED
      ) {
        throw new BadRequestException(
          `Cannot modify interest rate on agreement in ${agreement.agreementStatus} status.`,
        );
      }

      const latestGeneratedDue = await this.interestDueModel
        .findOne({ fundAgreementId: agreement._id }, { interestCycleNumber: 1 }, { session })
        .sort({ interestCycleNumber: -1 })
        .exec();

      if (
        latestGeneratedDue &&
        dto.effectiveFromCycleNumber <= latestGeneratedDue.interestCycleNumber
      ) {
        throw new BadRequestException(
          `effectiveFromCycleNumber (${dto.effectiveFromCycleNumber}) must be strictly greater than latest generated interest cycle (${latestGeneratedDue.interestCycleNumber}). Retroactive modification is prohibited.`,
        );
      }

      const beforeState = {
        currentTermsVersion: agreement.currentTermsVersion,
        interestType: agreement.interestType,
        interestRateBps: agreement.interestRateBps,
        originalFixedInterestPaise: agreement.originalFixedInterestPaise,
      };

      const nextVersion = agreement.currentTermsVersion + 1;
      const isFixed = dto.interestType === FundInterestType.FIXED_AMOUNT;
      const refPrincipal = isFixed
        ? (agreement.fixedInterestReferencePrincipalPaise ?? agreement.approvedPrincipalPaise)
        : null;

      await this.versionModel.create(
        [
          {
            fundAgreementId: agreement._id,
            groupId: agreement.groupId,
            termId: agreement.termId,
            termsVersion: nextVersion,
            interestType: dto.interestType,
            interestRateBps: !isFixed ? dto.interestRateBps! : null,
            fixedInterestPaise: isFixed ? dto.fixedInterestPaise! : null,
            referencePrincipalPaise: refPrincipal,
            effectiveFromCycleNumber: dto.effectiveFromCycleNumber,
            reason: dto.reason.trim(),
            approvedBy: new Types.ObjectId(actorUserId),
            approvedAt: this.clock.getNow(),
          },
        ],
        { session },
      );

      agreement.interestType = dto.interestType;
      agreement.interestRateBps = !isFixed ? dto.interestRateBps! : null;
      agreement.originalFixedInterestPaise = isFixed ? dto.fixedInterestPaise! : null;
      agreement.fixedInterestReferencePrincipalPaise = refPrincipal;
      agreement.currentTermsVersion = nextVersion;
      const saved = await agreement.save({ session });

      await this.auditService.record(
        {
          action: AuditAction.FUND_AGREEMENT_INTEREST_MODIFIED,
          entityType: AuditEntityType.FUND_AGREEMENT,
          entityId: saved._id.toString(),
          actorUserId,
          actorRole: UserRole.ADMIN,
          groupId: saved.groupId.toString(),
          termId: saved.termId.toString(),
          enrollmentId: saved.enrollmentId.toString(),
          reason: dto.reason.trim(),
          beforeState,
          afterState: {
            currentTermsVersion: nextVersion,
            interestType: saved.interestType,
            interestRateBps: saved.interestRateBps,
            originalFixedInterestPaise: saved.originalFixedInterestPaise,
            effectiveFromCycleNumber: dto.effectiveFromCycleNumber,
          },
        },
        session,
      );

      return this.toSafeAgreement(saved);
    });
  }

  async requestCloseDrawdown(
    agreementId: string,
    dto: RequestCloseDrawdownDto,
    actorUserId: string,
  ): Promise<SafeFundAgreement> {
    const objId = assertValidObjectId(agreementId, 'fund agreement ID');

    return runInTransaction(this.connection, async (session) => {
      const agreement = await this.agreementModel.findById(objId, null, { session }).exec();
      if (!agreement) {
        throw new NotFoundException('Fund agreement not found.');
      }
      if (agreement.drawdownClosed || agreement.undistributedPrincipalPaise <= 0) {
        throw new ConflictException(
          'No remaining undistributed principal exists on this agreement.',
        );
      }

      agreement.drawdownCloseRequested = true;
      agreement.drawdownCloseRequestedAt = this.clock.getNow();
      agreement.drawdownCloseRequestReason = dto.reason.trim();
      const saved = await agreement.save({ session });

      await this.auditService.record(
        {
          action: AuditAction.FUND_AGREEMENT_DRAWDOWN_CLOSE_REQUESTED,
          entityType: AuditEntityType.FUND_AGREEMENT,
          entityId: saved._id.toString(),
          actorUserId,
          actorRole: UserRole.ADMIN,
          groupId: saved.groupId.toString(),
          termId: saved.termId.toString(),
          enrollmentId: saved.enrollmentId.toString(),
          reason: dto.reason.trim(),
          afterState: {
            undistributedPrincipalPaise: saved.undistributedPrincipalPaise,
            drawdownCloseRequested: true,
          },
        },
        session,
      );

      return this.toSafeAgreement(saved);
    });
  }

  async acceptCloseDrawdown(
    agreementId: string,
    dto: AcceptCloseDrawdownDto,
    actor: AuthenticatedUser,
  ): Promise<SafeFundAgreement> {
    const objId = assertValidObjectId(agreementId, 'fund agreement ID');

    return runInTransaction(this.connection, async (session) => {
      const agreement = await this.agreementModel.findById(objId, null, { session }).exec();
      if (!agreement) {
        throw new NotFoundException('Fund agreement not found.');
      }

      if (actor.role === UserRole.MEMBER) {
        await this.commonService.assertMemberOwnership(
          actor,
          agreement.memberId,
          'fund agreements',
        );
      } else if (!dto.acceptanceEvidence || dto.acceptanceEvidence.trim().length < 3) {
        throw new ForbiddenException(
          'Admin recording member drawdown closure acceptance must provide acceptanceEvidence.',
        );
      }

      if (!agreement.drawdownCloseRequested) {
        throw new BadRequestException(
          'Drawdown closure has not been requested for this agreement.',
        );
      }
      if (agreement.drawdownClosed) {
        throw new ConflictException('Drawdown is already closed.');
      }

      const now = this.clock.getNow();
      agreement.drawdownClosed = true;
      agreement.drawdownCloseAcceptedAt = now;
      agreement.drawdownCloseAcceptanceEvidence = dto.acceptanceEvidence
        ? dto.acceptanceEvidence.trim()
        : 'Member accepted drawdown closure';
      agreement.drawdownClosedAt = now;
      agreement.distributionStatus = FundDistributionStatus.DRAWDOWN_CLOSED;
      if (agreement.totalDistributedPrincipalPaise === 0) {
        agreement.agreementStatus = FundAgreementStatus.DRAWDOWN_CLOSED;
      }
      const saved = await agreement.save({ session });

      await this.auditService.record(
        {
          action: AuditAction.FUND_AGREEMENT_DRAWDOWN_CLOSED,
          entityType: AuditEntityType.FUND_AGREEMENT,
          entityId: saved._id.toString(),
          actorUserId: actor.userId,
          actorRole: actor.role,
          groupId: saved.groupId.toString(),
          termId: saved.termId.toString(),
          enrollmentId: saved.enrollmentId.toString(),
          afterState: {
            drawdownClosed: true,
            cancelledUndistributedPaise: saved.undistributedPrincipalPaise,
            acceptanceEvidence: saved.drawdownCloseAcceptanceEvidence,
          },
        },
        session,
      );

      return this.toSafeAgreement(saved);
    });
  }

  async closeAgreement(
    agreementId: string,
    dto: CloseFundAgreementDto,
    actorUserId: string,
  ): Promise<SafeFundAgreement> {
    const objId = assertValidObjectId(agreementId, 'fund agreement ID');

    return runInTransaction(this.connection, async (session) => {
      const agreement = await this.agreementModel.findById(objId, null, { session }).exec();
      if (!agreement) {
        throw new NotFoundException('Fund agreement not found.');
      }
      if (agreement.agreementStatus === FundAgreementStatus.CLOSED) {
        throw new ConflictException('Fund agreement is already CLOSED.');
      }

      if (agreement.outstandingPrincipalPaise > 0) {
        throw new ConflictException(
          `Cannot close agreement with outstanding principal (${agreement.outstandingPrincipalPaise} paise).`,
        );
      }

      if (agreement.undistributedPrincipalPaise > 0 && !agreement.drawdownClosed) {
        throw new ConflictException(
          `Cannot close agreement with undistributed principal (${agreement.undistributedPrincipalPaise} paise). Complete distribution or obtain member-accepted drawdown closure first.`,
        );
      }

      const interestDues = await this.interestDueModel
        .find({ fundAgreementId: agreement._id }, null, { session })
        .exec();

      const unpaidInterest = interestDues.reduce((s, d) => s + d.outstandingInterestPaise, 0);
      if (unpaidInterest > 0) {
        throw new ConflictException(
          `Cannot close agreement with unpaid fund interest (${unpaidInterest} paise).`,
        );
      }

      const dueIds = interestDues.map((d) => d._id);
      const unpaidPenalties = await this.penaltyModel
        .countDocuments({
          sourceType: PenaltySourceType.FUND_INTEREST,
          sourceObligationId: { $in: dueIds },
          status: { $in: [PenaltyStatus.UNPAID, PenaltyStatus.PARTIALLY_PAID] },
        })
        .session(session)
        .exec();

      if (unpaidPenalties > 0) {
        throw new ConflictException(
          `Cannot close agreement with ${unpaidPenalties} unresolved fund interest penalties.`,
        );
      }

      const prevStatus = agreement.agreementStatus;
      agreement.agreementStatus = FundAgreementStatus.CLOSED;
      agreement.closedAt = this.clock.getNow();
      agreement.closedBy = new Types.ObjectId(actorUserId);
      agreement.closureReason = dto.reason ? dto.reason.trim() : 'Financially settled and closed';
      const saved = await agreement.save({ session });

      await this.auditService.record(
        {
          action: AuditAction.FUND_AGREEMENT_CLOSED,
          entityType: AuditEntityType.FUND_AGREEMENT,
          entityId: saved._id.toString(),
          actorUserId,
          actorRole: UserRole.ADMIN,
          groupId: saved.groupId.toString(),
          termId: saved.termId.toString(),
          enrollmentId: saved.enrollmentId.toString(),
          reason: saved.closureReason,
          beforeState: { agreementStatus: prevStatus },
          afterState: { agreementStatus: FundAgreementStatus.CLOSED },
        },
        session,
      );

      return this.toSafeAgreement(saved);
    });
  }

  toSafeAgreement(doc: FundAgreementDocument): SafeFundAgreement {
    return {
      id: doc._id.toString(),
      agreementCode: doc.agreementCode,
      fundRequestId: doc.fundRequestId.toString(),
      groupId: doc.groupId.toString(),
      termId: doc.termId.toString(),
      enrollmentId: doc.enrollmentId.toString(),
      memberId: doc.memberId.toString(),
      approvedPrincipalPaise: doc.approvedPrincipalPaise,
      totalDistributedPrincipalPaise: doc.totalDistributedPrincipalPaise,
      undistributedPrincipalPaise: doc.undistributedPrincipalPaise,
      availableDrawdownPaise: doc.drawdownClosed ? 0 : doc.undistributedPrincipalPaise,
      totalPrincipalRepaidPaise: doc.totalPrincipalRepaidPaise,
      outstandingPrincipalPaise: doc.outstandingPrincipalPaise,
      interestType: doc.interestType,
      interestCalculationMethod: doc.interestCalculationMethod,
      interestRateBps: doc.interestRateBps ?? null,
      originalFixedInterestPaise: doc.originalFixedInterestPaise ?? null,
      fixedInterestReferencePrincipalPaise: doc.fixedInterestReferencePrincipalPaise ?? null,
      currentTermsVersion: doc.currentTermsVersion,
      distributionStatus: doc.distributionStatus,
      repaymentStatus: doc.repaymentStatus,
      agreementStatus: doc.agreementStatus,
      drawdownClosed: doc.drawdownClosed,
      drawdownCloseRequested: doc.drawdownCloseRequested,
      approvedAt: doc.approvedAt,
      firstDistributedAt: doc.firstDistributedAt ?? null,
      lastDistributedAt: doc.lastDistributedAt ?? null,
      drawdownClosedAt: doc.drawdownClosedAt ?? null,
      closedAt: doc.closedAt ?? null,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
    };
  }
}
