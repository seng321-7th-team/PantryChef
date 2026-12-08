import { useCallback, useEffect, useMemo, useState } from 'react';
import { isAbortError } from '../../api/errors';

export interface LoadedPage<T> {
  /** The last answer that arrived; kept while a newer request runs or after it failed. */
  data: T | null;
  /** The error of the current request, or null. */
  error: unknown;
  /** The current request hasn't answered yet. */
  loading: boolean;
  /** Sends the current request again. */
  retry: () => void;
}

interface Result<T> {
  request: object | null;
  data: T | null;
  error: unknown;
}

/**
 * Runs `load` whenever it changes (pass a `useCallback` that depends on the query) and on `retry`.
 * A new request aborts the running one, and only the newest answer is used. `null` loads nothing.
 */
export function useLoadedPage<T>(load: ((signal: AbortSignal) => Promise<T>) | null): LoadedPage<T> {
  const [attempt, setAttempt] = useState(0);
  const request = useMemo(() => (load ? { load, attempt } : null), [load, attempt]);
  const [result, setResult] = useState<Result<T>>({ request: null, data: null, error: null });

  useEffect(() => {
    if (!request) return;
    const controller = new AbortController();
    request.load(controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setResult({ request, data, error: null });
      },
      (error: unknown) => {
        if (!controller.signal.aborted && !isAbortError(error)) setResult((r) => ({ request, data: r.data, error }));
      },
    );
    return () => controller.abort();
  }, [request]);

  const retry = useCallback(() => setAttempt((value) => value + 1), []);
  const current = request !== null && result.request === request;
  return { data: result.data, error: current ? result.error : null, loading: request !== null && !current, retry };
}
