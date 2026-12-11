import { describe, expect, it, vi } from 'vitest';
import { describeCreateFailure, DUPLICATE_NAME } from '../features/manager/ingredientForm';
import { ApiProblemError, isUncertainOutcome, NetworkError, UnexpectedResponseError } from './errors';
import { createHttpIngredientsService } from './httpIngredientsService';
import type { Ingredient } from './types';

// The HTTP adapter with scripted fetch answers; no API is called.

const created: Ingredient = {
  id: '9b2e4d10-1c3a-4f5e-8a7b-0c1d2e3f4a51',
  name: 'Mozzarella',
  unit: 'g',
  lowStockThreshold: 1000,
  active: true,
  createdAt: '2026-12-08T09:00:00Z',
  updatedAt: '2026-12-08T09:00:00Z',
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function problem(status: number, code: string, extra: Record<string, unknown> = {}) {
  return new Response(JSON.stringify({ type: 'about:blank', title: code, status, code, ...extra }), {
    status,
    headers: { 'Content-Type': 'application/problem+json' },
  });
}

function setup(answer: () => Response | Promise<Response>) {
  const fetchImpl = vi.fn<typeof fetch>(async () => answer());
  const onUnauthorized = vi.fn();
  const service = createHttpIngredientsService({ baseUrl: '/v1', getAccessToken: () => 'jwt', onUnauthorized, fetchImpl });
  const sent = () => {
    const [input, init] = fetchImpl.mock.calls[0]!;
    const headers = new Headers(init?.headers);
    return {
      url: String(input),
      method: init?.method,
      authorization: headers.get('Authorization'),
      contentType: headers.get('Content-Type'),
      body: JSON.parse(String(init?.body)) as unknown,
    };
  };
  return { service, onUnauthorized, sent };
}

const input = { name: '  Mozzarella ', unit: 'g' as const, lowStockThreshold: 1000 };

describe('createHttpIngredientsService', () => {
  it('sends POST /ingredients with the three fields as entered and the session token', async () => {
    const { service, sent } = setup(() => json(created, 201));
    await expect(service.createIngredient({ ...input, extra: 'dropped' } as typeof input)).resolves.toEqual(created);
    expect(sent()).toEqual({
      url: '/v1/ingredients',
      method: 'POST',
      authorization: 'Bearer jwt',
      contentType: 'application/json',
      // The server trims the name; the client sends it as typed and nothing else.
      body: { name: '  Mozzarella ', unit: 'g', lowStockThreshold: 1000 },
    });
  });

  it('maps 409 DUPLICATE_RESOURCE to the Name field', async () => {
    const { service } = setup(() => problem(409, 'DUPLICATE_RESOURCE', { detail: 'An ingredient named "Mozzarella" already exists.' }));
    const error = await service.createIngredient(input).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiProblemError);
    expect(describeCreateFailure(error)).toEqual({ fields: { name: DUPLICATE_NAME } });
  });

  it('maps 422 VALIDATION_FAILED field errors to their fields', async () => {
    const { service } = setup(() =>
      problem(422, 'VALIDATION_FAILED', {
        errors: [
          { field: 'name', message: 'name must be between 1 and 100 characters long' },
          { field: 'lowStockThreshold', message: 'lowStockThreshold must not be less than 0' },
        ],
      }),
    );
    const error = await service.createIngredient(input).catch((e: unknown) => e);
    expect(describeCreateFailure(error)).toEqual({
      fields: {
        name: 'name must be between 1 and 100 characters long',
        lowStockThreshold: 'lowStockThreshold must not be less than 0',
      },
    });
  });

  it('passes a 401 to the session handler, and shows a 403 as a form error without it', async () => {
    const unauthorized = setup(() => problem(401, 'UNAUTHENTICATED'));
    await expect(unauthorized.service.createIngredient(input)).rejects.toBeInstanceOf(ApiProblemError);
    expect(unauthorized.onUnauthorized).toHaveBeenCalledTimes(1);

    const forbidden = setup(() => problem(403, 'FORBIDDEN', { detail: 'Your role may not do this.' }));
    const error = await forbidden.service.createIngredient(input).catch((e: unknown) => e);
    expect(forbidden.onUnauthorized).not.toHaveBeenCalled();
    expect(describeCreateFailure(error)).toEqual({
      fields: {},
      notice: { title: 'The ingredient was not created.', detail: 'Your role may not do this.', code: 'FORBIDDEN' },
    });
  });

  it('reports no answer and a 5xx as "may have been created"', async () => {
    const network = setup(() => Promise.reject(new TypeError('Failed to fetch')));
    const lost = await network.service.createIngredient(input).catch((e: unknown) => e);
    expect(lost).toBeInstanceOf(NetworkError);
    expect(describeCreateFailure(lost).notice?.title).toBe('The ingredient may have been created.');

    const server = setup(() => problem(503, 'SERVICE_UNAVAILABLE'));
    const unavailable = await server.service.createIngredient(input).catch((e: unknown) => e);
    expect(describeCreateFailure(unavailable).notice?.title).toBe('The ingredient may have been created.');
  });

  it.each([
    ['a body without an id', { ...created, id: undefined }],
    ['an unknown unit', { ...created, unit: 'kg' }],
    ['a threshold as text', { ...created, lowStockThreshold: '1000' }],
  ])('treats a 201 with %s as an unclear result', async (_label, body) => {
    const { service } = setup(() => json(body, 201));
    const error = await service.createIngredient(input).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(UnexpectedResponseError);
    expect(isUncertainOutcome(error)).toBe(true);
  });
});

