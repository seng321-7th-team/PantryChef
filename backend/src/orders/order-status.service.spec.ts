import type { Transaction } from 'kysely';
import type { AuditEntry } from '../audit/audit-entry';
import type { AuditService } from '../audit/audit.service';
import type { AuthenticatedUser } from '../auth/authenticated-user';
import { ErrorCode } from '../common/problem/error-code';
import { ProblemException } from '../common/problem/problem-details';
import type { DatabaseService } from '../database/database.service';
import type { Database, OrderStatus, Role } from '../database/database.types';
import type { ResolveReservationsInput, ReservationsService } from '../inventory/reservations.service';
import type { OrderStatusUpdateDto } from './dto/order-status-update.dto';
import {
  updateOrderStatusScope,
  type ClaimResult,
  type IdempotencyClaim,
  type IdempotencyCompletion,
  type IdempotencyService,
} from './idempotency/idempotency.service';
import { requestHash } from './idempotency/request-hash';
import type { OrderQueriesService } from './order-queries.service';
import { OrderStatusService, type UpdateOrderStatusCommand } from './order-status.service';
import type { LockedOrder, Order, OrderStatusChange } from './order.types';
import type { OrdersRepository } from './orders.repository';

const USER_ID = '3f1c6a52-8d0e-4b8a-9c41-6f2b7e5d1a01';
const ORDER_ID = '7d1f0c2e-5b7a-4c1e-9a3f-2f6b8f0d9a11';
/** What `OrdersRepository.readStatusChangeTime` returns: the one time of a change. */
const AT = '2026-12-09 20:41:07.123456+00';
const KEY = 'status-key-0001';

/** The steps the service took, in order. */
type Step = 'claim' | 'lockOrder' | 'consumeForOrder' | 'releaseForOrder' | 'changeStatus' | 'audit' | 'findOrder' | 'complete';

interface World {
  /** What the claim answers; an error is thrown (for example 422 IDEMPOTENCY_KEY_REUSED). */
  claim: ClaimResult | Error;
  /** The locked order; undefined for an unknown ID. */
  locked: LockedOrder | undefined;
  /** What findOrder reads back. */
  order: Order | undefined;
}

function lockedOrder(status: OrderStatus): LockedOrder {
  return { id: ORDER_ID, order_number: '1042', status };
}

function world(status: OrderStatus = 'PENDING'): World {
  return {
    claim: { outcome: 'claimed' },
    locked: lockedOrder(status),
    order: { id: ORDER_ID, orderNumber: 1042, status: 'PREPARING' } as unknown as Order,
  };
}

/** OrderStatusService over fakes that record each step and its arguments. */
function harness(state: World) {
  const steps: Step[] = [];
  const trx = { fake: 'transaction' } as unknown as Transaction<Database>;
  const seen = {
    transactions: [] as unknown[],
    claims: [] as IdempotencyClaim[],
    lockedIds: [] as string[],
    consumed: [] as ResolveReservationsInput[],
    released: [] as ResolveReservationsInput[],
    changes: [] as OrderStatusChange[],
    audits: [] as AuditEntry[],
    readBack: [] as string[],
    completions: [] as IdempotencyCompletion[],
  };
  function step<T>(name: Step, executor: unknown, result: T): Promise<T> {
    steps.push(name);
    seen.transactions.push(executor);
    return Promise.resolve(result);
  }

  const database = {
    db: { transaction: () => ({ execute: <T>(work: (tx: Transaction<Database>) => Promise<T>) => work(trx) }) },
  } as unknown as DatabaseService;
  const idempotency = {
    claim: (tx: unknown, claim: IdempotencyClaim) => {
      seen.claims.push(claim);
      const answer = step('claim', tx, state.claim);
      return state.claim instanceof Error ? Promise.reject(state.claim) : answer;
    },
    complete: (tx: unknown, completion: IdempotencyCompletion) => {
      seen.completions.push(completion);
      return step('complete', tx, undefined);
    },
  } as unknown as IdempotencyService;
  const orders = {
    lockOrderForStatusChange: (tx: unknown, orderId: string) => {
      seen.lockedIds.push(orderId);
      return step('lockOrder', tx, state.locked);
    },
    readStatusChangeTime: () => Promise.resolve(AT),
    changeStatus: (tx: unknown, change: OrderStatusChange) => {
      seen.changes.push(change);
      return step('changeStatus', tx, undefined);
    },
  } as unknown as OrdersRepository;
  const queries = {
    findOrder: (tx: unknown, orderId: string) => {
      seen.readBack.push(orderId);
      return step('findOrder', tx, state.order);
    },
  } as unknown as OrderQueriesService;
  const reservations = {
    consumeForOrder: (tx: unknown, input: ResolveReservationsInput) => {
      seen.consumed.push(input);
      return step('consumeForOrder', tx, undefined);
    },
    releaseForOrder: (tx: unknown, input: ResolveReservationsInput) => {
      seen.released.push(input);
      return step('releaseForOrder', tx, undefined);
    },
  } as unknown as ReservationsService;
  const audit = {
    record: (tx: unknown, entry: AuditEntry) => {
      seen.audits.push(entry);
      return step('audit', tx, 'audit-entry-id');
    },
  } as unknown as AuditService;

  const service = new OrderStatusService(database, idempotency, orders, queries, reservations, audit);
  return { service, steps, seen, trx };
}

