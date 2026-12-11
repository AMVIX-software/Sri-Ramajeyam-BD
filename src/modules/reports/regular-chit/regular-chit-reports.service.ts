import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  BorrowingAgreementStatus,
  BorrowingSourceType,
} from '@/modules/borrowings/enums/borrowing.enum';
import { Borrowing, BorrowingDocument } from '@/modules/borrowings/schemas/borrowing.schema';
import {
  EnrollmentPayoutStatus,
  EnrollmentStatus,
} from '@/modules/enrollments/enums/enrollment-status.enum';
import { Enrollment, EnrollmentDocument } from '@/modules/enrollments/schemas/enrollment.schema';
import { FundReservationStatus } from '@/modules/fund-reservations/enums/fund-reservation.enum';
import {
  FundReservation,
  FundReservationDocument,
} from '@/modules/fund-reservations/schemas/fund-reservation.schema';
import { GroupStatus } from '@/modules/groups/enums/group-status.enum';
import { GroupType } from '@/modules/groups/enums/group-type.enum';
import { Group, GroupDocument } from '@/modules/groups/schemas/group.schema';
import { AccountCode } from '@/modules/ledger/enums/ledger.enum';
import { LedgerService } from '@/modules/ledger/ledger.service';
import {
  FinancialLedger,
  FinancialLedgerDocument,
} from '@/modules/ledger/schemas/financial-ledger.schema';
import { MaturityDisbursementStatus } from '@/modules/maturity-settlements/enums/maturity-settlement.enum';
import {
  MaturitySettlement,
  MaturitySettlementDocument,
} from '@/modules/maturity-settlements/schemas/maturity-settlement.schema';
import { Member, MemberDocument } from '@/modules/members/schemas/member.schema';
import { ObligationPaymentStatus } from '@/modules/obligations/enums/obligation-payment-status.enum';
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
import { PayoutRequestStatus } from '@/modules/payout-requests/enums/payout-request-status.enum';
import {
  PayoutRequest,
  PayoutRequestDocument,
} from '@/modules/payout-requests/schemas/payout-request.schema';
import { PayoutRecordStatus } from '@/modules/payouts/enums/payout.enum';
import { Payout, PayoutDocument } from '@/modules/payouts/schemas/payout.schema';
import { Receipt, ReceiptDocument } from '@/modules/receipts/schemas/receipt.schema';
import { CommonReportQueryDto } from '@/modules/reports/dto/common-report-query.dto';
import { ReportingFoundationService } from '@/modules/reports/services/reporting-foundation.service';
import { ReportEnvelope } from '@/modules/reports/types/report-metadata.types';
import { classifyOverdueBucket } from '@/modules/reports/utils/reporting.util';

@Injectable()
export class RegularChitReportsService {
  constructor(
    private readonly foundation: ReportingFoundationService,
    private readonly ledgerService: LedgerService,
    @InjectModel(Group.name) private readonly groupModel: Model<GroupDocument>,
    @InjectModel(Member.name) private readonly memberModel: Model<MemberDocument>,
    @InjectModel(Enrollment.name) private readonly enrollmentModel: Model<EnrollmentDocument>,
    @InjectModel(MonthlyObligation.name)
    private readonly obligationModel: Model<MonthlyObligationDocument>,
    @InjectModel(Payment.name) private readonly paymentModel: Model<PaymentDocument>,
    @InjectModel(PaymentAllocation.name)
    private readonly allocationModel: Model<PaymentAllocationDocument>,
    @InjectModel(PayoutRequest.name)
    private readonly payoutRequestModel: Model<PayoutRequestDocument>,
    @InjectModel(Payout.name) private readonly payoutModel: Model<PayoutDocument>,
    @InjectModel(MaturitySettlement.name)
    private readonly maturityModel: Model<MaturitySettlementDocument>,
    @InjectModel(FundReservation.name)
    private readonly reservationModel: Model<FundReservationDocument>,
    @InjectModel(Borrowing.name) private readonly borrowingModel: Model<BorrowingDocument>,
    @InjectModel(FinancialLedger.name)
    private readonly ledgerModel: Model<FinancialLedgerDocument>,
    @InjectModel(Receipt.name) private readonly receiptModel: Model<ReceiptDocument>,
  ) {}

