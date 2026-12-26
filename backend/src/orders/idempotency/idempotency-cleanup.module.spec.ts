import { ConfigModule } from '@nestjs/config';
import { MODULE_METADATA } from '@nestjs/common/constants';
import { ModulesContainer } from '@nestjs/core';
import { Test, type TestingModule } from '@nestjs/testing';
import { reachableKysely } from '../../../test/support/fake-kysely';
import { AppModule } from '../../app.module';
import { KYSELY } from '../../database/database.constants';
import { DatabaseModule } from '../../database/database.module';
import { OrderCreationModule } from '../order-creation.module';
import { OrdersModule } from '../orders.module';
import { IdempotencyCleanupModule } from './idempotency-cleanup.module';
import { IdempotencyCleanupService } from './idempotency-cleanup.service';
import { IdempotencyModule } from './idempotency.module';
import { IdempotencyService } from './idempotency.service';

/**
 * Where the cleanup of expired `Idempotency-Key` records is wired (S4-17, #286; decision record
 * docs/architecture/idempotency-cleanup-module.md): only in IdempotencyCleanupModule, which
 * AppModule imports. If that import is lost, the cleanup stops silently, so these tests fail instead.
 */

function compile(...imports: NonNullable<Parameters<typeof Test.createTestingModule>[0]['imports']>): Promise<TestingModule> {
  return Test.createTestingModule({ imports })
    .overrideProvider(KYSELY)
    .useValue(reachableKysely())
    .compile();
}

/** The names of the modules of a compiled application that provide IdempotencyCleanupService. */
function modulesProvidingCleanup(moduleRef: TestingModule): string[] {
  const modules = [...moduleRef.get(ModulesContainer).values()];
  return modules.filter((module) => module.providers.has(IdempotencyCleanupService)).map((module) => module.metatype.name);
}

describe('IdempotencyCleanupModule', () => {
  it('imports DatabaseModule, provides IdempotencyCleanupService and exports nothing', () => {
    expect(Reflect.getMetadata(MODULE_METADATA.IMPORTS, IdempotencyCleanupModule)).toEqual([DatabaseModule]);
    expect(Reflect.getMetadata(MODULE_METADATA.PROVIDERS, IdempotencyCleanupModule)).toEqual([IdempotencyCleanupService]);
    expect(Reflect.getMetadata(MODULE_METADATA.EXPORTS, IdempotencyCleanupModule)).toBeUndefined();
  });

  it('compiles on its own and resolves the service', async () => {
    const moduleRef = await compile(ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }), IdempotencyCleanupModule);

    expect(moduleRef.get(IdempotencyCleanupService)).toBeInstanceOf(IdempotencyCleanupService);
    await moduleRef.close();
  });

  it('is imported by AppModule, which resolves exactly one IdempotencyCleanupService, in this module', async () => {
    expect(Reflect.getMetadata(MODULE_METADATA.IMPORTS, AppModule)).toContain(IdempotencyCleanupModule);

    const moduleRef = await compile(AppModule);

    expect(modulesProvidingCleanup(moduleRef)).toEqual(['IdempotencyCleanupModule']);
    expect(moduleRef.get(IdempotencyCleanupService, { strict: false })).toBeInstanceOf(IdempotencyCleanupService);
    await moduleRef.close();
  });

  it.each([
    ['OrdersModule', OrdersModule],
    ['OrderCreationModule', OrderCreationModule],
  ])('is not part of %s, so a test module built from it runs no cleanup scheduler', async (_name, module) => {
    expect(Reflect.getMetadata(MODULE_METADATA.PROVIDERS, module)).not.toContain(IdempotencyCleanupService);
    expect(Reflect.getMetadata(MODULE_METADATA.IMPORTS, module)).not.toContain(IdempotencyCleanupModule);

    const moduleRef = await compile(ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }), module);

    expect(modulesProvidingCleanup(moduleRef)).toEqual([]);
    expect(() => moduleRef.get(IdempotencyCleanupService, { strict: false })).toThrow();
    await moduleRef.close();
  });

  it("leaves IdempotencyModule a provider-free service of the caller's transaction", () => {
    expect(Reflect.getMetadata(MODULE_METADATA.IMPORTS, IdempotencyModule)).toBeUndefined();
    expect(Reflect.getMetadata(MODULE_METADATA.PROVIDERS, IdempotencyModule)).toEqual([IdempotencyService]);
    expect(Reflect.getMetadata(MODULE_METADATA.EXPORTS, IdempotencyModule)).toEqual([IdempotencyService]);
  });
});
