import { Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as ExcelJS from 'exceljs';
import { ReportEnvelope } from '@/modules/reports/types/report-metadata.types';
import {
  formatDateToIstTimestamp,
  formatPaiseAsInrNumber,
  sanitizeSpreadsheetCell,
} from '@/modules/reports/utils/reporting.util';

export interface ExtraWorksheetSpec {
  sheetName: string;
  rows: Array<Record<string, unknown>>;
}

const SENSITIVE_KEYS = new Set(['passwordHash', 'otp', 'otpHash', 'jwtSecret', 'token', 'secret']);

function isPaiseField(key: string): boolean {
  return key.endsWith('Paise') && !key.toLowerCase().includes('count');
}

function formatColumnHeader(key: string): string {
  const clean = isPaiseField(key) ? `${key.slice(0, -5)} (INR)` : key;
  return clean
    .replace(/([A-Z])/g, ' $1')
    .replace(/_/g, ' ')
    .replace(/^./, (s) => s.toUpperCase())
    .trim();
}

function flattenSummary(
  obj: unknown,
  prefix = '',
): Array<{ metric: string; value: unknown; isPaise: boolean }> {
  const out: Array<{ metric: string; value: unknown; isPaise: boolean }> = [];
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    return out;
  }
  for (const [key, val] of Object.entries(obj as Record<string, unknown>)) {
    if (SENSITIVE_KEYS.has(key)) continue;
    const label = prefix ? `${prefix} > ${formatColumnHeader(key)}` : formatColumnHeader(key);
    if (val !== null && typeof val === 'object' && !Array.isArray(val) && !(val instanceof Date)) {
      out.push(...flattenSummary(val, label));
    } else if (Array.isArray(val)) {
      out.push({ metric: label, value: `[${val.length} items]`, isPaise: false });
    } else {
      out.push({ metric: label, value: val, isPaise: isPaiseField(key) });
    }
  }
  return out;
}

@Injectable()
export class ExcelExportService {
  constructor(@Optional() private readonly configService?: ConfigService) {}

  async generateWorkbookBuffer(
    envelope: ReportEnvelope,
    title: string,
    extraSheets: ExtraWorksheetSpec[] = [],
  ): Promise<Buffer> {
    const workbook = new ExcelJS.Workbook();
    workbook.creator =
      this.configService?.get<string>('app.businessDisplayName') ??
      'Sri Ramajeyam Chit & Savings Management System';
    workbook.created = new Date();

    const businessName =
      this.configService?.get<string>('app.businessDisplayName') ??
      'Sri Ramajeyam Chit & Savings Management System';

    // 1. Summary sheet
    const summarySheet = workbook.addWorksheet('Summary');
    summarySheet.addRow([sanitizeSpreadsheetCell(businessName)]).font = {
      bold: true,
      size: 14,
      color: { argb: 'FF14532D' },
    };
    summarySheet.addRow([sanitizeSpreadsheetCell(title)]).font = { bold: true, size: 12 };
    summarySheet.addRow(['Report Type', sanitizeSpreadsheetCell(envelope.reportType)]);
    summarySheet.addRow(['As-Of Date (IST)', sanitizeSpreadsheetCell(envelope.asOfDate)]);
    summarySheet.addRow([
      'Generated At (IST)',
      sanitizeSpreadsheetCell(formatDateToIstTimestamp(new Date(envelope.generatedAt))),
    ]);
    summarySheet.addRow(['Currency', 'INR (Converted from exact integer paise)']);
    summarySheet.addRow([
      'Filters Applied',
      sanitizeSpreadsheetCell(JSON.stringify(envelope.filters)),
    ]);
    summarySheet.addRow([]);

    const summaryHeaderRow = summarySheet.addRow(['Metric', 'Value']);
    summaryHeaderRow.eachCell((cell) => {
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF14532D' } };
    });

    for (const item of flattenSummary(envelope.summary)) {
      if (item.isPaise && typeof item.value === 'number') {
        const row = summarySheet.addRow([
          sanitizeSpreadsheetCell(item.metric),
          formatPaiseAsInrNumber(item.value),
        ]);
        row.getCell(2).numFmt = '₹#,##0.00';
      } else {
        summarySheet.addRow([
          sanitizeSpreadsheetCell(item.metric),
          sanitizeSpreadsheetCell(item.value),
        ]);
      }
    }

    if (envelope.warnings && envelope.warnings.length > 0) {
      summarySheet.addRow([]);
      summarySheet.addRow(['Warnings']).font = { bold: true, color: { argb: 'FFB45309' } };
      for (const w of envelope.warnings) {
        summarySheet.addRow([sanitizeSpreadsheetCell(w)]);
      }
    }
    summarySheet.getColumn(1).width = 44;
    summarySheet.getColumn(2).width = 40;

    // 2. Main data sheet
    this.appendDataWorksheet(workbook, 'Transactions & Details', title, envelope.data);

    // 3. Extra breakdown sheets if any
    for (const extra of extraSheets) {
      this.appendDataWorksheet(workbook, extra.sheetName, extra.sheetName, extra.rows);
    }

    const arrayBuffer = await workbook.xlsx.writeBuffer();
    return Buffer.from(arrayBuffer);
  }

