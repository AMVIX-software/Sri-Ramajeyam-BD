import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import * as request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '@/app.module';
import { HttpExceptionFilter } from '@/common/filters/http-exception.filter';
import { ResponseInterceptor } from '@/common/interceptors/response.interceptor';

interface HealthBody {
  success: boolean;
  message: string;
  data: {
    status: string;
    timezone: string;
    currency: string;
  };
}

describe('Health Endpoint (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.MONGODB_URI = 'mongodb://localhost:27017/sri_ramajeyam_test';
    process.env.JWT_ACCESS_SECRET = 'test-access-secret-key-min-32-characters';
    process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-key-min-32-characters';
    process.env.OTP_PROVIDER = 'mock';

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    app.useGlobalFilters(new HttpExceptionFilter());
    app.useGlobalInterceptors(new ResponseInterceptor());
    await app.init();
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('GET /api/v1/health returns wrapped success response', async () => {
    const response = await request(app.getHttpServer()).get('/api/v1/health').expect(200);
    const body = response.body as HealthBody;
    expect(body.success).toBe(true);
    expect(body.message).toBe('Service is healthy');
    expect(body.data.status).toBe('ok');
    expect(body.data.timezone).toBe('Asia/Kolkata');
    expect(body.data.currency).toBe('INR');
  });

  it('GET /api/v1/unknown returns standardized 404 error envelope', async () => {
    const response = await request(app.getHttpServer()).get('/api/v1/unknown-route').expect(404);
    expect(response.body).toMatchObject({
      success: false,
      statusCode: 404,
      path: '/api/v1/unknown-route',
    });
  });
});
