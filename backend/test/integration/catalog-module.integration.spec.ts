import { Inject, Injectable, Module } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { AppModule } from '../../src/app.module';
import { AuditService } from '../../src/audit/audit.service';
import { CatalogModule } from '../../src/catalog/catalog.module';
import { CatalogService } from '../../src/catalog/catalog.service';
import { INGREDIENT_AUDIT } from '../../src/catalog/ingredients/ingredient-audit';
import { IngredientsService } from '../../src/catalog/ingredients/ingredients.service';
import { STOCK_RECORDS } from '../../src/catalog/ingredients/stock-records';
import { KYSELY } from '../../src/database/database.constants';
import { InventoryService } from '../../src/inventory/inventory.service';
import { insertUser } from '../support/fixtures';
import { createTestDatabase, describeWithDatabase, type TestDatabase } from '../support/test-database';

/** Stands for the orders module: it only imports CatalogModule and injects what order creation needs. */
@Injectable()
class OrderDependencies {
  constructor(
    @Inject(IngredientsService) readonly ingredients: IngredientsService,
    @Inject(CatalogService) readonly catalog: CatalogService,
  ) {}
}

@Module({ imports: [CatalogModule], providers: [OrderDependencies] })
class OrderDependenciesModule {}

// The real application module with its real InventoryService and AuditService on PostgreSQL; no stand-ins.
describeWithDatabase('CatalogModule in the application on PostgreSQL', () => {
  jest.setTimeout(60_000);

  let database: TestDatabase;
  let moduleRef: TestingModule;

  beforeAll(async () => {
    database = await createTestDatabase('catalog_module');
    moduleRef = await Test.createTestingModule({ imports: [AppModule, OrderDependenciesModule] })
      .overrideProvider(KYSELY)
      .useValue(database.db)
      .compile();
    await moduleRef.init();
  });

  // Closing the module also closes the pool (DatabaseModule).
  afterAll(() => moduleRef?.close());

  it('binds STOCK_RECORDS to the InventoryService of the inventory module', () => {
    const inventory = moduleRef.get(InventoryService, { strict: false });
    expect(inventory).toBeInstanceOf(InventoryService);
    expect(moduleRef.select(CatalogModule).get(STOCK_RECORDS)).toBe(inventory);
  });

  it('binds INGREDIENT_AUDIT to the AuditService of the audit module', () => {
    const audit = moduleRef.get(AuditService, { strict: false });
    expect(audit).toBeInstanceOf(AuditService);
    expect(moduleRef.select(CatalogModule).get(INGREDIENT_AUDIT)).toBe(audit);
  });

  it('exports IngredientsService and CatalogService to a module that imports CatalogModule', () => {
    const dependencies = moduleRef.get(OrderDependencies, { strict: false });
    expect(dependencies.ingredients).toBe(moduleRef.select(CatalogModule).get(IngredientsService));
    expect(dependencies.catalog).toBeInstanceOf(CatalogService);
  });

  it('creates an ingredient with its zero stock row through the real InventoryService', async () => {
    const { ingredients } = moduleRef.get(OrderDependencies, { strict: false });
    const created = await ingredients.createIngredient({ name: ' Wiring flour ', unit: 'g', lowStockThreshold: 100 });

    expect(created).toMatchObject({ name: 'Wiring flour', unit: 'g', lowStockThreshold: 100, active: true });
    const stock = await database.db
      .selectFrom('inventory')
      .select(['on_hand', 'reserved'])
      .where('ingredient_id', '=', created.id)
      .executeTakeFirstOrThrow();
    expect([Number(stock.on_hand), Number(stock.reserved)]).toEqual([0, 0]);

    await database.db.transaction().execute(async (tx) => {
      const forOrder = await ingredients.getIngredientsForOrder(tx, [created.id]);
      expect(forOrder.get(created.id)).toEqual({ name: 'Wiring flour', unit: 'g', active: true });
    });
  });

  it('writes INGREDIENT_DEACTIVATED through the real AuditService', async () => {
    const { ingredients } = moduleRef.get(OrderDependencies, { strict: false });
    const manager = await insertUser(database.db, 'MANAGER');
    const created = await ingredients.createIngredient({ name: 'Wiring salt', unit: 'g', lowStockThreshold: 10 });

    const deactivated = await ingredients.deactivateIngredient(created.id, manager);

    expect(deactivated.active).toBe(false);
    const entries = await database.db
      .selectFrom('audit_logs')
      .select(['action', 'entity_type', 'entity_id', 'actor_id'])
      .where('entity_id', '=', created.id)
      .execute();
    expect(entries).toEqual([
      { action: 'INGREDIENT_DEACTIVATED', entity_type: 'INGREDIENT', entity_id: created.id, actor_id: manager },
    ]);
  });
});
