import type { Permission, Role } from '../api/types';

/**
 * Whether the user may cancel an order in `PREPARING` or `READY` (late cancellation): a MANAGER, or a
 * WAITER with `ORDER_LATE_CANCEL`. This mirrors `PATCH /orders/{orderId}/status` in api/openapi.yaml
 * and `canLateCancel` in the backend's authenticated-user.ts; the permission does nothing for other
 * roles. It only decides what the screen offers: the server checks every request.
 */
export function canLateCancel(user: { role: Role; permissions: readonly Permission[] }): boolean {
  return user.role === 'MANAGER' || (user.role === 'WAITER' && user.permissions.includes('ORDER_LATE_CANCEL'));
}
