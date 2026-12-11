# Backend Architecture (NestJS Guide for Next.js Developers)

Welcome to NestJS! Think of NestJS as **structured Express with TypeScript decorators and built-in dependency injection**.

## 1. Request Lifecycle

```text
Frontend (Next.js)
  → CORS & Helmet Middleware
  → ThrottlerGuard (Rate Limiting)
  → Auth & Roles Guards (Phase 2)
  → ValidationPipe (DTO validation)
  → Controller (HTTP input/output only)
  → Service (Business logic + Mongoose DB queries)
  → ResponseInterceptor (Wraps JSON in { success: true, message, data })
  → HttpExceptionFilter (Formats errors as { success: false, statusCode, message, errors })
```

## 2. Core NestJS Concepts Explained with Project Examples

### A. How NestJS Modules Work (`@Module`)
A module groups related files together (just like a feature folder in Next.js). Look at `src/modules/health/health.module.ts`:
- `controllers`: HTTP route handlers (`HealthController`).
- `providers`: Services that can be injected (`HealthService`).
- `exports`: Services shared with other modules.
Every feature module is imported into `src/app.module.ts`.

### B. How Dependency Injection Works
Instead of calling `new HealthService()` manually, `HealthController` declares it in its constructor:
```ts
constructor(private readonly healthService: HealthService) {}
```
NestJS automatically creates one shared instance of `HealthService` and passes it in.

### C. How Controllers Call Services
Controllers ONLY map HTTP routes (`@Get()`, `@Post()`, `@Param()`, `@Body()`) and delegate all logic to a service:
- `HealthController.getHealth()` (`GET /api/v1/health`) simply calls `this.healthService.getHealthStatus()`.
- Never put Mongoose queries or financial math inside a controller.

### D. How DTO Validation Works (`class-validator`)
A DTO (Data Transfer Object) is a TypeScript class decorated with rules like `@IsString()`, `@IsInt()`, `@Min(1)`.
In `src/main.ts`, `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })` automatically:
1. Strips/rejects unknown fields (preventing mass-assignment attacks).
2. Converts types (`"5"` → `5`).
3. Returns a clean `400 Bad Request` via `HttpExceptionFilter` if validation fails.

### E. How Mongoose Schemas Work (Starting Phase 2)
A Mongoose schema defines what a MongoDB document looks like and adds unique/compound indexes. Services inject `@InjectModel(User.name)` directly — no extra repository wrapper layer needed.

### F. How JWT Guards Work (Starting Phase 2)
Guards run *before* the controller method.
- `JwtAuthGuard` verifies the Bearer token (unless the route has `@Public()`, like `GET /api/v1/health`).
- `RolesGuard` checks `@Roles(UserRole.ADMIN)` against `request.user.role`.

## 3. How to Create a New Module & API (Step-by-Step)
1. Create `src/modules/<feature>/` with `dto/`, `schemas/`, `enums/`, `<feature>.controller.ts`, `<feature>.service.ts`, `<feature>.module.ts`.
2. Define a Mongoose schema and register it with `MongooseModule.forFeature([...])`.
3. Create DTO classes with `class-validator` and `@ApiProperty()` decorators for Swagger.
4. Put business logic & DB queries in `<feature>.service.ts`.
5. Expose REST routes in `<feature>.controller.ts` with `@ApiTags('<Feature>')`.
6. Import `<Feature>Module` in `src/app.module.ts`.
