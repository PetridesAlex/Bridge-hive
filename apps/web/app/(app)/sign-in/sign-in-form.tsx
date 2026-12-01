'use client';

import { AlertCircle, ArrowRight, Mail } from 'lucide-react';
import { useActionState, useEffect, useRef, useState } from 'react';

import { signInAction, type ActionResult } from '@/app/actions/auth';
import { AuthPasswordField } from '@/components/auth/AuthPasswordField';
import { cn } from '@/lib/utils';

const initialState: ActionResult = {};
/** Minimum polished loading beat before returning to idle/error. */
const LOADING_MIN_MS = 3400;

function presentSignInError(raw: string): { title: string; message: string } {
  const normalized = raw.trim().toLowerCase();
  if (
    normalized.includes('invalid login') ||
    normalized.includes('invalid credentials') ||
    normalized.includes('invalid_credentials')
  ) {
    return {
      title: 'Sign-in unsuccessful',
      message:
        'Those credentials could not be verified. Confirm your email and password, then try again.',
    };
  }
  if (normalized.includes('email') && normalized.includes('confirm')) {
    return {
      title: 'Email confirmation needed',
      message: 'Please confirm your email before signing in to the organization portal.',
    };
  }
  return {
    title: 'Unable to continue',
    message: raw.trim() || 'Something went wrong. Please try again in a moment.',
  };
}

export function SignInForm({ next }: { next: string }) {
  const [state, formAction, pending] = useActionState(signInAction, initialState);
  const [holdLoading, setHoldLoading] = useState(false);
  const startedAtRef = useRef<number | null>(null);
  const errorId = 'org-sign-in-error';
  const loading = pending || holdLoading;
  const presentedError =
    state.error && !loading ? presentSignInError(state.error) : null;

  useEffect(() => {
    if (!holdLoading) return;
    if (pending) return;

    const startedAt = startedAtRef.current ?? Date.now();
    const remain = Math.max(0, LOADING_MIN_MS - (Date.now() - startedAt));
    const timer = window.setTimeout(() => {
      setHoldLoading(false);
      startedAtRef.current = null;
    }, remain);

    return () => window.clearTimeout(timer);
  }, [holdLoading, pending]);

  return (
    <form
      action={formAction}
      className={cn('auth-form', loading && 'is-pending')}
      aria-busy={loading}
      onSubmit={() => {
        startedAtRef.current = Date.now();
        setHoldLoading(true);
      }}
    >
      <input type="hidden" name="next" value={next} />

      <div className="auth-field auth-field-delay-1">
        <label htmlFor="org-sign-in-email">Email</label>
        <div className="auth-field-input">
          <Mail className="auth-field-icon" size={16} strokeWidth={1.75} aria-hidden="true" />
          <input
            id="org-sign-in-email"
            name="email"
            type="email"
            autoComplete="email"
            required
            disabled={loading}
            placeholder="name@yourorganization.com"
            aria-invalid={state.error && !loading ? true : undefined}
            aria-describedby={state.error && !loading ? errorId : undefined}
          />
        </div>
      </div>

      <div className="auth-field-delay-2">
        <AuthPasswordField id="org-sign-in-password" disabled={loading} />
      </div>

      <label className="auth-remember auth-field-delay-2" htmlFor="org-sign-in-remember">
        <input
          id="org-sign-in-remember"
          name="remember"
          type="checkbox"
          value="on"
          defaultChecked
          disabled={loading}
        />
        <span className="auth-remember-copy">
          <span className="auth-remember-title">Remember me</span>
          <span className="auth-remember-hint">Stay signed in on this device</span>
        </span>
      </label>

      {presentedError ? (
        <div id={errorId} className="auth-error" role="alert">
          <span className="auth-error-icon" aria-hidden="true">
            <AlertCircle size={16} strokeWidth={2.2} />
          </span>
          <span className="auth-error-copy">
            <span className="auth-error-title">{presentedError.title}</span>
            <span className="auth-error-message">{presentedError.message}</span>
          </span>
        </div>
      ) : null}

      <div className="auth-submit-wrap">
        <button
          type="submit"
          disabled={loading}
          className={cn('auth-submit', loading && 'is-loading')}
          aria-busy={loading}
        >
          <span className="auth-submit-fill" aria-hidden="true" />
          {loading ? (
            <span className="auth-submit-pending">
              <span className="auth-submit-loader" aria-hidden="true">
                <span />
                <span />
                <span />
              </span>
              <span className="auth-submit-pending-copy">
                <span className="auth-submit-pending-title">Signing you in</span>
                <span className="auth-submit-pending-sub">Please wait…</span>
              </span>
            </span>
          ) : (
            <>
              Sign in
              <ArrowRight size={17} strokeWidth={2} aria-hidden="true" />
            </>
          )}
        </button>
        <span
          className={cn('auth-submit-progress', loading && 'is-active')}
          aria-hidden="true"
        />
        {loading ? (
          <p className="auth-submit-status" role="status" aria-live="polite">
            Verifying organization credentials
          </p>
        ) : null}
      </div>
    </form>
  );
}
