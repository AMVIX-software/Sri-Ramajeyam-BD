import { Injectable } from '@nestjs/common';
import { ReportEnvelope } from '@/modules/reports/types/report-metadata.types';
import { formatCsvCell, formatPaiseAsInrNumber } from '@/modules/reports/utils/reporting.util';

const SENSITIVE_KEYS = new Set(['passwordHash', 'otp', 'otpHash', 'jwtSecret', 'token', 'secret']);

function isPaiseField(key: string): boolean {
  return key.endsWith('Paise') && !key.toLowerCase().includes('count');
}

@Injectable()
export class CsvExportService {
  generateCsvBuffer(envelope: ReportEnvelope): Buffer {
    const rows = envelope.data ?? [];
    if (rows.length === 0) {
      const empty = `\uFEFFreportType,asOfDate,message\r\n${formatCsvCell(envelope.reportType)},${formatCsvCell(envelope.asOfDate)},No records matched\r\n`;
      return Buffer.from(empty, 'utf-8');
    }

    const columns = Object.keys(rows[0]!).filter((k) => {
      if (SENSITIVE_KEYS.has(k)) return false;
      const sample = rows[0]![k];
      if (Array.isArray(sample)) return false;
      if (sample !== null && typeof sample === 'object' && !(sample instanceof Date)) return false;
      return true;
    });

    const headerCells = columns.map((col) =>
      formatCsvCell(isPaiseField(col) ? `${col.slice(0, -5)}_INR` : col),
    );
    const lines = [headerCells.join(',')];

    for (const row of rows) {
      const lineCells = columns.map((col) => {
        const val = row[col];
        if (isPaiseField(col) && typeof val === 'number') {
          return formatCsvCell(formatPaiseAsInrNumber(val).toFixed(2));
        }
        return formatCsvCell(val);
      });
      lines.push(lineCells.join(','));
    }

    // UTF-8 BOM ensures Excel/desktop readers preserve Unicode Tamil & ₹ characters cleanly
    const csvContent = `\uFEFF${lines.join('\r\n')}\r\n`;
    return Buffer.from(csvContent, 'utf-8');
  }
}
