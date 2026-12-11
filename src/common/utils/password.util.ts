import { BadRequestException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';

export const MIN_PASSWORD_LENGTH = 8;
export const MAX_BCRYPT_BYTES = 72;

/**
 * Enforces password policy without silent bcrypt truncation:
 * - Minimum 8 characters
 * - Maximum 72 UTF-8 bytes (bcrypt hard input limit)
 */
export function validatePasswordStrength(password: string): void {
  if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
    throw new BadRequestException(
      `Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`,
    );
  }

  const byteLength = Buffer.byteLength(password, 'utf8');
  if (byteLength > MAX_BCRYPT_BYTES) {
    throw new BadRequestException(`Password must not exceed ${MAX_BCRYPT_BYTES} UTF-8 bytes.`);
  }
}

export async function hashPassword(password: string, saltRounds = 12): Promise<string> {
  validatePasswordStrength(password);
  return bcrypt.hash(password, saltRounds);
}

export async function comparePassword(plainPassword: string, hash: string): Promise<boolean> {
  if (!plainPassword || !hash) {
    return false;
  }
  if (Buffer.byteLength(plainPassword, 'utf8') > MAX_BCRYPT_BYTES) {
    return false;
  }
  return bcrypt.compare(plainPassword, hash);
}
