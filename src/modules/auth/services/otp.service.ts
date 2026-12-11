import {
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import * as crypto from 'crypto';
import { Model, Types } from 'mongoose';
import { OTP_PROVIDER, OtpProvider } from '@/modules/auth/providers/otp-provider.interface';
import { OtpRequest, OtpRequestDocument } from '@/modules/auth/schemas/otp.schema';

const OTP_PURPOSE_LOGIN = 'LOGIN';

@Injectable()
export class OtpService {
  constructor(
    @InjectModel(OtpRequest.name) private readonly otpModel: Model<OtpRequestDocument>,
    private readonly configService: ConfigService,
    @Inject(OTP_PROVIDER) private readonly otpProvider: OtpProvider,
  ) {}

  private get otpHashSecret(): string {
    return this.configService.get<string>('app.otpHashSecret', '');
  }

  private hashOtp(phoneNumber: string, otp: string): string {
    return crypto
      .createHmac('sha256', this.otpHashSecret)
      .update(`${phoneNumber}:${OTP_PURPOSE_LOGIN}:${otp}`)
      .digest('hex');
  }

  private constantTimeCompare(expectedHex: string, actualHex: string): boolean {
    const a = Buffer.from(expectedHex, 'hex');
    const b = Buffer.from(actualHex, 'hex');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  }

  generateNumericOtp(): string {
    return String(crypto.randomInt(100000, 1000000));
  }

  async issueLoginOtp(userId: Types.ObjectId, phoneNumber: string): Promise<void> {
    const now = new Date();
    const expirySeconds = this.configService.get<number>('app.otpExpirySeconds', 300);
    const maxAttempts = this.configService.get<number>('app.otpMaxAttempts', 5);
    const cooldownSeconds = this.configService.get<number>('app.otpResendCooldownSeconds', 60);

    // Enforce resend cooldown on the latest non-consumed/non-invalidated challenge
    const latestActive = await this.otpModel
      .findOne({
        phoneNumber,
        purpose: OTP_PURPOSE_LOGIN,
        consumedAt: null,
        invalidatedAt: null,
        expiresAt: { $gt: now },
      })
      .sort({ createdAt: -1 })
      .exec();

    if (latestActive) {
      const elapsedSeconds = (now.getTime() - latestActive.createdAt.getTime()) / 1000;
      if (elapsedSeconds < cooldownSeconds) {
        throw new HttpException(
          `Please wait before requesting another OTP.`,
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    }

    // Invalidate any previous active challenges for this phone & purpose
    await this.otpModel
      .updateMany(
        {
          phoneNumber,
          purpose: OTP_PURPOSE_LOGIN,
          consumedAt: null,
          invalidatedAt: null,
        },
        { $set: { invalidatedAt: now } },
      )
      .exec();

    const otp = this.generateNumericOtp();
    const otpHash = this.hashOtp(phoneNumber, otp);
    const expiresAt = new Date(now.getTime() + expirySeconds * 1000);

    await this.otpModel.create({
      userId,
      phoneNumber,
      purpose: OTP_PURPOSE_LOGIN,
      otpHash,
      attempts: 0,
      maxAttempts,
      expiresAt,
      consumedAt: null,
      invalidatedAt: null,
    });

    await this.otpProvider.sendOtp(phoneNumber, otp);
  }

  /**
   * Verifies and atomically consumes an OTP challenge.
   * Ensures concurrent requests cannot both consume the same OTP.
   */
  async verifyAndConsumeLoginOtp(
    phoneNumber: string,
    submittedOtp: string,
  ): Promise<OtpRequestDocument> {
    const now = new Date();
    const active = await this.otpModel
      .findOne({
        phoneNumber,
        purpose: OTP_PURPOSE_LOGIN,
        consumedAt: null,
        invalidatedAt: null,
        expiresAt: { $gt: now },
      })
      .sort({ createdAt: -1 })
      .exec();

    if (!active) {
      throw new UnauthorizedException('Invalid or expired OTP.');
    }

    if (active.attempts >= active.maxAttempts) {
      await this.otpModel.updateOne({ _id: active._id }, { $set: { invalidatedAt: now } }).exec();
      throw new UnauthorizedException('Maximum OTP attempts exceeded.');
    }

    const submittedHash = this.hashOtp(phoneNumber, submittedOtp);
    const matches = this.constantTimeCompare(active.otpHash, submittedHash);

    if (!matches) {
      const incremented = await this.otpModel
        .findOneAndUpdate(
          {
            _id: active._id,
            consumedAt: null,
            invalidatedAt: null,
            attempts: { $lt: active.maxAttempts },
          },
          { $inc: { attempts: 1 } },
          { new: true },
        )
        .exec();

      if (incremented && incremented.attempts >= incremented.maxAttempts) {
        await this.otpModel.updateOne({ _id: active._id }, { $set: { invalidatedAt: now } }).exec();
      }
      throw new UnauthorizedException('Invalid or expired OTP.');
    }

    // Atomic single-use consumption prevents OTP replay and concurrent verification races
    const consumed = await this.otpModel
      .findOneAndUpdate(
        {
          _id: active._id,
          consumedAt: null,
          invalidatedAt: null,
          expiresAt: { $gt: now },
          attempts: { $lt: active.maxAttempts },
        },
        { $set: { consumedAt: now } },
        { new: true },
      )
      .exec();

    if (!consumed) {
      throw new UnauthorizedException('Invalid or expired OTP.');
    }

    return consumed;
  }
}