  async getGroupsReport(query: CommonReportQueryDto): Promise<ReportEnvelope> {
    const window = this.foundation.resolveWindow(query);
    const groupFilter: Record<string, unknown> = { type: GroupType.FIXED_CHIT };
    if (query.groupId) groupFilter._id = new Types.ObjectId(query.groupId);

    const groups = await this.groupModel.find(groupFilter).sort({ createdAt: -1 }).exec();
    const groupIds = groups.map((g) => g._id);

    const [
      enrollments,
      obligations,
      payouts,
      payoutRequests,
      borrowings,
      reservations,
      ledgerDocs,
      members,
    ] = await Promise.all([
      this.enrollmentModel.find({ groupId: { $in: groupIds } }).exec(),
      this.obligationModel.find({ groupId: { $in: groupIds } }).exec(),
      this.payoutModel
        .find({
          groupId: { $in: groupIds },
          status: PayoutRecordStatus.COMPLETED,
          disbursementDate: { $lte: window.asOfDate },
        })
        .exec(),
      this.payoutRequestModel.find({ groupId: { $in: groupIds } }).exec(),
      this.borrowingModel
        .find({
          borrowingGroupId: { $in: groupIds },
          agreementStatus: { $ne: BorrowingAgreementStatus.CANCELLED },
        })
        .exec(),
      this.reservationModel
        .find({ groupId: { $in: groupIds }, status: FundReservationStatus.ACTIVE })
        .exec(),
      this.ledgerModel
        .find({
          'entries.groupId': { $in: groupIds },
          effectiveDate: { $lte: window.asOfDate },
        })
        .exec(),
      this.memberModel.find({}, { memberCode: 1, name: 1 }).exec(),
    ]);

    const memberMap = new Map(members.map((m) => [m._id.toString(), m]));

    const rows = await Promise.all(
      groups.map(async (g) => {
        const clockState = this.foundation.clock.resolveGroupTermState(
          g.startMonth,
          g.durationMonths,
        );
        const gEnrollments = enrollments.filter((e) => e.groupId.equals(g._id));
        const gObls = obligations.filter((o) => o.groupId.equals(g._id));
        const gPayouts = payouts.filter((p) => p.groupId.equals(g._id));
        const gReqs = payoutRequests.filter((r) => r.groupId.equals(g._id));
        const gBorrowings = borrowings.filter((b) => b.borrowingGroupId.equals(g._id));
        const gRes = reservations.filter((r) => r.groupId.equals(g._id));

        const balance = await this.ledgerService.getGroupFundBalance(g._id.toString());

        let borrowingInterestExpensesPaise = 0;
        for (const tx of ledgerDocs) {
          for (const e of tx.entries) {
            if (
              e.groupId.equals(g._id) &&
              (e.accountCode === AccountCode.FINANCING_EXPENSE ||
                e.accountCode === AccountCode.INTER_GROUP_FINANCING_EXPENSE)
            ) {
              borrowingInterestExpensesPaise += e.debitPaise - e.creditPaise;
            }
          }
        }

        const distinctMembers = new Set(
          gEnrollments
            .filter((e) => e.status !== EnrollmentStatus.CANCELLED)
            .map((e) => e.memberId.toString()),
        ).size;
        const paidOutMembers = new Set(gPayouts.map((p) => p.memberId.toString())).size;
        const awaitingPayoutEnrollments = gEnrollments.filter(
          (e) =>
            e.status === EnrollmentStatus.ACTIVE &&
            e.payoutStatus === EnrollmentPayoutStatus.NOT_RECEIVED,
        ).length;

        const expectedCollectionsPaise = gObls.reduce((s, o) => s + o.totalDuePaise, 0);
        const actualCollectionsPaise = gObls.reduce((s, o) => s + o.paidAmountPaise, 0);
        const outstandingCollectionsPaise = gObls.reduce(
          (s, o) => s + Math.max(0, o.totalDuePaise - o.paidAmountPaise),
          0,
        );

        const enrollmentBreakdown = gEnrollments.map((e) => {
          const eObls = gObls.filter((o) => o.enrollmentId.equals(e._id));
          const req = gReqs.find((r) => r.enrollmentId.equals(e._id));
          const mem = memberMap.get(e.memberId.toString());
          return {
            enrollmentId: e._id.toString(),
            enrollmentCode: e.enrollmentCode,
            enrollmentNumber: e.enrollmentNumber,
            memberId: e.memberId.toString(),
            memberCode: mem?.memberCode ?? null,
            memberName: mem?.name ?? null,
            status: e.status,
            payoutStatus: e.payoutStatus,
            confirmedPayoutMonth: e.confirmedPayoutMonth,
            confirmedPayoutAmountPaise: e.confirmedPayoutAmountPaise,
            pendingPayoutRequestStatus: req?.status ?? null,
            expectedPaise: eObls.reduce((s, o) => s + o.totalDuePaise, 0),
            paidPaise: eObls.reduce((s, o) => s + o.paidAmountPaise, 0),
            outstandingPaise: eObls.reduce(
              (s, o) => s + Math.max(0, o.totalDuePaise - o.paidAmountPaise),
              0,
            ),
          };
        });

        const externalBorrowings = gBorrowings.filter(
          (b) => b.sourceType === BorrowingSourceType.EXTERNAL,
        );

        return {
          groupId: g._id.toString(),
          groupCode: g.groupCode,
          groupName: g.name,
          status: g.status,
          configuration: {
            initialPayoutPaise: g.initialPayoutPaise,
            baseContributionPaise: g.baseContributionPaise,
            monthlyIncrementPaise: g.monthlyInterestPaise,
            durationMonths: g.durationMonths,
            dueDay: g.dueDay,
            calculationVersion: g.calculationVersion,
          },
          startMonth: g.startMonth,
          currentGroupMonth: Math.max(0, Math.min(g.durationMonths, clockState.calendarMonthIndex)),
          totalMembers: distinctMembers,
          totalEnrollments: gEnrollments.length,
          activeEnrollments: gEnrollments.filter((e) => e.status === EnrollmentStatus.ACTIVE)
            .length,
          expectedCollectionsPaise,
          actualCollectionsPaise,
          outstandingCollectionsPaise,
          totalPayoutsPaise: gPayouts.reduce((s, p) => s + p.payoutAmountPaise, 0),
          payoutCount: gPayouts.length,
          membersWhoReceivedPayouts: paidOutMembers,
          enrollmentsAwaitingPayouts: awaitingPayoutEnrollments,
          externalFundingReceivedPaise: externalBorrowings.reduce(
            (s, b) => s + b.totalReceivedPrincipalPaise,
            0,
          ),
          externalPrincipalOutstandingPaise: externalBorrowings.reduce(
            (s, b) => s + b.outstandingPrincipalPaise,
            0,
          ),
          borrowingInterestExpensesPaise,
          groupCashBalancePaise: balance.actualCashBalancePaise,
          availableFundsPaise: balance.availableFundsPaise,
          pendingPayoutReservationsPaise: gRes.reduce((s, r) => s + r.reservedAmountPaise, 0),
          financialLiabilitiesPaise:
            balance.outstandingExternalPrincipalPaise +
            balance.outstandingInterGroupPayablePaise +
            balance.outstandingInterestPayablePaise,
          maturityStatus:
            g.status === GroupStatus.COMPLETED
              ? 'MATURED_COMPLETED'
              : clockState.isTermEnded
                ? 'TERM_ENDED'
                : 'IN_PROGRESS',
          enrollmentBreakdown,
        };
      }),
    );

    const summary = {
      groupCount: rows.length,
      totalEnrollments: rows.reduce((s, r) => s + r.totalEnrollments, 0),
      totalExpectedCollectionsPaise: rows.reduce((s, r) => s + r.expectedCollectionsPaise, 0),
      totalActualCollectionsPaise: rows.reduce((s, r) => s + r.actualCollectionsPaise, 0),
      totalOutstandingCollectionsPaise: rows.reduce((s, r) => s + r.outstandingCollectionsPaise, 0),
      totalPayoutsPaise: rows.reduce((s, r) => s + r.totalPayoutsPaise, 0),
      totalCashBalancePaise: rows.reduce((s, r) => s + r.groupCashBalancePaise, 0),
      totalAvailableFundsPaise: rows.reduce((s, r) => s + r.availableFundsPaise, 0),
    };

    return this.foundation.envelope({
      reportType: 'REGULAR_CHIT_GROUPS_REPORT',
      asOfDate: window.asOfDate,
      filters: { groupId: query.groupId ?? null },
      summary,
      data: rows,
    });
  }

