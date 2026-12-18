import { INestApplicationContext } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { IoAdapter } from '@nestjs/platform-socket.io';
import { ServerOptions } from 'socket.io';
import { parseAllowedOrigins } from '@/config/env.validation';

/**
 * Configures Socket.IO CORS using the same strict origin allowlist as REST API endpoints.
 * No wildcard origins or query-string tokens are permitted.
 */
export class AuthenticatedSocketIoAdapter extends IoAdapter {
  private readonly allowedOrigins: string[];

  constructor(app: INestApplicationContext) {
    super(app);
    const configService = app.get(ConfigService);
    const frontendUrl = configService.get<string>('app.frontendUrl', 'http://localhost:3000');
    this.allowedOrigins = parseAllowedOrigins(frontendUrl);
  }

  override createIOServer(port: number, options?: ServerOptions): unknown {
    const serverOptions: Partial<ServerOptions> = {
      ...options,
      path: '/socket.io',
      serveClient: false,
      cors: {
        origin: this.allowedOrigins,
        credentials: true,
        methods: ['GET', 'POST'],
      },
      transports: ['websocket', 'polling'],
    };
    return super.createIOServer(port, serverOptions);
  }
}
