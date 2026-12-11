import { parseRoute } from '../navigation/routes';

/**
 * The page to open again after signing in, or `null`. Only a screen of this app is accepted, as
 * a hash route ("#/manager/inventory") or its path ("/manager/inventory"). Anything else, such as
 * a full URL, "//host", the role picker or an unknown path, gives `null`. Whether the signed-in
 * role may open that page is decided by role routing, not here.
 */
export function safeReturnPath(value: string | null | undefined): string | null {
  if (typeof value !== 'string') return null;
  const path = value.startsWith('#') ? value.slice(1) : value;
  if (!path.startsWith('/') || path.startsWith('//')) return null;
  const route = parseRoute(`#${path}`);
  return route.kind === 'page' ? (route.sub?.path ?? route.item.path) : null;
}
