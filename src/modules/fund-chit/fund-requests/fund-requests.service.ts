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
import {
  Counter,
  CounterDocument,
  generateNextFormattedCode,
} from '@/common/schemas/counter.schema';
import { BusinessClockService } from '@/common/services/business-clock.service';
import { AuthenticatedUser } from '@/common/types/authenticated-user.types';
import { assertSafePositivePaise } from '@/common/utils/money.util';
import { assertValidObjectId } from '@/common/utils/mongo-error.util';
import { buildPaginationMeta, normalizePagination } from '@/common/utils/pagination.util';
import { runInTransaction } from '@/common/utils/transaction.util';
import { AuditService } from '@/modules/audit/audit.service';
import { AuditAction, AuditEntityType } from '@/modules/audit/enums/audit-action.enum';
import {
  FundAgreementStatus,
  FundChitEnrollmentStatus,
  FundChitTermStatus,
  FundDistributionStatus,
  FundInterestType,
  FundRepaymentStatus,
  FundRequestStatus,
  MemberAcceptanceStatus,
} from '@/modules/fund-chit/common/enums/fund-chit.enum';
import { FundChitCommonService } from '@/modules/fund-chit/common/services/fund-chit-common.service';
import {
  FundChitEnrollment,
  FundChitEnrollmentDocument,
} from '@/modules/fund-chit/enrollments/schemas/fund-chit-enrollment.schema';
import {
  FundAgreementVersion,
  FundAgreementVersionDocument,
} from '@/modules/fund-chit/fund-agreements/schemas/fund-agreement-version.schema';
import {
  FundAgreement,
  FundAgreementDocument,
} from '@/modules/fund-chit/fund-agreements/schemas/fund-agreement.schema';
import {
  AcceptFundTermsDto,
  ApproveFundRequestDto,
  CreateFundRequestDto,
  DeclineFundTermsDto,
  FundRequestQueryDto,
  FundRequestReasonDto,
  ProposeFundTermsDto,
} from '@/modules/fund-chit/fund-requests/dto/fund-request.dto';
import {
  FundRequest,
  FundRequestDocument,
} from '@/modules/fund-chit/fund-requests/schemas/fund-request.schema';
import {
  FundChitObligation,
  FundChitObligationDocument,
} from '@/modules/fund-chit/obligations/schemas/fund-chit-obligation.schema';
import {
  FundChitTerm,
  FundChitTermDocument,
} from '@/modules/fund-chit/terms/schemas/fund-chit-term.schema';
import { LedgerService } from '@/modules/ledger/ledger.service';
import { UserRole } from '@/modules/users/enums/user-role.enum';

