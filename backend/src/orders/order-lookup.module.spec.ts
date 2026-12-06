import { Injectable, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { MODULE_METADATA } from '@nestjs/common/constants';
import { Test } from '@nestjs/testing';
import { kyselyReturning } from '../../test/support/fake-kysely';
import { KYSELY } from '../database/database.constants';
import { OrderLookup, OrderLookupModule } from './order-lookup.module';
import { OrderQueriesService } from './order-queries.service';
import { OrdersModule } from './orders.module';

/** Stands in for menu item archiving in CatalogModule (#175), which needs only the lookup. */
@Injectable()
class ArchivingLike {
  constructor(readonly orderLookup: OrderLookup) {}
}

@Module({ imports: [OrderLookupModule], providers: [ArchivingLike] })
class CatalogLikeModule {}

/** A consumer that asks for more than the lookup. */
@Injectable()
class WantsEverything {
  constructor(readonly queries: OrderQueriesService) {}
}

@Module({ imports: [OrderLookupModule], providers: [WantsEverything] })
class GreedyModule {}

function compile(consumer: new () => unknown) {
  const db = kyselyReturning(() => [{ has_open: true }]);
  return Test.createTestingModule({
    imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }), consumer],
  })
    .overrideProvider(KYSELY)
    .useValue(db)
    .compile();
}

describe('OrderLookupModule (decision K9)', () => {
  it('exports only OrderLookup', () => {
    expect(Reflect.getMetadata(MODULE_METADATA.EXPORTS, OrderLookupModule)).toEqual([OrderLookup]);
  });

  it('imports neither OrdersModule nor CatalogModule, so CatalogModule can import it without a cycle', () => {
    const imports = Reflect.getMetadata(MODULE_METADATA.IMPORTS, OrderLookupModule) as unknown[];
    expect(imports).not.toContain(OrdersModule);
    expect(imports.map((module) => (module as { name: string }).name)).toEqual(['DatabaseModule', 'UsersModule']);
  });

  it('gives another module hasOpenOrdersForMenuItem through OrderLookup', async () => {
    const moduleRef = await compile(CatalogLikeModule);
    const { orderLookup } = moduleRef.get(ArchivingLike);

    expect(orderLookup).toBeInstanceOf(OrderQueriesService);
    await expect(
      orderLookup.hasOpenOrdersForMenuItem(kyselyReturning(() => [{ has_open: true }]), '5a6b7c8d-9e0f-4a1b-8c2d-3e4f5a6b7c01'),
    ).resolves.toBe(true);
    await moduleRef.close();
  });

  it('does not give another module OrderQueriesService itself', async () => {
    await expect(compile(GreedyModule)).rejects.toThrow(/OrderQueriesService|WantsEverything/);
  });
});
