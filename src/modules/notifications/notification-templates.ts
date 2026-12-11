import {
  NotificationCategory,
  NotificationType,
} from '@/modules/notifications/enums/notification-type.enum';

export type NotificationParams = Record<string, string | number>;

interface Template {
  category: NotificationCategory;
  title: string;
  message: string;
}

/**
 * English fallback templates. The client renders `notifications.types.<TYPE>.title|message`
 * from en.json / ta.json with the same `{param}` placeholders; these strings are stored so a
 * notification stays readable even if a translation key is missing.
 */
const TEMPLATES: Record<NotificationType, Template> = {
  [NotificationType.ENROLLMENT_CREATED]: {
    category: NotificationCategory.GENERAL,
    title: 'Enrollment confirmed',
    message: 'You have been enrolled in {group} (enrollment {code}).',
  },
  [NotificationType.GROUP_ACTIVATED]: {
    category: NotificationCategory.GENERAL,
    title: 'Group activated',
    message: '{group} is now active. Your installment schedule is available.',
  },
  [NotificationType.PAYMENT_DUE_REMINDER]: {
    category: NotificationCategory.REMINDER,
    title: 'Payment reminder',
    message: 'You have {count} due item(s) totalling {amount}, including {overdueCount} overdue.',
  },
  [NotificationType.PAYMENT_RECORDED]: {
    category: NotificationCategory.FINANCIAL,
    title: 'Payment recorded',
    message: 'Your payment of {amount} was recorded (reference {code}).',
  },
  [NotificationType.PAYMENT_REVERSED]: {
    category: NotificationCategory.FINANCIAL,
    title: 'Payment reversed',
    message: 'Payment {code} of {amount} was reversed by the administrator.',
  },
  [NotificationType.PAYOUT_REQUEST_SUBMITTED]: {
    category: NotificationCategory.ACTION_REQUIRED,
    title: 'Payout request submitted',
    message: 'Payout request {code} was submitted and is awaiting review.',
  },
  [NotificationType.PAYOUT_REQUEST_APPROVED]: {
    category: NotificationCategory.FINANCIAL,
    title: 'Payout request approved',
    message: 'Your payout request {code} was approved.',
  },
  [NotificationType.PAYOUT_REQUEST_REJECTED]: {
    category: NotificationCategory.FINANCIAL,
    title: 'Payout request rejected',
    message: 'Your payout request {code} was rejected.',
  },
  [NotificationType.PAYOUT_DISBURSED]: {
    category: NotificationCategory.FINANCIAL,
    title: 'Payout disbursed',
    message: 'A payout of {amount} was disbursed to you (reference {code}).',
  },
  [NotificationType.FUND_REQUEST_SUBMITTED]: {
    category: NotificationCategory.ACTION_REQUIRED,
    title: 'Fund request submitted',
    message: 'Fund request {code} for {amount} was submitted and is awaiting review.',
  },
  [NotificationType.FUND_ACCEPTANCE_REQUIRED]: {
    category: NotificationCategory.ACTION_REQUIRED,
    title: 'Your acceptance is required',
    message: 'Revised fund terms of {amount} were proposed for request {code}. Please review.',
  },
  [NotificationType.FUND_REQUEST_APPROVED]: {
    category: NotificationCategory.FINANCIAL,
    title: 'Fund request approved',
    message: 'Your fund request {code} was approved.',
  },
  [NotificationType.FUND_REQUEST_REJECTED]: {
    category: NotificationCategory.FINANCIAL,
    title: 'Fund request rejected',
    message: 'Your fund request {code} was rejected.',
  },
  [NotificationType.FUND_AGREEMENT_APPROVED]: {
    category: NotificationCategory.FINANCIAL,
    title: 'Fund agreement approved',
    message: 'Fund agreement {code} for {amount} was approved.',
  },
  [NotificationType.FUND_DISTRIBUTION_RECORDED]: {
    category: NotificationCategory.FINANCIAL,
    title: 'Fund distribution recorded',
    message: 'A fund distribution of {amount} was recorded (reference {code}).',
  },
  [NotificationType.FUND_INTEREST_DUE]: {
    category: NotificationCategory.FINANCIAL,
    title: 'Fund interest due',
    message: 'Fund interest of {amount} is due by {date} (reference {code}).',
  },
  [NotificationType.PENALTY_ASSESSED]: {
    category: NotificationCategory.FINANCIAL,
    title: 'Penalty assessed',
    message: 'A penalty of {amount} was assessed (reference {code}).',
  },
  [NotificationType.PENALTY_WAIVED]: {
    category: NotificationCategory.FINANCIAL,
    title: 'Penalty waived',
    message: 'A penalty waiver of {amount} was approved (reference {code}).',
  },
  [NotificationType.MATURITY_SETTLEMENT_APPROVED]: {
    category: NotificationCategory.FINANCIAL,
    title: 'Maturity settlement approved',
    message: 'Your maturity settlement {code} was approved.',
  },
  [NotificationType.MATURITY_PAYMENT_RECORDED]: {
    category: NotificationCategory.FINANCIAL,
    title: 'Maturity payment recorded',
    message: 'A maturity settlement payment of {amount} was recorded (reference {code}).',
  },
  [NotificationType.ANNOUNCEMENT_PUBLISHED]: {
    category: NotificationCategory.ANNOUNCEMENT,
    title: 'New announcement',
    message: '{title}',
  },
};

function interpolate(text: string, params: NotificationParams): string {
  return text.replace(/\{(\w+)\}/g, (match, key: string) =>
    params[key] !== undefined ? String(params[key]) : match,
  );
}

export function renderNotificationTemplate(
  type: NotificationType,
  params: NotificationParams,
): { category: NotificationCategory; title: string; message: string; translationKey: string } {
  const template = TEMPLATES[type];
  return {
    category: template.category,
    title: interpolate(template.title, params).slice(0, 200),
    message: interpolate(template.message, params).slice(0, 1000),
    translationKey: `notifications.types.${type}`,
  };
}
