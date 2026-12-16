'use server';

import { redirect } from 'next/navigation';

import {
  isAdminLoginNext,
  isPlausibleLoginCode,
  maskEmail,
  normalizeLoginCode,
  safeLoginNext,
} from '@/lib/login-verification';
import {
  clearLoginVerificationCookie,
  getLoginVerificationState,
  loginVerifyCooldownRemainingSec,
  revokeSession,
  sendLoginVerificationEmail,
} from '@/lib/login-verification.server';
import { createClient } from '@/lib/supabase/server';

export type LoginVerificationActionState = {
  error?: string;
  notice?: string;
  /** Masked recipient of the latest resend. */
  sentTo?: string;
  sentAt?: number;
};

const EXPIRED_MESSAGE =
  'That code or link is invalid or has expired. Request a new email and try again.';

export async function verifyLoginCodeAction(
  _prev: LoginVerificationActionState,
  formData: FormData,
): Promise<LoginVerificationActionState> {
  const next = safeLoginNext(String(formData.get('next') ?? ''));
  const code = normalizeLoginCode(String(formData.get('code') ?? ''));

  if (!isPlausibleLoginCode(code)) {
    return { error: 'Enter the code from your email.' };
  }

  const state = await getLoginVerificationState();
  if (!state.user?.email) {
    redirect(isAdminLoginNext(next) ? '/admin/sign-in' : '/sign-in');
  }
  if (state.verified) {
    redirect(next);
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({
    email: state.user.email,
    token: code,
    type: 'email',
  });
  if (error) {
    return { error: EXPIRED_MESSAGE };
  }

  await revokeSession(state.accessToken);
  await clearLoginVerificationCookie();
  redirect(next);
}

/** Explicit POST only — the confirm page GET must never consume the token. */
export async function confirmLoginLinkAction(
  _prev: LoginVerificationActionState,
  formData: FormData,
): Promise<LoginVerificationActionState> {
  const next = safeLoginNext(String(formData.get('next') ?? ''));
  const tokenHash = String(formData.get('token_hash') ?? '').trim();
  if (!tokenHash) {
    return { error: EXPIRED_MESSAGE };
  }

  const state = await getLoginVerificationState();
  const supabase = await createClient();
  const { data, error } = await supabase.auth.verifyOtp({
    token_hash: tokenHash,
    type: 'email',
  });
  if (error || !data.user) {
    return { error: EXPIRED_MESSAGE };
  }

  if (state.user && !state.verified) {
    await revokeSession(state.accessToken);
  }
  await clearLoginVerificationCookie();
  redirect(next);
}

export async function resendLoginVerificationAction(
  _prev: LoginVerificationActionState,
  formData: FormData,
): Promise<LoginVerificationActionState> {
  const next = safeLoginNext(String(formData.get('next') ?? ''));

  const state = await getLoginVerificationState();
  if (!state.user?.email) {
    redirect(isAdminLoginNext(next) ? '/admin/sign-in' : '/sign-in');
  }
  if (state.verified) {
    redirect(next);
  }

  const wait = await loginVerifyCooldownRemainingSec();
  if (wait > 0) {
    return { error: `Please wait ${wait} seconds before requesting another email.` };
  }

  const { ok } = await sendLoginVerificationEmail({ email: state.user.email, next });
  if (!ok) {
    return { error: 'We could not send the email. Please try again in a moment.' };
  }
  return {
    notice: 'New confirmation email sent',
    sentTo: maskEmail(state.user.email),
    sentAt: Date.now(),
  };
}

export async function cancelLoginVerificationAction(formData: FormData): Promise<void> {
  const next = safeLoginNext(String(formData.get('next') ?? ''));
  try {
    const supabase = await createClient();
    await supabase.auth.signOut({ scope: 'local' });
  } catch {
    // Session may already be gone; still return to sign-in.
  }
  await clearLoginVerificationCookie();
  redirect(isAdminLoginNext(next) ? '/admin/sign-in' : '/sign-in');
}
