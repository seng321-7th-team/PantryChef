import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { sql, type Transaction } from 'kysely';
import { ErrorCode } from '../../common/problem/error-code';
import { ProblemException } from '../../common/problem/problem-details';
import type { Database, JsonObject, JsonValue } from '../../database/database.types';

/** `operation_scope` of `POST /orders`. */
export const CREATE_ORDER_SCOPE = 'POST /orders';

/** `operation_scope` template of a status change; the stored scope names the real order id. */
export const UPDATE_ORDER_STATUS_SCOPE = 'PATCH /orders/{orderId}/status';

/** The scope of a status change of one order (S3-17): keys are scoped per order (contract 0.4.0). */
export function updateOrderStatusScope(orderId: string): string {
  return UPDATE_ORDER_STATUS_SCOPE.replace('{orderId}', orderId.toLowerCase());
}

/** Primary key of an `idempotency_records` row. */
export interface IdempotencyKeyRef {
  userId: string;
  /** CREATE_ORDER_SCOPE or `updateOrderStatusScope(orderId)`. */
  scope: string;
  /** The checked `Idempotency-Key` header (`@IdempotencyKey()`). */
  key: string;
}

export interface IdempotencyClaim extends IdempotencyKeyRef {
  /** `requestHash()` of the validated request body. */
  requestHash: Buffer;
}

/** A saved successful response, replayed as it is (contract: only `2xx` responses are stored). */
export interface StoredResponse {
  status: number;
  body: JsonValue;
  /** Response headers to replay, for example `Location`. `Idempotent-Replayed` is added on replay only. */
  headers: Record<string, string>;
}

export type ClaimResult =
  /** The key is new for this user and scope, and now belongs to the caller's transaction. */
  | { outcome: 'claimed' }
  /** An earlier request with the same key and body succeeded: answer with its saved response. */
  | { outcome: 'replay'; response: StoredResponse };

export interface IdempotencyCompletion extends IdempotencyKeyRef {
  response: StoredResponse;
}

/** Attempts of claim(): a second one only if the conflicting record was deleted in between. */
const CLAIM_ATTEMPTS = 2;

/**
 * Idempotency keys (ADR-005, contract 0.4.0 "Duplicate-request protection", S3-16 decision K5).
 *
 * Both methods run in the caller's transaction and never commit or roll back. The caller claims
 * the key first, before any business check, and completes it with the response in the same
 * transaction. Every error therefore rolls the claim back with the rest, and only successful
 * responses are ever stored. Another transaction never sees an `IN_PROGRESS` record.
 *
 * A record is valid however old it is; the cleanup job alone decides when it goes (K5, K8).
 * Logs never contain request data: no key, user or body.
 */
@Injectable()
export class IdempotencyService {
  private readonly logger = new Logger(IdempotencyService.name);

  /**
   * Claims the key, or returns what an earlier request with it decided.
   *
   * `INSERT ... ON CONFLICT DO NOTHING`: when another open transaction holds the same key, the
   * insert waits for it. If that transaction commits, the record it saved is read and replayed
   * (same body) or rejected with `422 IDEMPOTENCY_KEY_REUSED` (other body). If it rolls back, the
   * insert goes through and this request is new. There is no separate "in progress" answer.
   */
  async claim(tx: Transaction<Database>, claim: IdempotencyClaim): Promise<ClaimResult> {
    for (let attempt = 1; attempt <= CLAIM_ATTEMPTS; attempt++) {
      const inserted = await tx
        .insertInto('idempotency_records')
        .values({
          user_id: claim.userId,
          operation_scope: claim.scope,
          idempotency_key: claim.key,
          request_hash: claim.requestHash,
          state: 'IN_PROGRESS',
        })
        .onConflict((conflict) => conflict.columns(['user_id', 'operation_scope', 'idempotency_key']).doNothing())
        .returning('created_at')
        .executeTakeFirst();
      if (inserted !== undefined) {
        return { outcome: 'claimed' };
      }

      // READ COMMITTED: this new statement sees the record that the conflicting transaction committed.
      const existing = await tx
        .selectFrom('idempotency_records')
        .select(['request_hash', 'state', 'response_status', 'response_body', 'response_headers'])
        .where('user_id', '=', claim.userId)
        .where('operation_scope', '=', claim.scope)
        .where('idempotency_key', '=', claim.key)
        .executeTakeFirst();
      if (existing === undefined) {
        // Deleted by the cleanup job between the two statements: the key is free again.
        continue;
      }

      if (existing.state !== 'COMPLETED' || existing.response_status === null) {
        // Claims and completions share one transaction, so a committed IN_PROGRESS record means
        // that invariant is broken. Answer 500 (inconclusive for the client) instead of guessing.
        this.logger.error(
          `Idempotency record in scope "${scopeForLog(claim.scope)}" is in an unexpected state (${existing.state}) outside its own transaction.`,
        );
        throw new Error('Idempotency record found in an unexpected state.');
      }
      if (!existing.request_hash.equals(claim.requestHash)) {
        throw new ProblemException(HttpStatus.UNPROCESSABLE_ENTITY, ErrorCode.IDEMPOTENCY_KEY_REUSED, 'Idempotency key reused', {
          detail: 'This Idempotency-Key was already used for a request with a different body.',
        });
      }
      return {
        outcome: 'replay',
        response: {
          status: existing.response_status,
          body: existing.response_body,
          headers: stringHeaders(existing.response_headers),
        },
      };
    }
    throw new Error(`The idempotency key could not be claimed in ${CLAIM_ATTEMPTS} attempts.`);
  }

  /**
   * Saves the successful response of a claimed key in the caller's transaction. Exactly one
   * `IN_PROGRESS` record must match; anything else is a programming error (500).
   */
  async complete(tx: Transaction<Database>, completion: IdempotencyCompletion): Promise<void> {
    const { status, body, headers } = completion.response;
    if (!Number.isInteger(status) || status < 200 || status > 299) {
      throw new Error(`Only 2xx responses are stored for an idempotency key, not ${status}.`);
    }
    const result = await tx
      .updateTable('idempotency_records')
      .set({
        state: 'COMPLETED',
        response_status: status,
        response_body: sql<JsonValue>`cast(${JSON.stringify(body)} as jsonb)`,
        response_headers: sql<JsonObject>`cast(${JSON.stringify(headers)} as jsonb)`,
        completed_at: sql<Date>`now()`,
      })
      .where('user_id', '=', completion.userId)
      .where('operation_scope', '=', completion.scope)
      .where('idempotency_key', '=', completion.key)
      .where('state', '=', 'IN_PROGRESS')
      .executeTakeFirst();
    if (result.numUpdatedRows !== 1n) {
      throw new Error(`Expected to complete 1 claimed idempotency record, completed ${result.numUpdatedRows}.`);
    }
  }
}

/** Scopes of status changes contain an order id; the log keeps only the template. */
function scopeForLog(scope: string): string {
  return scope.startsWith('PATCH /orders/') ? UPDATE_ORDER_STATUS_SCOPE : scope;
}

/** `response_headers` as saved by complete(): an object of strings. */
function stringHeaders(saved: JsonObject | null): Record<string, string> {
  const headers: Record<string, string> = {};
  for (const [name, value] of Object.entries(saved ?? {})) {
    if (typeof value !== 'string') {
      throw new Error(`Saved response header ${name} is not a string.`);
    }
    headers[name] = value;
  }
  return headers;
}