  async getCollectionsReport(query: CommonReportQueryDto): Promise<ReportEnvelope> {
    const window = this.foundation.resolveWindow(query);
    const todayIst = this.foundation.clock.getTodayIstIsoDate();
    const oblFilter: Record<string, unknown> = {};
    if (query.groupId) oblFilter.groupId = new Types.ObjectId(query.groupId);
    if (query.memberId) oblFilter.memberId = new Types.ObjectId(query.memberId);
    if (query.enrollmentId) oblFilter.enrollmentId = new Types.ObjectId(query.enrollmentId);
    if (query.monthNumber) oblFilter.monthNumber = query.monthNumber;
    if (query.month) oblFilter.obligationMonth = query.month;

    const paymentFilter: Record<string, unknown> = { status: PaymentStatus.CONFIRMED };
    if (query.groupId) paymentFilter.groupId = new Types.ObjectId(query.groupId);
    if (query.memberId) paymentFilter.memberId = new Types.ObjectId(query.memberId);
    if (window.fromDate || window.toDate) {
      const range: Record<string, string> = {};
      if (window.fromDate) range.$gte = window.fromDate;
      if (window.toDate) range.$lte = window.toDate;
      paymentFilter.paymentDate = range;
    }

    const [obligations, payments, groups] = await Promise.all([
      this.obligationModel.find(oblFilter).sort({ monthNumber: 1, dueDate: 1 }).exec(),
      this.paymentModel.find(paymentFilter).exec(),
      this.groupModel.find({ type: GroupType.FIXED_CHIT }).exec(),
    ]);

    const groupMap = new Map(groups.map((g) => [g._id.toString(), g]));

    // Group obligations by (groupId, monthNumber)
    const bucketMap = new Map<
      string,
      {
        groupId: string;
        groupCode: string | null;
        groupName: string | null;
        monthNumber: number;
        obligationMonth: string;
        dueDate: string;
        expectedBaseContributionsPaise: number;
        expectedPostPayoutContributionsPaise: number;
        totalDuePaise: number;
        actualAllocatedPaymentsPaise: number;
        outstandingAmountPaise: number;
        paidEnrollmentCount: number;
        partiallyPaidEnrollmentCount: number;
        unpaidEnrollmentCount: number;
        overdueEnrollmentCount: number;
      }
    >();

    for (const o of obligations) {
      const gid = o.groupId.toString();
      const key = `${gid}:${o.monthNumber}`;
      const g = groupMap.get(gid);
      const row = bucketMap.get(key) ?? {
        groupId: gid,
        groupCode: g?.groupCode ?? null,
        groupName: g?.name ?? null,
        monthNumber: o.monthNumber,
        obligationMonth: o.obligationMonth,
        dueDate: o.dueDate,
        expectedBaseContributionsPaise: 0,
        expectedPostPayoutContributionsPaise: 0,
        totalDuePaise: 0,
        actualAllocatedPaymentsPaise: 0,
        outstandingAmountPaise: 0,
        paidEnrollmentCount: 0,
        partiallyPaidEnrollmentCount: 0,
        unpaidEnrollmentCount: 0,
        overdueEnrollmentCount: 0,
      };
      row.expectedBaseContributionsPaise += o.baseContributionPaise;
      row.expectedPostPayoutContributionsPaise += o.additionalContributionPaise;
      row.totalDuePaise += o.totalDuePaise;
      row.actualAllocatedPaymentsPaise += o.paidAmountPaise;
      const out = Math.max(0, o.totalDuePaise - o.paidAmountPaise);
      row.outstandingAmountPaise += out;
      if (o.paymentStatus === ObligationPaymentStatus.PAID) row.paidEnrollmentCount += 1;
      else if (o.paymentStatus === ObligationPaymentStatus.PARTIALLY_PAID)
        row.partiallyPaidEnrollmentCount += 1;
      else row.unpaidEnrollmentCount += 1;

      if (out > 0 && todayIst > o.dueDate) row.overdueEnrollmentCount += 1;
      bucketMap.set(key, row);
    }

    const rows = Array.from(bucketMap.values());
    const cashReceivedInPeriodPaise = payments.reduce((s, p) => s + p.receivedAmountPaise, 0);

    const summary = {
      monthBucketCount: rows.length,
      totalExpectedBasePaise: rows.reduce((s, r) => s + r.expectedBaseContributionsPaise, 0),
      totalExpectedPostPayoutPaise: rows.reduce(
        (s, r) => s + r.expectedPostPayoutContributionsPaise,
        0,
      ),
      totalDuePaise: rows.reduce((s, r) => s + r.totalDuePaise, 0),
      totalAllocatedToObligationsPaise: rows.reduce(
        (s, r) => s + r.actualAllocatedPaymentsPaise,
        0,
      ),
      cashReceivedInPeriodPaise,
      totalOutstandingPaise: rows.reduce((s, r) => s + r.outstandingAmountPaise, 0),
    };

    return this.foundation.envelope({
      reportType: 'REGULAR_CHIT_MONTHLY_COLLECTIONS',
      asOfDate: window.asOfDate,
      filters: {
        groupId: query.groupId ?? null,
        monthNumber: query.monthNumber ?? null,
        fromDate: window.fromDate,
        toDate: window.toDate,
      },
      summary,
      data: rows,
    });
  }