  private appendDataWorksheet(
    workbook: ExcelJS.Workbook,
    sheetName: string,
    title: string,
    rows: Array<Record<string, unknown>>,
  ): void {
    const safeSheetName = sheetName.replace(/[\\/?*[\]:]/g, '').slice(0, 31) || 'Data';
    const sheet = workbook.addWorksheet(safeSheetName);

    sheet.addRow([sanitizeSpreadsheetCell(title)]).font = {
      bold: true,
      size: 12,
      color: { argb: 'FF14532D' },
    };

    if (!rows || rows.length === 0) {
      sheet.addRow(['No records matched the selected filters.']);
      return;
    }

    const columns = Object.keys(rows[0]!).filter((k) => {
      if (SENSITIVE_KEYS.has(k)) return false;
      const sample = rows[0]![k];
      // Skip deeply nested arrays/objects from flat sheet (they belong in extra sheets if needed)
      if (Array.isArray(sample)) return false;
      if (sample !== null && typeof sample === 'object' && !(sample instanceof Date)) return false;
      return true;
    });

    if (columns.length === 0) {
      sheet.addRow(['Structured summary data is available on the Summary sheet.']);
      return;
    }

    const headers = columns.map(formatColumnHeader);
    const headerRow = sheet.addRow(headers);
    const headerRowIdx = headerRow.number;

    headerRow.eachCell((cell) => {
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF14532D' } };
      cell.alignment = { vertical: 'middle', horizontal: 'left' };
    });

    sheet.views = [{ state: 'frozen', ySplit: headerRowIdx }];
    sheet.autoFilter = {
      from: { row: headerRowIdx, column: 1 },
      to: { row: headerRowIdx, column: columns.length },
    };

    const paiseCols = new Set(columns.filter(isPaiseField));

    for (const rowObj of rows) {
      const values = columns.map((col) => {
        const raw = rowObj[col];
        if (paiseCols.has(col) && typeof raw === 'number') {
          return formatPaiseAsInrNumber(raw);
        }
        return sanitizeSpreadsheetCell(raw);
      });
      const added = sheet.addRow(values);
      columns.forEach((col, idx) => {
        if (paiseCols.has(col)) {
          added.getCell(idx + 1).numFmt = '₹#,##0.00';
        }
      });
    }

    // Totals row for numeric paise columns
    if (paiseCols.size > 0 && rows.length > 0) {
      const totalRowValues = columns.map((col, idx) => {
        if (idx === 0) return 'TOTAL';
        if (paiseCols.has(col)) {
          const sumPaise = rows.reduce((s, r) => {
            const v = r[col];
            return s + (typeof v === 'number' ? v : 0);
          }, 0);
          return formatPaiseAsInrNumber(sumPaise);
        }
        return '';
      });
      const totalRow = sheet.addRow(totalRowValues);
      totalRow.font = { bold: true };
      columns.forEach((col, idx) => {
        if (paiseCols.has(col)) {
          totalRow.getCell(idx + 1).numFmt = '₹#,##0.00';
        }
      });
    }

    columns.forEach((col, idx) => {
      const maxLen = Math.max(
        headers[idx]!.length,
        ...rows.slice(0, 100).map((r) => String(sanitizeSpreadsheetCell(r[col])).length),
      );
      sheet.getColumn(idx + 1).width = Math.min(Math.max(maxLen + 4, 14), 42);
    });
  }
}
