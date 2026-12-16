import { ArrowLeft } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';

import { ConfirmLoginLinkForm } from '@/components/auth/confirm-login-link-form';
import {
  SecureAuthShell as Shell,
  secureAuthBodyClass,
  secureAuthSecondaryClass,
  secureAuthTitleClass,
} from '@/components/auth/secure-auth-shell';
import { isAdminLoginNext, safeLoginNext } from '@/lib/login-verification';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Confirm your sign-in | Bridge Hive',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

/**
 * GET must never consume the token.
 * Email scanners may hit this URL; only explicit POST verifies the link.
 */
export default async function ConfirmLoginLinkPage({
  searchParams,
}: {
  searchParams: Promise<{ token_hash?: string; next?: string }>;
}) {
  const params = await searchParams;
  const next = safeLoginNext(params.next);
  const admin = isAdminLoginNext(next);
  const tokenHash = typeof params.token_hash === 'string' ? params.token_hash : '';

  if (!tokenHash) {
    return (
      <Shell tone="danger" kicker="Sign-in confirmation">
        <h1 className={secureAuthTitleClass}>This link is no longer valid</h1>
        <p className={secureAuthBodyClass}>
          It may have expired, already been used, or been replaced by a newer
          email. Sign in again to get a new link.
        </p>
        <Link
          href={admin ? '/admin/sign-in' : '/sign-in'}
          className={`mt-8 ${secureAuthSecondaryClass}`}
        >
          <ArrowLeft className="h-4 w-4" aria-hidden />
          Back to sign in
        </Link>
      </Shell>
    );
  }

  return (
    <Shell kicker={admin ? 'Admin console' : 'Organization portal'} caption="Sign-in confirmation">
      <h1 className={secureAuthTitleClass}>Was this you?</h1>
      <p className={secureAuthBodyClass}>
        Confirm to finish signing in on this device. If you didn&apos;t just
        sign in to Bridge Hive, close this page and change your password.
      </p>
      <ConfirmLoginLinkForm tokenHash={tokenHash} next={next} />
    </Shell>
  );
}
