import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { InvalidCredentialsError, type AuthService } from '../../api/authService';
import type { TokenResponse } from '../../api/types';
import { describeSignInFailure, type SignInNotice } from './signInErrors';

interface SignInPageProps {
  authService: AuthService;
  /** Called once with the login result. Storing the token and navigating are not part of this screen (#133). */
  onSignedIn: (result: TokenResponse) => void;
}

/**
 * scr-01-login / scr-01b-login-error, without the prototype-only role buttons. Standalone: it is
 * not part of the app's routes yet, and it keeps no session, token or user.
 *
 * While the request runs the fields are read-only and further submits are ignored. A wrong
 * username or password keeps the username, clears the password and focuses Password, but only if
 * focus is still inside the form. Closing the screen cancels the request, and a late answer is
 * ignored even if the service does not support cancellation.
 */
export function SignInPage({ authService, onSignedIn }: SignInPageProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<SignInNotice | null>(null);

  const formRef = useRef<HTMLFormElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const pendingRef = useRef(false);
  const mountedRef = useRef(false);
  const controllerRef = useRef<AbortController | null>(null);
  const focusPasswordAfterRender = useRef(false);

  const id = useId();
  const noticeId = `${id}-notice`;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      controllerRef.current?.abort();
    };
  }, []);

  // Runs after every render: focuses Password once the field is editable again, unless the user
  // has moved focus out of the form in the meantime.
  useEffect(() => {
    if (!focusPasswordAfterRender.current) return;
    focusPasswordAfterRender.current = false;
    if (formRef.current?.contains(document.activeElement)) passwordRef.current?.focus();
  });

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pendingRef.current) return;
    pendingRef.current = true;
    setPending(true);
    setNotice(null);

    const controller = new AbortController();
    controllerRef.current = controller;
    let result: TokenResponse;
    try {
      result = await authService.login({ username, password }, { signal: controller.signal });
    } catch (error) {
      if (!mountedRef.current || controller.signal.aborted) return;
      pendingRef.current = false;
      setPending(false);
      setNotice(describeSignInFailure(error));
      if (error instanceof InvalidCredentialsError) {
        setPassword('');
        focusPasswordAfterRender.current = true;
      }
      return;
    } finally {
      if (controllerRef.current === controller) controllerRef.current = null;
    }

    if (!mountedRef.current || controller.signal.aborted) return;
    pendingRef.current = false;
    setPending(false);
    // The login succeeded. An error thrown by the caller's callback is not a failed sign-in, so it is
    // reported as an uncaught error instead of being shown on the form.
    try {
      onSignedIn(result);
    } catch (error) {
      reportError(error);
    }
  }

  return (
    <main className="page page--centered">
      <section className="sign-in" aria-labelledby={`${id}-title`}>
        <h1 id={`${id}-title`} className="sign-in__brand">
          PantryChef
        </h1>
        <p className="sign-in__tagline">Restaurant inventory and order tracking</p>

        <form ref={formRef} className="sign-in__form" noValidate aria-busy={pending} onSubmit={(event) => void handleSubmit(event)}>
          <div className="sign-in__field">
            <label className="sign-in__label" htmlFor={`${id}-username`}>
              Username
            </label>
            <input
              id={`${id}-username`}
              className="sign-in__input"
              type="text"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="e.g. waiter01"
              value={username}
              readOnly={pending}
              aria-describedby={notice ? noticeId : undefined}
              onChange={(event) => setUsername(event.target.value)}
            />
          </div>

          <div className="sign-in__field">
            <label className="sign-in__label" htmlFor={`${id}-password`}>
              Password
            </label>
            <input
              ref={passwordRef}
              id={`${id}-password`}
              className="sign-in__input"
              type="password"
              autoComplete="current-password"
              value={password}
              readOnly={pending}
              aria-describedby={notice ? noticeId : undefined}
              onChange={(event) => setPassword(event.target.value)}
            />
          </div>

          {notice ? (
            <div id={noticeId} className="sign-in__error" role="alert">
              <p className="sign-in__error-title">{notice.title}</p>
              <p>{notice.detail}</p>
              {notice.fields ? (
                <ul>
                  {notice.fields.map((line, index) => (
                    <li key={index}>{line}</li>
                  ))}
                </ul>
              ) : null}
              {notice.code ? <p className="sign-in__error-code">Code: {notice.code}</p> : null}
            </div>
          ) : null}

          {/* aria-disabled keeps keyboard focus on the button; pendingRef is the actual guard. */}
          <button type="submit" className="btn btn--primary sign-in__submit" aria-disabled={pending || undefined}>
            {pending ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
      </section>
    </main>
  );
}
