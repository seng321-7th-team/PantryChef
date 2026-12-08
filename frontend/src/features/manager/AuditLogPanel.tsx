import { useCallback, useState } from 'react';
import type { AuditLogService } from '../../api/auditLogService';
import type { AuditLogEntry } from '../../api/types';
import { StateMessage } from '../../components/StateMessage';
import { describeLoadError } from './loadErrors';
import { useLoadedPage } from './useLoadedPage';

/** Entries per page of `GET /audit-logs` (newest first). */
export const AUDIT_PAGE_SIZE = 20;

const timeFormat = new Intl.DateTimeFormat('en-GB', { dateStyle: 'short', timeStyle: 'short' });

const ENTITY: Record<AuditLogEntry['entityType'], string> = {
  ORDER: 'Order',
  INGREDIENT: 'Ingredient',
  MENU_ITEM: 'Menu item',
  USER: 'User',
};

/**
 * The affected entity as the contract gives it: its type and id. The contract has no entity name, and
 * the keys of `details` are not specified, so neither is shown.
 */
function subject(entry: AuditLogEntry): string {
  return `${ENTITY[entry.entityType]} ${entry.entityId.slice(0, 8)}`;
}

/** Audit log of scr-05a in http mode: `GET /audit-logs` (managers only), newest first. */
export function AuditLogPanel({ service }: { service: AuditLogService }) {
  const [page, setPage] = useState(1);
  const load = useCallback(
    (signal: AbortSignal) => service.listAuditLogs({ page, size: AUDIT_PAGE_SIZE }, { signal }),
    [service, page],
  );
  const log = useLoadedPage(load);
  const meta = log.data?.page;
  const error = log.error === null ? null : describeLoadError(log.error, 'the audit log');

  let body;
  if (log.data === null && error !== null) {
    body = (
      <StateMessage
        tone="error"
        title={error.title}
        detail={error.detail}
        code={error.code}
        action={
          error.retry ? (
            <button type="button" className="btn btn--primary" onClick={log.retry}>
              Retry
            </button>
          ) : undefined
        }
      />
    );
  } else if (log.data === null) {
    body = <StateMessage tone="neutral" title="Loading the audit log…" />;
  } else if (log.data.items.length === 0) {
    body = <p className="muted panel__footnote">No audit entries yet.</p>;
  } else {
    body = (
      <ul className="audit-list">
        {log.data.items.map((entry) => (
          <li key={entry.id} className="audit-list__row">
            <p className="audit-list__meta">
              <span>
                <time dateTime={entry.occurredAt}>{timeFormat.format(new Date(entry.occurredAt))}</time> · {entry.actor.fullName} (
                {entry.actor.username})
              </span>
              <span>{subject(entry)}</span>
            </p>
            <p className="audit-list__action">{entry.action}</p>
            {entry.previousStatus || entry.reason ? (
              <p className="audit-list__summary">
                {[entry.previousStatus ? `Previous status: ${entry.previousStatus}` : '', entry.reason ? `Reason: ${entry.reason}` : '']
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            ) : null}
          </li>
        ))}
      </ul>
    );
  }

  return (
    <section className="panel panel--flush split__side" aria-labelledby="audit-log" aria-busy={log.loading}>
      <h2 id="audit-log" className="panel__title panel__title--padded">
        Audit log
      </h2>
      {log.data !== null && error !== null ? (
        <div className="alert-banner" role="alert">
          <strong>{error.title}</strong>
          <span>
            {error.detail} The list shows the last entries that were loaded.
            {error.code ? ` Code: ${error.code}.` : ''}
          </span>
          {error.retry ? (
            <button type="button" className="btn btn--outline-muted" onClick={log.retry}>
              Retry
            </button>
          ) : null}
        </div>
      ) : null}
      {body}
      {meta && meta.totalPages > 1 ? (
        <div className="panel__footnote">
          <span>
            Page {meta.number} of {meta.totalPages}
          </span>{' '}
          <button
            type="button"
            className="btn btn--outline-muted"
            disabled={log.loading || meta.number <= 1}
            onClick={() => setPage(meta.number - 1)}
          >
            Newer
          </button>{' '}
          <button
            type="button"
            className="btn btn--outline-muted"
            disabled={log.loading || meta.number >= meta.totalPages}
            onClick={() => setPage(meta.number + 1)}
          >
            Older
          </button>
        </div>
      ) : null}
    </section>
  );
}
