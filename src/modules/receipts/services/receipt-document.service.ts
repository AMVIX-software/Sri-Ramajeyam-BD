import { existsSync, readFileSync } from 'fs';
import { Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { BusinessClockService } from '@/common/services/business-clock.service';
import { AuthenticatedUser } from '@/common/types/authenticated-user.types';
import { formatPaiseToInr } from '@/common/utils/money.util';
import {
  FundChitTerm,
  FundChitTermDocument,
} from '@/modules/fund-chit/terms/schemas/fund-chit-term.schema';
import { PdfRendererService } from '@/modules/exports/pdf/pdf-renderer.service';
import { ReceiptDocumentQueryDto } from '@/modules/receipts/dto/receipt-document-query.dto';
import { ReceiptStatus, ReceiptType } from '@/modules/receipts/enums/receipt-status.enum';
import { ReceiptsService, SafeReceipt } from '@/modules/receipts/receipts.service';
import { SettingsService } from '@/modules/settings/settings.service';
import {
  ReceiptLanguage,
  ReceiptPaperSize,
  ReceiptTheme,
} from '@/modules/reports/enums/report.enum';
import {
  amountInWordsInr,
  escapeHtml,
  formatDateToIstTimestamp,
} from '@/modules/reports/utils/reporting.util';
import { User, UserDocument } from '@/modules/users/schemas/user.schema';

const DOCUMENT_TITLES: Record<
  ReceiptType,
  { en: string; ta: string; purposeEn: string; purposeTa: string }
> = {
  [ReceiptType.COLLECTION_RECEIPT]: {
    en: 'Regular Chit Contribution Receipt',
    ta: 'சீட்டு தவணை வரவு ரசீது',
    purposeEn: 'Regular Chit Monthly Contribution',
    purposeTa: 'வழக்கமான சீட்டு மாதாந்திர தவணை',
  },
  [ReceiptType.PAYOUT_RECEIPT]: {
    en: 'Regular Chit Payout Voucher',
    ta: 'சீட்டு பட்டுவாடா வவுச்சர்',
    purposeEn: 'Regular Chit Payout Disbursement',
    purposeTa: 'சீட்டு தொகை பட்டுவாடா',
  },
  [ReceiptType.MATURITY_PAYOUT_RECEIPT]: {
    en: 'Regular Chit Maturity Payout Voucher',
    ta: 'சீட்டு முதிர்வு பட்டுவாடா வவுச்சர்',
    purposeEn: 'Regular Chit Maturity Entitlement Disbursement',
    purposeTa: 'சீட்டு முதிர்வு தொகை பட்டுவாடா',
  },
  [ReceiptType.BORROWING_RECEIPT]: {
    en: 'External Borrowing Receipt Voucher',
    ta: 'வெளிப்புற கடன் வரவு ரசீது',
    purposeEn: 'External Borrowing Principal Receipt',
    purposeTa: 'வெளிப்புற கடன் அசல் வரவு',
  },
  [ReceiptType.PRINCIPAL_REPAYMENT_VOUCHER]: {
    en: 'External Borrowing Principal Repayment Voucher',
    ta: 'கடன் அசல் திருப்பி செலுத்தும் வவுச்சர்',
    purposeEn: 'Borrowing Principal Repayment',
    purposeTa: 'கடன் அசல் திருப்பிச் செலுத்துதல்',
  },
  [ReceiptType.INTEREST_PAYMENT_VOUCHER]: {
    en: 'Borrowing Interest Payment Voucher',
    ta: 'கடன் வட்டி செலுத்தும் வவுச்சர்',
    purposeEn: 'Borrowing Interest Payment',
    purposeTa: 'கடன் வட்டி செலுத்துதல்',
  },
  [ReceiptType.INTER_GROUP_TRANSFER_VOUCHER]: {
    en: 'Inter-Group Funding Transfer Voucher',
    ta: 'குழுக்களுக்கு இடையிலான நிதி பரிமாற்ற வவுச்சர்',
    purposeEn: 'Inter-Group Funding Transfer',
    purposeTa: 'குழுக்களுக்கு இடையிலான நிதி பரிமாற்றம்',
  },
  [ReceiptType.FUND_CHIT_SAVINGS_RECEIPT]: {
    en: 'Fund Chit Savings Receipt',
    ta: 'சிறுசேமிப்பு சீட்டு வரவு ரசீது',
    purposeEn: 'Fund Chit Cycle Savings Collection',
    purposeTa: 'சிறுசேமிப்பு தவணை வசூல்',
  },
  [ReceiptType.FUND_CHIT_DISTRIBUTION_VOUCHER]: {
    en: 'Fund Distribution Voucher',
    ta: 'நிதி வழங்கல் வவுச்சர்',
    purposeEn: 'Member Fund Distribution',
    purposeTa: 'உறுப்பினர் நிதி வழங்கல்',
  },
  [ReceiptType.FUND_CHIT_INTEREST_RECEIPT]: {
    en: 'Fund Interest Collection Receipt',
    ta: 'நிதி வட்டி வரவு ரசீது',
    purposeEn: 'Fund Chit Reducing-Balance Interest Collection',
    purposeTa: 'சிறுசேமிப்பு நிதி வட்டி வசூல்',
  },
  [ReceiptType.FUND_CHIT_PRINCIPAL_REPAYMENT_RECEIPT]: {
    en: 'Fund Principal Repayment Receipt',
    ta: 'நிதி அசல் திருப்பி செலுத்திய ரசீது',
    purposeEn: 'Member Fund Principal Repayment',
    purposeTa: 'உறுப்பினர் நிதி அசல் திருப்பிச் செலுத்துதல்',
  },
  [ReceiptType.FUND_CHIT_PENALTY_RECEIPT]: {
    en: 'Penalty Payment Receipt',
    ta: 'அபராத கட்டண வரவு ரசீது',
    purposeEn: 'Overdue Obligation Penalty Collection',
    purposeTa: 'தாமத அபராத வசூல்',
  },
  [ReceiptType.FUND_CHIT_SETTLEMENT_VOUCHER]: {
    en: 'Fund Chit Settlement Voucher',
    ta: 'சிறுசேமிப்பு முதிர்வு / தீர்வு வவுச்சர்',
    purposeEn: 'Maturity or Early Exit Settlement Payment',
    purposeTa: 'முதிர்வு அல்லது முன்கூட்டிய வெளியேற்ற தீர்வு',
  },
  [ReceiptType.FUND_CHIT_EXPENSE_VOUCHER]: {
    en: 'Group Operating Expense Voucher',
    ta: 'குழு செயல்பாட்டு செலவு வவுச்சர்',
    purposeEn: 'Approved Group Operating Expense',
    purposeTa: 'அங்கீகரிக்கப்பட்ட குழு செயல்பாட்டு செலவு',
  },
};

interface ReceiptBranding {
  nameEn: string;
  nameTa: string;
  header: string | null;
  footer: string | null;
}

@Injectable()
export class ReceiptDocumentService {
  private readonly clock: BusinessClockService;

  constructor(
    private readonly receiptsService: ReceiptsService,
    private readonly pdfRenderer: PdfRendererService,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    @InjectModel(FundChitTerm.name) private readonly termModel: Model<FundChitTermDocument>,
    @Optional() private readonly configService?: ConfigService,
    @Optional() clock?: BusinessClockService,
    @Optional() private readonly settingsService?: SettingsService,
  ) {
    this.clock = clock ?? new BusinessClockService();
  }

  async renderReceiptHtml(
    receiptId: string,
    actor: AuthenticatedUser,
    query: ReceiptDocumentQueryDto,
  ): Promise<{ html: string; receipt: SafeReceipt }> {
    const receipt = await this.receiptsService.findById(receiptId, actor);
    const language = query.language ?? ReceiptLanguage.EN;
    const paperSize = query.paperSize ?? ReceiptPaperSize.A5;
    const theme = query.theme ?? ReceiptTheme.COLOR;

    const [issuer, term] = await Promise.all([
      Types.ObjectId.isValid(receipt.issuedBy)
        ? this.userModel.findById(receipt.issuedBy, { name: 1 }).exec()
        : Promise.resolve(null),
      receipt.termId && Types.ObjectId.isValid(receipt.termId)
        ? this.termModel
            .findById(receipt.termId, { termCode: 1, termNumber: 1, collectionSchedule: 1 })
            .exec()
        : Promise.resolve(null),
    ]);

    const branding = await this.resolveBranding();
    const html = this.buildHtmlTemplate({
      branding,
      receipt,
      language,
      paperSize,
      theme,
      recordedByName: issuer?.name ?? 'Authorized Staff',
      termLabel: term
        ? `${term.termCode} (Term #${term.termNumber} — ${term.collectionSchedule})`
        : null,
    });

    return { html, receipt };
  }

  async renderReceiptPdf(
    receiptId: string,
    actor: AuthenticatedUser,
    query: ReceiptDocumentQueryDto,
  ): Promise<{ buffer: Buffer; receipt: SafeReceipt }> {
    const paperSize = query.paperSize ?? ReceiptPaperSize.A5;
    const { html, receipt } = await this.renderReceiptHtml(receiptId, actor, query);
    const branding = await this.resolveBranding();
    const buffer = await this.pdfRenderer.renderHtmlToPdfBuffer({
      html,
      paperSize,
      landscape: false,
      footerLeft: `${receipt.receiptNumber} | ${branding.nameEn}`,
    });
    return { buffer, receipt };
  }

  /**
   * Organisation branding: stored organisation settings override environment defaults.
   * Branding is display-only and never affects receipt amounts.
   */
  private async resolveBranding(): Promise<ReceiptBranding> {
    const fallback: ReceiptBranding = {
      nameEn: this.getBusinessDisplayName(),
      nameTa: this.getBusinessTamilName(),
      header: null,
      footer: null,
    };
    if (!this.settingsService) return fallback;
    try {
      const org = await this.settingsService.getOrganization();
      return {
        nameEn: org.organizationNameEn,
        nameTa: org.organizationNameTa,
        header: org.receiptHeader,
        footer: org.receiptFooter,
      };
    } catch {
      return fallback;
    }
  }

  private getBusinessDisplayName(): string {
    return (
      this.configService?.get<string>('app.businessDisplayName') ??
      'Sri Ramajeyam Chit & Savings Management System'
    );
  }

  private getBusinessTamilName(): string {
    return (
      this.configService?.get<string>('app.businessTamilName') ?? 'ஶ்ரீ ராமஜெயம் சிறுசேமிப்பு சீட்டு'
    );
  }

  private resolveLogoDataUri(): string | null {
    const logoPath = this.configService?.get<string | null>('app.businessLogoPath') ?? null;
    if (!logoPath || !existsSync(logoPath)) return null;
    try {
      const ext = logoPath.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg';
      const data = readFileSync(logoPath).toString('base64');
      return `data:${ext};base64,${data}`;
    } catch {
      return null;
    }
  }

  private buildHtmlTemplate(params: {
    branding: ReceiptBranding;
    receipt: SafeReceipt;
    language: ReceiptLanguage;
    paperSize: ReceiptPaperSize;
    theme: ReceiptTheme;
    recordedByName: string;
    termLabel: string | null;
  }): string {
    const { branding, receipt, language, paperSize, theme, recordedByName, termLabel } = params;
    const isTamil = language === ReceiptLanguage.TA;
    const isMono = theme === ReceiptTheme.MONOCHROME;
    const isReversed = receipt.status === ReceiptStatus.REVERSED;
    const realMoneyEnabled =
      this.configService?.get<boolean>('app.realMoneyOperationsEnabled') ?? false;

    const primaryColor = isMono ? '#111827' : '#14532D';
    const accentColor = isMono ? '#374151' : '#B45309';
    const softBg = isMono ? '#F3F4F6' : '#F0FDF4';
    const borderColor = isMono ? '#4B5563' : '#BBF7D0';

    const titleMeta = DOCUMENT_TITLES[receipt.receiptType] ?? {
      en: 'Financial Receipt / Voucher',
      ta: 'நிதி ரசீது / வவுச்சர்',
      purposeEn: receipt.receiptType,
      purposeTa: receipt.receiptType,
    };

    const labels = isTamil
      ? {
          receiptNo: 'ரசீது / வவுச்சர் எண் (Receipt No)',
          date: 'பரிவர்த்தனை தேதி (Date)',
          member: 'உறுப்பினர் / தரப்பு (Member / Party)',
          group: 'குழு (Group)',
          term: 'காலம் (Term)',
          enrollment: 'பதிவு எண் (Enrollment)',
          purpose: 'நோக்கம் (Purpose)',
          method: 'செலுத்தும் முறை (Method)',
          refNo: 'குறிப்பு எண் (Reference)',
          recordedBy: 'பதிவு செய்தவர் (Recorded By)',
          status: 'நிலை (Status)',
          amount: 'தொகை (Amount)',
          amountWords: 'எழுத்தால் தொகை (Amount in Words)',
          allocations: 'தவணை ஒதுக்கீடு விவரம் (Allocation Breakdown)',
          balanceNote: 'பரிவர்த்தனை இருப்பு விவரம் (Balance Context)',
          generatedAt: 'உருவாக்கப்பட்ட நேரம் (Generated At)',
          memberSign: 'உறுப்பினர் / பெறுநர் கையொப்பம்',
          authSign: 'அங்கீகரிக்கப்பட்ட கையொப்பம்',
          reversedBanner: 'ரத்து செய்யப்பட்டது / REVERSED — செல்லுபடியாகும் ரசீது அல்ல',
        }
      : {
          receiptNo: 'Receipt / Voucher No',
          date: 'Transaction Date',
          member: 'Member / Counterparty',
          group: 'Group',
          term: 'Term',
          enrollment: 'Enrollment Code',
          purpose: 'Purpose',
          method: 'Payment Method',
          refNo: 'Reference Number',
          recordedBy: 'Recorded By',
          status: 'Transaction Status',
          amount: 'Original Transaction Amount',
          amountWords: 'Amount in Words',
          allocations: 'Payment Allocation Breakdown',
          balanceNote: 'Snapshot Balance Context',
          generatedAt: 'Generated At (IST)',
          memberSign: 'Member / Counterparty Signature',
          authSign: 'Authorized Signatory',
          reversedBanner: 'REVERSED — NOT VALID AS AN ACTIVE PAYMENT RECEIPT',
        };

    const enrollmentCode =
      receipt.allocationSnapshot[0]?.enrollmentCode ??
      (typeof receipt.payoutSnapshot?.enrollmentCode === 'string'
        ? receipt.payoutSnapshot.enrollmentCode
        : typeof receipt.voucherSnapshot?.enrollmentCode === 'string'
          ? receipt.voucherSnapshot.enrollmentCode
          : null);

    const logoDataUri = this.resolveLogoDataUri();
    const generatedIst = formatDateToIstTimestamp(this.clock.getNow());
    const amountFormatted = formatPaiseToInr(receipt.receivedAmountPaise);
    const amountWords = amountInWordsInr(receipt.receivedAmountPaise);

    // Balance context from immutable snapshot (never overwritten by latest live balances)
    const snapshotBalances: Array<{ label: string; value: string }> = [];
    if (receipt.payoutSnapshot) {
      const outDues = receipt.payoutSnapshot.outstandingInstallmentsPaise;
      if (typeof outDues === 'number') {
        snapshotBalances.push({
          label: isTamil ? 'பட்டுவாடா நேர நிலுவை' : 'Outstanding Installments at Disbursement',
          value: formatPaiseToInr(outDues),
        });
      }
    }
    if (receipt.voucherSnapshot) {
      const principalAfter =
        receipt.voucherSnapshot.principalAfterPaise ??
        receipt.voucherSnapshot.outstandingPrincipalAfterPaise;
      if (typeof principalAfter === 'number') {
        snapshotBalances.push({
          label: isTamil ? 'பரிவர்த்தனைக்குப் பின் அசல் இருப்பு' : 'Post-Transaction Principal Balance',
          value: formatPaiseToInr(principalAfter),
        });
      }
      const pendingAfter = receipt.voucherSnapshot.pendingAfterPaise;
      if (typeof pendingAfter === 'number') {
        snapshotBalances.push({
          label: isTamil ? 'பரிவர்த்தனைக்குப் பின் நிலுவை தீர்வு' : 'Post-Transaction Pending Settlement',
          value: formatPaiseToInr(pendingAfter),
        });
      }
    }

    const allocationsHtml =
      receipt.allocationSnapshot.length > 0
        ? `
      <div class="section-title">${escapeHtml(labels.allocations)}</div>
      <table>
        <thead>
          <tr>
            <th>${isTamil ? 'தவணை குறியீடு' : 'Obligation Code'}</th>
            <th>${isTamil ? 'பதிவு' : 'Enrollment'}</th>
            <th>${isTamil ? 'மாதம் / சுழற்சி' : 'Cycle / Month'}</th>
            <th class="num">${isTamil ? 'ஒதுக்கப்பட்ட தொகை' : 'Allocated Amount'}</th>
          </tr>
        </thead>
        <tbody>
          ${receipt.allocationSnapshot
            .map(
              (a) => `
            <tr>
              <td>${escapeHtml(a.obligationCode)}</td>
              <td>${escapeHtml(a.enrollmentCode)}</td>
              <td>#${a.monthNumber} (${escapeHtml(a.obligationMonth)})</td>
              <td class="num">${escapeHtml(formatPaiseToInr(a.allocatedAmountPaise))}</td>
            </tr>`,
            )
            .join('')}
        </tbody>
      </table>`
        : '';

    const balancesHtml =
      snapshotBalances.length > 0
        ? `
      <div class="balance-box">
        <strong>${escapeHtml(labels.balanceNote)}:</strong>
        ${snapshotBalances.map((b) => `<span>${escapeHtml(b.label)}: <strong>${escapeHtml(b.value)}</strong></span>`).join(' &nbsp;|&nbsp; ')}
      </div>`
        : '';

    const baseFontSize = paperSize === ReceiptPaperSize.A5 ? '10.5px' : '12px';

    return `<!DOCTYPE html>
<html lang="${isTamil ? 'ta' : 'en'}">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(receipt.receiptNumber)}</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 0;
      background: #ffffff;
      color: #111827;
      font-family: 'Tamil Sangam MN', 'Tamil MN', 'Noto Sans Tamil', 'Kohinoor Tamil', 'DejaVu Sans', system-ui, -apple-system, sans-serif;
      font-size: ${baseFontSize};
      line-height: 1.45;
    }
    .doc {
      border: 1.5px solid ${primaryColor};
      padding: ${paperSize === ReceiptPaperSize.A5 ? '12px 14px' : '18px 22px'};
      position: relative;
    }
    .test-banner {
      background: #FEF3C7;
      color: #92400E;
      border: 1px solid #F59E0B;
      font-size: 9px;
      text-align: center;
      padding: 2px 6px;
      margin-bottom: 8px;
      font-weight: 600;
      letter-spacing: 0.3px;
    }
    .reversed-banner {
      background: ${isMono ? '#E5E7EB' : '#FEE2E2'};
      color: ${isMono ? '#111827' : '#991B1B'};
      border: 1.5px solid ${isMono ? '#111827' : '#DC2626'};
      padding: 6px 10px;
      margin-bottom: 10px;
      font-weight: 700;
      text-align: center;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      border-bottom: 2px solid ${accentColor};
      padding-bottom: 8px;
      margin-bottom: 10px;
    }
    .brand-left { display: flex; align-items: center; gap: 10px; }
    .brand-logo { max-height: 40px; max-width: 60px; object-fit: contain; }
    .brand-en { font-size: ${paperSize === ReceiptPaperSize.A5 ? '13px' : '15px'}; font-weight: 700; color: ${primaryColor}; }
    .brand-ta { font-size: ${paperSize === ReceiptPaperSize.A5 ? '11.5px' : '13px'}; font-weight: 600; color: ${accentColor}; }
    .doc-title {
      text-align: right;
      font-weight: 700;
      color: ${primaryColor};
      font-size: ${paperSize === ReceiptPaperSize.A5 ? '12px' : '14px'};
    }
    .meta-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 6px 14px;
      margin-bottom: 10px;
    }
    .meta-row {
      display: flex;
      flex-direction: column;
      border-bottom: 1px solid #E5E7EB;
      padding-bottom: 3px;
    }
    .meta-label { font-size: 9px; color: #4B5563; text-transform: uppercase; }
    .meta-value { font-weight: 600; color: #111827; word-break: break-word; }
    .amount-box {
      background: ${softBg};
      border: 1px solid ${borderColor};
      border-left: 4px solid ${primaryColor};
      padding: 8px 12px;
      margin: 10px 0;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
    }
    .amount-main { font-size: ${paperSize === ReceiptPaperSize.A5 ? '16px' : '19px'}; font-weight: 800; color: ${primaryColor}; }
    .amount-words { font-size: 10px; color: #374151; }
    .section-title { font-weight: 700; color: ${primaryColor}; margin: 10px 0 4px; font-size: 11px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 8px; }
    thead { display: table-header-group; }
    tr { page-break-inside: avoid; }
    th, td { border: 1px solid #D1D5DB; padding: 4px 6px; text-align: left; }
    th { background: ${softBg}; color: ${primaryColor}; font-weight: 700; font-size: 9.5px; }
    .num { text-align: right; font-variant-numeric: tabular-nums; }
    .balance-box {
      background: #F9FAFB;
      border: 1px dashed #9CA3AF;
      padding: 6px 8px;
      margin: 8px 0;
      font-size: 10px;
    }
    .signatures {
      display: flex;
      justify-content: space-between;
      margin-top: ${paperSize === ReceiptPaperSize.A5 ? '22px' : '32px'};
      padding-top: 8px;
    }
    .sig-box {
      width: 42%;
      border-top: 1px solid #374151;
      text-align: center;
      padding-top: 4px;
      font-size: 9.5px;
      color: #374151;
    }
    .footer-note {
      margin-top: 10px;
      font-size: 8.5px;
      color: #6B7280;
      display: flex;
      justify-content: space-between;
    }
  </style>
</head>
<body>
  <div class="doc">
    ${!realMoneyEnabled ? '<div class="test-banner">SYNTHETIC / DEVELOPMENT DOCUMENT — FOR VERIFICATION ONLY</div>' : ''}
    ${
      isReversed
        ? `<div class="reversed-banner">${escapeHtml(labels.reversedBanner)}${receipt.reversalReason ? ` (${escapeHtml(receipt.reversalReason)})` : ''}</div>`
        : ''
    }
    <div class="header">
      <div class="brand-left">
        ${logoDataUri ? `<img class="brand-logo" src="${logoDataUri}" alt="Logo" />` : ''}
        <div>
          <div class="brand-en">${escapeHtml(branding.nameEn)}</div>
          <div class="brand-ta">${escapeHtml(branding.nameTa)}</div>
          ${branding.header ? `<div class="brand-ta">${escapeHtml(branding.header)}</div>` : ''}
        </div>
      </div>
      <div class="doc-title">${escapeHtml(isTamil ? titleMeta.ta : titleMeta.en)}</div>
    </div>

    <div class="meta-grid">
      <div class="meta-row">
        <span class="meta-label">${escapeHtml(labels.receiptNo)}</span>
        <span class="meta-value">${escapeHtml(receipt.receiptNumber)}</span>
      </div>
      <div class="meta-row">
        <span class="meta-label">${escapeHtml(labels.date)}</span>
        <span class="meta-value">${escapeHtml(receipt.paymentDate)}</span>
      </div>
      <div class="meta-row">
        <span class="meta-label">${escapeHtml(labels.member)}</span>
        <span class="meta-value">${escapeHtml(receipt.memberName ?? 'N/A')}${receipt.memberCode ? ` (${escapeHtml(receipt.memberCode)})` : ''}</span>
      </div>
      <div class="meta-row">
        <span class="meta-label">${escapeHtml(labels.group)}</span>
        <span class="meta-value">${escapeHtml(receipt.groupName)} (${escapeHtml(receipt.groupCode)})</span>
      </div>
      ${
        termLabel
          ? `<div class="meta-row">
        <span class="meta-label">${escapeHtml(labels.term)}</span>
        <span class="meta-value">${escapeHtml(termLabel)}</span>
      </div>`
          : ''
      }
      ${
        enrollmentCode
          ? `<div class="meta-row">
        <span class="meta-label">${escapeHtml(labels.enrollment)}</span>
        <span class="meta-value">${escapeHtml(enrollmentCode)}</span>
      </div>`
          : ''
      }
      <div class="meta-row">
        <span class="meta-label">${escapeHtml(labels.purpose)}</span>
        <span class="meta-value">${escapeHtml(isTamil ? titleMeta.purposeTa : titleMeta.purposeEn)}</span>
      </div>
      <div class="meta-row">
        <span class="meta-label">${escapeHtml(labels.method)}</span>
        <span class="meta-value">${escapeHtml(receipt.paymentMethod)}${receipt.referenceNumber ? ` | ${escapeHtml(receipt.referenceNumber)}` : ''}</span>
      </div>
      <div class="meta-row">
        <span class="meta-label">${escapeHtml(labels.recordedBy)}</span>
        <span class="meta-value">${escapeHtml(recordedByName)}</span>
      </div>
      <div class="meta-row">
        <span class="meta-label">${escapeHtml(labels.status)}</span>
        <span class="meta-value">${escapeHtml(receipt.status)}</span>
      </div>
    </div>

    <div class="amount-box">
      <div>
        <div class="meta-label">${escapeHtml(labels.amount)}</div>
        <div class="amount-main">${escapeHtml(amountFormatted)}</div>
      </div>
      <div style="text-align:right;max-width:62%;">
        <div class="meta-label">${escapeHtml(labels.amountWords)}</div>
        <div class="amount-words">${escapeHtml(amountWords)}</div>
      </div>
    </div>

    ${allocationsHtml}
    ${balancesHtml}

    <div class="signatures">
      <div class="sig-box">${escapeHtml(labels.memberSign)}</div>
      <div class="sig-box">${escapeHtml(labels.authSign)}</div>
    </div>

    ${branding.footer ? `<div class="footer-note"><span>${escapeHtml(branding.footer)}</span></div>` : ''}
    <div class="footer-note">
      <span>${escapeHtml(labels.generatedAt)}: ${escapeHtml(generatedIst)}</span>
      <span>INR (PAISE-EXACT SOURCE)</span>
    </div>
  </div>
</body>
</html>`;
  }
}