  async getOutstandingReport(query: CommonReportQueryDto): Promise<ReportEnvelope> {
    const window = this.foundation.resolveWindow(query);
    const filter: Record<string, unknown> = {
      paymentStatus: { $ne: ObligationPaymentStatus.PAID },
    };
    if (query.groupId) filter.groupId = new Types.ObjectId(query.groupId);
    if (query.memberId) filter.memberId = new Types.ObjectId(query.memberId);
    if (query.enrollmentId) filter.enrollmentId = new Types.ObjectId(query.enrollmentId);

    const [obls, members, groups, enrollments] = await Promise.all([
      this.obligationModel.find(filter).sort({ dueDate: 1 }).exec(),
      this.memberModel.find({}, { memberCode: 1, name: 1 }).exec(),
      this.groupModel.find({ type: GroupType.FIXED_CHIT }).exec(),
      this.enrollmentModel.find({}, { enrollmentCode: 1 }).exec(),
    ]);

    const memberMap = new Map(members.map((m) => [m._id.toString(), m]));
    const groupMap = new Map(groups.map((g) => [g._id.toString(), g]));
    const enrollMap = new Map(enrollments.map((e) => [e._id.toString(), e]));

    const rows = obls
      .map((o) => {
        const outstandingPaise = Math.max(0, o.totalDuePaise - o.paidAmountPaise);
        const aging = classifyOverdueBucket(o.dueDate, window.asOfDate);
        return {
          obligationCode: o.obligationCode,
          groupId: o.groupId.toString(),
          groupName: groupMap.get(o.groupId.toString())?.name ?? null,
          enrollmentId: o.enrollmentId.toString(),
          enrollmentCode: enrollMap.get(o.enrollmentId.toString())?.enrollmentCode ?? null,
          memberId: o.memberId.toString(),
          memberCode: memberMap.get(o.memberId.toString())?.memberCode ?? null,
          memberName: memberMap.get(o.memberId.toString())?.name ?? null,
          monthNumber: o.monthNumber,
          obligationMonth: o.obligationMonth,
          dueDate: o.dueDate,
          totalDuePaise: o.totalDuePaise,
          paidAmountPaise: o.paidAmountPaise,
          outstandingPaise,
          agingBucket: aging.bucket,
          daysOverdue: aging.daysOverdue,
          paymentStatus: o.paymentStatus,
        };
      })
      .filter((r) => r.outstandingPaise > 0);

    const { items, pagination } = this.foundation.paginateAndSort(rows, query, [
      'dueDate',
      'outstandingPaise',
      'monthNumber',
      'daysOverdue',
    ]);

    return this.foundation.envelope({
      reportType: 'REGULAR_CHIT_OUTSTANDING',
      asOfDate: window.asOfDate,
      filters: { groupId: query.groupId ?? null, memberId: query.memberId ?? null },
      summary: {
        outstandingCount: rows.length,
        totalOutstandingPaise: rows.reduce((s, r) => s + r.outstandingPaise, 0),
        overdueAmountPaise: rows
          .filter((r) => r.daysOverdue > 0)
          .reduce((s, r) => s + r.outstandingPaise, 0),
      },
      data: items,
      pagination,
    });
  }

