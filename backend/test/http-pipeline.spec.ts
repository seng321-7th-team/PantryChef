/**
 * Runs the real HTTP pipeline (AppModule + configureApp) in memory with a fake
 * database driver. No PostgreSQL server is needed; real database behaviour is
 * covered by the integration test job planned in sprint3-readiness §3.
 */
import { Body, Controller, Get, Module, Param, Post, Query } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { Transform } from 'class-transformer';
import { IsBoolean, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';
import type { Kysely } from 'kysely';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { AuditModule } from '../src/audit/audit.module';
import { AuthModule } from '../src/auth/auth.module';
import type { AuthenticatedUser } from '../src/auth/authenticated-user';
import { CurrentUser, Public, Roles } from '../src/auth/decorators';
import { CatalogModule } from '../src/catalog/catalog.module';
import { KYSELY } from '../src/database/database.constants';
import { DatabaseModule } from '../src/database/database.module';
import type { Database } from '../src/database/database.types';
import { HealthModule } from '../src/health/health.module';
import { InventoryModule } from '../src/inventory/inventory.module';
import { OrdersModule } from '../src/orders/orders.module';
import { UsersModule } from '../src/users/users.module';
import { accountRows, signTestToken, testJwtSecret, tokenHeader, usersTable, WAITER } from './support/auth-fixtures';
import { kyselyReturning, reachableKysely, unreachableKysely } from './support/fake-kysely';

// DATABASE_URL and JWT_SECRET for ConfigModule come from test/setup-env.ts (Jest setupFiles).

class CreateThingDto {
  @IsString()
  @MaxLength(5)
  name!: string;

  @IsInt()
  @Min(1)
  @Max(50)
  quantity!: number;
}

/** Query DTO in the style of `GET /ingredients?active=true`. */
class ListThingsQueryDto {
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (value === 'true' ? true : value === 'false' ? false : value))
  @IsBoolean()
  active?: boolean;
}

class ThingParamsDto {
  @IsUUID('4')
  id!: string;
}

let lastBody: unknown;
let lastQuery: unknown;

/**
 * Test-only endpoint to exercise DTO validation; not part of the API. Public, so
 * the validation tests do not depend on the global JWT guard.
 */
@Public()
@Controller('test-things')
class TestThingsController {
  @Post()
  create(@Body() body: CreateThingDto): CreateThingDto {
    lastBody = body;
    return body;
  }

  @Get()
  list(@Query() query: ListThingsQueryDto): ListThingsQueryDto {
    lastQuery = query;
    return query;
  }

  @Get(':id')
  get(@Param() params: ThingParamsDto): ThingParamsDto {
    return params;
  }
}

/** Test-only protected endpoints for the global guards; not part of the API. */
@Controller('test-protected')
class TestProtectedController {
  @Get('any-role')
  anyRole(@CurrentUser() user: AuthenticatedUser): AuthenticatedUser {
    return user;
  }

  @Roles('MANAGER')
  @Get('managers')
  managers(): { ok: true } {
    return { ok: true };
  }

  @Roles('MANAGER')
  @Post('managers')
  createAsManager(@Body() body: CreateThingDto): CreateThingDto {
    return body;
  }
}

@Module({ controllers: [TestThingsController, TestProtectedController] })
class TestThingsModule {}

const MANAGER_ID = '9b2d7c10-4e5f-4a6b-8c7d-0e1f2a3b4c5d';

async function startApp(db: Kysely<Database>): Promise<NestExpressApplication> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule, TestThingsModule] })
    .overrideProvider(KYSELY)
    .useValue(db)
    .compile();
  const app = configureApp(moduleRef.createNestApplication<NestExpressApplication>({ logger: false }));
  await app.init();
  return app;
}

