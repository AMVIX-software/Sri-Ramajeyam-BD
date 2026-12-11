import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Public } from '@/common/decorators/public.decorator';
import { HealthService, HealthStatusData } from '@/modules/health/health.service';

@ApiTags('Health')
@Controller('health')
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Public()
  @Get()
  @ApiOperation({
    summary: 'Health check',
    description:
      'Returns backend service status, uptime, timezone/currency defaults, and MongoDB connection state.',
  })
  @ApiResponse({
    status: 200,
    description: 'Service is healthy',
    schema: {
      example: {
        success: true,
        message: 'Service is healthy',
        data: {
          service: 'Sri Ramajeyam Chit & Savings API',
          status: 'ok',
          environment: 'development',
          timezone: 'Asia/Kolkata',
          currency: 'INR',
          uptimeSeconds: 12,
          database: { status: 'connected', readyState: 1 },
          timestamp: '2026-12-09T05:25:00.000Z',
        },
      },
    },
  })
  getHealth(): { message: string; data: HealthStatusData } {
    return {
      message: 'Service is healthy',
      data: this.healthService.getHealthStatus(),
    };
  }

  @Public()
  @Get('ready')
  @ApiOperation({
    summary: 'Readiness check',
    description:
      'Returns 200 only when MongoDB is connected; 503 otherwise. Intended for load balancer / platform readiness probes. Exposes no configuration details.',
  })
  @ApiResponse({ status: 200, description: 'Service is ready' })
  @ApiResponse({ status: 503, description: 'Database not ready' })
  getReadiness(): { message: string; data: { status: 'ready' } } {
    if (!this.healthService.isDatabaseReady()) {
      throw new ServiceUnavailableException('Service is not ready.');
    }
    return { message: 'Service is ready', data: { status: 'ready' } };
  }
}
