import { BadRequestException } from '@nestjs/common';
import {
  comparePassword,
  hashPassword,
  validatePasswordStrength,
} from '@/common/utils/password.util';
import { normalizeIndianPhoneNumber } from '@/common/utils/phone-number.util';

describe('Phone Number & Password Utilities', () => {
  describe('normalizeIndianPhoneNumber', () => {
    it('normalizes 10-digit Indian mobile numbers to E.164 +91 format', () => {
      expect(normalizeIndianPhoneNumber('9876543210')).toBe('+919876543210');
      expect(normalizeIndianPhoneNumber('09876543210')).toBe('+919876543210');
      expect(normalizeIndianPhoneNumber('919876543210')).toBe('+919876543210');
      expect(normalizeIndianPhoneNumber('+91 98765-43210')).toBe('+919876543210');
    });

    it('rejects invalid phone numbers', () => {
      expect(() => normalizeIndianPhoneNumber('1234567890')).toThrow(BadRequestException);
      expect(() => normalizeIndianPhoneNumber('98765')).toThrow(BadRequestException);
      expect(() => normalizeIndianPhoneNumber('+14155551234')).toThrow(BadRequestException);
    });
  });

  describe('password.util', () => {
    it('enforces minimum password length and maximum 72 UTF-8 bytes without truncation', () => {
      expect(() => validatePasswordStrength('short1')).toThrow(BadRequestException);
      expect(() => validatePasswordStrength('a'.repeat(73))).toThrow(BadRequestException);
      // 25 four-byte emojis = 100 bytes (> 72 UTF-8 bytes)
      expect(() => validatePasswordStrength('🔒'.repeat(25))).toThrow(BadRequestException);
      expect(() => validatePasswordStrength('StrongPassword@2026')).not.toThrow();
    });

    it('hashes and verifies passwords using bcrypt', async () => {
      const hash = await hashPassword('ExamplePass@2026', 10);
      expect(hash).not.toBe('ExamplePass@2026');
      expect(await comparePassword('ExamplePass@2026', hash)).toBe(true);
      expect(await comparePassword('WrongPassword@2026', hash)).toBe(false);
    });
  });
});
