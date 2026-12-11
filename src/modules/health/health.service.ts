import { Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectConnection } from '@nestjs/mongoose';
import { Connection } from 'mongoose';

export interface HealthStatusData {
  service: string;
  status: 'ok';
  environment: string;
  timezone: string;
  currency: string;
  uptimeSeconds: number;
  database: {
    status: 'connected' | 'connecting' | 'disconnected' | 'disconnecting';
    readyState: number;
  };
  timestamp: string;
}

const MONGOOSE_STATE_MAP: Record<
  number,
  'disconnected' | 'connected' | 'connecting' | 'disconnecting'
> = {
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
};

@Injectable()
export class HealthService {
  constructor(
    private readonly configService: ConfigService,
    @Optional() @InjectConnection() private readonly connection?: Connection,
  ) {}

  getHealthStatus(): HealthStatusData {
    const readyState = this.connection?.readyState ?? 0;
    const dbStatus = MONGOOSE_STATE_MAP[readyState] ?? 'disconnected';

    return {
      service: 'Sri Ramajeyam Chit & Savings API',
      status: 'ok',
      environment: this.configService.get<string>('app.nodeEnv', 'development'),
      timezone: this.configService.get<string>('app.timezone', 'Asia/Kolkata'),
      currency: this.configService.get<string>('app.currency', 'INR'),
      uptimeSeconds: Math.floor(process.uptime()),
      database: {
        status: dbStatus,
        readyState,
      },
      timestamp: new Date().toISOString(),
    };
  }

  /** Readiness: true only when the MongoDB connection is open and able to serve requests. */
  isDatabaseReady(): boolean {
    return MONGOOSE_STATE_MAP[this.connection?.readyState ?? 0] === 'connected';
  }
}
