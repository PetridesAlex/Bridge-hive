'use client';

import { ArrowRight, Loader2, Mail, MailCheck } from 'lucide-react';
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
function ResendNotice({ title, sentTo }: { title: string; sentTo?: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="bh-fade-up relative mt-3 overflow-hidden rounded-2xl bg-gradient-to-br from-[#0b2a43] via-[#0e4a63] to-[#0f6f7d] p-4 text-white shadow-[0_14px_32px_rgba(7,29,48,0.28)] ring-1 ring-white/10"
    >
      <span aria-hidden className="bh-org-topbar-mesh pointer-events-none absolute inset-0 opacity-90" />
      <span
        aria-hidden
        className="bh-org-topbar-line pointer-events-none absolute inset-x-0 top-0 h-[3px]"
      />
      <div className="relative flex items-start gap-3">
        <span className="relative mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/10 text-bh-honey ring-1 ring-white/15">
          <span aria-hidden className="absolute inset-0 animate-ping rounded-xl bg-bh-honey/20 [animation-iteration-count:2]" />
          <MailCheck className="relative h-[18px] w-[18px]" aria-hidden />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-semibold tracking-tight">{title}</p>
          <p className="mt-1 text-[13px] leading-5 text-white/75">
            {sentTo ? (
              <>
                Check <span className="font-semibold text-white">{sentTo}</span>.{' '}
              </>
            ) : null}
            Use the link or code from this latest email — any earlier ones have
            stopped working.
          </p>
          <p className="mt-2 text-xs text-white/55">
            Can take up to a minute to arrive. Not there? Check your Junk folder.
          </p>
        </div>
      </div>
    </div>
  );
}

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
          <ResendNotice
            key={resendState.sentAt}
            title={resendState.notice}
            sentTo={resendState.sentTo}
          />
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
