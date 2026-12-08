import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { AuditLogService, ListAuditLogsQuery } from '../../api/auditLogService';
import { ApiProblemError, NetworkError } from '../../api/errors';
import type { AuditLogEntry, AuditLogPage } from '../../api/types';
import { OrdersAuditPage } from './OrdersAuditPage';

// The http-mode screen with a scripted AuditLogService: each request waits until the test answers
// it. No HTTP client or API is involved.

function scripted() {
  const pending: Array<{ query: ListAuditLogsQuery; resolve: (page: AuditLogPage) => void; reject: (error: unknown) => void }> = [];
  const service: AuditLogService = {
    listAuditLogs: (query) => new Promise((resolve, reject) => pending.push({ query, resolve, reject })),
  };
  return { service, pending };
}

const actor = { id: '00000000-0000-4000-8000-000000000401', username: 'manager01', fullName: 'Demo Manager' };
const entries: AuditLogEntry[] = [
  {
    id: 'a-1',
    action: 'ORDER_LATE_CANCELLED',
    actor,
    entityType: 'ORDER',
    entityId: '00000000-0000-4000-9000-000000001041',
    previousStatus: 'PREPARING',
    reason: 'Guest left',
    occurredAt: '2026-12-07T12:00:00Z',
  },
  {
    id: 'a-2',
    action: 'STOCK_ADJUSTED',
    actor,
    entityType: 'INGREDIENT',
    entityId: '9b2e4d10-1c3a-4f5e-8a7b-0c1d2e3f4a51',
    details: { quantityDelta: '-250' },
    occurredAt: '2026-12-07T11:00:00Z',
  },
];

function pageOf(items: AuditLogEntry[], number = 1, totalItems = items.length): AuditLogPage {
  return { items, page: { number, size: 20, totalItems, totalPages: Math.ceil(totalItems / 20) } };
}

async function answer(pending: { resolve: (page: AuditLogPage) => void }, page: AuditLogPage) {
  await act(async () => pending.resolve(page));
}

async function fail(pending: { reject: (error: unknown) => void }, error: unknown) {
  await act(async () => pending.reject(error));
}

const problem = (status: number, code: string) => new ApiProblemError(status, { type: 'about:blank', title: code, status, code });

function auditRegion() {
  return screen.getByRole('region', { name: 'Audit log' });
}

describe('OrdersAuditPage in http mode', () => {
  it('reads the audit log and shows only contract fields, with no sample data', async () => {
    const { service, pending } = scripted();
    render(<OrdersAuditPage mode="http" auditLog={service} />);
    expect(screen.getByText('Loading the audit log…')).toBeInTheDocument();
    expect(pending[0]!.query).toEqual({ page: 1, size: 20 });

    await answer(pending[0]!, pageOf(entries));
    const rows = within(auditRegion()).getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent('Demo Manager (manager01)');
    expect(rows[0]).toHaveTextContent('Order 00000000');
    expect(rows[0]).toHaveTextContent('ORDER_LATE_CANCELLED');
    expect(rows[0]).toHaveTextContent('Previous status: PREPARING · Reason: Guest left');
    expect(rows[1]).toHaveTextContent('Ingredient 9b2e4d10');
    // The keys of `details` aren't in the contract, so they aren't shown.
    expect(rows[1]).not.toHaveTextContent('-250');
    // Sample rows of mock mode never appear.
    expect(screen.queryByText('Rice')).toBeNull();
    expect(screen.queryByText('#1038')).toBeNull();
  });

  it('keeps the order list unconnected and sends no order request', async () => {
    const { service, pending } = scripted();
    render(<OrdersAuditPage mode="http" auditLog={service} />);
    const orders = screen.getByRole('region', { name: "Today's orders" });
    expect(orders).toHaveTextContent('This list is not connected to the API yet.');
    expect(orders).toHaveTextContent('date range');
    expect(within(orders).queryByRole('table')).toBeNull();
    expect(pending).toHaveLength(1);
  });

  it('shows an empty audit log', async () => {
    const { service, pending } = scripted();
    render(<OrdersAuditPage mode="http" auditLog={service} />);
    await answer(pending[0]!, pageOf([]));
    expect(screen.getByText('No audit entries yet.')).toBeInTheDocument();
  });

  it('shows an error with Retry, and loads on Retry', async () => {
    const { service, pending } = scripted();
    const user = userEvent.setup();
    render(<OrdersAuditPage mode="http" auditLog={service} />);
    await fail(pending[0]!, new NetworkError());
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent("The audit log couldn't be loaded.");
    await user.click(within(alert).getByRole('button', { name: 'Retry' }));
    await answer(pending[1]!, pageOf(entries));
    expect(within(auditRegion()).getAllByRole('listitem')).toHaveLength(2);
  });

  it.each([
    [401, 'UNAUTHENTICATED', 'Your session has ended.'],
    [403, 'FORBIDDEN', "You don't have access to the audit log."],
  ])('shows %i without Retry', async (status, code, title) => {
    const { service, pending } = scripted();
    render(<OrdersAuditPage mode="http" auditLog={service} />);
    await fail(pending[0]!, problem(status, code));
    expect(screen.getByRole('alert')).toHaveTextContent(title);
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });

  it('pages with Older and Newer, and keeps the entries when a later page fails', async () => {
    const { service, pending } = scripted();
    const user = userEvent.setup();
    render(<OrdersAuditPage mode="http" auditLog={service} />);
    await answer(pending[0]!, pageOf(entries, 1, 25));
    expect(screen.getByText('Page 1 of 2')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Newer' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Older' }));
    expect(pending[1]!.query).toEqual({ page: 2, size: 20 });
    await fail(pending[1]!, new NetworkError());
    expect(screen.getByRole('alert')).toHaveTextContent('The list shows the last entries that were loaded.');
    expect(within(auditRegion()).getAllByRole('listitem')).toHaveLength(2);
  });
});

describe('OrdersAuditPage in mock mode', () => {
  it('keeps the sample orders and audit log', () => {
    render(<OrdersAuditPage mode="mock" />);
    expect(screen.getByRole('region', { name: "Today's orders" })).toBeInTheDocument();
    expect(within(auditRegion()).getByText('Rice')).toBeInTheDocument();
    expect(within(auditRegion()).getByText('STOCK_ADJUSTED')).toBeInTheDocument();
  });

  it('says the screen is not connected in http mode without an audit log service', () => {
    render(<OrdersAuditPage mode="http" />);
    expect(screen.getByText('This screen is not connected to the API yet.')).toBeInTheDocument();
  });
});