describe('HTTP pipeline', () => {
  let app: NestExpressApplication;
  let server: App;

  afterEach(async () => {
    await app.close();
  });

  describe('with a reachable database', () => {
    beforeEach(async () => {
      app = await startApp(reachableKysely());
      server = app.getHttpServer();
    });

    it('GET /v1/health returns 200 and the Health schema without authentication', async () => {
      const response = await request(server).get('/v1/health').expect(200);

      expect(response.headers['content-type']).toMatch(/^application\/json/);
      expect(response.headers['cache-control']).toBe('no-store');
      expect(response.body).toEqual({
        status: 'UP',
        database: 'UP',
        version: expect.any(String),
        checkedAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/),
      });
    });

    it('serves the API only under /v1', async () => {
      // NestJS 12 registers its Problem-producing 404 handler under the global prefix only;
      // paths outside /v1 get Express' plain 404 and are not part of the API.
      await request(server).get('/health').expect(404);
      await request(server).get('/v1/health').expect(200);
    });

    it('returns 404 CLIENT_ERROR for an unknown route, without asking for a token', async () => {
      const response = await request(server).get('/v1/no-such-route').expect(404);

      expect(response.headers['content-type']).toMatch(/^application\/problem\+json/);
      expect(response.body).toMatchObject({
        type: '/problems/client-error',
        title: 'Not found',
        status: 404,
        code: 'CLIENT_ERROR',
        instance: '/v1/no-such-route',
        traceId: expect.any(String),
      });
    });

    it('returns 400 BAD_REQUEST for malformed JSON', async () => {
      const response = await request(server)
        .post('/v1/test-things')
        .set('Content-Type', 'application/json')
        .send('{"name": ')
        .expect(400);

      expect(response.headers['content-type']).toMatch(/^application\/problem\+json/);
      expect(response.body).toMatchObject({
        type: '/problems/bad-request',
        title: 'Bad request',
        status: 400,
        code: 'BAD_REQUEST',
      });
    });

    it('returns 413 PAYLOAD_TOO_LARGE for a body over the parser limit', async () => {
      const response = await request(server)
        .post('/v1/test-things')
        .set('Content-Type', 'application/json')
        .send(JSON.stringify({ name: 'x'.repeat(200 * 1024), quantity: 1 }))
        .expect(413);

      expect(response.headers['content-type']).toMatch(/^application\/problem\+json/);
      expect(response.body).toMatchObject({ status: 413, code: 'PAYLOAD_TOO_LARGE' });
    });

    it('returns 422 VALIDATION_FAILED with field errors for an invalid DTO', async () => {
      const response = await request(server)
        .post('/v1/test-things')
        .send({ name: 'too long name', quantity: 51 })
        .expect(422);

      expect(response.headers['content-type']).toMatch(/^application\/problem\+json/);
      expect(response.body).toMatchObject({
        type: '/problems/validation-failed',
        status: 422,
        code: 'VALIDATION_FAILED',
        instance: '/v1/test-things',
      });
      expect((response.body as { errors: unknown }).errors).toEqual(
        expect.arrayContaining([
          { field: 'name', message: expect.any(String) },
          { field: 'quantity', message: expect.any(String) },
        ]),
      );
    });

    it('returns 400 VALIDATION_FAILED with field errors for an invalid query parameter', async () => {
      const response = await request(server).get('/v1/test-things?active=maybe').expect(400);

      expect(response.headers['content-type']).toMatch(/^application\/problem\+json/);
      expect(response.body).toMatchObject({
        type: '/problems/validation-failed',
        title: 'Bad request',
        status: 400,
        code: 'VALIDATION_FAILED',
        instance: '/v1/test-things',
      });
      expect((response.body as { errors: unknown }).errors).toEqual([
        { field: 'active', message: expect.any(String) },
      ]);
    });

    it('converts a valid query parameter', async () => {
      await request(server).get('/v1/test-things?active=false').expect(200);
      expect(lastQuery).toEqual({ active: false });
    });

    it('returns 400 VALIDATION_FAILED with field errors for an invalid path parameter', async () => {
      const response = await request(server).get('/v1/test-things/not-a-uuid').expect(400);

      expect(response.headers['content-type']).toMatch(/^application\/problem\+json/);
      expect(response.body).toMatchObject({ status: 400, code: 'VALIDATION_FAILED' });
      expect((response.body as { errors: unknown }).errors).toEqual([
        { field: 'id', message: expect.any(String) },
      ]);
    });

    it('accepts a valid path parameter', async () => {
      const id = '3f0b7f8e-2c1a-4d5e-9b6a-0c1d2e3f4a5b';
      const response = await request(server).get(`/v1/test-things/${id}`).expect(200);
      expect(response.body).toEqual({ id });
    });

    it('rejects a body property that the DTO does not declare with 422 VALIDATION_FAILED', async () => {
      lastBody = undefined;
      const response = await request(server)
        .post('/v1/test-things')
        .send({ name: 'soup', quantity: 2, role: 'MANAGER' })
        .expect(422);

      expect(response.body).toMatchObject({ status: 422, code: 'VALIDATION_FAILED' });
      expect((response.body as { errors: unknown }).errors).toEqual([
        { field: 'role', message: expect.any(String) },
      ]);
      expect(lastBody).toBeUndefined();
    });

    it('accepts a body with only declared properties', async () => {
      await request(server).post('/v1/test-things').send({ name: 'soup', quantity: 2 }).expect(201);

      expect(lastBody).toBeInstanceOf(CreateThingDto);
      expect(lastBody).toEqual({ name: 'soup', quantity: 2 });
    });

    it('ignores a query parameter that the DTO does not declare', async () => {
      await request(server).get('/v1/test-things?active=true&sort=name').expect(200);

      expect(lastQuery).toEqual({ active: true });
    });

    it('does not advertise the framework', async () => {
      const response = await request(server).get('/v1/health');
      expect(response.headers['x-powered-by']).toBeUndefined();
    });

    it.each([
      AuthModule,
      UsersModule,
      CatalogModule,
      OrdersModule,
      InventoryModule,
      AuditModule,
      HealthModule,
      DatabaseModule,
    ])('contains the ADR-002 module %p', (moduleClass) => {
      expect(() => app.select(moduleClass)).not.toThrow();
    });
  });

  describe('authentication', () => {
    const inactive = { ...WAITER, id: '5c6d7e8f-9a0b-4c1d-8e2f-3a4b5c6d7e8f', username: 'former01', active: false };
    const manager = { ...WAITER, id: MANAGER_ID, username: 'manager01', fullName: 'Demo Manager', role: 'MANAGER' as const };

    beforeEach(async () => {
      const accounts = [await accountRows(WAITER), await accountRows(inactive), await accountRows(manager)];
      app = await startApp(kyselyReturning(usersTable(accounts)));
      server = app.getHttpServer();
    });

    function login(username: string, password: string) {
      return request(server).post('/v1/auth/login').send({ username, password });
    }

    it('POST /v1/auth/login returns 200 and a TokenResponse without a token', async () => {
      const response = await login(WAITER.username, WAITER.password);

      expect(response.status).toBe(200);
      expect(response.headers['content-type']).toMatch(/^application\/json/);
      expect(response.headers['cache-control']).toBe('no-store');
      expect(response.body).toEqual({
        accessToken: expect.any(String),
        tokenType: 'Bearer',
        expiresIn: 3600,
        user: {
          id: WAITER.id,
          username: 'waiter01',
          fullName: 'Demo Waiter',
          role: 'WAITER',
          permissions: [],
          active: true,
          createdAt: '2026-11-01T09:00:00.000Z',
        },
      });
      expect(response.text).not.toMatch(/scrypt|password/i);
      expect(tokenHeader((response.body as { accessToken: string }).accessToken).alg).toBe('HS256');
    });

    it.each([
      ['a wrong password', WAITER.username, 'Wrong-Passw0rd'],
      ['an unknown username', 'nobody01', WAITER.password],
      ['an inactive account', inactive.username, inactive.password],
    ])('POST /v1/auth/login returns the same 401 INVALID_CREDENTIALS for %s', async (_name, username, password) => {
      const response = await login(username, password);

      expect(response.status).toBe(401);
      expect(response.headers['content-type']).toMatch(/^application\/problem\+json/);
      expect(response.body).toMatchObject({
        type: '/problems/invalid-credentials',
        status: 401,
        code: 'INVALID_CREDENTIALS',
        detail: 'Invalid username or password, or the account is inactive.',
      });
    });

    it('POST /v1/auth/login rejects an undeclared field with 422 VALIDATION_FAILED', async () => {
      const response = await request(server)
        .post('/v1/auth/login')
        .send({ username: WAITER.username, password: WAITER.password, role: 'MANAGER' })
        .expect(422);

      expect(response.body).toMatchObject({ code: 'VALIDATION_FAILED' });
      expect((response.body as { errors: unknown }).errors).toEqual([{ field: 'role', message: expect.any(String) }]);
    });

    it('POST /v1/auth/login validates the LoginRequest lengths', async () => {
      const response = await login('ab', 'short').expect(422);

      expect((response.body as { errors: { field: string }[] }).errors.map((e) => e.field).sort()).toEqual([
        'password',
        'username',
      ]);
    });

    it('GET /v1/auth/me returns 401 UNAUTHENTICATED without a token', async () => {
      const response = await request(server).get('/v1/auth/me').expect(401);

      expect(response.headers['content-type']).toMatch(/^application\/problem\+json/);
      expect(response.body).toMatchObject({
        type: '/problems/unauthenticated',
        status: 401,
        code: 'UNAUTHENTICATED',
        detail: 'The access token is missing, invalid or expired.',
        instance: '/v1/auth/me',
      });
    });

    it('GET /v1/auth/me returns the User profile for the token from POST /auth/login', async () => {
      const { accessToken } = (await login(WAITER.username, WAITER.password)).body as { accessToken: string };

      const response = await request(server).get('/v1/auth/me').set('Authorization', `Bearer ${accessToken}`).expect(200);

      expect(response.headers['cache-control']).toBe('no-store');
      expect(response.body).toEqual({
        id: WAITER.id,
        username: 'waiter01',
        fullName: 'Demo Waiter',
        role: 'WAITER',
        permissions: [],
        active: true,
        createdAt: '2026-11-01T09:00:00.000Z',
      });
    });

    it('GET /v1/auth/me returns 401 for a valid token of an account that is now inactive', async () => {
      const token = await signTestToken({ sub: inactive.id, role: 'WAITER', permissions: [] });

      await request(server).get('/v1/auth/me').set('Authorization', `Bearer ${token}`).expect(401);
    });

    it('GET /v1/health stays public', async () => {
      await request(server).get('/v1/health').expect(200);
    });

    it('a route without @Roles accepts any authenticated user and exposes @CurrentUser() with the database role and permissions', async () => {
      // The token claims CHEF and ORDER_LATE_CANCEL; the account is a WAITER without permissions (ADR-013, S4-16).
      const token = await signTestToken({ sub: WAITER.id, role: 'CHEF', permissions: ['ORDER_LATE_CANCEL'] });

      const response = await request(server)
        .get('/v1/test-protected/any-role')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(response.body).toEqual({ id: WAITER.id, role: 'WAITER', permissions: [] });
    });

    it('a token that claims MANAGER for a WAITER account gets 403 on a @Roles(MANAGER) route', async () => {
      const token = await signTestToken({ sub: WAITER.id, role: 'MANAGER', permissions: [] });

      const response = await request(server).get('/v1/test-protected/managers').set('Authorization', `Bearer ${token}`).expect(403);

      expect(response.body).toMatchObject({ code: 'FORBIDDEN' });
    });

    it('a valid token of an inactive or unknown account is 401 on every protected route, not only /auth/me', async () => {
      for (const sub of [inactive.id, '0e1f2a3b-4c5d-4e6f-8a7b-9c0d1e2f3a4b']) {
        const token = await signTestToken({ sub, role: 'MANAGER', permissions: [] });

        const response = await request(server).get('/v1/test-protected/managers').set('Authorization', `Bearer ${token}`).expect(401);

        expect(response.body).toMatchObject({ code: 'UNAUTHENTICATED', detail: 'The access token is missing, invalid or expired.' });
        expect(response.headers['www-authenticate']).toBe('Bearer error="invalid_token"');
      }
    });

    it('a @Roles(MANAGER) route returns 403 FORBIDDEN to a WAITER and 200 to a MANAGER', async () => {
      const waiter = await signTestToken({ sub: WAITER.id, role: 'WAITER', permissions: ['ORDER_LATE_CANCEL'] });
      const manager = await signTestToken({ sub: MANAGER_ID, role: 'MANAGER', permissions: [] });

      const forbidden = await request(server)
        .get('/v1/test-protected/managers')
        .set('Authorization', `Bearer ${waiter}`)
        .expect(403);
      expect(forbidden.body).toMatchObject({ type: '/problems/forbidden', status: 403, code: 'FORBIDDEN' });

      await request(server).get('/v1/test-protected/managers').set('Authorization', `Bearer ${manager}`).expect(200);
    });

    it('checks the token before the body: an invalid body without a token is 401', async () => {
      const response = await request(server).post('/v1/test-protected/managers').send({ unknown: 1 }).expect(401);
      expect(response.body).toMatchObject({ code: 'UNAUTHENTICATED' });
    });

    describe('WWW-Authenticate (RFC 9110 §15.5.2, RFC 6750 §3)', () => {
      const CHALLENGE = 'Bearer';
      const INVALID_TOKEN = 'Bearer error="invalid_token"';
      const UNKNOWN_ID = '0e1f2a3b-4c5d-4e6f-8a7b-9c0d1e2f3a4b';

      function me(authorization?: string) {
        const pending = request(server).get('/v1/auth/me');
        return authorization === undefined ? pending : pending.set('Authorization', authorization);
      }

      async function expiredToken(): Promise<string> {
        const now = Math.floor(Date.now() / 1000);
        return new JwtService({ secret: testJwtSecret() }).signAsync(
          { sub: WAITER.id, role: 'WAITER', permissions: [], iat: now - 7200, exp: now - 60 },
          { algorithm: 'HS256' },
        );
      }

      it.each([
        ['without an Authorization header', undefined],
        ['for another scheme', 'Basic d2FpdGVyMDE6UzNjdXJlLVBhc3N3MHJk'],
        ['for the Bearer scheme without a token', 'Bearer'],
      ])('GET /v1/auth/me 401 carries the bare Bearer challenge %s', async (_name, authorization) => {
        const response = await me(authorization).expect(401);

        expect(response.headers['www-authenticate']).toBe(CHALLENGE);
      });

      it.each([
        ['a malformed token', () => Promise.resolve('not-a-jwt')],
        ['an expired token', expiredToken],
        ['a token of an inactive account', () => signTestToken({ sub: inactive.id, role: 'WAITER', permissions: [] })],
        ['a token of an unknown account', () => signTestToken({ sub: UNKNOWN_ID, role: 'WAITER', permissions: [] })],
      ])('GET /v1/auth/me 401 carries error="invalid_token" for %s', async (_name, token) => {
        const response = await me(`Bearer ${await token()}`).expect(401);

        expect(response.body).toMatchObject({ code: 'UNAUTHENTICATED' });
        expect(response.headers['www-authenticate']).toBe(INVALID_TOKEN);
      });

      it('applies to every protected route, not only /auth/me', async () => {
        const missing = await request(server).post('/v1/test-protected/managers').send({}).expect(401);
        const rejected = await request(server)
          .get('/v1/test-protected/any-role')
          .set('Authorization', 'Bearer not-a-jwt')
          .expect(401);

        expect(missing.headers['www-authenticate']).toBe(CHALLENGE);
        expect(rejected.headers['www-authenticate']).toBe(INVALID_TOKEN);
      });

      it('POST /v1/auth/login 401 INVALID_CREDENTIALS carries the bare challenge, even with a Bearer token', async () => {
        const stale = await signTestToken({ sub: WAITER.id, role: 'WAITER', permissions: [] });

        const plain = await login(WAITER.username, 'Wrong-Passw0rd').expect(401);
        const withToken = await request(server)
          .post('/v1/auth/login')
          .set('Authorization', `Bearer ${stale}`)
          .send({ username: WAITER.username, password: 'Wrong-Passw0rd' })
          .expect(401);

        expect(plain.headers['www-authenticate']).toBe(CHALLENGE);
        expect(withToken.body).toMatchObject({ code: 'INVALID_CREDENTIALS' });
        expect(withToken.headers['www-authenticate']).toBe(CHALLENGE);
      });

      it('is not sent with 403 or 200 responses', async () => {
        const waiter = await signTestToken({ sub: WAITER.id, role: 'WAITER', permissions: [] });

        const forbidden = await request(server)
          .get('/v1/test-protected/managers')
          .set('Authorization', `Bearer ${waiter}`)
          .expect(403);
        const signedIn = await login(WAITER.username, WAITER.password).expect(200);
        const { accessToken } = signedIn.body as { accessToken: string };
        const profile = await me(`Bearer ${accessToken}`).expect(200);

        expect(forbidden.headers['www-authenticate']).toBeUndefined();
        expect(signedIn.headers['www-authenticate']).toBeUndefined();
        expect(profile.headers['www-authenticate']).toBeUndefined();
      });
    });
  });

  describe('with an unreachable database', () => {
    beforeEach(async () => {
      app = await startApp(unreachableKysely());
      server = app.getHttpServer();
    });

    it('GET /v1/health returns 503 with the Health body (not Problem Details)', async () => {
      const response = await request(server).get('/v1/health').expect(503);

      expect(response.headers['content-type']).toMatch(/^application\/json/);
      expect(response.body).toMatchObject({ status: 'DOWN', database: 'DOWN' });
      expect(response.headers['retry-after']).toBeUndefined();
    });

    it('POST /v1/auth/login returns 503 SERVICE_UNAVAILABLE with Retry-After: 5', async () => {
      const response = await request(server)
        .post('/v1/auth/login')
        .send({ username: WAITER.username, password: WAITER.password })
        .expect(503);

      expect(response.headers['content-type']).toMatch(/^application\/problem\+json/);
      expect(response.headers['retry-after']).toBe('5');
      expect(response.body).toMatchObject({
        type: '/problems/service-unavailable',
        status: 503,
        code: 'SERVICE_UNAVAILABLE',
        instance: '/v1/auth/login',
        traceId: expect.any(String),
      });
      expect(response.text).not.toContain('127.0.0.1');
    });
  });
});
