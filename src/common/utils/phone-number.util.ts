import { BadRequestException } from '@nestjs/common';

const E164_INDIAN_MOBILE_REGEX = /^\+91[6-9]\d{9}$/;

/**
 * Normalizes Indian mobile inputs (e.g. "9876543210", "09876543210", "919876543210", "+91 98765-43210")
 * into canonical E.164 format ("+919876543210"). Throws BadRequestException if invalid.
 */
export function normalizeIndianPhoneNumber(rawPhone: string): string {
  if (typeof rawPhone !== 'string') {
    throw new BadRequestException('Phone number must be a valid string');
  }

  const cleaned = rawPhone.replace(/[\s()-]/g, '');

  let normalized = cleaned;
  if (/^[6-9]\d{9}$/.test(cleaned)) {
    normalized = `+91${cleaned}`;
  } else if (/^0[6-9]\d{9}$/.test(cleaned)) {
    normalized = `+91${cleaned.slice(1)}`;
  } else if (/^91[6-9]\d{9}$/.test(cleaned)) {
    normalized = `+${cleaned}`;
  }

  if (!E164_INDIAN_MOBILE_REGEX.test(normalized)) {
    throw new BadRequestException(
      'Invalid Indian mobile number. Expected 10-digit mobile or E.164 +91XXXXXXXXXX format.',
    );
  }

  return normalized;
}

export function isValidIndianPhoneNumber(rawPhone: string): boolean {
  try {
    normalizeIndianPhoneNumber(rawPhone);
    return true;
  } catch {
    return false;
  }
}
