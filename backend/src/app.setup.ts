import type { NestExpressApplication } from '@nestjs/platform-express';
import { JsonContentTypeInterceptor } from './common/http/json-content-type.interceptor';
import { ProblemDetailsFilter } from './common/problem/problem-details.filter';
import { createValidationPipe } from './common/validation/validation';

export const API_PREFIX = 'v1';

/** HTTP setup shared by main.ts and the tests, so both run the same pipeline. */
export function configureApp(app: NestExpressApplication): NestExpressApplication {
  app.setGlobalPrefix(API_PREFIX);
  app.useGlobalInterceptors(new JsonContentTypeInterceptor());
  app.useGlobalPipes(createValidationPipe());
  app.useGlobalFilters(new ProblemDetailsFilter());
  app.disable('x-powered-by');
  return app;
}