  async getPayoutsReport(query: CommonReportQueryDto): Promise<ReportEnvelope> {
    const window = this.foundation.resolveWindow(query);
    const scope: Record<string, unknown> = {};
    if (query.groupId) scope.groupId = new Types.ObjectId(query.groupId);
    if (query.memberId) scope.memberId = new Types.ObjectId(query.memberId);
    if (query.enrollmentId) scope.enrollmentId = new Types.ObjectId(query.enrollmentId);
    if (query.payoutStatus) scope.status = query.payoutStatus;

    const [requests, payouts, reservations, members, groups, enrollments, receipts] =
      await Promise.all([
        this.payoutRequestModel.find(scope).sort({ requestedAt: -1 }).exec(),
        this.payoutModel
          .find({
            ...(query.groupId ? { groupId: new Types.ObjectId(query.groupId) } : {}),
            ...(query.memberId ? { memberId: new Types.ObjectId(query.memberId) } : {}),
            ...(query.enrollmentId ? { enrollmentId: new Types.ObjectId(query.enrollmentId) } : {}),
            disbursementDate: { $lte: window.asOfDate },
          })
          .sort({ disbursementDate: -1 })
          .exec(),
        this.reservationModel.find({ status: FundReservationStatus.ACTIVE }).exec(),
        this.memberModel.find({}, { memberCode: 1, name: 1 }).exec(),
        this.groupModel.find({ type: GroupType.FIXED_CHIT }).exec(),
        this.enrollmentModel.find({}, { enrollmentCode: 1 }).exec(),
        this.receiptModel.find({ payoutId: { $ne: null } }).exec(),
      ]);

    const memberMap = new Map(members.map((m) => [m._id.toString(), m]));
    const groupMap = new Map(groups.map((g) => [g._id.toString(), g]));
    const enrollMap = new Map(enrollments.map((e) => [e._id.toString(), e]));
    const payoutByReq = new Map(
      payouts.filter((p) => p.payoutRequestId).map((p) => [p.payoutRequestId!.toString(), p]),
    );
    const resById = new Map(reservations.map((r) => [r._id.toString(), r]));
    const receiptByPayout = new Map(
      receipts.filter((r) => r.payoutId).map((r) => [r.payoutId!.toString(), r]),
    );

    const requestRows = requests.map((req) => {
      const payout = payoutByReq.get(req._id.toString()) ?? null;
      const res = req.fundReservationId ? resById.get(req.fundReservationId.toString()) : null;
      const receipt = payout ? receiptByPayout.get(payout._id.toString()) : null;
      return {
        payoutRequestCode: req.requestCode,
        memberId: req.memberId.toString(),
        memberCode: memberMap.get(req.memberId.toString())?.memberCode ?? null,
        memberName: memberMap.get(req.memberId.toString())?.name ?? null,
        enrollmentId: req.enrollmentId.toString(),
        enrollmentCode: enrollMap.get(req.enrollmentId.toString())?.enrollmentCode ?? null,
        groupId: req.groupId.toString(),
        groupName: groupMap.get(req.groupId.toString())?.name ?? null,
        requestDate: req.requestedAt,
        originalQuotedAmountPaise: req.quotedPayoutAmountPaise,
        requestedGroupMonth: req.requestedGroupMonth,
        approvedAmountPaise: req.confirmedApplicableAmountPaise ?? req.approvedPayoutAmountPaise,
        actualDisbursementMonth: payout?.actualDisbursementGroupMonth ?? null,
        actualPayoutAmountPaise: payout?.payoutAmountPaise ?? 0,
        disbursementDate: payout?.disbursementDate ?? null,
        paymentMethod: payout?.paymentMethod ?? null,
        referenceNumber: payout?.referenceNumber ?? null,
        status: req.status,
        payoutType: payout?.payoutType ?? 'REGULAR',
        reservationAmountPaise: res?.reservedAmountPaise ?? 0,
        receiptReference: receipt?.receiptNumber ?? null,
      };
    });

    // Include maturity payouts without a PayoutRequest
    const directMaturityPayouts = payouts
      .filter((p) => !p.payoutRequestId)
      .map((p) => {
        const receipt = receiptByPayout.get(p._id.toString());
        return {
          payoutRequestCode: null,
          memberId: p.memberId.toString(),
          memberCode: memberMap.get(p.memberId.toString())?.memberCode ?? null,
          memberName: memberMap.get(p.memberId.toString())?.name ?? null,
          enrollmentId: p.enrollmentId.toString(),
          enrollmentCode: enrollMap.get(p.enrollmentId.toString())?.enrollmentCode ?? null,
          groupId: p.groupId.toString(),
          groupName: groupMap.get(p.groupId.toString())?.name ?? null,
          requestDate: p.recordedAt,
          originalQuotedAmountPaise: p.originalQuotedAmountPaise,
          requestedGroupMonth: p.requestedGroupMonth,
          approvedAmountPaise: p.payoutAmountPaise,
          actualDisbursementMonth: p.actualDisbursementGroupMonth,
          actualPayoutAmountPaise: p.payoutAmountPaise,
          disbursementDate: p.disbursementDate,
          paymentMethod: p.paymentMethod,
          referenceNumber: p.referenceNumber,
          status: p.status,
          payoutType: p.payoutType,
          reservationAmountPaise: 0,
          receiptReference: receipt?.receiptNumber ?? null,
        };
      });

    const allRows = [...requestRows, ...directMaturityPayouts];
    const completedPayouts = payouts.filter((p) => p.status === PayoutRecordStatus.COMPLETED);

    const summary = {
      requestCount: requests.length,
      completedPayoutCount: completedPayouts.length,
      actualDisbursedPayoutTotalPaise: completedPayouts.reduce(
        (s, p) => s + p.payoutAmountPaise,
        0,
      ),
      activeReservedFundsPaise: reservations.reduce((s, r) => s + r.reservedAmountPaise, 0),
      pendingCount: requests.filter((r) => r.status === PayoutRequestStatus.PENDING).length,
      approvedPipelineCount: requests.filter((r) =>
        [
          PayoutRequestStatus.APPROVED,
          PayoutRequestStatus.AWAITING_FUNDS,
          PayoutRequestStatus.RESERVED,
        ].includes(r.status),
      ).length,
      rejectedOrCancelledCount: requests.filter((r) =>
        [PayoutRequestStatus.REJECTED, PayoutRequestStatus.CANCELLED].includes(r.status),
      ).length,
      transferredToMaturityCount: requests.filter(
        (r) => r.status === PayoutRequestStatus.TRANSFERRED_TO_MATURITY,
      ).length,
    };

    return this.foundation.envelope({
      reportType: 'REGULAR_CHIT_PAYOUTS',
      asOfDate: window.asOfDate,
      filters: { groupId: query.groupId ?? null, payoutStatus: query.payoutStatus ?? null },
      summary,
      data: allRows,
    });
  }

