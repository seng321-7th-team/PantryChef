import type { OrdersMode } from './createOrdersService';
import type { HttpClientOptions } from './httpClient';
import { createHttpIngredientsService } from './httpIngredientsService';
import type { IngredientsService } from './ingredientsService';
import { createMockIngredientsService } from './mock/mockIngredientsService';
import { sampleIngredients } from './mock/sampleScreens';

/**
 * Mock mode: an in-memory service that starts with the Figma sample ingredients. http mode: the HTTP
 * adapter on the session's client options (`POST /ingredients`); without them there is no service
 * (`null`) and New ingredient is not offered. There is no fallback from http mode to the mock.
 */
export function createIngredientsService(mode: OrdersMode, httpOptions?: HttpClientOptions): IngredientsService | null {
  if (mode === 'http') return httpOptions ? createHttpIngredientsService(httpOptions) : null;
  return createMockIngredientsService({ ingredients: sampleIngredients(), latencyMs: 600 });
}
