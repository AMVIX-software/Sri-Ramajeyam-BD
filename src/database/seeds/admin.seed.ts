import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { getModelToken } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { AppModule } from '@/app.module';
import { hashPassword } from '@/common/utils/password.util';
import { normalizeIndianPhoneNumber } from '@/common/utils/phone-number.util';
import { UserRole } from '@/modules/users/enums/user-role.enum';
import { UserStatus } from '@/modules/users/enums/user-status.enum';
import { User, UserDocument } from '@/modules/users/schemas/user.schema';

async function seedAdmin(): Promise<void> {
  const logger = new Logger('AdminSeed');

  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing to run development admin seed in production environment.');
  }

  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn', 'log'],
  });

  try {
    const configService = app.get(ConfigService);
    const adminName = (configService.get<string>('ADMIN_SEED_NAME') ?? '').trim();
    const rawPhone = (configService.get<string>('ADMIN_SEED_PHONE') ?? '').trim();
    const rawPassword = configService.get<string>('ADMIN_SEED_PASSWORD') ?? '';
    const saltRounds = configService.get<number>('app.bcryptSaltRounds', 12);

    if (!adminName || !rawPhone || !rawPassword) {
      throw new Error(
        'Missing seed environment variables: ADMIN_SEED_NAME, ADMIN_SEED_PHONE, and ADMIN_SEED_PASSWORD are required.',
      );
    }

    const phoneNumber = normalizeIndianPhoneNumber(rawPhone);
    const passwordHash = await hashPassword(rawPassword, saltRounds);

    const userModel = app.get<Model<UserDocument>>(getModelToken(User.name));
    const existing = await userModel.findOne({ phoneNumber }).exec();

    if (existing) {
      if (existing.role !== UserRole.ADMIN) {
        throw new Error(
          `Existing user with phone ${phoneNumber} has role ${existing.role}; refusing silent promotion to ADMIN.`,
        );
      }
      logger.log(`Administrator account already exists for ${phoneNumber}. Skipping (idempotent).`);
      return;
    }

    await userModel.create({
      name: adminName,
      phoneNumber,
      passwordHash,
      role: UserRole.ADMIN,
      status: UserStatus.ACTIVE,
      passwordChangedAt: new Date(),
    });

    logger.log(`Seeded initial ADMIN account for ${phoneNumber}.`);
  } finally {
    await app.close();
  }
}

void seedAdmin().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  // Never log raw passwords or hashes
  console.error(`Admin seed failed: ${message}`);
  process.exit(1);
});
