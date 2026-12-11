import * as ExcelJS from 'exceljs';
import { CsvExportService } from '@/modules/exports/csv/csv-export.service';
import { ExcelExportService } from '@/modules/exports/excel/excel-export.service';
import { ReportEnvelope } from '@/modules/reports/types/report-metadata.types';

describe('Excel & CSV Export Services (Phase 8)', () => {
  const sampleEnvelope: ReportEnvelope = {
    reportType: 'FUND_CHIT_MATURITY',
    generatedAt: '2026-12-10T07:30:00.000Z',
    asOfDate: '2026-12-10',
    timezone: 'Asia/Kolkata',
    currency: 'INR',
    amountUnit: 'PAISE',
    filters: { groupId: 'grp-1' },
    summary: {
      totalNetMaturityPayablePaise: 10700000,
    },
    data: [
      {
        settlementCode: 'FCS-001',
        memberName: '=EVIL()',
        tamilName: 'ஶ்ரீ ராமஜெயம்',
        netMaturityPayablePaise: 10700000,
      },
    ],
  };

  it('generates valid UTF-8 CSV with BOM, INR conversion, Tamil preservation & formula escaping', () => {
    const csvService = new CsvExportService();
    const buf = csvService.generateCsvBuffer(sampleEnvelope);
    const text = buf.toString('utf-8');

    expect(text.startsWith('\uFEFF')).toBe(true);
    expect(text).toContain('settlementCode,memberName,tamilName,netMaturityPayable_INR');
    expect(text).toContain("'=EVIL()");
    expect(text).toContain('ஶ்ரீ ராமஜெயம்');
    expect(text).toContain('107000.00');
  });

  it('generates Excel workbook with Summary & Data worksheets, exact INR values & formula protection', async () => {
    const excelService = new ExcelExportService();
    const buf = await excelService.generateWorkbookBuffer(sampleEnvelope, 'Maturity Report');

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ArrayBuffer);

    const summarySheet = wb.getWorksheet('Summary');
    const dataSheet = wb.getWorksheet('Transactions & Details');
    expect(summarySheet).toBeDefined();
    expect(dataSheet).toBeDefined();

    const row3 = dataSheet!.getRow(3);
    expect(row3.getCell(1).value).toBe('FCS-001');
    expect(row3.getCell(2).value).toBe("'=EVIL()");
    expect(row3.getCell(3).value).toBe('ஶ்ரீ ராமஜெயம்');
    expect(row3.getCell(4).value).toBe(107000);
    expect(row3.getCell(4).numFmt).toBe('₹#,##0.00');
  });
});
