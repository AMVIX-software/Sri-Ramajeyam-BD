import { Injectable, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Counter, CounterDocument } from '@/common/schemas/counter.schema';

const SNAPSHOT_COUNTER_ID = 'DASHBOARD_SNAPSHOT';

@Injectable()
export class DashboardSnapshotService {
  private cachedVersion = 1;

  constructor(
    @Optional()
    @InjectModel(Counter.name)
    private readonly counterModel?: Model<CounterDocument>,
  ) {}

  async getVersion(): Promise<number> {
    if (!this.counterModel) {
      return this.cachedVersion;
    }
    const doc = await this.counterModel.findById(SNAPSHOT_COUNTER_ID, { seq: 1 }).lean().exec();
    const version = Math.max(1, doc?.seq ?? 1);
    this.cachedVersion = version;
    return version;
  }

  async bumpVersion(): Promise<number> {
    if (!this.counterModel) {
      this.cachedVersion += 1;
      return this.cachedVersion;
    }
    const updated = await this.counterModel
      .findOneAndUpdate(
        { _id: SNAPSHOT_COUNTER_ID },
        { $inc: { seq: 1 } },
        { upsert: true, new: true },
      )
      .lean()
      .exec();
    const version = Math.max(1, updated?.seq ?? this.cachedVersion + 1);
    this.cachedVersion = version;
    return version;
  }
}
