import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import * as cookieParser from 'cookie-parser';
import { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { AppModule } from '@/app.module';
import { parseAllowedOrigins, validateTrustProxy } from '@/config/env.validation';
import { HttpExceptionFilter } from '@/common/filters/http-exception.filter';
import { ResponseInterceptor } from '@/common/interceptors/response.interceptor';
import { REFRESH_COOKIE_NAME } from '@/modules/auth/auth.controller';
import { AuthenticatedSocketIoAdapter } from '@/modules/realtime/socket-io.adapter';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  const configService = app.get(ConfigService);
  const isProduction = configService.get<string>('app.nodeEnv') === 'production';

  const port = configService.get<number>('app.port', 5001);
  const apiPrefix = configService.get<string>('app.apiPrefix', 'api/v1');
  const frontendUrl = configService.get<string>('app.frontendUrl', 'http://localhost:3000');
  const swaggerEnabled = configService.get<boolean>('app.swaggerEnabled', true);

  // Only trust X-Forwarded-For from an explicit number of reverse-proxy hops (see TRUST_PROXY).
  app.set('trust proxy', validateTrustProxy(configService.get<string>('app.trustProxy')));

  app.setGlobalPrefix(apiPrefix);
  app.use(
    helmet({
      // HSTS is only meaningful (and only safe to pin) once the API is served over HTTPS.
      hsts: isProduction ? { maxAge: 15552000, includeSubDomains: true } : false,
    }),
  );
  app.use(cookieParser());

  // Authenticated API responses contain private financial data: never let browsers or shared
  // proxies cache them. Individual handlers may still set their own Cache-Control header.
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Pragma', 'no-cache');
    next();
  });

  app.enableCors({
    origin: parseAllowedOrigins(frontendUrl),
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    exposedHeaders: ['Content-Disposition'],
    maxAge: 600,
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: {
        enableImplicitConversion: true,
      },
    }),
  );

  app.useGlobalFilters(new HttpExceptionFilter());
  app.useGlobalInterceptors(new ResponseInterceptor());
  app.useWebSocketAdapter(new AuthenticatedSocketIoAdapter(app));
  app.enableShutdownHooks();

  if (swaggerEnabled) {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('Sri Ramajeyam Chit & Savings API')
      .setDescription(
        'Backend REST API for Sri Ramajeyam Private Chit & Savings Group Management System. All monetary values are stored and transmitted in integer paise (100 paise = ₹1 INR).',
      )
      .setVersion('1.0.0')
      .addServer(`http://localhost:${port}`, 'Local Development Server')
      .addBearerAuth(
        {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
          description: 'Enter JWT access token',
        },
        'JWT-auth',
      )
      .addCookieAuth(REFRESH_COOKIE_NAME, {
        type: 'apiKey',
        in: 'cookie',
        name: REFRESH_COOKIE_NAME,
        description: 'HttpOnly refresh token cookie automatically managed by browser/Swagger',
      })
      .addTag('Health', 'Service and database health checks')
      .addTag(
        'Authentication',
        'Admin password login, dev Member OTP, refresh rotation, logout & profile',
      )
      .addTag('Users', 'Administrator user account provisioning and status management')
      .addTag('Members', 'Member profiles, login linking, and grouped enrollment summaries')
      .addTag('Groups', 'Chit & savings groups, fixed-chit schedule engine, and partial activation')
      .addTag('Enrollments', 'Unlimited member chit enrollments, late-joining preview, and history')
      .addTag('Obligations', 'Monthly installment obligations and idempotent catch-up generation')
      .addTag('Collections', 'Read-only collection views, filters, overdue and period summaries')
      .addTag(
        'Payments',
        'Transactional full/partial payments, explicit allocations, and reversals',
      )
      .addTag('Ledger', 'Immutable double-entry financial ledger and group fund balances')
      .addTag('Receipts', 'Immutable JSON collection and payout receipt snapshots')
      .addTag('Audit', 'Append-only financial audit log trail')
      .addTag(
        'Payout Requests',
        'Cross-month payout requests, manual priority, dues override, and fund reservations',
      )
      .addTag('Payouts', 'Completed regular and maturity full payout records')
      .addTag(
        'Maturity Settlements',
        'End-of-term maturity entitlements, dues review, and settlement disbursement',
      )
      .addTag('Funding Sources', 'External individual and organization lender profiles')
      .addTag(
        'Borrowings',
        'External and inter-group borrowing agreements, partial receipts, drawdown closure & statements',
      )
      .addTag(
        'Borrowing Interest',
        'Reducing balance interest accrual, whole-rupee ceiling rounding & manual month allocations',
      )
      .addTag(
        'Borrowing Repayments',
        'Partial/full principal repayments with next-calendar-month interest reduction',
      )
      .addTag('Inter-Group Funding', 'Shared inter-group borrowing and reciprocal transfers')
      .addTag(
        'Financial Reports',
        'Borrowing, monthly, interest, principal repayment, liabilities, consolidated & reconciliation reports',
      )
      .addTag('Fund Chit — Groups', 'Permanent Fund Chit group identities')
      .addTag(
        'Fund Chit — Terms & Renewal',
        'Consecutive Fund Chit financial terms, activation, maturity & renewal',
      )
      .addTag(
        'Fund Chit — Calendar',
        'Monthly, Amavasai & Pournami collection calendars and audited corrections',
      )
      .addTag(
        'Fund Chit — Enrollments',
        'Unlimited independent member savings enrollments and late joining',
      )
      .addTag(
        'Fund Chit — Savings Obligations',
        'Cycle-wise savings obligations and late payment review',
      )
      .addTag(
        'Fund Chit — Savings Collections',
        'Advance, partial, manual & oldest-first savings collections',
      )
      .addTag(
        'Fund Chit — Penalties',
        'Recurring per-obligation penalties, waivers, reductions & versioned configuration',
      )
      .addTag(
        'Fund Chit — Fund Requests',
        'Member fund requests, admin proposals & mandatory member acceptance',
      )
      .addTag(
        'Fund Chit — Fund Agreements',
        'Approved non-revolving member fund agreements & rate modifications',
      )
      .addTag('Fund Chit — Fund Distributions', 'Full and partial member fund disbursements')
      .addTag(
        'Fund Chit — Fund Interest',
        'Reducing balance cycle fund interest accruals and collections',
      )
      .addTag(
        'Fund Chit — Principal Repayments',
        'Partial & full principal repayments reducing next-cycle interest',
      )
      .addTag(
        'Fund Chit — Savings Interest',
        'Cycle-weighted savings interest calculation snapshots & review',
      )
      .addTag(
        'Fund Chit — Benefit Approvals',
        'Individual & group percentage member benefit approvals',
      )
      .addTag(
        'Fund Chit — Maturity & Settlements',
        'Maturity calculations, non-cash offsets, partial payouts & recovery',
      )
      .addTag(
        'Fund Chit — Early Exit',
        'Early exit requests, completed-period interest caps & refund settlements',
      )
      .addTag('Fund Chit — Expenses', 'Approved Fund Chit group operating expenses')
      .addTag(
        'Fund Chit — Reports & Member Statements',
        'Group dashboards, P&L, reconciliation & isolated member statements',
      )
      .addTag(
        'Admin Dashboard',
        'Overall operational, financial, chart & actionable admin dashboards',
      )
      .addTag(
        'Member Dashboard',
        'Authenticated member-only dashboard, enrollments & upcoming dues',
      )
      .addTag(
        'Statements',
        'Consolidated and individual member, enrollment, group & term statements',
      )
      .addTag('Exports', 'Authorized PDF, Excel (.xlsx) and UTF-8 CSV report & statement exports')
      .addTag('Reconciliation', 'Read-only cross-module financial discrepancy diagnostics')
      .build();

    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('docs', app, document, {
      swaggerOptions: {
        persistAuthorization: true,
      },
    });
  }

  await app.listen(port);
}

void bootstrap();
