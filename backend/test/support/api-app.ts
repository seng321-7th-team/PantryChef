import type { ModuleMetadata } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { Kysely } from 'kysely';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { AccountAccessService } from '../../src/auth/account-access.service';
import { KYSELY } from '../../src/database/database.constants';
import type { Database, Role } from '../../src/database/database.types';
import { signTestToken, TOKEN_CLAIMS_ACCOUNTS } from './auth-fixtures';

export interface StartApiOptions {
  /** Modules next to AppModule; AppModule imports every module of the API, so the current tests pass none. */
  imports?: NonNullable<ModuleMetadata['imports']>;
  /**
   * For a fake database without a `users` table: the per-request account check accepts the token's
   * role and permissions (TOKEN_CLAIMS_ACCOUNTS). Tests on PostgreSQL leave it out.
   */
  trustTokenClaims?: boolean;
}

/** The whole application (guards, validation, Problem Details) over the given database. */
export async function startApi(db: Kysely<Database>, { imports = [], trustTokenClaims = false }: StartApiOptions = {}): Promise<NestExpressApplication> {
  let builder = Test.createTestingModule({ imports: [AppModule, ...imports] })
    .overrideProvider(KYSELY)
    .useValue(db);
  if (trustTokenClaims) {
    builder = builder.overrideProvider(AccountAccessService).useValue(TOKEN_CLAIMS_ACCOUNTS);
  }
  const moduleRef = await builder.compile();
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