  async getMaturityReport(query: CommonReportQueryDto): Promise<ReportEnvelope> {
    const window = this.foundation.resolveWindow(query);
    const filter: Record<string, unknown> = {};
    if (query.groupId) filter.groupId = new Types.ObjectId(query.groupId);
    if (query.memberId) filter.memberId = new Types.ObjectId(query.memberId);
    if (query.settlementStatus) filter.disbursementStatus = query.settlementStatus;

    const [settlements, members, groups, enrollments] = await Promise.all([
      this.maturityModel.find(filter).sort({ createdAt: -1 }).exec(),
      this.memberModel.find({}, { memberCode: 1, name: 1 }).exec(),
      this.groupModel.find({ type: GroupType.FIXED_CHIT }).exec(),
      this.enrollmentModel.find({}, { enrollmentCode: 1 }).exec(),
    ]);

    const memberMap = new Map(members.map((m) => [m._id.toString(), m]));
    const groupMap = new Map(groups.map((g) => [g._id.toString(), g]));
    const enrollMap = new Map(enrollments.map((e) => [e._id.toString(), e]));

    const rows = settlements.map((st) => ({
      settlementCode: st.settlementCode,
      groupId: st.groupId.toString(),
      groupName: groupMap.get(st.groupId.toString())?.name ?? null,
      memberId: st.memberId.toString(),
      memberCode: memberMap.get(st.memberId.toString())?.memberCode ?? null,
      memberName: memberMap.get(st.memberId.toString())?.name ?? null,
      enrollmentId: st.enrollmentId.toString(),
      enrollmentCode: enrollMap.get(st.enrollmentId.toString())?.enrollmentCode ?? null,
      maturityDate: st.maturityDate,
      applicablePayoutGroupMonth: st.applicablePayoutGroupMonth,
      grossEntitlementPaise: st.grossEntitlementPaise,
      totalContributionDuePaise: st.totalContributionDuePaise,
      totalContributionPaidPaise: st.totalContributionPaidPaise,
      outstandingDuesAtReviewPaise: st.outstandingDuesAtReviewPaise,
      reviewStatus: st.reviewStatus,
      disbursementStatus: st.disbursementStatus,
    }));

    return this.foundation.envelope({
      reportType: 'REGULAR_CHIT_MATURITY',
      asOfDate: window.asOfDate,
      filters: { groupId: query.groupId ?? null },
      summary: {
        settlementCount: rows.length,
        totalGrossEntitlementPaise: rows.reduce((s, r) => s + r.grossEntitlementPaise, 0),
        disbursedCount: rows.filter(
          (r) => r.disbursementStatus === MaturityDisbursementStatus.DISBURSED,
        ).length,
        pendingCount: rows.filter(
          (r) => r.disbursementStatus !== MaturityDisbursementStatus.DISBURSED,
        ).length,
      },
      data: rows,
    });
  }

  async getGroupPerformanceReport(query: CommonReportQueryDto): Promise<ReportEnvelope> {
    const groupsReport = await this.getGroupsReport(query);
    return {
      ...groupsReport,
      reportType: 'REGULAR_CHIT_GROUP_PERFORMANCE',
    };
  }
}
