import { ApiProblemError, NetworkError, UnexpectedResponseError } from '../../api/errors';

export interface LoadErrorView {
  title: string;
  detail: string;
  code?: string | undefined;
  /** Whether trying again can help. */
  retry: boolean;
}

/**
 * Text for a failed read. A 401 also ends the session in http mode (the shared client's handler),
 * so the sign-in screen usually replaces this message at once.
 */
export function describeLoadError(error: unknown, what: string): LoadErrorView {
  if (error instanceof ApiProblemError) {
    if (error.status === 401) {
      return { title: 'Your session has ended.', detail: `Sign in again to see ${what}.`, code: error.code, retry: false };
    }
    if (error.status === 403) {
      return { title: `You don't have access to ${what}.`, detail: 'Your role is not allowed to read this data.', code: error.code, retry: false };
    }
    return {
      title: `${capitalize(what)} couldn't be loaded.`,
      detail: error.problem?.detail ?? error.problem?.title ?? `The server answered with ${error.status}.`,
      code: error.code,
      retry: true,
    };
  }
  if (error instanceof NetworkError) {
    return { title: `${capitalize(what)} couldn't be loaded.`, detail: 'There was no answer from the server.', retry: true };
  }
  if (error instanceof UnexpectedResponseError) {
    return { title: `${capitalize(what)} couldn't be loaded.`, detail: "The server's answer couldn't be read.", retry: true };
  }
  return { title: `${capitalize(what)} couldn't be loaded.`, detail: 'Something went wrong.', retry: true };
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
