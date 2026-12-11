import { Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { formatPaiseToInr } from '@/common/utils/money.util';
import { PdfRendererService } from '@/modules/exports/pdf/pdf-renderer.service';
import {
  ReceiptLanguage,
  ReceiptPaperSize,
  ReceiptTheme,
} from '@/modules/reports/enums/report.enum';
import { ReportEnvelope } from '@/modules/reports/types/report-metadata.types';
import { escapeHtml, formatDateToIstTimestamp } from '@/modules/reports/utils/reporting.util';

const SENSITIVE_KEYS = new Set(['passwordHash', 'otp', 'otpHash', 'jwtSecret', 'token', 'secret']);
const REDUNDANT_OBJECT_ID_KEYS = new Set([
  'memberId',
  'enrollmentId',
  'groupId',
  'termId',
  'borrowingId',
  'fundAgreementId',
  'fundingSourceId',
  'obligationId',
  'receiptId',
  'cycleId',
  'lendingGroupId',
  'borrowingGroupId',
  'lendingTermId',
  'borrowingTermId',
  'payoutRequestId',
]);
const HUMAN_REF_KEYS = [
  'memberName',
  'memberCode',
  'enrollmentCode',
  'groupName',
  'groupCode',
  'termName',
  'termCode',
  'borrowingCode',
  'agreementCode',
  'sourceName',
  'lendingGroupName',
  'borrowingGroupName',
  'payoutRequestCode',
  'receiptNumber',
];

function isPaiseField(key: string): boolean {
  return key.endsWith('Paise') && !key.toLowerCase().includes('count');
}

function formatLabel(key: string): string {
  const clean = isPaiseField(key) ? `${key.slice(0, -5)} (₹)` : key;
  return clean
    .replace(/([A-Z])/g, ' $1')
    .replace(/_/g, ' ')
    .replace(/^./, (s) => s.toUpperCase())
    .trim();
}

function selectPdfColumns(sampleRow: Record<string, unknown>): string[] {
  const scalarKeys = Object.keys(sampleRow).filter((k) => {
    if (SENSITIVE_KEYS.has(k)) return false;
    const sample = sampleRow[k];
    if (Array.isArray(sample)) return false;
    if (sample !== null && typeof sample === 'object' && !(sample instanceof Date)) return false;
    return true;
  });
  const hasHumanRef = HUMAN_REF_KEYS.some((k) => scalarKeys.includes(k));
  if (hasHumanRef && scalarKeys.length > 8) {
    return scalarKeys.filter((k) => !REDUNDANT_OBJECT_ID_KEYS.has(k));
  }
  return scalarKeys;
}

function stringifyCellValue(val: unknown, fallback = '-'): string {
  if (val === null || val === undefined) return fallback;
  if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') {
    return String(val);
  }
  if (val instanceof Date) return formatDateToIstTimestamp(val);
  return JSON.stringify(val);
}

function flattenSummaryEntries(obj: unknown, prefix = ''): Array<{ label: string; value: string }> {
  const out: Array<{ label: string; value: string }> = [];
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return out;
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    if (SENSITIVE_KEYS.has(k)) continue;
    const label = prefix ? `${prefix} › ${formatLabel(k)}` : formatLabel(k);
    if (v !== null && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date)) {
      out.push(...flattenSummaryEntries(v, label));
    } else if (Array.isArray(v)) {
      out.push({ label, value: `${v.length} item(s)` });
    } else if (isPaiseField(k) && typeof v === 'number') {
      out.push({ label, value: formatPaiseToInr(v) });
    } else {
      out.push({ label, value: stringifyCellValue(v) });
    }
  }
  return out;
}

@Injectable()
export class ReportPdfService {
  constructor(
    private readonly pdfRenderer: PdfRendererService,
    @Optional() private readonly configService?: ConfigService,
  ) {}

