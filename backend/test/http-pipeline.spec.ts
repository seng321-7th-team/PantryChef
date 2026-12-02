/**
 * Runs the real HTTP pipeline (AppModule + configureApp) in memory with a fake
 * database driver. No PostgreSQL server is needed; real database behaviour is
 * covered by the integration test job planned in sprint3-readiness §3.
 */
import { Body, Controller, Get, Module, Param, Post, Query } from '@nestjs/common';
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
import { CatalogModule } from '../src/catalog/catalog.module';
import { KYSELY } from '../src/database/database.constants';
import { DatabaseModule } from '../src/database/database.module';
import type { Database } from '../src/database/database.types';
import { HealthModule } from '../src/health/health.module';
import { InventoryModule } from '../src/inventory/inventory.module';
import { OrdersModule } from '../src/orders/orders.module';
import { UsersModule } from '../src/users/users.module';
import { reachableKysely, unreachableKysely } from './support/fake-kysely';

// DATABASE_URL for ConfigModule comes from test/setup-env.ts (Jest setupFiles).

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

/** Test-only endpoint to exercise DTO validation; not part of the API. */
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

@Module({ controllers: [TestThingsController] })
class TestThingsModule {}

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

    it('returns 404 CLIENT_ERROR for an unknown route', async () => {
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

  describe('with an unreachable database', () => {
    beforeEach(async () => {
      app = await startApp(unreachableKysely());
      server = app.getHttpServer();
    });

    it('GET /v1/health returns 503 with the Health body (not Problem Details)', async () => {
      const response = await request(server).get('/v1/health').expect(503);

      expect(response.headers['content-type']).toMatch(/^application\/json/);
      expect(response.body).toMatchObject({ status: 'DOWN', database: 'DOWN' });
    });
  });
});
