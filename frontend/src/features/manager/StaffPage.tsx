import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { Role, User } from '../../api/types';
import type { ListUsersQuery, UsersService } from '../../api/usersService';
import { CellLabel } from '../../components/CellLabel';
import { StateMessage } from '../../components/StateMessage';
import { describeLoadError } from './loadErrors';
import { StaffAccountDialog } from './StaffAccountDialog';
import { ROLE_LABELS } from './staffMessages';
import { useLoadedPage } from './useLoadedPage';

const PAGE_SIZE = 20;

type RoleFilter = 'all' | Role;
type ActiveFilter = 'all' | 'active' | 'inactive';

interface StaffPageProps {
  service: UsersService;
  currentUserId: string;
}

function lateCancelText(user: User): string {
  if (user.role === 'MANAGER') return 'Always';
  if (user.role === 'CHEF') return '–';
  return user.permissions.includes('ORDER_LATE_CANCEL') ? 'On' : 'Off';
}

/**
 * scr-08a in http mode (S4-38): the staff accounts of `GET /users` with role and status filters
 * and paging. Manage opens one account. Accounts are not created, renamed or deleted here, and
 * roles and passwords don't change (#265).
 */
export function StaffPage({ service, currentUserId }: StaffPageProps) {
  const [page, setPage] = useState(1);
  const [role, setRole] = useState<RoleFilter>('all');
  const [active, setActive] = useState<ActiveFilter>('all');
  const [selected, setSelected] = useState<User | null>(null);
  const [feedback, setFeedback] = useState('');
  const opener = useRef<HTMLButtonElement | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const roleId = useId();
  const activeId = useId();

  const load = useCallback(
    (signal: AbortSignal) => {
      const query: ListUsersQuery = { page, size: PAGE_SIZE };
      if (role !== 'all') query.role = role;
      if (active !== 'all') query.active = active === 'active';
      return service.listUsers(query, { signal });
    },
    [service, page, role, active],
  );
  const staff = useLoadedPage(load);
  const users = staff.data?.items ?? [];
  const meta = staff.data?.page;
  const error = staff.error === null ? null : describeLoadError(staff.error, 'staff accounts');

  // A saved change can take the row out of the filtered list, and the focused Manage button with it.
  const saved = useRef(false);
  useEffect(() => {
    if (!saved.current || staff.loading) return;
    saved.current = false;
    if (document.activeElement === document.body) headingRef.current?.focus();
  }, [staff.loading, staff.data]);

  function close() {
    setSelected(null);
    // The row may be gone after a change (a filter); the heading is the fallback.
    requestAnimationFrame(() => (opener.current?.isConnected ? opener.current : headingRef.current)?.focus());
  }

  const retry = error?.retry ? (
    <button type="button" className="btn btn--outline-muted" onClick={staff.retry}>
      Retry
    </button>
  ) : null;

  let body;
  if (staff.data === null && error !== null) {
    body = <StateMessage tone="error" title={error.title} detail={error.detail} code={error.code} action={retry ?? undefined} />;
  } else if (staff.data === null) {
    body = <StateMessage tone="neutral" title="Loading staff accounts…" />;
  } else if (users.length === 0) {
    body = <StateMessage tone="neutral" title="No staff accounts match these filters." />;
  } else {
    body = (
      // Explicit roles keep the table semantics when narrow screens show the rows as cards.
      <table className="table table--stack table--stack-wide" role="table">
        <thead role="rowgroup">
          <tr role="row">
            {['Full name', 'Username', 'Role', 'Account', 'Late cancel'].map((heading) => (
              <th key={heading} scope="col" role="columnheader">
                {heading}
              </th>
            ))}
            <th scope="col" role="columnheader">
              <span className="visually-hidden">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody role="rowgroup">
          {users.map((user) => (
            <tr key={user.id} role="row">
              <th scope="row" role="rowheader" className="table__plain table__title">
                {user.fullName}
              </th>
              <td role="cell">
                <CellLabel>Username</CellLabel>
                {user.username}
              </td>
              <td role="cell">
                <CellLabel>Role</CellLabel>
                {ROLE_LABELS[user.role]}
              </td>
              <td role="cell">
                <CellLabel>Account</CellLabel>
                <span className={`badge ${user.active ? 'badge--stock-ok' : 'badge--inactive'}`}>{user.active ? 'Active' : 'Inactive'}</span>
              </td>
              <td role="cell">
                <CellLabel>Late cancel</CellLabel>
                {lateCancelText(user)}
              </td>
              <td role="cell" className="table__action">
                <button
                  type="button"
                  className="btn btn--outline-muted"
                  aria-label={`Manage account: ${user.fullName}`}
                  onClick={(event) => {
                    opener.current = event.currentTarget;
                    setFeedback('');
                    setSelected(user);
                  }}
                >
                  Manage
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  }

  return (
    <main className="page">
      <div className="page__title-row">
        <div>
          <h1 ref={headingRef} tabIndex={-1} className="page__title">
            Staff permissions
          </h1>
          <p className="page__subtitle">Manage account status and late cancellation access.</p>
        </div>
        <div className="page__actions">
          <label htmlFor={roleId} className="visually-hidden">
            Role
          </label>
          <select
            id={roleId}
            className="btn btn--outline-muted"
            value={role}
            onChange={(event) => {
              setRole(event.target.value as RoleFilter);
              setPage(1);
            }}
          >
            <option value="all">All roles</option>
            {(Object.keys(ROLE_LABELS) as Role[]).map((value) => (
              <option key={value} value={value}>
                {ROLE_LABELS[value]}s
              </option>
            ))}
          </select>
          <label htmlFor={activeId} className="visually-hidden">
            Account status
          </label>
          <select
            id={activeId}
            className="btn btn--outline-muted"
            value={active}
            onChange={(event) => {
              setActive(event.target.value as ActiveFilter);
              setPage(1);
            }}
          >
            <option value="all">All accounts</option>
            <option value="active">Active only</option>
            <option value="inactive">Inactive only</option>
          </select>
        </div>
      </div>

      {/* Always present, so screen readers announce a saved change politely. */}
      <p className="page-feedback" aria-live="polite" aria-atomic="true">
        {feedback}
      </p>

      {selected ? (
        <StaffAccountDialog
          row={selected}
          service={service}
          currentUserId={currentUserId}
          onClose={close}
          onSaved={(message) => {
            setFeedback(message);
            saved.current = true;
            staff.retry();
            close();
          }}
          onReload={staff.retry}
        />
      ) : null}

      {staff.data !== null && error !== null ? (
        <div className="alert-banner" role="alert">
          <strong>{error.title}</strong>
          <span>
            {error.detail} The list shows the last accounts that were loaded.
            {error.code ? ` Code: ${error.code}.` : ''}
          </span>
          {retry}
        </div>
      ) : null}

      <section className="panel panel--flush" aria-label="Staff accounts" aria-busy={staff.loading}>
        {body}
        {meta && (meta.totalPages > 1 || meta.number > 1) ? (
          <div className="panel__footnote">
            <span>
              Page {meta.number} of {Math.max(meta.totalPages, 1)} · {meta.totalItems} accounts
            </span>{' '}
            <button
              type="button"
              className="btn btn--outline-muted"
              disabled={staff.loading || meta.number <= 1}
              onClick={() => setPage(meta.number - 1)}
            >
              Previous
            </button>{' '}
            <button
              type="button"
              className="btn btn--outline-muted"
              disabled={staff.loading || meta.number >= meta.totalPages}
              onClick={() => setPage(meta.number + 1)}
            >
              Next
            </button>
          </div>
        ) : null}
      </section>
    </main>
  );
}