  async generateReportPdf(params: {
    envelope: ReportEnvelope;
    title: string;
    landscape?: boolean;
    paperSize?: ReceiptPaperSize;
    language?: ReceiptLanguage;
    theme?: ReceiptTheme;
  }): Promise<Buffer> {
    const {
      envelope,
      title,
      landscape = false,
      paperSize = ReceiptPaperSize.A4,
      language = ReceiptLanguage.EN,
      theme = ReceiptTheme.COLOR,
    } = params;

    const businessName =
      this.configService?.get<string>('app.businessDisplayName') ??
      'Sri Ramajeyam Chit & Savings Management System';
    const businessTamilName =
      this.configService?.get<string>('app.businessTamilName') ?? 'ஶ்ரீ ராமஜெயம் சிறுசேமிப்பு சீட்டு';

    const isMono = theme === ReceiptTheme.MONOCHROME;
    const primary = isMono ? '#111827' : '#14532D';
    const accent = isMono ? '#4B5563' : '#B45309';
    const soft = isMono ? '#F3F4F6' : '#F0FDF4';

    const rows = envelope.data ?? [];
    const columns = rows.length > 0 ? selectPdfColumns(rows[0]!) : [];
    const effectiveLandscape = landscape || columns.length > 8;
    const isDenseTable = columns.length > 13;
    const isMediumTable = columns.length > 9 && !isDenseTable;
    const bodyFontSize = isDenseTable
      ? '7px'
      : isMediumTable
        ? '8px'
        : effectiveLandscape
          ? '9px'
          : '10px';
    const thFontSize = isDenseTable ? '6.5px' : isMediumTable ? '7.5px' : '8.5px';
    const tdFontSize = isDenseTable ? '6.8px' : isMediumTable ? '7.5px' : '8.5px';
    const cellPadding = isDenseTable ? '2px 3px' : isMediumTable ? '2.5px 4px' : '3px 5px';

    const summaryEntries = flattenSummaryEntries(envelope.summary).slice(0, 30);

    const summaryHtml =
      summaryEntries.length > 0
        ? `
      <div class="summary-grid">
        ${summaryEntries
          .map(
            (s) => `
          <div class="sum-card">
            <div class="sum-label">${escapeHtml(s.label)}</div>
            <div class="sum-val">${escapeHtml(s.value)}</div>
          </div>`,
          )
          .join('')}
      </div>`
        : '';

    const tableHtml =
      columns.length > 0
        ? `
      <table>
        <thead>
          <tr>
            ${columns.map((c) => `<th class="${isPaiseField(c) ? 'num' : ''}">${escapeHtml(formatLabel(c))}</th>`).join('')}
          </tr>
        </thead>
        <tbody>
          ${rows
            .map(
              (r) => `
            <tr>
              ${columns
                .map((c) => {
                  const val = r[c];
                  const formatted =
                    isPaiseField(c) && typeof val === 'number'
                      ? formatPaiseToInr(val)
                      : stringifyCellValue(val);
                  return `<td class="${isPaiseField(c) ? 'num' : ''}">${escapeHtml(formatted)}</td>`;
                })
                .join('')}
            </tr>`,
            )
            .join('')}
        </tbody>
      </table>`
        : `<p class="empty-msg">Detailed line items are summarized above.</p>`;

    const warningsHtml =
      envelope.warnings && envelope.warnings.length > 0
        ? `<div class="warnings">${envelope.warnings.map((w) => `<div>• ${escapeHtml(w)}</div>`).join('')}</div>`
        : '';

    const html = `<!DOCTYPE html>
<html lang="${language === ReceiptLanguage.TA ? 'ta' : 'en'}">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(title)}</title>
  <style>
    @page {
      size: ${paperSize === ReceiptPaperSize.A5 ? 'A5' : 'A4'} ${effectiveLandscape ? 'landscape' : 'portrait'};
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 0;
      background: #ffffff;
      color: #111827;
      font-family: 'Tamil Sangam MN', 'Tamil MN', 'Noto Sans Tamil', 'Kohinoor Tamil', 'DejaVu Sans', system-ui, -apple-system, sans-serif;
      font-size: ${bodyFontSize};
      line-height: 1.35;
    }
    .header {
      border-bottom: 2px solid ${accent};
      padding-bottom: 6px;
      margin-bottom: 10px;
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
    }
    .brand { font-size: 13px; font-weight: 700; color: ${primary}; }
    .brand-ta { font-size: 11px; font-weight: 600; color: ${accent}; }
    .title { font-size: 13px; font-weight: 700; color: ${primary}; text-align: right; }
    .meta-bar {
      background: #F9FAFB;
      border: 1px solid #E5E7EB;
      padding: 5px 8px;
      margin-bottom: 8px;
      font-size: 8.5px;
      color: #374151;
      display: flex;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 6px;
    }
    .summary-grid {
      display: grid;
      grid-template-columns: repeat(${effectiveLandscape ? 4 : 3}, 1fr);
      gap: 6px;
      margin-bottom: 10px;
    }
    .sum-card {
      background: ${soft};
      border: 1px solid #D1D5DB;
      padding: 4px 6px;
    }
    .sum-label { font-size: 7.5px; color: #4B5563; }
    .sum-val { font-size: 9.5px; font-weight: 700; color: ${primary}; overflow-wrap: break-word; word-break: normal; }
    table { width: 100%; table-layout: auto; border-collapse: collapse; margin-bottom: 8px; }
    thead { display: table-header-group; }
    tr { page-break-inside: avoid; }
    th, td {
      border: 1px solid #D1D5DB;
      padding: ${cellPadding};
      text-align: left;
      overflow-wrap: break-word;
      word-break: normal;
      font-size: ${tdFontSize};
    }
    th {
      background: ${primary};
      color: #ffffff;
      font-weight: 600;
      font-size: ${thFontSize};
      white-space: normal;
      overflow-wrap: normal;
      word-break: normal;
    }
    .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .warnings {
      margin-top: 8px;
      background: #FFFBEB;
      border: 1px solid #F59E0B;
      color: #92400E;
      padding: 5px 8px;
      font-size: 8.5px;
    }
    .empty-msg { font-style: italic; color: #6B7280; }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <div class="brand">${escapeHtml(businessName)}</div>
      <div class="brand-ta">${escapeHtml(businessTamilName)}</div>
    </div>
    <div class="title">${escapeHtml(title)}</div>
  </div>
  <div class="meta-bar">
    <span><strong>As-Of Date:</strong> ${escapeHtml(envelope.asOfDate)}</span>
    <span><strong>Generated (IST):</strong> ${escapeHtml(formatDateToIstTimestamp(new Date(envelope.generatedAt)))}</span>
    <span><strong>Currency:</strong> INR (from PAISE)</span>
    <span><strong>Filters:</strong> ${escapeHtml(JSON.stringify(envelope.filters))}</span>
  </div>
  ${summaryHtml}
  ${tableHtml}
  ${warningsHtml}
</body>
</html>`;

    return this.pdfRenderer.renderHtmlToPdfBuffer({
      html,
      paperSize: paperSize === ReceiptPaperSize.A5 ? 'A5' : 'A4',
      landscape: effectiveLandscape,
      footerLeft: `${title} | ${businessName}`,
    });
  }
}
