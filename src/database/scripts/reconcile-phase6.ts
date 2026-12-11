import { NestFactory } from '@nestjs/core';
import { AppModule } from '@/app.module';
import { ReportsService } from '@/modules/reports/reports.service';

/**
 * DRY-RUN Phase 6 Database Reconciliation Script.
 * Strictly read-only: audits borrowing balances, interest allocations, vouchers,
 * balanced ledger journals, and inter-group consolidated eliminations.
 */
async function runPhase6DryRun(): Promise<void> {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });
  try {
    const reportsService = app.get(ReportsService);
    const report = await reportsService.runDryRunReconciliation();
    console.log(JSON.stringify({ mode: 'DRY_RUN_PHASE6_RECONCILIATION', ...report }, null, 2));
  } finally {
    await app.close();
  }
}

void runPhase6DryRun();
