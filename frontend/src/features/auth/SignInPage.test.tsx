import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { InvalidCredentialsError, type AuthService } from '../../api/authService';
import { ApiProblemError, NetworkError } from '../../api/errors';
import type { LoginRequest, TokenResponse } from '../../api/types';
import { SignInPage } from './SignInPage';

// The screen gets its AuthService as a prop. These tests pass a hand-made fake; no request leaves
// the test and nothing here says anything about a real backend.

const result: TokenResponse = {
  accessToken: 'jwt-abc',
  tokenType: 'Bearer',
  expiresIn: 3600,
  user: {
    id: '3f1c6a52-8d0e-4b8a-9c41-6f2b7e5d1a01',
    username: 'waiter01',
    fullName: 'Demo Waiter',
    role: 'WAITER',
    permissions: [],
    active: true,
    createdAt: '2026-11-01T09:00:00Z',
  },
};

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (error: unknown) => void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** A fake AuthService whose login answers the test controls. It ignores the AbortSignal on purpose. */
function fakeService() {
  const calls: Array<{ credentials: LoginRequest; signal: AbortSignal | undefined }> = [];
  const answers: Array<Deferred<TokenResponse>> = [];
  const service: AuthService = {
    login: (credentials, options) => {
      calls.push({ credentials, signal: options?.signal });
      const next = deferred<TokenResponse>();
      answers.push(next);
      return next.promise;
    },
    getCurrentUser: () => Promise.reject(new Error('not used by the sign-in screen')),
  };
  return { service, calls, answers };
}

function renderScreen(service: AuthService, onSignedIn = vi.fn<(r: TokenResponse) => void>()) {
  const user = userEvent.setup();
  const view = render(
    <>
      <button type="button">Outside</button>
      <SignInPage authService={service} onSignedIn={onSignedIn} />
    </>,
  );
  return { user, onSignedIn, ...view };
}

const usernameField = () => screen.getByLabelText('Username');
const passwordField = () => screen.getByLabelText('Password');
const submitButton = () => screen.getByRole('button', { name: /^(Sign in|Signing in…)$/ });

async function fillAndSubmit(user: ReturnType<typeof userEvent.setup>, username = 'waiter01', password = 'S3cure-Passw0rd') {
  await user.type(usernameField(), username);
  await user.type(passwordField(), password);
  await user.click(submitButton());
}

