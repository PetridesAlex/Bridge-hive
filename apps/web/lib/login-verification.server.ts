import 'server-only';

import type { User } from '@supabase/supabase-js';
import { cookies, headers } from 'next/headers';
import { cache } from 'react';

import { buildLoginVerificationEmail } from '@/lib/email/login-verification';
import { sendResendEmail } from '@/lib/email/resend';
import {
  describeDevice,
  describeLocation,
  isAdminLoginNext,
  isEmailVerifiedAccessToken,
  LOGIN_VERIFY_CONFIRM_PATH,
  LOGIN_VERIFY_RESEND_COOLDOWN_SEC,
  LOGIN_VERIFY_SENT_COOKIE,
  loginVerifyUrl,
} from '@/lib/login-verification';
import { createServiceRoleClient } from '@/lib/supabase/admin';
import { getAppPublicUrl } from '@/lib/supabase/env';
import { createClient } from '@/lib/supabase/server';

export type LoginVerificationState =
  | { user: null; verified: false; accessToken: null }
  | { user: User; verified: boolean; accessToken: string | null };

export const getLoginVerificationState = cache(
  async function getLoginVerificationState(): Promise<LoginVerificationState> {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return { user: null, verified: false, accessToken: null };

    const {
      data: { session },
    } = await supabase.auth.getSession();
    const accessToken = session?.access_token ?? null;
    return { user, verified: isEmailVerifiedAccessToken(accessToken), accessToken };
  },
);

export async function loginVerifyCooldownRemainingSec(): Promise<number> {
  const store = await cookies();
  const sentAt = Number(store.get(LOGIN_VERIFY_SENT_COOKIE)?.value ?? '');
  if (!Number.isFinite(sentAt) || sentAt <= 0) return 0;
  const elapsed = Math.floor(Date.now() / 1000) - sentAt;
  return Math.max(0, LOGIN_VERIFY_RESEND_COOLDOWN_SEC - elapsed);
}

export async function hasSentLoginVerification(): Promise<boolean> {
  const store = await cookies();
  return Boolean(store.get(LOGIN_VERIFY_SENT_COOKIE)?.value);
}

export async function clearLoginVerificationCookie(): Promise<void> {
  const store = await cookies();
  store.set(LOGIN_VERIFY_SENT_COOKIE, '', { path: '/', maxAge: 0 });
}

/**
 * Issues a single-use Supabase email token (never sent by Supabase itself) and
 * delivers it through Resend as both a confirm link and a typed code.
 */
export async function sendLoginVerificationEmail(params: {
  email: string;
  next: string;
}): Promise<{ ok: boolean }> {
  const admin = createServiceRoleClient();
  const { data, error } = await admin.auth.admin.generateLink({
    type: 'magiclink',
    email: params.email,
  });
  const hashedToken = data?.properties?.hashed_token;
  const code = data?.properties?.email_otp;
  if (error || !hashedToken || !code) {
    console.warn('[login-verification] could not issue token:', error?.message);
    return { ok: false };
  }

  const h = await headers();
  const origin = getAppPublicUrl({
    requestHost: h.get('x-forwarded-host') ?? h.get('host'),
    requestProto: h.get('x-forwarded-proto'),
  });
  const confirmUrl = `${origin}${LOGIN_VERIFY_CONFIRM_PATH}?${new URLSearchParams({
    token_hash: hashedToken,
    next: params.next,
  }).toString()}`;

  const { data: profile } = data.user
    ? await admin.from('profiles').select('full_name').eq('id', data.user.id).maybeSingle()
    : { data: null };
  const metadataName = data.user?.user_metadata?.full_name;
  const fullName =
    profile?.full_name || (typeof metadataName === 'string' ? metadataName : null);
  const message = buildLoginVerificationEmail({
    origin,
    confirmUrl,
    code,
    portalLabel: isAdminLoginNext(params.next) ? 'Admin console' : 'Organization portal',
    requestedAt: new Date(),
    accountEmail: params.email,
    recipientName: fullName,
    device: describeDevice(h.get('user-agent')),
    location: describeLocation(h.get('x-vercel-ip-city'), h.get('x-vercel-ip-country')),
  });

  const result = await sendResendEmail({ to: params.email, ...message });
  if (!result.ok) {
    console.warn('[login-verification] email failed:', result.error);
    return { ok: false };
  }

  const store = await cookies();
  store.set(LOGIN_VERIFY_SENT_COOKIE, String(Math.floor(Date.now() / 1000)), {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 60,
  });
  return { ok: true };
}

/** Sends the email after a password sign-in and returns where to send the user. */
export async function beginLoginVerification(params: {
  email: string;
  next: string;
}): Promise<string> {
  const { ok } = await sendLoginVerificationEmail(params);
  return loginVerifyUrl(params.next, ok ? undefined : { error: 'send_failed' });
}

/** Best-effort server-side revoke of the password-only session being replaced. */
export async function revokeSession(accessToken: string | null): Promise<void> {
  if (!accessToken) return;
  try {
    await createServiceRoleClient().auth.admin.signOut(accessToken, 'local');
  } catch {
    // The replacement session is already in place; an orphaned password-only
    // session has no organization or admin access.
  }
}
