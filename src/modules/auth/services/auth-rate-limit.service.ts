import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { RateLimit, RateLimitDocument } from '@/modules/auth/schemas/rate-limit.schema';

@Injectable()
export class AuthRateLimitService {
  constructor(
    @InjectModel(RateLimit.name) private readonly rateLimitModel: Model<RateLimitDocument>,
  ) {}

  /**
   * Checks whether a key has already reached its limit without incrementing.
   * Always validates expiresAt explicitly because MongoDB TTL cleanup runs asynchronously.
   */
  async assertNotExceeded(key: string, maxAttempts: number): Promise<void> {
    const now = new Date();
    const record = await this.rateLimitModel.findOne({ key, expiresAt: { $gt: now } }).exec();

    if (record && record.count >= maxAttempts) {
      throw new HttpException(
        'Too many authentication attempts. Please try again later.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  /**
   * Atomically increments the counter for a window and throws HTTP 429 if limit is exceeded.
   */
  async consumeAttempt(key: string, maxAttempts: number, windowSeconds: number): Promise<void> {
    const now = new Date();
    const newExpiresAt = new Date(now.getTime() + windowSeconds * 1000);

    // Clear expired window explicitly before atomic upsert
    await this.rateLimitModel.deleteMany({ key, expiresAt: { $lte: now } }).exec();

    const updated = await this.incrementOrCreate(key, newExpiresAt);
    if (updated.count > maxAttempts) {
      throw new HttpException(
        'Too many authentication attempts. Please try again later.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  async resetLimit(key: string): Promise<void> {
    await this.rateLimitModel.deleteOne({ key }).exec();
  }

  private async incrementOrCreate(key: string, expiresAt: Date): Promise<RateLimitDocument> {
    try {
      const doc = await this.rateLimitModel
        .findOneAndUpdate(
          { key },
          {
            $inc: { count: 1 },
            $setOnInsert: { expiresAt },
          },
          { upsert: true, new: true },
        )
        .exec();
      if (!doc) {
        throw new Error('Failed to update rate limit record');
      }
      return doc;
    } catch (error: unknown) {
      // Handle rare concurrent upsert race (duplicate key) by retrying atomic increment
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        (error as { code?: number }).code === 11000
      ) {
        const doc = await this.rateLimitModel
          .findOneAndUpdate({ key }, { $inc: { count: 1 } }, { new: true })
          .exec();
        if (doc) return doc;
      }
      throw error;
    }
  }
}