describe('createHttpIngredientsService update and deactivate', () => {
  const ID = created.id;
  const update = { name: ' Buffalo Mozzarella ', unit: 'g' as const, lowStockThreshold: 500, active: true };

  function setupRaw(answer: () => Response | Promise<Response>) {
    const fetchImpl = vi.fn<typeof fetch>(async () => answer());
    const onUnauthorized = vi.fn();
    const service = createHttpIngredientsService({ baseUrl: '/v1', getAccessToken: () => 'jwt', onUnauthorized, fetchImpl });
    const sent = () => {
      const [input, init] = fetchImpl.mock.calls[0]!;
      const headers = new Headers(init?.headers);
      return {
        url: String(input),
        method: init?.method,
        authorization: headers.get('Authorization'),
        idempotencyKey: headers.get('Idempotency-Key'),
        body: init?.body === undefined ? undefined : (JSON.parse(String(init.body)) as unknown),
      };
    };
    return { service, onUnauthorized, sent };
  }

  it('sends PUT /ingredients/{id} with exactly the four fields of IngredientUpdate and the token', async () => {
    const { service, sent } = setupRaw(() => json({ ...created, name: 'Buffalo Mozzarella', lowStockThreshold: 500 }));
    const extra = { ...update, onHand: 3 } as never;

    await expect(service.updateIngredient!(ID, extra)).resolves.toMatchObject({ name: 'Buffalo Mozzarella', lowStockThreshold: 500 });
    expect(sent()).toEqual({
      url: `/v1/ingredients/${ID}`,
      method: 'PUT',
      authorization: 'Bearer jwt',
      idempotencyKey: null,
      body: { name: ' Buffalo Mozzarella ', unit: 'g', lowStockThreshold: 500, active: true },
    });
  });

  it('sends DELETE /ingredients/{id} without a body and accepts the 200 answer with the inactive ingredient', async () => {
    const { service, sent } = setupRaw(() => json({ ...created, active: false }));

    await expect(service.deactivateIngredient!(ID)).resolves.toMatchObject({ id: ID, active: false });
    expect(sent()).toMatchObject({ url: `/v1/ingredients/${ID}`, method: 'DELETE', authorization: 'Bearer jwt', body: undefined, idempotencyKey: null });
  });

  it('accepts the same 200 answer when the ingredient was already inactive', async () => {
    const already = { ...created, active: false, updatedAt: '2026-12-01T09:00:00Z' };
    const { service } = setupRaw(() => json(already));
    await expect(service.deactivateIngredient!(ID)).resolves.toEqual(already);
  });

  it.each([
    ['a 200 that still shows the ingredient active', () => json(created)],
    ['a 204 with no body', () => new Response(null, { status: 204 })],
  ])('treats %s from DELETE as an unclear answer', async (_label, answer) => {
    const { service } = setupRaw(answer);
    const error = await service.deactivateIngredient!(ID).catch((e: unknown) => e);
    expect(isUncertainOutcome(error)).toBe(true);
  });

  it('treats a PUT 200 without an ingredient as an unclear answer', async () => {
    const { service } = setupRaw(() => json({ ok: true }));
    const error = await service.updateIngredient!(ID, update).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(UnexpectedResponseError);
    expect(isUncertainOutcome(error)).toBe(true);
  });

  it.each([
    [409, 'DUPLICATE_RESOURCE'],
    [409, 'RESOURCE_IN_USE'],
    [422, 'VALIDATION_FAILED'],
    [404, 'RESOURCE_NOT_FOUND'],
    [403, 'FORBIDDEN'],
  ])('rejects %i %s with the Problem and keeps the session', async (status, code) => {
    const { service, onUnauthorized } = setupRaw(() => problem(status, code));
    await expect(service.updateIngredient!(ID, update)).rejects.toMatchObject({ status, code });
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it('passes a 401 to the session handler', async () => {
    const { service, onUnauthorized } = setupRaw(() => problem(401, 'UNAUTHENTICATED'));
    await expect(service.deactivateIngredient!(ID)).rejects.toBeInstanceOf(ApiProblemError);
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it('reports no answer as a NetworkError', async () => {
    const { service } = setupRaw(() => Promise.reject(new TypeError('offline')));
    await expect(service.updateIngredient!(ID, update)).rejects.toBeInstanceOf(NetworkError);
  });
});
