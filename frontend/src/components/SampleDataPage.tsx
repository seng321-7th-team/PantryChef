import type { ReactNode } from 'react';
import type { OrdersMode } from '../api/createOrdersService';
import { StateMessage } from './StateMessage';

interface SampleDataPageProps {
  title: string;
  subtitle?: string;
  mode: OrdersMode;
  /** What this screen cannot do yet, shown under the title. */
  notImplemented: string;
  /** Why http mode shows no sample content, when the screen has a more specific reason than the default. */
  httpDetail?: string;
  /** http mode only: the parts of the screen that use the API, shown after the message. */
  httpContent?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}

/**
 * Frame for the waiter and manager screens. Mock mode shows the Figma sample data read-only. http
 * mode never falls back to sample data: it says what isn't connected and shows only the parts that
 * read from the API (`httpContent`).
 */
export function SampleDataPage({ title, subtitle, mode, notImplemented, httpDetail, httpContent, actions, children }: SampleDataPageProps) {
  return (
    <main className="page">
      <div className="page__title-row">
        <div>
          <h1 className="page__title">{title}</h1>
          {subtitle ? <p className="page__subtitle">{subtitle}</p> : null}
        </div>
        {mode === 'mock' && actions ? <div className="page__actions">{actions}</div> : null}
      </div>
      {mode === 'http' ? (
        <>
          <StateMessage
            tone="neutral"
            title="This screen is not connected to the API yet."
            detail={
              httpDetail ??
              'Only the kitchen board sends API requests in this build. Use mock mode to see this screen with sample data.'
            }
          />
          {httpContent}
        </>
      ) : (
        <>
          <p className="preview-note" role="note">
            Sample data (Figma, 20 Nov 2026). {notImplemented}
          </p>
          {children}
        </>
      )}
    </main>
  );
}
