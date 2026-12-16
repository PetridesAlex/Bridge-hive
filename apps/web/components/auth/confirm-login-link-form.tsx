'use client';

import { ArrowRight, Loader2 } from 'lucide-react';
import { useActionState } from 'react';

import {
  confirmLoginLinkAction,
  type LoginVerificationActionState,
} from '@/app/actions/login-verification';
import { secureAuthPrimaryClass } from '@/components/auth/secure-auth-shell';

const initial: LoginVerificationActionState = {};

export function ConfirmLoginLinkForm({
  tokenHash,
  next,
}: {
  tokenHash: string;
  next: string;
}) {
  const [state, formAction, pending] = useActionState(confirmLoginLinkAction, initial);

  return (
    <form action={formAction} className="mt-8">
      <input type="hidden" name="token_hash" value={tokenHash} />
      <input type="hidden" name="next" value={next} />
      <button type="submit" disabled={pending} className={secureAuthPrimaryClass}>
        {pending ? <Loader2 className="relative h-4 w-4 animate-spin" aria-hidden /> : null}
        <span className="relative">{pending ? 'Signing you in…' : 'Yes, it was me — sign in'}</span>
        {!pending ? <ArrowRight className="relative h-4 w-4" aria-hidden /> : null}
      </button>
      {state.error ? (
        <p
          className="mt-3 rounded-xl border border-bh-danger/30 bg-bh-danger-soft px-3.5 py-2.5 text-sm font-medium text-bh-danger"
          role="alert"
        >
          {state.error}
        </p>
      ) : null}
    </form>
  );
}
