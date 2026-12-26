import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { configureApp } from './app.setup';
import type { EnvironmentVariables } from './config/environment';
import { MigrationRunner } from './database/migrator';
import { seedOnFirstStart } from './seed/seed';

async function bootstrap(): Promise<void> {
  // An invalid environment (see config/environment.ts) stops the process here.
  const app = configureApp(await NestFactory.create<NestExpressApplication>(AppModule));
  app.enableShutdownHooks();

  try {
    // Migrations run before the port opens, so the container health check
    // only reports ready on an up-to-date schema (sprint3-readiness §4).
    await app.get(MigrationRunner).migrateToLatest();
    // docker compose turns this on, so one command gives a system with demo accounts (IR-01, IR-02).
    if (process.env.SEED_DEMO_DATA === 'true') {
      await seedOnFirstStart(app);
    }
  } catch (error) {
    await app.close();
    throw error;
  }

  const config = app.get<ConfigService<EnvironmentVariables, true>>(ConfigService);
  const port = config.get('PORT', { infer: true });
  await app.listen(port);
  Logger.log(`PantryChef API listening on port ${port} (prefix /v1)`, 'Bootstrap');
}

bootstrap().catch((error: unknown) => {
  Logger.error(
    'API failed to start',
    error instanceof Error ? error.stack : String(error),
    'Bootstrap',
  );
  process.exitCode = 1;
});
