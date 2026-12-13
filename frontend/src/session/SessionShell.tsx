import { Fragment, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { AuditLogService } from '../api/auditLogService';
import type { AuthService } from '../api/authService';
import { createHttpAuditLogService } from '../api/httpAuditLogService';
import { createIngredientsService } from '../api/createIngredientsService';
import { createHttpAuthService } from '../api/httpAuthService';
import type { HttpClientOptions } from '../api/httpClient';
import { createHttpInventoryService } from '../api/httpInventoryService';
import { createHttpMenuService } from '../api/httpMenuService';
import { createHttpOrdersService } from '../api/httpOrdersService';
import { createHttpRecipesService } from '../api/httpRecipesService';
import type { IngredientsService } from '../api/ingredientsService';
import type { InventoryService } from '../api/inventoryService';
import type { MenuService } from '../api/menuService';
import type { OrdersService } from '../api/ordersService';
import type { RecipesService } from '../api/recipesService';
import type { Role, TokenResponse } from '../api/types';
import { AppHeader } from '../components/AppHeader';
import { Banner } from '../components/Banner';
import { StateMessage } from '../components/StateMessage';
import { SignInPage } from '../features/auth/SignInPage';
import {
  createOrderSubmissionStore,
  type OrderSubmissionStore,
  type OrderSubmissionStoreOptions,
} from '../features/waiter/orderSubmissionStore';
import { PageContent, type IngredientsDeps } from '../navigation/PageContent';
import { href, parseRoute, ROLE_NAV, startPath, type PageId, type Route, type RoleNav } from '../navigation/routes';
import { useHashRoute } from '../navigation/useHashRoute';
import { canLateCancel as mayLateCancel } from './canLateCancel';
import { safeReturnPath } from './returnPath';
import { protectedHttpOptions } from './protectedHttpOptions';
import { createSession, type Session, type SessionState } from './session';
import { SignOutWarningDialog } from './SignOutWarningDialog';
import { createSessionStorageTokenStore, type TokenStore } from './tokenStore';

interface SessionShellProps {
  /** API base path, for example "/v1". */
  apiBaseUrl: string;
  fetchImpl?: typeof fetch;
  tokenStore?: TokenStore;
  /** For tests: storage, timers and leave-page warning of the submission store. */
  submissionOptions?: OrderSubmissionStoreOptions;
}

interface Services {
  session: Session;
  auth: AuthService;
  orders: OrdersService;
  menu: MenuService;
  submissions: OrderSubmissionStore;
  inventory: InventoryService;
  ingredients: IngredientsService | null;
  recipes: RecipesService;
  auditLog: AuditLogService;
}

/**
 * One session and the HTTP services that use it. Every protected client takes the session's
 * token, request identity and 401 handler (`session.httpOptions`), so a 401 anywhere ends the
 * session; the login client never sends a token (#163).
 *
 * These services are created once and shared by every sign-in while the shell is mounted, so they
 * must stay stateless, except the submission store of New order (#156). That store keeps an
 * unclear order per user, so it follows the session: `setUser(user.id)` when a user is signed in
 * (sign-in or restore), `setUser(null)` otherwise (expiry, restore failure), and `clear()` on
 * manual sign-out, after a warning while an order is being sent or unclear (see `signOut` below).
 */
function createServices({ apiBaseUrl, fetchImpl, tokenStore, submissionOptions }: SessionShellProps): Services {
  const holder: { auth?: AuthService } = {};
  const session = createSession({
    tokenStore: tokenStore ?? createSessionStorageTokenStore(),
    loadCurrentUser: (options) =>
      holder.auth ? holder.auth.getCurrentUser(options) : Promise.reject(new Error('The auth service is not ready')),
  });
  const clientOptions: HttpClientOptions = {
    baseUrl: apiBaseUrl,
    // Never sends a protected request without a token, also not right after the session ended.
    ...protectedHttpOptions(session),
    ...(fetchImpl ? { fetchImpl } : {}),
  };
  const auth = createHttpAuthService(clientOptions);
  holder.auth = auth;
  const orders = createHttpOrdersService(clientOptions);
  const submissions = createOrderSubmissionStore(orders, submissionOptions);
  const followUser = () => {
    const state = session.getState();
    submissions.setUser(state.status === 'signed-in' ? state.user.id : null);
  };
  // Lives as long as the services; setUser ignores an unchanged user.
  session.subscribe(followUser);
  followUser();
  return {
    session,
    auth,
    orders,
    menu: createHttpMenuService(clientOptions),
    submissions,
    inventory: createHttpInventoryService(clientOptions),
    ingredients: createIngredientsService('http', clientOptions),
    recipes: createHttpRecipesService(clientOptions),
    auditLog: createHttpAuditLogService(clientOptions),
  };
}

/**
 * Screens of the demo that are not part of the Sprint 3 MVP API, so http mode neither lists nor
 * opens them. Staff management is login-only in the MVP (#124 option A): there is no users API
 * until the Final stage. The mock demo keeps the screen.
 */
const NOT_IN_MVP: ReadonlySet<PageId> = new Set<PageId>(['manager-staff']);

/** The role's menu without the screens that http mode doesn't offer. */
function httpRoleNav(role: Role): RoleNav {
  const nav = ROLE_NAV[role];
  return { ...nav, items: nav.items.filter((item) => !NOT_IN_MVP.has(item.page)) };
}

/** The page to open after sign-in: the intended one if this role may open it, otherwise the role's start page. */
function landingPath(intended: string | null, role: Role): string {
  const route = intended === null ? null : parseRoute(href(intended));
  return route?.kind === 'page' && route.role === role && !NOT_IN_MVP.has(route.item.page)
    ? (route.sub?.path ?? route.item.path)
    : startPath(role);
}

function navigate(path: string) {
  if (window.location.hash !== href(path)) window.location.hash = href(path);
}

function title(route: Route, signedIn: boolean): string {
  if (!signedIn) return 'PantryChef – Sign in';
  if (route.kind === 'page') return `PantryChef – ${route.sub?.title ?? route.item.title}`;
  if (route.kind === 'not-found') return 'PantryChef – Page not found';
  return 'PantryChef';
}

/**
 * The app in http mode (#133): the session is restored on start with `GET /auth/me`, signed-out
 * users get the sign-in screen, and signed-in users see only their role's menu and screens. A
 * direct link to another role's screen is blocked, not followed. The session lives as long as
 * this component: it starts on mount and `dispose()` stops its timer and a running restore on
 * unmount (and `start()` resumes it if the component is mounted again).
 */
export function SessionShell(props: SessionShellProps) {
  const [services] = useState(() => createServices(props));
  const { session } = services;
  // http mode lists ingredients from GET /inventory, so it keeps no list of created ones here.
  const [ingredientDeps] = useState<IngredientsDeps>(() => ({ service: services.ingredients, created: [], onCreated: () => undefined }));
  const state = useSyncExternalStore(session.subscribe, session.getState);
  const signedInUserId = state.status === 'signed-in' ? state.user.id : null;
  const canLateCancel = state.status === 'signed-in' && mayLateCancel(state.user);
  // My open orders reads the signed-in user's orders (`createdBy`) and cancels them with the same
  // orders service; late cancel follows the contract's rule (a manager, or a waiter with
  // ORDER_LATE_CANCEL). It follows the user.
  const newOrder = useMemo(
    () => ({
      menu: services.menu,
      submissions: services.submissions,
      ...(signedInUserId !== null
        ? { myOrders: { service: services.orders, userId: signedInUserId, cancel: { service: services.orders, canLateCancel } } }
        : {}),
    }),
    [services, signedInUserId, canLateCancel],
  );
  const route = useHashRoute();
  const [signInProblem, setSignInProblem] = useState<string | null>(null);
  // The signed-in state the sign-out warning was opened in. A restore or sign-in creates a new
  // state, so an expiry while the warning is open drops it and a later sign-in doesn't show it again.
  const [signOutWarningFor, setSignOutWarningFor] = useState<SessionState | null>(null);
  // The control that asked to sign out (Sign out in the header); focus returns to it after Stay.
  const signOutOpener = useRef<HTMLElement | null>(null);

  useEffect(() => {
    void session.start();
    return () => session.dispose();
  }, [session]);

  const signedInRole = state.status === 'signed-in' ? state.user.role : null;

  useEffect(() => {
    document.title = title(route, signedInRole !== null);
  }, [route, signedInRole]);

  // The start address leads a signed-in user to the role's start page.
  useEffect(() => {
    if (signedInRole !== null && route.kind === 'role-select') navigate(startPath(signedInRole));
  }, [signedInRole, route]);

  if (state.status === 'restoring') {
    return (
      <main className="page page--centered">
        <StateMessage tone="neutral" title="Checking your session…" />
      </main>
    );
  }

  if (state.status === 'restore-failed') {
    return (
      <main className="page page--centered">
        <StateMessage
          tone="error"
          title="Your session couldn't be checked."
          detail="The server didn't answer as expected. Try again, or sign in again."
          action={
            <div className="session-actions">
              <button type="button" className="btn btn--primary" onClick={() => void session.retry()}>
                Retry
              </button>
              <button type="button" className="btn btn--outline-quiet" onClick={() => session.signOut()}>
                Sign in again
              </button>
            </div>
          }
        />
      </main>
    );
  }

  if (state.status === 'signed-out') {
    const onSignedIn = (result: TokenResponse) => {
      // Where to go: the page the session expired on, or the address the user opened while signed out.
      const intended = state.returnTo ?? safeReturnPath(window.location.hash);
      navigate(landingPath(intended, result.user.role));
      try {
        session.signIn(result);
        setSignInProblem(null);
      } catch (error) {
        setSignInProblem("The server's sign-in answer couldn't be used. Try again or contact the manager.");
        reportError(error);
      }
    };
    return (
      <>
        {state.reason === 'expired' || signInProblem !== null ? (
          <div className="session-notice">
            {state.reason === 'expired' ? (
              <Banner role="alert" title="Your session has expired." detail="Sign in again to continue." />
            ) : null}
            {signInProblem !== null ? <Banner role="alert" title="Sign-in failed." detail={signInProblem} /> : null}
          </div>
        ) : null}
        <SignInPage authService={services.auth} onSignedIn={onSignedIn} />
      </>
    );
  }

  const { user } = state;
  const roleNav = httpRoleNav(user.role);
  const signOutNow = () => {
    setSignOutWarningFor(null);
    navigate('/');
    // Manual sign-out deletes the user's unclear order (#156 retention policy).
    services.submissions.clear();
    session.signOut();
  };
  // While an order is being sent or its result is unclear, ask first: it may have reached the kitchen.
  const signOut = () => {
    if (services.submissions.getSnapshot().state.phase === 'editing') {
      signOutNow();
      return;
    }
    signOutOpener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setSignOutWarningFor(state);
  };
  const stay = () => {
    setSignOutWarningFor(null);
    signOutOpener.current?.focus();
  };

  let content;
  if (route.kind === 'role-select') {
    content = null; // moved to the start page by the effect above
  } else if (route.kind === 'not-found') {
    content = (
      <main className="page">
        <StateMessage
          tone="neutral"
          title="Page not found"
          detail={`There is no screen at "${route.path}".`}
          action={
            <a className="btn btn--outline-quiet state-message__link" href={href(startPath(user.role))}>
              Go to your start page
            </a>
          }
        />
      </main>
    );
  } else if (route.role !== user.role) {
    content = (
      <main className="page">
        <StateMessage
          tone="error"
          title="This screen isn't available for your role."
          detail={`You are signed in as ${roleNav.label}.`}
          action={
            <a className="btn btn--outline-quiet state-message__link" href={href(startPath(user.role))}>
              Go to your start page
            </a>
          }
        />
      </main>
    );
  } else if (NOT_IN_MVP.has(route.item.page)) {
    content = (
      <main className="page">
        <StateMessage
          tone="neutral"
          title="This screen isn't part of this version."
          detail={`${route.item.title} is planned for the Final stage. In this version, staff accounts and permissions come from the seed data.`}
          action={
            <a className="btn btn--outline-quiet state-message__link" href={href(startPath(user.role))}>
              Go to your start page
            </a>
          }
        />
      </main>
    );
  } else {
    // The key remounts a screen when the route changes, so the kitchen board stops polling on leave.
    content = (
      <Fragment key={route.sub?.path ?? route.item.page}>
        <PageContent
          page={route.item.page}
          {...(route.sub ? { view: route.sub.view } : {})}
          service={services.orders}
          newOrder={newOrder}
          inventory={services.inventory}
          ingredients={ingredientDeps}
          recipes={services.recipes}
          menu={services.menu}
          auditLog={services.auditLog}
          canLateCancel={canLateCancel}
          mode="http"
        />
      </Fragment>
    );
  }

  const shownPath =
    route.kind === 'page' && route.role === user.role && !NOT_IN_MVP.has(route.item.page) ? route.item.path : null;

  return (
    <>
      <AppHeader
        roleNav={roleNav}
        currentPath={shownPath}
        dataSourceLabel={`API ${props.apiBaseUrl}`}
        account={{ fullName: user.fullName, roleLabel: roleNav.label, onSignOut: signOut }}
      />
      {content}
      {signOutWarningFor === state ? <SignOutWarningDialog onStay={stay} onSignOut={signOutNow} /> : null}
    </>
  );
}
