'use client';

import { ArrowRight, Loader2, Mail } from 'lucide-react';
import { useActionState, useEffect, useState } from 'react';

import {
  cancelLoginVerificationAction,
  resendLoginVerificationAction,
  verifyLoginCodeAction,
  type LoginVerificationActionState,
} from '@/app/actions/login-verification';
import {
  secureAuthPrimaryClass,
  secureAuthSecondaryClass,
} from '@/components/auth/secure-auth-shell';
import { LOGIN_VERIFY_RESEND_COOLDOWN_SEC } from '@/lib/login-verification';

const initial: LoginVerificationActionState = {};

const errorClass =
  'mt-3 rounded-xl border border-bh-danger/30 bg-bh-danger-soft px-3.5 py-2.5 text-sm font-medium text-bh-danger';
const noticeClass =
  'mt-3 rounded-xl border border-bh-teal/30 bg-bh-teal-soft px-3.5 py-2.5 text-sm font-medium text-bh-teal-strong';

export function VerifyLoginForm({
  next,
  sent,
  sendFailed,
  initialCooldownSec,
}: {
  next: string;
  sent: boolean;
  sendFailed: boolean;
  initialCooldownSec: number;
}) {
  const [verifyState, verifyAction, verifying] = useActionState(
    verifyLoginCodeAction,
    initial,
  );
  const [resendState, resendAction, resending] = useActionState(
    resendLoginVerificationAction,
    initial,
  );
  const [cooldown, setCooldown] = useState(initialCooldownSec);
  const hasSent = sent || Boolean(resendState.notice);

  useEffect(() => {
    if (resendState.notice) setCooldown(LOGIN_VERIFY_RESEND_COOLDOWN_SEC);
  }, [resendState]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown((s) => s - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  return (
    <div className="mt-7">
      {hasSent ? (
        <form action={verifyAction}>
          <input type="hidden" name="next" value={next} />
          <label
            htmlFor="login-verify-code"
            className="text-[13px] font-semibold text-bh-text"
          >
            Confirmation code
          </label>
          <input
            id="login-verify-code"
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9 ]{6,12}"
            maxLength={12}
            required
            autoFocus
            disabled={verifying}
            placeholder="123456"
            aria-invalid={verifyState.error ? true : undefined}
            aria-describedby={verifyState.error ? 'login-verify-error' : undefined}
            className="mt-2 h-14 w-full rounded-2xl border border-bh-border bg-white px-4 text-center font-mono text-2xl font-semibold tracking-[0.35em] text-bh-text shadow-sm outline-none transition focus:border-bh-teal focus:ring-2 focus:ring-bh-teal/25 disabled:opacity-70"
          />
          <button
            type="submit"
            disabled={verifying}
            className={`mt-4 ${secureAuthPrimaryClass}`}
          >
            {verifying ? (
              <Loader2 className="relative h-4 w-4 animate-spin" aria-hidden />
            ) : null}
            <span className="relative">{verifying ? 'Confirming…' : 'Confirm sign-in'}</span>
            {!verifying ? <ArrowRight className="relative h-4 w-4" aria-hidden /> : null}
          </button>
          {verifyState.error ? (
            <p id="login-verify-error" className={errorClass} role="alert">
              {verifyState.error}
            </p>
          ) : null}
        </form>
      ) : null}

      <form action={resendAction} className={hasSent ? 'mt-3' : undefined}>
        <input type="hidden" name="next" value={next} />
        <button
          type="submit"
          disabled={resending || cooldown > 0}
          className={
            hasSent
              ? `${secureAuthSecondaryClass} disabled:pointer-events-none disabled:opacity-60`
              : secureAuthPrimaryClass
          }
        >
          {resending ? (
            <Loader2 className="relative h-4 w-4 animate-spin" aria-hidden />
          ) : (
            <Mail className="relative h-4 w-4" aria-hidden />
          )}
          <span className="relative">
            {cooldown > 0
              ? `Resend email in ${cooldown}s`
              : hasSent
                ? 'Resend email'
                : 'Email me a sign-in link'}
          </span>
        </button>
        {sendFailed && !resendState.notice && !resendState.error ? (
          <p className={errorClass} role="alert">
            We could not send the confirmation email. Please try again.
          </p>
        ) : null}
        {resendState.error ? (
          <p className={errorClass} role="alert">
            {resendState.error}
          </p>
        ) : null}
        {resendState.notice ? (
          <p className={noticeClass} role="status">
            {resendState.notice}
          </p>
        ) : null}
      </form>

      <form action={cancelLoginVerificationAction} className="mt-5 text-center">
        <input type="hidden" name="next" value={next} />
        <button
          type="submit"
          className="text-sm font-semibold text-bh-text-secondary underline-offset-4 hover:text-bh-text hover:underline"
        >
          Not you? Use a different account
        </button>
      </form>
    </div>
  );
}