export interface SafeFundRequest {
  id: string;
  requestCode: string;
  groupId: string;
  termId: string;
  enrollmentId: string;
  memberId: string;
  requestedAmountPaise: number;
  requestedPurpose: string | null;
  requestedAt: Date;
  proposedAmountPaise: number | null;
  proposedInterestType: FundInterestType | null;
  proposedInterestRateBps: number | null;
  proposedFixedInterestPaise: number | null;
  proposedTermsVersion: number;
  proposedAt: Date | null;
  proposalNotes: string | null;
  memberAcceptanceStatus: MemberAcceptanceStatus;
  acceptedTermsVersion: number | null;
  acceptedAt: Date | null;
  acceptanceEvidence: string | null;
  declineReason: string | null;
  pendingSavingsAtReviewPaise: number;
  duesOverrideReason: string | null;
  approvedAt: Date | null;
  rejectionReason: string | null;
  cancellationReason: string | null;
  status: FundRequestStatus;
  fundAgreementId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

@Injectable()
export class FundRequestsService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(FundRequest.name) private readonly requestModel: Model<FundRequestDocument>,
    @InjectModel(FundAgreement.name)
    private readonly agreementModel: Model<FundAgreementDocument>,
    @InjectModel(FundAgreementVersion.name)
    private readonly agreementVersionModel: Model<FundAgreementVersionDocument>,
    @InjectModel(FundChitEnrollment.name)
    private readonly enrollmentModel: Model<FundChitEnrollmentDocument>,
    @InjectModel(FundChitTerm.name) private readonly termModel: Model<FundChitTermDocument>,
    @InjectModel(FundChitObligation.name)
    private readonly obligationModel: Model<FundChitObligationDocument>,
    @InjectModel(Counter.name) private readonly counterModel: Model<CounterDocument>,
    private readonly commonService: FundChitCommonService,
    private readonly ledgerService: LedgerService,
    private readonly auditService: AuditService,
    private readonly clock: BusinessClockService,
  ) {}

  async create(dto: CreateFundRequestDto, actor: AuthenticatedUser): Promise<SafeFundRequest> {
    this.commonService.assertFundChitOperationsEnabled();
    assertSafePositivePaise(dto.requestedAmountPaise, 'requestedAmountPaise');
    const enrollObjId = assertValidObjectId(dto.enrollmentId, 'enrollment ID');

    return runInTransaction(this.connection, async (session) => {
      const enrollment = await this.enrollmentModel.findById(enrollObjId, null, { session }).exec();
      if (!enrollment) {
        throw new NotFoundException('Fund Chit enrollment not found.');
      }

      await this.commonService.assertMemberOwnership(actor, enrollment.memberId, 'enrollments');

      if (enrollment.status !== FundChitEnrollmentStatus.ACTIVE) {
        throw new BadRequestException(
          `Only ACTIVE enrollments can submit fund requests (current status: ${enrollment.status}).`,
        );
      }

      const term = await this.termModel.findById(enrollment.termId, null, { session }).exec();
      if (!term || term.status !== FundChitTermStatus.ACTIVE) {
        throw new BadRequestException(
          'Fund requests can only be submitted for ACTIVE Fund Chit terms.',
        );
      }

      const requestCode = await generateNextFormattedCode(
        this.counterModel,
        'FUND_REQUEST',
        'FRQ',
        session,
      );

      const now = this.clock.getNow();
      const [created] = await this.requestModel.create(
        [
          {
            requestCode,
            groupId: enrollment.groupId,
            termId: enrollment.termId,
            enrollmentId: enrollment._id,
            memberId: enrollment.memberId,
            requestedAmountPaise: dto.requestedAmountPaise,
            requestedPurpose: dto.requestedPurpose ? dto.requestedPurpose.trim() : null,
            requestedAt: now,
            status: FundRequestStatus.PENDING,
            memberAcceptanceStatus: MemberAcceptanceStatus.NOT_APPLICABLE,
            createdBy: new Types.ObjectId(actor.userId),
            updatedBy: new Types.ObjectId(actor.userId),
          },
        ],
        { session },
      );

      if (!created) {
        throw new Error('Failed to create fund request.');
      }

      await this.auditService.record(
        {
          action: AuditAction.FUND_REQUEST_CREATED,
          entityType: AuditEntityType.FUND_REQUEST,
          entityId: created._id.toString(),
          actorUserId: actor.userId,
          actorRole: actor.role,
          groupId: enrollment.groupId.toString(),
          termId: enrollment.termId.toString(),
          enrollmentId: enrollment._id.toString(),
          afterState: {
            requestCode,
            requestedAmountPaise: dto.requestedAmountPaise,
            status: created.status,
          },
        },
        session,
      );

      return this.toSafeRequest(created);
    });
  }

  async findAll(query: FundRequestQueryDto): Promise<PaginatedResult<SafeFundRequest>> {
    const { page, limit, skip } = normalizePagination(query.page, query.limit);
    const filter: FilterQuery<FundRequestDocument> = {};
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
    if (query.status) {
      filter.status = query.status;
    }

    const [docs, total] = await Promise.all([
      this.requestModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).exec(),
      this.requestModel.countDocuments(filter).exec(),
    ]);

    return {
      items: docs.map((d) => this.toSafeRequest(d)),
      meta: buildPaginationMeta(page, limit, total),
      message: 'Fund requests retrieved successfully',
    };
  }

  async findMine(
    userId: string,
    query: FundRequestQueryDto,
  ): Promise<PaginatedResult<SafeFundRequest>> {
    const member = await this.commonService.resolveMemberForActorOrThrow(userId);
    return this.findAll({ ...query, memberId: member._id.toString() });
  }

  async findById(requestId: string, actor: AuthenticatedUser): Promise<SafeFundRequest> {
    const objId = assertValidObjectId(requestId, 'fund request ID');
    const doc = await this.requestModel.findById(objId).exec();
    if (!doc) {
      throw new NotFoundException('Fund request not found.');
    }
    await this.commonService.assertMemberOwnership(actor, doc.memberId, 'fund requests');
    return this.toSafeRequest(doc);
  }

  async proposeTerms(
    requestId: string,
    dto: ProposeFundTermsDto,
    actorUserId: string,
  ): Promise<SafeFundRequest> {
    this.commonService.assertFundChitOperationsEnabled();
    assertSafePositivePaise(dto.proposedAmountPaise, 'proposedAmountPaise');
    this.validateInterestTerms(
      dto.proposedInterestType,
      dto.proposedInterestRateBps,
      dto.proposedFixedInterestPaise,
    );
    const objId = assertValidObjectId(requestId, 'fund request ID');

    return runInTransaction(this.connection, async (session) => {
      const req = await this.requestModel.findById(objId, null, { session }).exec();
      if (!req) {
        throw new NotFoundException('Fund request not found.');
      }

      await this.commonService.acquireGroupAndTermLocksInSession(
        req.groupId.toString(),
        req.termId.toString(),
        session,
      );

      if (
        req.status !== FundRequestStatus.PENDING &&
        req.status !== FundRequestStatus.UNDER_REVIEW &&
        req.status !== FundRequestStatus.PROPOSED &&
        req.status !== FundRequestStatus.AWAITING_MEMBER_ACCEPTANCE
      ) {
        throw new BadRequestException(
          `Cannot propose terms for fund request in ${req.status} status.`,
        );
      }

      const obligations = await this.obligationModel
        .find({ enrollmentId: req.enrollmentId, outstandingAmountPaise: { $gt: 0 } }, null, {
          session,
        })
        .exec();
      const pendingSavingsPaise = obligations.reduce((s, o) => s + o.outstandingAmountPaise, 0);

      const nextVersion = req.proposedTermsVersion + 1;
      req.proposedAmountPaise = dto.proposedAmountPaise;
      req.proposedInterestType = dto.proposedInterestType;
      req.proposedInterestRateBps =
        dto.proposedInterestType === FundInterestType.PERCENTAGE
          ? dto.proposedInterestRateBps!
          : null;
      req.proposedFixedInterestPaise =
        dto.proposedInterestType === FundInterestType.FIXED_AMOUNT
          ? dto.proposedFixedInterestPaise!
          : null;
      req.proposedTermsVersion = nextVersion;
      req.proposedBy = new Types.ObjectId(actorUserId);
      req.proposedAt = this.clock.getNow();
      req.proposalNotes = dto.proposalNotes ? dto.proposalNotes.trim() : null;
      req.pendingSavingsAtReviewPaise = pendingSavingsPaise;
      req.memberAcceptanceStatus = MemberAcceptanceStatus.PENDING;
      req.acceptedTermsVersion = null;
      req.acceptedAt = null;
      req.acceptanceEvidence = null;
      req.status = FundRequestStatus.AWAITING_MEMBER_ACCEPTANCE;
      req.updatedBy = new Types.ObjectId(actorUserId);

      const saved = await req.save({ session });

      await this.auditService.record(
        {
          action: AuditAction.FUND_REQUEST_PROPOSED,
          entityType: AuditEntityType.FUND_REQUEST,
          entityId: saved._id.toString(),
          actorUserId,
          actorRole: UserRole.ADMIN,
          groupId: saved.groupId.toString(),
          termId: saved.termId.toString(),
          enrollmentId: saved.enrollmentId.toString(),
          afterState: {
            proposedAmountPaise: saved.proposedAmountPaise,
            proposedInterestType: saved.proposedInterestType,
            proposedInterestRateBps: saved.proposedInterestRateBps,
            proposedFixedInterestPaise: saved.proposedFixedInterestPaise,
            proposedTermsVersion: saved.proposedTermsVersion,
            pendingSavingsAtReviewPaise: pendingSavingsPaise,
          },
        },
        session,
      );

      return this.toSafeRequest(saved);
    });
  }

  async acceptTerms(
    requestId: string,
    dto: AcceptFundTermsDto,
    actor: AuthenticatedUser,
  ): Promise<SafeFundRequest> {
    const objId = assertValidObjectId(requestId, 'fund request ID');

    return runInTransaction(this.connection, async (session) => {
      const req = await this.requestModel.findById(objId, null, { session }).exec();
      if (!req) {
        throw new NotFoundException('Fund request not found.');
      }

      if (actor.role === UserRole.MEMBER) {
        await this.commonService.assertMemberOwnership(actor, req.memberId, 'fund requests');
      } else if (!dto.acceptanceEvidence || dto.acceptanceEvidence.trim().length < 3) {
        throw new ForbiddenException(
          'Admin recording offline member acceptance must supply explicit acceptanceEvidence.',
        );
      }

      if (req.status !== FundRequestStatus.AWAITING_MEMBER_ACCEPTANCE) {
        throw new BadRequestException(
          `Fund request is not awaiting member acceptance (current status: ${req.status}).`,
        );
      }

      if (dto.termsVersion !== req.proposedTermsVersion) {
        throw new ConflictException(
          `Terms version mismatch: expected ${req.proposedTermsVersion}, received ${dto.termsVersion}.`,
        );
      }

      req.memberAcceptanceStatus = MemberAcceptanceStatus.ACCEPTED;
      req.acceptedTermsVersion = dto.termsVersion;
      req.acceptedAt = this.clock.getNow();
      req.acceptanceEvidence = dto.acceptanceEvidence
        ? dto.acceptanceEvidence.trim()
        : 'Member accepted via API';
      req.status = FundRequestStatus.ACCEPTED;
      req.updatedBy = new Types.ObjectId(actor.userId);

      const saved = await req.save({ session });

      await this.auditService.record(
        {
          action: AuditAction.FUND_REQUEST_ACCEPTED,
          entityType: AuditEntityType.FUND_REQUEST,
          entityId: saved._id.toString(),
          actorUserId: actor.userId,
          actorRole: actor.role,
          groupId: saved.groupId.toString(),
          termId: saved.termId.toString(),
          enrollmentId: saved.enrollmentId.toString(),
          afterState: {
            acceptedTermsVersion: saved.acceptedTermsVersion,
            acceptanceEvidence: saved.acceptanceEvidence,
            status: saved.status,
          },
        },
        session,
      );

      return this.toSafeRequest(saved);
    });
  }

  async declineTerms(
    requestId: string,
    dto: DeclineFundTermsDto,
    actor: AuthenticatedUser,
  ): Promise<SafeFundRequest> {
    const objId = assertValidObjectId(requestId, 'fund request ID');

    return runInTransaction(this.connection, async (session) => {
      const req = await this.requestModel.findById(objId, null, { session }).exec();
      if (!req) {
        throw new NotFoundException('Fund request not found.');
      }

      await this.commonService.assertMemberOwnership(actor, req.memberId, 'fund requests');

      if (req.status !== FundRequestStatus.AWAITING_MEMBER_ACCEPTANCE) {
        throw new BadRequestException(
          `Only requests awaiting member acceptance can be declined (current status: ${req.status}).`,
        );
      }

      req.memberAcceptanceStatus = MemberAcceptanceStatus.DECLINED;
      req.declineReason = dto.reason.trim();
      req.status = FundRequestStatus.REJECTED;
      req.updatedBy = new Types.ObjectId(actor.userId);
      const saved = await req.save({ session });

      await this.auditService.record(
        {
          action: AuditAction.FUND_REQUEST_DECLINED,
          entityType: AuditEntityType.FUND_REQUEST,
          entityId: saved._id.toString(),
          actorUserId: actor.userId,
          actorRole: actor.role,
          groupId: saved.groupId.toString(),
          termId: saved.termId.toString(),
          enrollmentId: saved.enrollmentId.toString(),
          reason: dto.reason.trim(),
          afterState: {
            memberAcceptanceStatus: saved.memberAcceptanceStatus,
            status: saved.status,
          },
        },
        session,
      );

      return this.toSafeRequest(saved);
    });
  }

  async approve(
    requestId: string,
    dto: ApproveFundRequestDto,
    actorUserId: string,
  ): Promise<{ request: SafeFundRequest; agreementId: string; agreementCode: string }> {
    this.commonService.assertFundChitOperationsEnabled();
    const objId = assertValidObjectId(requestId, 'fund request ID');

    return runInTransaction(this.connection, async (session) => {
      const req = await this.requestModel.findById(objId, null, { session }).exec();
      if (!req) {
        throw new NotFoundException('Fund request not found.');
      }

      const term = await this.commonService.acquireGroupAndTermLocksInSession(
        req.groupId.toString(),
        req.termId.toString(),
        session,
      );

      if (term.status !== FundChitTermStatus.ACTIVE) {
        throw new BadRequestException(
          `Fund requests cannot be approved for term in ${term.status} status.`,
        );
      }

      const enrollment = await this.enrollmentModel
        .findById(req.enrollmentId, null, { session })
        .exec();
      if (!enrollment || enrollment.status !== FundChitEnrollmentStatus.ACTIVE) {
        throw new BadRequestException(
          'Fund requests cannot be approved for matured or inactive enrollments.',
        );
      }

      if (
        req.status !== FundRequestStatus.ACCEPTED ||
        req.memberAcceptanceStatus !== MemberAcceptanceStatus.ACCEPTED ||
        req.acceptedTermsVersion !== req.proposedTermsVersion
      ) {
        throw new BadRequestException(
          'Cannot approve fund request before mandatory member acceptance of the current proposed terms.',
        );
      }

      if (!req.proposedAmountPaise || !req.proposedInterestType) {
        throw new BadRequestException('Proposed fund terms are incomplete.');
      }

      const unpaidObligations = await this.obligationModel
        .find({ enrollmentId: req.enrollmentId, outstandingAmountPaise: { $gt: 0 } }, null, {
          session,
        })
        .exec();
      const pendingSavingsPaise = unpaidObligations.reduce(
        (s, o) => s + o.outstandingAmountPaise,
        0,
      );

      if (
        pendingSavingsPaise > 0 &&
        (!dto.duesOverrideReason || dto.duesOverrideReason.trim().length < 3)
      ) {
        throw new BadRequestException(
          `Enrollment has pending savings of ₹${(pendingSavingsPaise / 100).toFixed(2)}. Admin approval with pending dues requires a mandatory duesOverrideReason.`,
        );
      }

      const balance = await this.ledgerService.getTermFundBalance(
        req.groupId.toString(),
        req.termId.toString(),
        session,
      );

      const agreementObjId = new Types.ObjectId();
      const agreementCode = await generateNextFormattedCode(
        this.counterModel,
        'FUND_AGREEMENT',
        'FAG',
        session,
      );

      const now = this.clock.getNow();
      const isFixed = req.proposedInterestType === FundInterestType.FIXED_AMOUNT;
      const fixedRef = isFixed ? req.proposedAmountPaise : null;

      const [agreement] = await this.agreementModel.create(
        [
          {
            _id: agreementObjId,
            agreementCode,
            fundRequestId: req._id,
            groupId: req.groupId,
            termId: req.termId,
            enrollmentId: req.enrollmentId,
            memberId: req.memberId,
            approvedPrincipalPaise: req.proposedAmountPaise,
            totalDistributedPrincipalPaise: 0,
            undistributedPrincipalPaise: req.proposedAmountPaise,
            totalPrincipalRepaidPaise: 0,
            outstandingPrincipalPaise: 0,
            interestType: req.proposedInterestType,
            interestRateBps: !isFixed ? req.proposedInterestRateBps : null,
            originalFixedInterestPaise: isFixed ? req.proposedFixedInterestPaise : null,
            fixedInterestReferencePrincipalPaise: fixedRef,
            currentTermsVersion: 1,
            distributionStatus: FundDistributionStatus.NOT_DISTRIBUTED,
            repaymentStatus: FundRepaymentStatus.NOT_APPLICABLE,
            agreementStatus: FundAgreementStatus.APPROVED,
            approvedAt: now,
            approvedBy: new Types.ObjectId(actorUserId),
            calculationVersion: term.calculationVersion,
          },
        ],
        { session },
      );

      await this.agreementVersionModel.create(
        [
          {
            fundAgreementId: agreementObjId,
            groupId: req.groupId,
            termId: req.termId,
            termsVersion: 1,
            interestType: req.proposedInterestType,
            interestRateBps: !isFixed ? req.proposedInterestRateBps : null,
            fixedInterestPaise: isFixed ? req.proposedFixedInterestPaise : null,
            referencePrincipalPaise: fixedRef,
            effectiveFromCycleNumber: 1,
            reason: 'Initial member-accepted fund agreement terms',
            approvedBy: new Types.ObjectId(actorUserId),
            approvedAt: now,
          },
        ],
        { session },
      );

      req.pendingSavingsAtReviewPaise = pendingSavingsPaise;
      req.duesOverrideReason = dto.duesOverrideReason ? dto.duesOverrideReason.trim() : null;
      req.approvedBy = new Types.ObjectId(actorUserId);
      req.approvedAt = now;
      req.fundAgreementId = agreement!._id;
      req.status =
        balance.effectiveAvailableFundsPaise < req.proposedAmountPaise
          ? FundRequestStatus.AWAITING_FUNDS
          : FundRequestStatus.APPROVED;
      req.updatedBy = new Types.ObjectId(actorUserId);
      const savedReq = await req.save({ session });

      await this.auditService.record(
        {
          action: AuditAction.FUND_REQUEST_APPROVED,
          entityType: AuditEntityType.FUND_REQUEST,
          entityId: savedReq._id.toString(),
          actorUserId,
          actorRole: UserRole.ADMIN,
          groupId: savedReq.groupId.toString(),
          termId: savedReq.termId.toString(),
          enrollmentId: savedReq.enrollmentId.toString(),
          reason: savedReq.duesOverrideReason,
          afterState: {
            agreementId: agreementObjId.toString(),
            agreementCode,
            approvedPrincipalPaise: req.proposedAmountPaise,
            status: savedReq.status,
            availableTermCashPaise: balance.effectiveAvailableFundsPaise,
          },
        },
        session,
      );

      await this.auditService.record(
        {
          action: AuditAction.FUND_AGREEMENT_CREATED,
          entityType: AuditEntityType.FUND_AGREEMENT,
          entityId: agreementObjId.toString(),
          actorUserId,
          actorRole: UserRole.ADMIN,
          groupId: savedReq.groupId.toString(),
          termId: savedReq.termId.toString(),
          enrollmentId: savedReq.enrollmentId.toString(),
          afterState: {
            agreementCode,
            approvedPrincipalPaise: req.proposedAmountPaise,
          },
        },
        session,
      );

      return {
        request: this.toSafeRequest(savedReq),
        agreementId: agreementObjId.toString(),
        agreementCode,
      };
    });
  }

  async reject(
    requestId: string,
    dto: FundRequestReasonDto,
    actorUserId: string,
  ): Promise<SafeFundRequest> {
    const objId = assertValidObjectId(requestId, 'fund request ID');

    return runInTransaction(this.connection, async (session) => {
      const req = await this.requestModel.findById(objId, null, { session }).exec();
      if (!req) {
        throw new NotFoundException('Fund request not found.');
      }

      if (
        req.status === FundRequestStatus.PARTIALLY_DISTRIBUTED ||
        req.status === FundRequestStatus.FULLY_DISTRIBUTED ||
        req.status === FundRequestStatus.REJECTED ||
        req.status === FundRequestStatus.CANCELLED
      ) {
        throw new BadRequestException(`Cannot reject fund request in ${req.status} status.`);
      }

      if (req.fundAgreementId) {
        const agreement = await this.agreementModel
          .findById(req.fundAgreementId, null, { session })
          .exec();
        if (agreement && agreement.totalDistributedPrincipalPaise > 0) {
          throw new ConflictException('Cannot reject fund request with posted distributions.');
        }
        if (agreement) {
          agreement.agreementStatus = FundAgreementStatus.CANCELLED;
          await agreement.save({ session });
        }
      }

      req.status = FundRequestStatus.REJECTED;
      req.rejectionReason = dto.reason.trim();
      req.updatedBy = new Types.ObjectId(actorUserId);
      const saved = await req.save({ session });

      await this.auditService.record(
        {
          action: AuditAction.FUND_REQUEST_REJECTED,
          entityType: AuditEntityType.FUND_REQUEST,
          entityId: saved._id.toString(),
          actorUserId,
          actorRole: UserRole.ADMIN,
          groupId: saved.groupId.toString(),
          termId: saved.termId.toString(),
          enrollmentId: saved.enrollmentId.toString(),
          reason: dto.reason.trim(),
        },
        session,
      );

      return this.toSafeRequest(saved);
    });
  }

  async cancel(
    requestId: string,
    dto: FundRequestReasonDto,
    actor: AuthenticatedUser,
  ): Promise<SafeFundRequest> {
    const objId = assertValidObjectId(requestId, 'fund request ID');

    return runInTransaction(this.connection, async (session) => {
      const req = await this.requestModel.findById(objId, null, { session }).exec();
      if (!req) {
        throw new NotFoundException('Fund request not found.');
      }

      await this.commonService.assertMemberOwnership(actor, req.memberId, 'fund requests');

      if (
        req.status === FundRequestStatus.APPROVED ||
        req.status === FundRequestStatus.AWAITING_FUNDS ||
        req.status === FundRequestStatus.PARTIALLY_DISTRIBUTED ||
        req.status === FundRequestStatus.FULLY_DISTRIBUTED
      ) {
        throw new BadRequestException(
          `Cannot cancel fund request in ${req.status} status. Use agreement drawdown closure instead.`,
        );
      }
      if (req.status === FundRequestStatus.CANCELLED || req.status === FundRequestStatus.REJECTED) {
        throw new BadRequestException(`Fund request is already ${req.status}.`);
      }

      req.status = FundRequestStatus.CANCELLED;
      req.cancellationReason = dto.reason.trim();
      req.updatedBy = new Types.ObjectId(actor.userId);
      const saved = await req.save({ session });

      await this.auditService.record(
        {
          action: AuditAction.FUND_REQUEST_CANCELLED,
          entityType: AuditEntityType.FUND_REQUEST,
          entityId: saved._id.toString(),
          actorUserId: actor.userId,
          actorRole: actor.role,
          groupId: saved.groupId.toString(),
          termId: saved.termId.toString(),
          enrollmentId: saved.enrollmentId.toString(),
          reason: dto.reason.trim(),
        },
        session,
      );

      return this.toSafeRequest(saved);
    });
  }

  private validateInterestTerms(
    interestType: FundInterestType,
    rateBps?: number,
    fixedPaise?: number,
  ): void {
    if (interestType === FundInterestType.PERCENTAGE) {
      if (rateBps === undefined || !Number.isInteger(rateBps) || rateBps < 0 || rateBps > 10000) {
        throw new BadRequestException(
          'proposedInterestRateBps (0..10000) is required for PERCENTAGE interest.',
        );
      }
      return;
    }

    if (fixedPaise === undefined || !Number.isInteger(fixedPaise) || fixedPaise < 0) {
      throw new BadRequestException(
        'proposedFixedInterestPaise (>= 0) is required for FIXED_AMOUNT interest.',
      );
    }
  }

  toSafeRequest(doc: FundRequestDocument): SafeFundRequest {
    return {
      id: doc._id.toString(),
      requestCode: doc.requestCode,
      groupId: doc.groupId.toString(),
      termId: doc.termId.toString(),
      enrollmentId: doc.enrollmentId.toString(),
      memberId: doc.memberId.toString(),
      requestedAmountPaise: doc.requestedAmountPaise,
      requestedPurpose: doc.requestedPurpose ?? null,
      requestedAt: doc.requestedAt,
      proposedAmountPaise: doc.proposedAmountPaise ?? null,
      proposedInterestType: doc.proposedInterestType ?? null,
      proposedInterestRateBps: doc.proposedInterestRateBps ?? null,
      proposedFixedInterestPaise: doc.proposedFixedInterestPaise ?? null,
      proposedTermsVersion: doc.proposedTermsVersion,
      proposedAt: doc.proposedAt ?? null,
      proposalNotes: doc.proposalNotes ?? null,
      memberAcceptanceStatus: doc.memberAcceptanceStatus,
      acceptedTermsVersion: doc.acceptedTermsVersion ?? null,
      acceptedAt: doc.acceptedAt ?? null,
      acceptanceEvidence: doc.acceptanceEvidence ?? null,
      declineReason: doc.declineReason ?? null,
      pendingSavingsAtReviewPaise: doc.pendingSavingsAtReviewPaise,
      duesOverrideReason: doc.duesOverrideReason ?? null,
      approvedAt: doc.approvedAt ?? null,
      rejectionReason: doc.rejectionReason ?? null,
      cancellationReason: doc.cancellationReason ?? null,
      status: doc.status,
      fundAgreementId: doc.fundAgreementId ? doc.fundAgreementId.toString() : null,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
    };
  }
}
