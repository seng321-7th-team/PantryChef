import type { ModuleMetadata } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { Kysely } from 'kysely';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { KYSELY } from '../../src/database/database.constants';
import type { Database, Role } from '../../src/database/database.types';
import { signTestToken } from './auth-fixtures';

/**
 * The whole application (guards, validation, Problem Details) over the given database.
 * `imports` adds modules next to AppModule; AppModule imports every module of the API, so the
 * current tests pass none.
 */
export async function startApi(db: Kysely<Database>, imports: NonNullable<ModuleMetadata['imports']> = []): Promise<NestExpressApplication> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule, ...imports] })
    .overrideProvider(KYSELY)
    .useValue(db)
    .compile();
  const app = configureApp(moduleRef.createNestApplication<NestExpressApplication>({ logger: false }));
  return app.init();
}

/** Sends one request as the given user. */
export async function call(
  app: NestExpressApplication,
  user: { id: string; role: Role },
  method: 'get' | 'post' | 'put' | 'delete',
  path: string,
  body?: object,
): Promise<request.Response> {
  const token = await signTestToken({ sub: user.id, role: user.role, permissions: [] });
  const pending = request(app.getHttpServer())[method](`/v1${path}`).set('Authorization', `Bearer ${token}`);
  return body === undefined ? pending : pending.send(body);
}
