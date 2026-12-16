import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

import { VerifyLoginForm } from '@/components/auth/verify-login-form';
import {
  SecureAuthShell as Shell,
  secureAuthBodyClass,
  secureAuthTitleClass,
} from '@/components/auth/secure-auth-shell';
import { isAdminLoginNext, maskEmail, safeLoginNext } from '@/lib/login-verification';
import {
  getLoginVerificationState,
  hasSentLoginVerification,
  loginVerifyCooldownRemainingSec,
} from '@/lib/login-verification.server';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Confirm your sign-in | Bridge Hive',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

export default async function VerifyLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const params = await searchParams;
  const next = safeLoginNext(params.next);
  const admin = isAdminLoginNext(next);

  const state = await getLoginVerificationState();
  if (!state.user?.email) {
    redirect(admin ? '/admin/sign-in' : '/sign-in');
  }
  if (state.verified) {
    redirect(next);
  }

  const [sent, cooldownSec] = await Promise.all([
    hasSentLoginVerification(),
    loginVerifyCooldownRemainingSec(),
  ]);
  const sendFailed = params.error === 'send_failed';
  const masked = maskEmail(state.user.email);

  return (
    <Shell
      kicker={admin ? 'Admin console' : 'Organization portal'}
      caption="Sign-in confirmation"
    >
      <h1 className={secureAuthTitleClass}>Check your email</h1>
      <p className={secureAuthBodyClass}>
        {sent && !sendFailed ? (
          <>
            We sent a confirmation email to <strong>{masked}</strong>. Tap{' '}
            <strong>Yes, it was me</strong> in that email, or enter the code
            below.
          </>
        ) : (
          <>
            For your security, confirm this sign-in from your inbox. We&apos;ll
            email <strong>{masked}</strong> a link and a code.
          </>
        )}
      </p>
      <VerifyLoginForm
        next={next}
        sent={sent && !sendFailed}
        sendFailed={sendFailed}
        initialCooldownSec={cooldownSec}
      />
    </Shell>
  );
}
