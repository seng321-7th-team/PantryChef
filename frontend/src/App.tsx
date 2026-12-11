import { Fragment, useCallback, useEffect, useState } from 'react';
import { createIngredientsService } from './api/createIngredientsService';
import { createMenuService } from './api/createMenuService';
import { ConfigurationError, createOrdersService, readOrdersConfig } from './api/createOrdersService';
import type { IngredientsService } from './api/ingredientsService';
import type { OrdersService } from './api/ordersService';
import type { Ingredient } from './api/types';
import { AppHeader } from './components/AppHeader';
import { StateMessage } from './components/StateMessage';
import { RoleSelectPage } from './features/roles/RoleSelectPage';
import { createOrderSubmissionStore } from './features/waiter/orderSubmissionStore';
import { PageContent, type NewOrderDeps } from './navigation/PageContent';
import { canLateCancel } from './session/canLateCancel';
import { href, ROLE_NAV, type Route } from './navigation/routes';
import { useHashRoute } from './navigation/useHashRoute';
import { getDemoAccessToken } from './session/demoSession';
import { SessionShell } from './session/SessionShell';
import type { TokenStore } from './session/tokenStore';

type Setup =
  | { mode: 'mock'; service: OrdersService; newOrder: NewOrderDeps; ingredients: IngredientsService | null }
  | { mode: 'http'; apiBaseUrl: string }
  | { error: string };

function setUp(env: Record<string, string | undefined>): Setup {
  try {
    const config = readOrdersConfig(env, window.location.search);
    // http mode signs in first; its services are created together with the session (SessionShell).
    if (config.mode === 'http') return { mode: 'http', apiBaseUrl: config.apiBaseUrl };
    const service = createOrdersService(config, getDemoAccessToken);
    // New order in the demo (#156): the sample menu through the mock menu service, and Send to
    // kitchen through a store that lives as long as the app. The demo has no user, so nothing calls
    // setUser() or clear() and nothing is stored; in http mode SessionShell does both.
    const newOrder: NewOrderDeps = {
      menu: createMenuService(config, { getAccessToken: getDemoAccessToken }),
      submissions: createOrderSubmissionStore(service),
    };
    return { mode: 'mock', service, newOrder, ingredients: createIngredientsService(config.mode) };
  } catch (error) {
    if (error instanceof ConfigurationError) return { error: error.message };
    throw error;
  }
}

function pageTitle(route: Route): string {
  if (route.kind === 'page') return `PantryChef – ${route.item.title}`;
  if (route.kind === 'not-found') return 'PantryChef – Page not found';
  return 'PantryChef – Demo role preview';
}

interface AppProps {
  /** Build-time settings; tests pass their own values. */
  env?: Record<string, string | undefined>;
  /** http mode only: tests replace the network. The app uses `fetch`. */
  fetchImpl?: typeof fetch;
  /** http mode only: tests replace the token store. The app uses `sessionStorage` (#133). */
  tokenStore?: TokenStore;
}

/**
 * Mock mode keeps the demo role preview: no sign-in, sample data, usable without a backend.
 * http mode needs a session (sign-in, `GET /auth/me`, role routing) and never falls back to mock
 * data.
 */
export function App({ env = import.meta.env, fetchImpl, tokenStore }: AppProps) {
  const [setup] = useState(() => setUp(env));
  if (!('error' in setup) && setup.mode === 'http') {
    return (
      <SessionShell
        apiBaseUrl={setup.apiBaseUrl}
        {...(fetchImpl ? { fetchImpl } : {})}
        {...(tokenStore ? { tokenStore } : {})}
      />
    );
  }
  return <DemoShell setup={setup} />;
}

/** Mock mode (and the configuration error): the role is chosen on the start screen, nothing is checked. */
function DemoShell({ setup }: { setup: Exclude<Setup, { mode: 'http' }> }) {
  const route = useHashRoute();
  // Lives as long as the mock ingredients service: a created ingredient is still listed after a screen change.
  const [createdIngredients, setCreatedIngredients] = useState<Ingredient[]>([]);
  const addCreatedIngredient = useCallback((ingredient: Ingredient) => {
    setCreatedIngredients((current) => [...current, ingredient]);
  }, []);

  useEffect(() => {
    document.title = pageTitle(route);
  }, [route]);

  const notConfigured = 'error' in setup;
  // Without a valid configuration there is no demo either: no role menu or role actions.
  const roleNav = !notConfigured && route.kind === 'page' ? ROLE_NAV[route.role] : null;
  const currentPath = roleNav !== null && route.kind === 'page' ? route.item.path : null;

  let content;
  if ('error' in setup) {
    content = (
      <main className="page">
        <StateMessage tone="error" title="The app is not configured correctly." detail={setup.error} />
      </main>
    );
  } else if (route.kind === 'role-select') {
    content = <RoleSelectPage />;
  } else if (route.kind === 'not-found') {
    content = (
      <main className="page">
        <StateMessage
          tone="neutral"
          title="Page not found"
          detail={`There is no screen at "${route.path}".`}
          action={
            <a className="btn btn--outline-quiet state-message__link" href={href('/')}>
              Choose a role
            </a>
          }
        />
      </main>
    );
  } else {
    // The key remounts a screen when the route changes, so the kitchen board stops polling on leave.
    content = (
      <Fragment key={route.item.page}>
        <PageContent
          page={route.item.page}
          service={setup.service}
          mode="mock"
          // The demo role preview has no account: the role's own rule, with no extra permissions.
          canLateCancel={canLateCancel({ role: route.role, permissions: [] })}
          newOrder={setup.newOrder}
          ingredients={{ service: setup.ingredients, created: createdIngredients, onCreated: addCreatedIngredient }}
        />
      </Fragment>
    );
  }

  return (
    <>
      <AppHeader
        roleNav={roleNav}
        currentPath={currentPath}
        dataSourceLabel={notConfigured ? 'Not configured' : 'Mock data'}
        notConfigured={notConfigured}
      />
      {content}
    </>
  );
}