function user(role: Role, permissions: AuthenticatedUser['permissions'] = []): AuthenticatedUser {
  return { id: USER_ID, role, permissions };
}

function command(
  update: OrderStatusUpdateDto,
  options: { role?: Role; key?: string; orderId?: string; permissions?: AuthenticatedUser['permissions'] } = {},
): UpdateOrderStatusCommand {
  return {
    user: user(options.role ?? 'CHEF', options.permissions),
    orderId: options.orderId ?? ORDER_ID,
    ...(options.key !== undefined && { idempotencyKey: options.key }),
    update,
  };
}

async function problemOf(promise: Promise<unknown>): Promise<ProblemException> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof ProblemException) {
      return error;
    }
    throw error;
  }
  throw new Error('Expected a ProblemException');
}

describe('OrderStatusService.updateStatus (S3-17, S3-18)', () => {
  describe('PENDING → PREPARING', () => {
    it('locks the order, consumes its reservations, writes the change and reads the order back', async () => {
      const state = world('PENDING');
      const { service, steps, seen, trx } = harness(state);

      const result = await service.updateStatus(command({ status: 'PREPARING' }));

      expect(steps).toEqual(['lockOrder', 'consumeForOrder', 'changeStatus', 'findOrder']);
      expect(seen.transactions.every((executor) => executor === trx)).toBe(true);
      expect(seen.lockedIds).toEqual([ORDER_ID]);
      expect(seen.consumed).toEqual([{ orderId: ORDER_ID, performedBy: USER_ID, at: AT }]);
      expect(seen.changes).toEqual([{ orderId: ORDER_ID, from: 'PENDING', to: 'PREPARING', changedBy: USER_ID, at: AT }]);
      expect(seen.readBack).toEqual([ORDER_ID]);
      expect(result).toEqual({ status: 200, body: state.order, headers: {}, replayed: false });
    });

    it('works on the locked row id, not the path spelling (an upper-case UUID is the same order)', async () => {
      const { service, seen } = harness(world('PENDING'));

      await service.updateStatus(command({ status: 'PREPARING' }, { orderId: ORDER_ID.toUpperCase() }));

      expect(seen.lockedIds).toEqual([ORDER_ID.toUpperCase()]);
      expect(seen.consumed[0].orderId).toBe(ORDER_ID);
      expect(seen.changes[0].orderId).toBe(ORDER_ID);
    });

    it('passes a sent reason to the status history', async () => {
      const { service, seen } = harness(world('PENDING'));

      await service.updateStatus(command({ status: 'PREPARING', reason: 'Rush order' }));

      expect(seen.changes[0]).toEqual({ orderId: ORDER_ID, from: 'PENDING', to: 'PREPARING', changedBy: USER_ID, at: AT, reason: 'Rush order' });
    });
  });

  describe('PREPARING → READY', () => {
    it('moves no stock', async () => {
      const { service, steps, seen } = harness(world('PREPARING'));

      const result = await service.updateStatus(command({ status: 'READY' }));

      expect(steps).toEqual(['lockOrder', 'changeStatus', 'findOrder']);
      expect(seen.consumed).toEqual([]);
      expect(seen.changes).toEqual([{ orderId: ORDER_ID, from: 'PREPARING', to: 'READY', changedBy: USER_ID, at: AT }]);
      expect(result.status).toBe(200);
    });
  });

  describe('with an Idempotency-Key', () => {
    it('claims the key first, scoped to the user and the order, with the hash of the body', async () => {
      const { service, steps, seen } = harness(world('PENDING'));
      const update = { status: 'PREPARING' } as const;

      await service.updateStatus(command(update, { key: KEY, orderId: ORDER_ID.toUpperCase() }));

      expect(steps).toEqual(['claim', 'lockOrder', 'consumeForOrder', 'changeStatus', 'findOrder', 'complete']);
      expect(seen.claims).toEqual([
        { userId: USER_ID, scope: updateOrderStatusScope(ORDER_ID), key: KEY, requestHash: requestHash(update) },
      ]);
      expect(seen.claims[0].scope).toBe(`PATCH /orders/${ORDER_ID}/status`);
    });

    it('saves the 200 response with the order and no headers, in the same transaction', async () => {
      const state = world('PENDING');
      const { service, seen, trx } = harness(state);

      const result = await service.updateStatus(command({ status: 'PREPARING' }, { key: KEY }));

      expect(seen.completions).toEqual([
        { userId: USER_ID, scope: updateOrderStatusScope(ORDER_ID), key: KEY, response: { status: 200, body: state.order, headers: {} } },
      ]);
      expect(seen.transactions.at(-1)).toBe(trx);
      expect(result.replayed).toBe(false);
    });

    it('answers a replay with the saved response before the order is looked at, without any write', async () => {
      const state = world('PREPARING');
      const saved = { status: 200, body: { id: ORDER_ID, status: 'PREPARING' }, headers: {} };
      state.claim = { outcome: 'replay', response: saved };
      const { service, steps } = harness(state);

      const result = await service.updateStatus(command({ status: 'PREPARING' }, { key: KEY }));

      expect(steps).toEqual(['claim']);
      expect(result).toEqual({ ...saved, replayed: true });
    });

    it('replays even when the order would now fail every check (replay comes before step 3)', async () => {
      const state = world();
      state.locked = undefined;
      state.claim = { outcome: 'replay', response: { status: 200, body: { id: ORDER_ID }, headers: {} } };
      const { service, steps } = harness(state);

      const result = await service.updateStatus(command({ status: 'CANCELLED' }, { key: KEY, role: 'CHEF' }));

      expect(steps).toEqual(['claim']);
      expect(result.replayed).toBe(true);
    });

    it('passes 422 IDEMPOTENCY_KEY_REUSED from the claim on, before the order is looked at', async () => {
      const state = world();
      const reused = new ProblemException(422, ErrorCode.IDEMPOTENCY_KEY_REUSED, 'Idempotency key reused');
      state.claim = reused;
      const { service, steps } = harness(state);

      await expect(service.updateStatus(command({ status: 'READY' }, { key: KEY }))).rejects.toBe(reused);
      expect(steps).toEqual(['claim']);
    });
  });

  describe('without an Idempotency-Key', () => {
    it('neither claims nor saves anything', async () => {
      const { service, steps, seen } = harness(world('PENDING'));

      await service.updateStatus(command({ status: 'PREPARING' }));

      expect(steps).not.toContain('claim');
      expect(steps).not.toContain('complete');
      expect(seen.claims).toEqual([]);
    });

    it('answers a repeated PREPARING with 409 INVALID_STATUS_TRANSITION and deducts nothing', async () => {
      const { service, steps } = harness(world('PREPARING'));

      const problem = await problemOf(service.updateStatus(command({ status: 'PREPARING' })));

      expect(problem.toProblem()).toMatchObject({ status: 409, code: 'INVALID_STATUS_TRANSITION' });
      expect(steps).toEqual(['lockOrder']);
    });
  });

  describe('PENDING → CANCELLED (S3-18)', () => {
    it.each<Role>(['WAITER', 'MANAGER'])('%s: releases the reservations, writes the change and an ORDER_CANCELLED audit entry', async (role) => {
      const state = world('PENDING');
      const { service, steps, seen, trx } = harness(state);

      const result = await service.updateStatus(command({ status: 'CANCELLED' }, { role }));

      expect(steps).toEqual(['lockOrder', 'releaseForOrder', 'changeStatus', 'audit', 'findOrder']);
      expect(seen.transactions.every((executor) => executor === trx)).toBe(true);
      expect(seen.released).toEqual([{ orderId: ORDER_ID, performedBy: USER_ID, at: AT }]);
      expect(seen.consumed).toEqual([]);
      expect(seen.changes).toEqual([{ orderId: ORDER_ID, from: 'PENDING', to: 'CANCELLED', changedBy: USER_ID, at: AT }]);
      expect(seen.audits).toEqual([
        { action: 'ORDER_CANCELLED', entityType: 'ORDER', entityId: ORDER_ID, actorId: USER_ID, previousStatus: 'PENDING' },
      ]);
      expect(result).toEqual({ status: 200, body: state.order, headers: {}, replayed: false });
    });

    it('keeps an optional reason in the change and the audit entry', async () => {
      const { service, seen } = harness(world('PENDING'));

      await service.updateStatus(command({ status: 'CANCELLED', reason: 'Customer left' }, { role: 'WAITER' }));

      expect(seen.changes[0]).toMatchObject({ to: 'CANCELLED', reason: 'Customer left' });
      expect(seen.audits[0]).toMatchObject({ action: 'ORDER_CANCELLED', reason: 'Customer left' });
    });

    it('needs no permission: a waiter without ORDER_LATE_CANCEL may cancel a PENDING order', async () => {
      const { service } = harness(world('PENDING'));

      await expect(service.updateStatus(command({ status: 'CANCELLED' }, { role: 'WAITER', permissions: [] }))).resolves.toMatchObject({ status: 200 });
    });
  });

  describe('late cancellation: PREPARING or READY → CANCELLED (S3-18)', () => {
    const cases: Array<[string, Role, AuthenticatedUser['permissions'], OrderStatus]> = [
      ['MANAGER', 'MANAGER', [], 'PREPARING'],
      ['MANAGER', 'MANAGER', [], 'READY'],
      ['WAITER with ORDER_LATE_CANCEL', 'WAITER', ['ORDER_LATE_CANCEL'], 'PREPARING'],
      ['WAITER with ORDER_LATE_CANCEL', 'WAITER', ['ORDER_LATE_CANCEL'], 'READY'],
    ];

    it.each(cases)('%s cancelling a %s order: no stock change, an ORDER_LATE_CANCELLED audit entry', async (_who, role, permissions, from) => {
      const { service, steps, seen } = harness(world(from));

      await service.updateStatus(command({ status: 'CANCELLED', reason: 'Customer left' }, { role, permissions }));

      expect(steps).toEqual(['lockOrder', 'changeStatus', 'audit', 'findOrder']);
      expect(seen.consumed).toEqual([]);
      expect(seen.released).toEqual([]);
      expect(seen.changes).toEqual([{ orderId: ORDER_ID, from, to: 'CANCELLED', changedBy: USER_ID, at: AT, reason: 'Customer left' }]);
      expect(seen.audits).toEqual([
        {
          action: 'ORDER_LATE_CANCELLED',
          entityType: 'ORDER',
          entityId: ORDER_ID,
          actorId: USER_ID,
          previousStatus: from,
          reason: 'Customer left',
        },
      ]);
    });

    it('saves the response with a key like any other change', async () => {
      const { service, steps } = harness(world('READY'));

      await service.updateStatus(command({ status: 'CANCELLED', reason: 'Customer left' }, { role: 'MANAGER', key: KEY }));

      expect(steps).toEqual(['claim', 'lockOrder', 'changeStatus', 'audit', 'findOrder', 'complete']);
    });

    it('a CANCELLED order cannot be cancelled again: 409, no audit entry', async () => {
      const { service, steps } = harness(world('CANCELLED'));

      const problem = await problemOf(service.updateStatus(command({ status: 'CANCELLED', reason: 'Twice' }, { role: 'MANAGER' })));

      expect(problem.toProblem()).toMatchObject({ status: 409, code: 'INVALID_STATUS_TRANSITION', detail: 'Order 1042 is already CANCELLED.' });
      expect(steps).toEqual(['lockOrder']);
    });
  });

  describe('error precedence: each check fails together with the next one, and the first decides', () => {
    it('step 3 before step 4: an unknown order and a role that may never cancel → 404', async () => {
      const state = world();
      state.locked = undefined;
      const { service, steps } = harness(state);

      const problem = await problemOf(service.updateStatus(command({ status: 'CANCELLED' }, { role: 'CHEF' })));

      expect(problem.toProblem()).toMatchObject({
        status: 404,
        code: 'RESOURCE_NOT_FOUND',
        detail: `Order ${ORDER_ID} does not exist.`,
      });
      expect(steps).toEqual(['lockOrder']);
    });

    it('step 3 with a key: the claim is made and rolled back with the 404 (nothing is completed)', async () => {
      const state = world();
      state.locked = undefined;
      const { service, steps } = harness(state);

      await expect(service.updateStatus(command({ status: 'READY' }, { key: KEY }))).rejects.toMatchObject({ code: 'RESOURCE_NOT_FOUND' });
      expect(steps).toEqual(['claim', 'lockOrder']);
    });

    it('step 4 before step 5: a chef cancelling an order that cannot be cancelled any more → 403 FORBIDDEN', async () => {
      const { service, steps } = harness(world('CANCELLED'));

      const problem = await problemOf(service.updateStatus(command({ status: 'CANCELLED' }, { role: 'CHEF' })));

      expect(problem.toProblem()).toMatchObject({ status: 403, code: 'FORBIDDEN' });
      expect(steps).toEqual(['lockOrder']);
    });

    it.each<Role>(['WAITER', 'MANAGER'])('step 4: %s requesting PREPARING of a READY order → 403 FORBIDDEN, not 409', async (role) => {
      const { service } = harness(world('READY'));

      const problem = await problemOf(service.updateStatus(command({ status: 'PREPARING' }, { role })));

      expect(problem.toProblem()).toMatchObject({ status: 403, code: 'FORBIDDEN' });
    });

    it('step 5: a chef asking for READY on a PENDING order → 409, nothing written', async () => {
      const { service, steps } = harness(world('PENDING'));

      const problem = await problemOf(service.updateStatus(command({ status: 'READY' })));

      expect(problem.toProblem()).toMatchObject({ status: 409, code: 'INVALID_STATUS_TRANSITION' });
      expect(steps).toEqual(['lockOrder']);
    });

    it('step 5 before step 6: a waiter without the permission cancelling a CANCELLED order → 409, not 403', async () => {
      const { service } = harness(world('CANCELLED'));

      const problem = await problemOf(service.updateStatus(command({ status: 'CANCELLED' }, { role: 'WAITER' })));

      expect(problem.toProblem()).toMatchObject({ status: 409, code: 'INVALID_STATUS_TRANSITION' });
    });

    it.each<OrderStatus>(['PREPARING', 'READY'])(
      'step 6 before step 7: a waiter without the permission and without a reason, order %s → 403 LATE_CANCEL_NOT_PERMITTED',
      async (from) => {
        const { service, steps } = harness(world(from));

        const problem = await problemOf(service.updateStatus(command({ status: 'CANCELLED' }, { role: 'WAITER' })));

        expect(problem.toProblem()).toEqual({
          type: '/problems/late-cancel-not-permitted',
          title: 'Late cancellation not permitted',
          status: 403,
          code: 'LATE_CANCEL_NOT_PERMITTED',
          detail: 'Only a manager or a waiter with ORDER_LATE_CANCEL may cancel an order in PREPARING or READY.',
        });
        expect(steps).toEqual(['lockOrder']);
      },
    );

    it('step 6 with a reason: the reason does not stand in for the permission', async () => {
      const { service } = harness(world('READY'));

      const problem = await problemOf(service.updateStatus(command({ status: 'CANCELLED', reason: 'Customer left' }, { role: 'WAITER' })));

      expect(problem.code).toBe('LATE_CANCEL_NOT_PERMITTED');
    });

    it.each<[string, Role, AuthenticatedUser['permissions']]>([
      ['a manager', 'MANAGER', []],
      ['a waiter with ORDER_LATE_CANCEL', 'WAITER', ['ORDER_LATE_CANCEL']],
    ])('step 7: %s cancelling late without a reason → 422 CANCELLATION_REASON_REQUIRED, nothing written', async (_who, role, permissions) => {
      const { service, steps } = harness(world('PREPARING'));

      const problem = await problemOf(service.updateStatus(command({ status: 'CANCELLED' }, { role, permissions, key: KEY })));

      expect(problem.toProblem()).toEqual({
        type: '/problems/cancellation-reason-required',
        title: 'Cancellation reason required',
        status: 422,
        code: 'CANCELLATION_REASON_REQUIRED',
        detail: 'A reason is required to cancel an order in PREPARING or READY.',
      });
      expect(steps).toEqual(['claim', 'lockOrder']);
    });
  });

  it('treats an order that cannot be read back in its own transaction as a server error', async () => {
    const state = world('PREPARING');
    state.order = undefined;
    const { service, steps } = harness(state);

    await expect(service.updateStatus(command({ status: 'READY' }, { key: KEY }))).rejects.toThrow(
      'The order could not be read back in its own transaction.',
    );
    expect(steps).not.toContain('complete');
  });
});