describe('SignInPage', () => {
  it('has labelled username and password fields with the right types, and no message at first', () => {
    renderScreen(fakeService().service);
    expect(screen.getByRole('heading', { level: 1, name: 'PantryChef' })).toBeInTheDocument();
    expect(usernameField()).toHaveAttribute('type', 'text');
    expect(usernameField()).toHaveAttribute('autocomplete', 'username');
    expect(passwordField()).toHaveAttribute('type', 'password');
    expect(passwordField()).toHaveAttribute('autocomplete', 'current-password');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('sends exactly the typed credentials once and reports the result', async () => {
    const { service, calls, answers } = fakeService();
    const { user, onSignedIn } = renderScreen(service);
    await fillAndSubmit(user);

    expect(calls).toHaveLength(1);
    expect(calls[0]!.credentials).toEqual({ username: 'waiter01', password: 'S3cure-Passw0rd' });
    await act(async () => answers[0]!.resolve(result));
    expect(onSignedIn).toHaveBeenCalledTimes(1);
    expect(onSignedIn).toHaveBeenCalledWith(result);
  });

  it('ignores repeated clicks and Enter while the request runs', async () => {
    const { service, calls, answers } = fakeService();
    const { user, onSignedIn } = renderScreen(service);
    await fillAndSubmit(user);

    expect(submitButton()).toHaveTextContent('Signing in…');
    expect(submitButton()).toHaveAttribute('aria-disabled', 'true');
    expect(submitButton()).toHaveFocus();
    expect(usernameField()).toHaveAttribute('readonly');
    expect(passwordField()).toHaveAttribute('readonly');

    await user.click(submitButton());
    await user.click(submitButton());
    await user.type(passwordField(), '{Enter}');
    await user.type(usernameField(), '{Enter}');
    expect(calls).toHaveLength(1);

    await act(async () => answers[0]!.resolve(result));
    expect(onSignedIn).toHaveBeenCalledTimes(1);
    expect(submitButton()).toHaveTextContent('Sign in');
    expect(submitButton()).not.toHaveAttribute('aria-disabled');
  });

  it('shows invalid credentials as a form error, keeps the username, clears the password and focuses it', async () => {
    const { service, answers } = fakeService();
    const { user, onSignedIn } = renderScreen(service);
    await fillAndSubmit(user, 'waiter01', 'wrong-password');

    const problem = { type: 'about:blank', title: 'Invalid credentials', status: 401, code: 'INVALID_CREDENTIALS' };
    await act(async () => answers[0]!.reject(new InvalidCredentialsError(new ApiProblemError(401, problem))));

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Sign-in failed');
    expect(alert).toHaveTextContent('Wrong username or password, or the account is not active.');
    expect(alert).toHaveTextContent('Code: INVALID_CREDENTIALS');
    expect(usernameField()).toHaveValue('waiter01');
    expect(passwordField()).toHaveValue('');
    expect(passwordField()).toHaveFocus();
    expect(passwordField()).toHaveAccessibleDescription(/Wrong username or password, or the account is not active\./);
    expect(onSignedIn).not.toHaveBeenCalled();
  });

  it('shows no code line when the 401 has no code', async () => {
    const { service, answers } = fakeService();
    const { user } = renderScreen(service);
    await fillAndSubmit(user);
    await act(async () => answers[0]!.reject(new InvalidCredentialsError(new ApiProblemError(401))));

    expect(screen.getByRole('alert')).toHaveTextContent('Sign-in failed');
    expect(screen.getByRole('alert')).not.toHaveTextContent('Code:');
  });

  it('does not pull focus back when the user moved it out of the form', async () => {
    const { service, answers } = fakeService();
    const { user } = renderScreen(service);
    await fillAndSubmit(user);

    const outside = screen.getByRole('button', { name: 'Outside' });
    outside.focus();
    await act(async () => answers[0]!.reject(new InvalidCredentialsError(new ApiProblemError(401))));

    expect(passwordField()).toHaveValue('');
    expect(outside).toHaveFocus();
  });

  it('tells a network failure apart from wrong credentials and keeps both values', async () => {
    const { service, answers } = fakeService();
    const { user } = renderScreen(service);
    await fillAndSubmit(user);
    await act(async () => answers[0]!.reject(new NetworkError()));

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent("Couldn't reach the server");
    expect(alert).not.toHaveTextContent('Wrong username or password');
    expect(usernameField()).toHaveValue('waiter01');
    expect(passwordField()).toHaveValue('S3cure-Passw0rd');
  });

  it('shows a server error with its code, not as wrong credentials', async () => {
    const { service, answers } = fakeService();
    const { user } = renderScreen(service);
    await fillAndSubmit(user);
    const problem = { type: 'about:blank', title: 'Internal server error', status: 500, code: 'INTERNAL_ERROR' };
    await act(async () => answers[0]!.reject(new ApiProblemError(500, problem)));

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Sign-in is not available right now');
    expect(alert).toHaveTextContent('Code: INTERNAL_ERROR');
    expect(alert).not.toHaveTextContent('Wrong username or password');
    expect(passwordField()).toHaveValue('S3cure-Passw0rd');
  });

  it('renders server text as plain text, not HTML', async () => {
    const { service, answers } = fakeService();
    const { user } = renderScreen(service);
    await fillAndSubmit(user);
    const detail = '<img src=x onerror="alert(1)"><b>bold</b>';
    const problem = { type: 'about:blank', title: 'Validation failed', status: 422, code: 'VALIDATION_FAILED', detail };
    await act(async () => answers[0]!.reject(new ApiProblemError(422, problem)));

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(detail);
    expect(alert.querySelector('img, b')).toBeNull();
  });

  it('lists the field messages of a 422 answer as plain text, without the submitted values', async () => {
    const { service, answers } = fakeService();
    const { user } = renderScreen(service);
    await fillAndSubmit(user, 'wa', 'S3cure-Passw0rd');
    const problem = {
      type: '/problems/validation-failed',
      title: 'Validation failed',
      status: 422,
      code: 'VALIDATION_FAILED',
      detail: 'One or more fields are invalid.',
      errors: [{ field: 'username', message: 'username must be longer than or equal to 3 characters' }],
    };
    await act(async () => answers[0]!.reject(new ApiProblemError(422, problem)));

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('One or more fields are invalid.');
    expect(within(alert).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'username: username must be longer than or equal to 3 characters',
    ]);
    expect(alert).toHaveTextContent('Code: VALIDATION_FAILED');
    expect(alert).not.toHaveTextContent('S3cure-Passw0rd');
    expect(passwordField()).toHaveValue('S3cure-Passw0rd');
  });

  it('shows only the detail when a 422 answer has no field errors', async () => {
    const { service, answers } = fakeService();
    const { user } = renderScreen(service);
    await fillAndSubmit(user);
    const problem = { type: 'about:blank', title: 'Validation failed', status: 422, code: 'VALIDATION_FAILED', detail: 'One or more fields are invalid.' };
    await act(async () => answers[0]!.reject(new ApiProblemError(422, problem)));

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('One or more fields are invalid.');
    expect(within(alert).queryByRole('list')).toBeNull();
  });

  it('reports an error thrown by onSignedIn instead of showing a failed sign-in', async () => {
    const { service, answers } = fakeService();
    const failure = new Error('session setup failed');
    const onSignedIn = vi.fn<(r: TokenResponse) => void>(() => {
      throw failure;
    });
    const reported: unknown[] = [];
    // reportError dispatches an `error` event on window. The test records and handles it, so it is
    // not left as an unhandled error.
    const listener = (event: ErrorEvent) => {
      reported.push(event.error);
      event.preventDefault();
    };
    window.addEventListener('error', listener);
    try {
      const { user } = renderScreen(service, onSignedIn);
      await fillAndSubmit(user);
      await act(async () => answers[0]!.resolve(result));

      expect(onSignedIn).toHaveBeenCalledTimes(1);
      expect(reported).toEqual([failure]);
      expect(screen.queryByRole('alert')).toBeNull();
      expect(submitButton()).toHaveTextContent('Sign in');
      expect(submitButton()).not.toHaveAttribute('aria-disabled');
    } finally {
      window.removeEventListener('error', listener);
    }
  });

  it('clears the previous message when the form is sent again', async () => {
    const { service, answers } = fakeService();
    const { user } = renderScreen(service);
    await fillAndSubmit(user);
    await act(async () => answers[0]!.reject(new NetworkError()));
    expect(screen.getByRole('alert')).toBeInTheDocument();

    await user.click(submitButton());
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('cancels the request when the screen closes and ignores a late answer', async () => {
    const { service, calls, answers } = fakeService();
    const { user, onSignedIn, unmount } = renderScreen(service);
    await fillAndSubmit(user);
    const signal = calls[0]!.signal!;
    expect(signal.aborted).toBe(false);

    unmount();
    expect(signal.aborted).toBe(true);

    // The fake ignores the signal, so the answer still arrives after unmount.
    await act(async () => answers[0]!.resolve(result));
    expect(onSignedIn).not.toHaveBeenCalled();
  });

  it('ignores a late failure after the screen closed', async () => {
    const { service, answers } = fakeService();
    const { user, unmount } = renderScreen(service);
    await fillAndSubmit(user);
    unmount();

    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    await act(async () => answers[0]!.reject(new NetworkError()));
    expect(error).not.toHaveBeenCalled();
  });

  it('does not log credentials or tokens', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((method) =>
      vi.spyOn(console, method).mockImplementation(() => {}),
    );
    const { service, answers } = fakeService();
    const { user } = renderScreen(service);
    await fillAndSubmit(user);
    await act(async () => answers[0]!.resolve(result));
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
  });
});

describe('SignInPage layout', () => {
  it('puts the message above the Sign in button inside the form', async () => {
    const { service, answers } = fakeService();
    const { user } = renderScreen(service);
    await fillAndSubmit(user);
    await act(async () => answers[0]!.reject(new NetworkError()));

    const form = submitButton().closest('form')!;
    const alert = within(form).getByRole('alert');
    expect(alert.compareDocumentPosition(submitButton()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
