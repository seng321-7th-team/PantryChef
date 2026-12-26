import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Role } from '../../src/database/database.types';

/**
 * Reads the operations of api/openapi.yaml for contract tests, so that the tests derive their
 * cases from the contract instead of a list written by hand. No YAML library is used (none is a
 * dependency of the backend): the reader relies on the layout of this file, which Redocly keeps
 * valid (two-space indentation, one key per line), and throws when it finds fewer operations than
 * the file has `operationId`s.
 */

export const CONTRACT_FILE = join(__dirname, '..', '..', '..', 'api', 'openapi.yaml');

export const ROLES: readonly Role[] = ['MANAGER', 'CHEF', 'WAITER'];

export type HttpMethod = 'get' | 'post' | 'put' | 'patch' | 'delete';

export interface ContractOperation {
  operationId: string;
  method: HttpMethod;
  /** As in the contract, relative to the server URL `/v1`, for example `/users/{userId}`. */
  path: string;
  hasRequestBody: boolean;
  /** Response status codes, for example `['200', '401', '415']`. */
  responses: string[];
  /** The roles of the description's "Roles: …" line; undefined when the operation has no such line. */
  roles?: Role[];
  /** `security: []`: no access token needed. */
  isPublic: boolean;
  /** `x-pantrychef-status: planned`: described in the contract but not implemented in this release. */
  isPlanned: boolean;
}

const PATH = /^ {2}(\/\S*):$/;
const METHOD = /^ {4}(get|post|put|patch|delete):$/;
const OPERATION_ID = /^ {6}operationId: (\S+)$/;
const RESPONSE = /^ {8}'(\d{3})':$/;
const ROLES_LINE = /Roles: ((?:MANAGER|CHEF|WAITER)(?:, (?:MANAGER|CHEF|WAITER))*)\./;

function contractLines(): string[] {
  return readFileSync(CONTRACT_FILE, 'utf8').split(/\r?\n/);
}

interface Draft {
  path: string;
  method: HttpMethod;
  lines: string[];
}

function toOperation({ path, method, lines }: Draft): ContractOperation {
  const operationId = lines.map((line) => OPERATION_ID.exec(line)?.[1]).find((id) => id !== undefined);
  if (operationId === undefined) {
    throw new Error(`${method.toUpperCase()} ${path} in api/openapi.yaml has no operationId`);
  }
  const roles = ROLES_LINE.exec(lines.join('\n'))?.[1].split(', ') as Role[] | undefined;
  return {
    operationId,
    method,
    path,
    hasRequestBody: lines.includes('      requestBody:'),
    responses: lines.map((line) => RESPONSE.exec(line)?.[1]).filter((code) => code !== undefined),
    ...(roles !== undefined && { roles }),
    isPublic: lines.includes('      security: []'),
    isPlanned: lines.includes('      x-pantrychef-status: planned'),
  };
}

/** Every operation under `paths`, in the order of the file. */
export function contractOperations(): ContractOperation[] {
  const lines = contractLines();
  const start = lines.indexOf('paths:');
  const end = lines.indexOf('components:');
  const drafts: Draft[] = [];
  let path: string | undefined;
  let current: Draft | undefined;
  for (const line of lines.slice(start + 1, end)) {
    const pathMatch = PATH.exec(line);
    const methodMatch = METHOD.exec(line);
    if (pathMatch !== null) {
      path = pathMatch[1];
      current = undefined;
    } else if (methodMatch !== null && path !== undefined) {
      current = { path, method: methodMatch[1] as HttpMethod, lines: [] };
      drafts.push(current);
    } else if (/^ {4}\S/.test(line)) {
      // Path-level keys such as `parameters:` belong to no operation.
      current = undefined;
    } else {
      current?.lines.push(line);
    }
  }
  const operations = drafts.map(toOperation);
  const declared = lines.filter((line) => OPERATION_ID.test(line)).length;
  if (operations.length !== declared) {
    throw new Error(`Read ${operations.length} operations from api/openapi.yaml, but it declares ${declared}`);
  }
  return operations;
}

/** `components.schemas.ErrorCode.enum`, in the order of the file. */
export function contractErrorCodes(): string[] {
  const lines = contractLines();
  const schema = lines.indexOf('    ErrorCode:', lines.indexOf('components:'));
  const enumStart = lines.indexOf('      enum:', schema);
  const codes: string[] = [];
  for (const line of lines.slice(enumStart + 1)) {
    const code = /^ {8}- ([A-Z_]+)$/.exec(line)?.[1];
    if (code === undefined) {
      break;
    }
    codes.push(code);
  }
  return codes;
}

/** The operation's path under `/v1`, every path parameter replaced by `id`. */
export function requestPath(operation: ContractOperation, id: string): string {
  return `/v1${operation.path.replace(/\{[^}]+\}/g, id)}`;
}
