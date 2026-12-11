import { NestFactory } from '@nestjs/core';
import { getModelToken } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { AppModule } from '@/app.module';
import { getCalendarMonthDifference, getCurrentIstYearMonth } from '@/common/utils/date.util';
import { EnrollmentStatus } from '@/modules/enrollments/enums/enrollment-status.enum';
import { Enrollment, EnrollmentDocument } from '@/modules/enrollments/schemas/enrollment.schema';
import { GroupStatus } from '@/modules/groups/enums/group-status.enum';
import { GroupType } from '@/modules/groups/enums/group-type.enum';
import { Group, GroupDocument } from '@/modules/groups/schemas/group.schema';
import {
  FinancialLedger,
  FinancialLedgerDocument,
} from '@/modules/ledger/schemas/financial-ledger.schema';
import {
  MonthlyObligation,
  MonthlyObligationDocument,
} from '@/modules/obligations/schemas/monthly-obligation.schema';

/**
 * DRY-RUN Phase 4 Database Reconciliation Script.
 * Strictly read-only: inspects existing groups, enrollments, obligations, and ledger records
 * without modifying any database documents.
 */
async function runDryRunReconciliation(): Promise<void> {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });

  try {
    const groupModel = app.get<Model<GroupDocument>>(getModelToken(Group.name));
    const enrollmentModel = app.get<Model<EnrollmentDocument>>(getModelToken(Enrollment.name));
    const obligationModel = app.get<Model<MonthlyObligationDocument>>(
      getModelToken(MonthlyObligation.name),
    );
    const ledgerModel = app.get<Model<FinancialLedgerDocument>>(
      getModelToken(FinancialLedger.name),
    );

    const currentIstMonth = getCurrentIstYearMonth();
    const activeGroups = await groupModel
      .find({ status: GroupStatus.ACTIVE, type: GroupType.FIXED_CHIT })
      .exec();

    const activeEnrollments = await enrollmentModel
      .find({ status: { $in: [EnrollmentStatus.ACTIVE, EnrollmentStatus.COMPLETED] } })
      .exec();

    const existingObligations = await obligationModel.find({}).exec();

    let expectedObligationsCount = 0;
    const existingKeys = new Set<string>();
    const duplicateKeys: string[] = [];

    for (const obl of existingObligations) {
      const key = `${obl.enrollmentId.toString()}:${obl.monthNumber}`;
      if (existingKeys.has(key)) {
        duplicateKeys.push(key);
      }
      existingKeys.add(key);
    }

    let missingObligationsCount = 0;
    const historicalOpeningBalanceGroups: Array<{ groupCode: string; reason: string }> = [];

    for (const group of activeGroups) {
      const derivedCurrentMonth = Math.min(
        group.durationMonths,
        Math.max(0, getCalendarMonthDifference(group.startMonth, currentIstMonth)),
      );
      const groupEnrollments = activeEnrollments.filter((e) => e.groupId.equals(group._id));
      for (const enrollment of groupEnrollments) {
        const upperMonth = Math.min(
          group.durationMonths,
          Math.max(derivedCurrentMonth, enrollment.joiningMonthNumber),
        );
        for (let m = 1; m <= upperMonth; m += 1) {
          expectedObligationsCount += 1;
          if (!existingKeys.has(`${enrollment._id.toString()}:${m}`)) {
            missingObligationsCount += 1;
          }
        }
      }

      const ledgerCount = await ledgerModel.countDocuments({ 'entries.groupId': group._id }).exec();
      if (derivedCurrentMonth > 1 && ledgerCount === 0) {
        historicalOpeningBalanceGroups.push({
          groupCode: group.groupCode,
          reason: `Active group started ${group.startMonth} (month ${derivedCurrentMonth}) with 0 posted ledger entries; requires owner-approved opening balance verification if historical activity occurred offline.`,
        });
      }
    }

    console.log(
      JSON.stringify(
        {
          mode: 'DRY_RUN_READ_ONLY',
          asOfIstMonth: currentIstMonth,
          existingActiveFixedChitGroups: activeGroups.length,
          existingActiveOrCompletedEnrollments: activeEnrollments.length,
          expectedObligations: expectedObligationsCount,
          existingObligations: existingObligations.length,
          missingObligations: missingObligationsCount,
          duplicateObligationKeys: duplicateKeys,
          historicalBalanceReconciliationRequirements: historicalOpeningBalanceGroups,
        },
        null,
        2,
      ),
    );
  } finally {
    await app.close();
  }
}

void runDryRunReconciliation();
