import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { HealthController } from '@/modules/health/health.controller';
import { HealthService } from '@/modules/health/health.service';

describe('HealthController', () => {
  let controller: HealthController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [
        HealthService,
        {
          provide: ConfigService,
          useValue: {
            get: (key: string, defaultValue?: string) => {
              const map: Record<string, string> = {
                'app.nodeEnv': 'test',
                'app.timezone': 'Asia/Kolkata',
                'app.currency': 'INR',
              };
              return map[key] ?? defaultValue;
            },
          },
        },
      ],
    }).compile();

    controller = module.get<HealthController>(HealthController);
  });

  it('should return healthy status payload', () => {
    const result = controller.getHealth();
    expect(result.message).toBe('Service is healthy');
    expect(result.data.status).toBe('ok');
    expect(result.data.timezone).toBe('Asia/Kolkata');
    expect(result.data.currency).toBe('INR');
    expect(result.data.database.status).toBe('disconnected');
  });
});
