import type { Session, User } from '@supabase/supabase-js';
import type { Tables } from '@bridge-hive/supabase-types';
import {
  classifyWorkerSignUpResponse,
  DEFAULT_WORKER_SIGNUP_CONFIRM_NEXT,
  buildAuthConfirmRedirectTo,
  friendlyWorkerPasswordUpdateError,
  isWorkerRole,
  mapWorkerRecoveryRequestResult,
  normalizeWorkerRecoveryEmail,
  isWorkerRecoveryDeepLinkCandidate,
  parseWorkerRecoveryUrl,
  validateWorkerRecoveryPassword,
  workerExistingAccountMessage,
  workerRecoveryNativeFallbackRedirectTo,
  workerRecoveryRedirectToOrFallback,
  workerRecoveryUrlErrorMessage,
  WORKER_ROLE_LABELS,
  WORKER_ROLE_LABELS_EL,
  type WorkerRole,
} from '@bridge-hive/domain';
import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { Platform } from 'react-native';

import { i18n } from '@/i18n';
import { clearAvatarUrlCache } from '@/lib/avatar';
import { signInWithAppleNative } from '@/lib/apple-auth';
import { syncGuideSessionUser } from '@/lib/guide/session';
import { homeRouteForWorker } from '@/lib/home-route';
import { deactivateCurrentPushDevice } from '@/lib/push/client';
import { createSessionFromUrl, signInWithGoogleOAuth } from '@/lib/oauth';
import {
  clearAllWorkerRecoveryState,
  clearPendingRecovery,
  getPendingRecoveryError,
  getPendingRecoveryTokenHash,
  isWorkerRecoverySessionActive,
  markWorkerRecoverySessionActive,
  setPendingRecoveryError,
  setPendingRecoveryTokenHash,
} from '@/lib/pending-recovery';
import { supabase } from '@/lib/supabase';

export type Profile = Tables<'profiles'>;
export type WorkerProfile = Tables<'worker_profiles'>;

export type WorkerSignUpInput = {
  email: string;
  password: string;
  fullName: string;
  phone: string;
  workerRole: WorkerRole;
  bio?: string;
};

export type WorkerSignUpResult = {
  error?: string;
  needsEmailConfirm?: boolean;
  existingAccount?: boolean;
};

type AuthContextValue = {
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  workerProfile: WorkerProfile | null;
  loading: boolean;
  isVerified: boolean;
  /** Server flag only — never set from client storage or deep links. */
  isAppReviewDemo: boolean;
  /**
   * Server flag only — authorizes Stripe sandbox payment functions/tables.
   * Never granted by client env, email match, or publishable key prefix alone.
   */
  isPaymentSandboxTester: boolean;
  /** Verified worker OR App Review demo — may enter dashboard shell. */
  canAccessWorkerShell: boolean;
  /** Verified and not demo — may claim shifts / pay invoices. */
  canPerformLiveMarketplaceActions: boolean;
  isWorker: boolean;
  accountRejectionReason: string | null;
  homeRoute: string;
  firstName: string;
  roleLabel: string;
  /** True when cold-start session/profile hydrate failed (no sensitive details). */
  bootstrapError: boolean;
  retryBootstrap: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<{ error?: string }>;
  signInWithGoogle: () => Promise<{ error?: string; cancelled?: boolean }>;
  signInWithApple: () => Promise<{ error?: string; cancelled?: boolean }>;
  /** Google account was chosen and the session/profile are still being established. */
  googleSignInCompleting: boolean;
  signUpWorker: (input: WorkerSignUpInput) => Promise<WorkerSignUpResult>;
  resendSignupConfirmation: (email: string) => Promise<{ error?: string }>;
  resetPassword: (
    email: string,
  ) => Promise<{ error?: string; message?: string }>;
  updatePassword: (password: string) => Promise<{ error?: string }>;
  confirmRecoveryOtp: () => Promise<{ error?: string }>;
  consumePendingRecoveryLink: () =>
    | { kind: 'pending' }
    | { kind: 'invalid'; message: string }
    | null;
  completeWorkerRoleSetup: (input: {
    workerRole: WorkerRole;
    fullName: string;
    phone: string;
  }) => Promise<{ error?: string }>;
  submitForReview: () => Promise<{ error?: string }>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

function firstNameFromFullName(fullName: string | null | undefined): string {
  if (!fullName?.trim()) return 'there';
  return fullName.trim().split(/\s+/)[0] ?? 'there';
}

function workerRoleFromUser(user: User): WorkerRole | null {
  const raw = user.user_metadata?.worker_role;
  if (isWorkerRole(raw)) return raw;
  return null;
}

function friendlyAuthError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes('already registered') || lower.includes('already been registered')) {
    return 'An account with this email already exists. Sign in or reset your password.';
  }
  if (lower.includes('user already')) {
    return 'An account with this email already exists. Sign in or reset your password.';
  }
  if (lower.includes('rate') || lower.includes('too many') || lower.includes('security purposes')) {
    return 'Please wait a moment before requesting another email.';
  }
  return message;
}

function friendlyRpcError(message: string): string {
  const upper = message.toUpperCase();
  if (upper.includes('MISSING_REQUIRED_CREDENTIAL')) {
    return 'Upload every required document before submitting for review.';
  }
  if (upper.includes('CREDENTIAL_NOT_READY')) {
    return 'Correct rejected documents before submitting for review.';
  }
  if (upper.includes('PACKAGE_NOT_SUBMITTABLE')) {
    return 'This package cannot be submitted in its current status.';
  }
  if (upper.includes('WORKER_ROLE_REQUIRED') || upper.includes('WORKER_PROFILE_REQUIRED')) {
    return 'Finish Account Setup (choose your role) before submitting.';
  }
  if (upper.includes('ACCOUNT_NOT_ACTIVE')) {
    return 'Your account is not active. Contact support.';
  }
  if (upper.includes('COULD NOT FIND THE FUNCTION') || upper.includes('PGRST202')) {
    return 'Package submit is not available on this environment yet. Ask support to apply migration 024.';
  }
  return message;
}

function workerAppRedirectTo(path: string): string {
  const relative = path.replace(/^\//, '');
  try {
    return Linking.createURL(relative);
  } catch {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      return `${window.location.origin}/${relative}`;
    }
    return `bridgehive://${relative}`;
  }
}

/** Web origin used in Auth emails (`/auth/confirm?next=…`). Required when Reset Password template uses RedirectTo. */
function workerWebAppOrigin(): string | null {
  const raw = process.env.EXPO_PUBLIC_WEB_APP_URL?.trim();
  if (!raw) return null;
  try {
    return new URL(raw).origin;
  } catch {
    return null;
  }
}

function workerSignupConfirmRedirectTo(): string {
  const webOrigin = workerWebAppOrigin();
  if (webOrigin) {
    return buildAuthConfirmRedirectTo(webOrigin, DEFAULT_WORKER_SIGNUP_CONFIRM_NEXT);
  }
  return workerAppRedirectTo(DEFAULT_WORKER_SIGNUP_CONFIRM_NEXT);
}

function workerRecoveryRedirectTo(): string {
  // Native fallback must already include `?source=recovery` so the shared
  // Reset Password template can append `&token_hash=…&type=recovery` safely.
  const nativeFallback = workerRecoveryNativeFallbackRedirectTo();
  return workerRecoveryRedirectToOrFallback({
    webAppUrl: process.env.EXPO_PUBLIC_WEB_APP_URL,
    nativeFallback,
    mode: __DEV__ ? 'development' : 'production',
  });
}

/**
 * Accept only expected Bridge Hive recovery URLs. Store token_hash in memory.
 * Never logs the URL or token. Ignores OAuth callback URLs and unrelated
 * launches (e.g. Expo Metro `exp://`), which must not open reset-password.
 */
function ingestRecoveryDeepLink(url: string | null): void {
  if (!url || url.includes('auth/callback')) return;
  if (!isWorkerRecoveryDeepLinkCandidate(url)) return;
  const parsed = parseWorkerRecoveryUrl(url, { allowDevLoopback: __DEV__ });
  if (!parsed.ok) {
    if (parsed.reason === 'oauth_callback') return;
    setPendingRecoveryError(workerRecoveryUrlErrorMessage(parsed.reason));
    try {
      router.replace('/auth/worker/reset-password');
    } catch {
      // Router may not be mounted yet on cold start; reset screen still syncs.
    }
    return;
  }
  setPendingRecoveryTokenHash(parsed.tokenHash);
  try {
    router.replace('/auth/worker/reset-password');
  } catch {
    // Router may not be mounted yet on cold start.
  }
}

async function bootstrapWorkerProfile(user: User): Promise<WorkerProfile | null> {
  const role = workerRoleFromUser(user);
  const bio =
    typeof user.user_metadata?.bio === 'string' ? user.user_metadata.bio : null;

  const { data: rpcData, error: rpcError } = await supabase.rpc(
    'ensure_my_worker_profile',
    {
      p_worker_role: role ?? undefined,
      p_bio: bio ?? undefined,
    },
  );

  if (!rpcError && rpcData) {
    return rpcData as WorkerProfile;
  }

  if (!role) return null;

  const { data: inserted, error: insertError } = await supabase
    .from('worker_profiles')
    .insert({
      user_id: user.id,
      worker_role: role,
      bio: bio?.trim() || null,
      onboarding_status: 'in_progress',
    })
    .select('*')
    .maybeSingle();

  if (!insertError && inserted) return inserted;

  const { data: existing } = await supabase
    .from('worker_profiles')
    .select('*')
    .eq('user_id', user.id)
    .maybeSingle();

  return existing ?? null;
}

async function loadAuthBundle(user: User): Promise<{
  profile: Profile | null;
  workerProfile: WorkerProfile | null;
  accountRejectionReason: string | null;
}> {
  const { data: profile } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .maybeSingle();

  let { data: workerProfile } = await supabase
    .from('worker_profiles')
    .select('*')
    .eq('user_id', user.id)
    .maybeSingle();

  if (workerProfile) {
    return { profile, workerProfile, accountRejectionReason: null };
  }

  const { data: orgMembership } = await supabase
    .from('organization_members')
    .select('id')
    .eq('user_id', user.id)
    .eq('status', 'active')
    .maybeSingle();

  if (orgMembership) {
    return {
      profile,
      workerProfile: null,
      accountRejectionReason:
        'This account is registered as an organization. Please use the Bridge Hive web portal.',
    };
  }

  const { data: platformAdmin } = await supabase
    .from('platform_admin_roles')
    .select('role')
    .eq('user_id', user.id)
    .maybeSingle();

  if (platformAdmin) {
    return {
      profile,
      workerProfile: null,
      accountRejectionReason:
        'Platform admin accounts cannot use the worker app. Please use the web portal.',
    };
  }

  workerProfile = await bootstrapWorkerProfile(user);
  return { profile, workerProfile, accountRejectionReason: null };
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [workerProfile, setWorkerProfile] = useState<WorkerProfile | null>(null);
  const [accountRejectionReason, setAccountRejectionReason] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [bootstrapError, setBootstrapError] = useState(false);
  const [googleSignInCompleting, setGoogleSignInCompleting] = useState(false);
  /** User id whose profile bundle is fully loaded — prevents choose-role flash after login. */
  const [bundleUserId, setBundleUserId] = useState<string | null>(null);

  const hydrate = useCallback(async (next: Session | null) => {
    if (!next?.user) {
      setSession(null);
      setProfile(null);
      setWorkerProfile(null);
      setAccountRejectionReason(null);
      setBundleUserId(null);
      return;
    }
    // Publish session immediately, but keep routing in a loading state until the
    // worker profile bundle matches this user (see `authLoading` below).
    setSession(next);
    const bundle = await loadAuthBundle(next.user);
    setProfile(bundle.profile);
    setWorkerProfile(bundle.workerProfile);
    setAccountRejectionReason(bundle.accountRejectionReason);
    setBundleUserId(next.user.id);
  }, []);

  const retryBootstrap = useCallback(async () => {
    setBootstrapError(false);
    setLoading(true);
    try {
      const { data, error } = await supabase.auth.getSession();
      if (error) {
        setBootstrapError(true);
        return;
      }
      await hydrate(data.session);
    } catch {
      // Never log session tokens or profile details.
      setBootstrapError(true);
    } finally {
      setLoading(false);
    }
  }, [hydrate]);

  useEffect(() => {
    syncGuideSessionUser(session?.user?.id ?? null);
  }, [session?.user?.id]);

  useEffect(() => {
    let mounted = true;

    void (async () => {
      try {
        const { data, error } = await supabase.auth.getSession();
        if (!mounted) return;
        if (error) {
          setBootstrapError(true);
          return;
        }
        await hydrate(data.session);
      } catch {
        if (mounted) setBootstrapError(true);
      } finally {
        if (mounted) setLoading(false);
      }
    })();

    const { data: sub } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      void (async () => {
        try {
          await hydrate(nextSession);
          if (mounted) setBootstrapError(false);
        } catch {
          if (mounted) setBootstrapError(true);
        } finally {
          if (mounted) setLoading(false);
        }
      })();
    });

    // Cold/warm deep links on native only.
    // OAuth: auth/callback → createSessionFromUrl (never verify recovery OTP here).
    // Recovery: token_hash + type=recovery → in-memory pending for explicit confirm.
    let linkSub: { remove: () => void } | undefined;
    if (Platform.OS !== 'web') {
      const handleUrl = (url: string | null) => {
        if (!url) return;
        if (url.includes('auth/callback')) {
          void createSessionFromUrl(url);
          return;
        }
        ingestRecoveryDeepLink(url);
      };
      void Linking.getInitialURL().then(handleUrl);
      linkSub = Linking.addEventListener('url', ({ url }) => handleUrl(url));
    }

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
      linkSub?.remove();
    };
  }, [hydrate]);

  const signIn = useCallback(
    async (email: string, password: string) => {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });
      if (error) return { error: friendlyAuthError(error.message) };
      // Publish session immediately and hydrate in the background so login can
      // enter the workspace without waiting on profile round-trips.
      if (data.session) {
        void hydrate(data.session);
      }
      return {};
    },
    [hydrate],
  );

  const signInWithGoogle = useCallback(async () => {
    try {
      const result = await signInWithGoogleOAuth(() => setGoogleSignInCompleting(true));
      if (!result.error && !result.cancelled) {
        const { data } = await supabase.auth.getSession();
        if (data.session) setSession(data.session);
      }
      return result;
    } finally {
      setGoogleSignInCompleting(false);
    }
  }, []);

  const signInWithApple = useCallback(async () => {
    const result = await signInWithAppleNative();
    if (!result.error && !result.cancelled) {
      const { data } = await supabase.auth.getSession();
      if (data.session) setSession(data.session);
    }
    return result;
  }, []);

  const signUpWorker = useCallback(async (input: WorkerSignUpInput) => {
    const fullName = input.fullName.trim();
    const phone = input.phone.trim();
    const emailRedirectTo = workerSignupConfirmRedirectTo();
    const { data, error } = await supabase.auth.signUp({
      email: input.email.trim().toLowerCase(),
      password: input.password,
      options: {
        emailRedirectTo,
        data: {
          full_name: fullName,
          phone,
          worker_role: input.workerRole,
          bio: input.bio?.trim() || null,
        },
      },
    });

    const outcome = classifyWorkerSignUpResponse({
      errorMessage: error ? friendlyAuthError(error.message) : null,
      hasUser: Boolean(data.user),
      hasSession: Boolean(data.session),
      identitiesCount: data.user?.identities?.length ?? null,
    });

    if (outcome.kind === 'error') {
      return { error: outcome.message };
    }
    if (outcome.kind === 'existing_account') {
      return { existingAccount: true, error: workerExistingAccountMessage() };
    }

    const userId = data.session?.user?.id ?? data.user?.id;
    if (userId && data.session) {
      await supabase
        .from('profiles')
        .update({
          full_name: fullName,
          phone,
        })
        .eq('id', userId);

      const { error: workerError } = await supabase.from('worker_profiles').insert({
        user_id: userId,
        worker_role: input.workerRole,
        bio: input.bio?.trim() || null,
        onboarding_status: 'in_progress',
      });

      if (workerError) {
        const lower = workerError.message.toLowerCase();
        if (!lower.includes('duplicate') && !lower.includes('unique')) {
          return { error: workerError.message };
        }
      }
    }

    if (outcome.kind === 'needs_email_confirm') {
      return { needsEmailConfirm: true };
    }
    return {};
  }, []);

  const resendSignupConfirmation = useCallback(async (email: string) => {
    const normalized = email.trim().toLowerCase();
    if (!normalized || !normalized.includes('@')) {
      return { error: 'Enter a valid email address to resend confirmation.' };
    }
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email: normalized,
      options: {
        emailRedirectTo: workerSignupConfirmRedirectTo(),
      },
    });
    if (error) return { error: friendlyAuthError(error.message) };
    return {};
  }, []);

  const resetPassword = useCallback(async (email: string) => {
    const normalized = normalizeWorkerRecoveryEmail(email);
    const { error } = await supabase.auth.resetPasswordForEmail(normalized, {
      redirectTo: workerRecoveryRedirectTo(),
    });
    const mapped = mapWorkerRecoveryRequestResult({
      providerErrorMessage: error?.message ?? null,
    });
    if (!mapped.success) {
      return { error: mapped.error };
    }
    return { message: mapped.message };
  }, []);

  const consumePendingRecoveryLink = useCallback(() => {
    const err = getPendingRecoveryError();
    if (err) {
      return { kind: 'invalid' as const, message: err };
    }
    if (getPendingRecoveryTokenHash()) {
      return { kind: 'pending' as const };
    }
    return null;
  }, []);

  const confirmRecoveryOtp = useCallback(async () => {
    const tokenHash = getPendingRecoveryTokenHash();
    if (!tokenHash) {
      return {
        error: 'This reset link is invalid. Request a new password reset email.',
      };
    }
    const { data, error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type: 'recovery',
    });
    if (error || !data.session) {
      const msg = (error?.message ?? '').toLowerCase();
      if (msg.includes('expired') || msg.includes('otp')) {
        clearAllWorkerRecoveryState();
        return {
          error: 'This reset link has expired. Request a new password reset email.',
        };
      }
      clearAllWorkerRecoveryState();
      return {
        error: 'This reset link is no longer valid. Request a new password reset email.',
      };
    }
    markWorkerRecoverySessionActive();
    // Drop token from memory after successful explicit verification.
    clearPendingRecovery();
    try {
      router.replace('/auth/worker/reset-password');
    } catch {
      // Navigation already on reset-password.
    }
    return {};
  }, []);

  const updatePassword = useCallback(async (password: string) => {
    if (!isWorkerRecoverySessionActive()) {
      return {
        error: 'This reset link is no longer valid. Request a new password reset email.',
      };
    }
    const policy = validateWorkerRecoveryPassword({
      password,
      confirm: password,
    });
    if (!policy.ok) {
      return { error: policy.error };
    }
    const { error } = await supabase.auth.updateUser({ password });
    if (error) {
      return { error: friendlyWorkerPasswordUpdateError(error.message) };
    }
    return {};
  }, []);

  const completeWorkerRoleSetup = useCallback(
    async (input: { workerRole: WorkerRole; fullName: string; phone: string }) => {
      if (!session?.user) return { error: 'Not signed in' };
      const fullName = input.fullName.trim();
      const phone = input.phone.trim();
      if (!fullName) return { error: 'Enter your full name.' };
      if (phone.replace(/\D/g, '').length < 8) {
        return { error: 'Enter a valid phone number including country code.' };
      }

      await supabase
        .from('profiles')
        .update({ full_name: fullName, phone })
        .eq('id', session.user.id);

      await supabase.auth.updateUser({
        data: {
          full_name: fullName,
          phone,
          worker_role: input.workerRole,
        },
      });

      const { data, error } = await supabase.rpc('ensure_my_worker_profile', {
        p_worker_role: input.workerRole,
        p_bio: undefined,
      });

      if (error) {
        // Fallback when 024 is not on hosted yet.
        const { error: insertError } = await supabase.from('worker_profiles').insert({
          user_id: session.user.id,
          worker_role: input.workerRole,
          onboarding_status: 'in_progress',
        });
        if (insertError) {
          const lower = insertError.message.toLowerCase();
          if (!lower.includes('duplicate') && !lower.includes('unique')) {
            return { error: insertError.message };
          }
        }
      } else if (data) {
        setWorkerProfile(data as WorkerProfile);
      }

      await hydrate(session);
      return {};
    },
    [session, hydrate],
  );

  const submitForReview = useCallback(async () => {
    if (!session?.user) return { error: 'Not signed in' };

    const { data, error } = await supabase.rpc('submit_worker_verification_package');
    if (error) {
      return { error: friendlyRpcError(error.message) };
    }

    // Package RPC only advances required types. Also submit optional pending
    // items with a payload (e.g. CV) so they enter admin review together.
    const { data: optionalPending } = await supabase
      .from('credentials')
      .select('id, status, storage_path, text_value, has_text_value')
      .eq('worker_id', session.user.id)
      .eq('status', 'pending');

    for (const row of optionalPending ?? []) {
      const hasFile = Boolean(row.storage_path);
      const hasText =
        typeof row.has_text_value === 'boolean'
          ? row.has_text_value
          : Boolean(row.text_value?.trim());
      if (!hasFile && !hasText) continue;
      const submitted = await supabase.rpc('submit_credential_for_review', {
        p_credential_id: row.id,
      });
      if (submitted.error) {
        return { error: friendlyRpcError(submitted.error.message) };
      }
    }

    if (data) {
      setWorkerProfile(data as WorkerProfile);
    } else {
      await hydrate(session);
    }
    return {};
  }, [session, hydrate]);

  const signOut = useCallback(async () => {
    syncGuideSessionUser(null);
    try {
      await deactivateCurrentPushDevice();
    } catch {
      // Ending the session still proceeds when the device token cannot be cleared.
    }
    clearAvatarUrlCache();
    clearAllWorkerRecoveryState();
    await supabase.auth.signOut();
    setSession(null);
    setProfile(null);
    setWorkerProfile(null);
    setAccountRejectionReason(null);
    setBundleUserId(null);
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!session?.user) return;
    await hydrate(session);
  }, [session, hydrate]);

  const isVerified = workerProfile?.verification_status === 'verified';
  const isAppReviewDemo = Boolean(workerProfile?.is_app_review_demo);
  const isPaymentSandboxTester = Boolean(
    (workerProfile as { is_payment_sandbox_tester?: boolean } | null)
      ?.is_payment_sandbox_tester,
  );
  const canAccessWorkerShell = isVerified || isAppReviewDemo;
  const canPerformLiveMarketplaceActions = isVerified && !isAppReviewDemo;
  const isWorker = Boolean(workerProfile);
  const homeRoute = homeRouteForWorker({
    hasSession: Boolean(session),
    workerProfile,
    accountRejectionReason,
  });
  const firstName = firstNameFromFullName(profile?.full_name);
  const roleLabels = i18n.locale === 'el' ? WORKER_ROLE_LABELS_EL : WORKER_ROLE_LABELS;
  const roleLabel =
    workerProfile?.worker_role && isWorkerRole(workerProfile.worker_role)
      ? roleLabels[workerProfile.worker_role]
      : i18n.t('roles.worker');
  // Session can arrive before worker_profiles finishes loading. Treat that gap as
  // loading so routing never briefly resolves to choose-role for existing workers.
  const bundleReady = !session?.user || bundleUserId === session.user.id;
  const authLoading = loading || !bundleReady;

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      user: session?.user ?? null,
      profile,
      workerProfile,
      loading: authLoading,
      isVerified,
      isAppReviewDemo,
      isPaymentSandboxTester,
      canAccessWorkerShell,
      canPerformLiveMarketplaceActions,
      isWorker,
      accountRejectionReason,
      homeRoute,
      firstName,
      roleLabel,
      bootstrapError,
      retryBootstrap,
      signIn,
      signInWithGoogle,
      signInWithApple,
      googleSignInCompleting,
      signUpWorker,
      resendSignupConfirmation,
      resetPassword,
      updatePassword,
      confirmRecoveryOtp,
      consumePendingRecoveryLink,
      completeWorkerRoleSetup,
      submitForReview,
      signOut,
      refreshProfile,
    }),
    [
      session,
      profile,
      workerProfile,
      authLoading,
      isVerified,
      isAppReviewDemo,
      isPaymentSandboxTester,
      canAccessWorkerShell,
      canPerformLiveMarketplaceActions,
      isWorker,
      accountRejectionReason,
      homeRoute,
      firstName,
      roleLabel,
      bootstrapError,
      retryBootstrap,
      signIn,
      signInWithGoogle,
      signInWithApple,
      googleSignInCompleting,
      signUpWorker,
      resendSignupConfirmation,
      resetPassword,
      updatePassword,
      confirmRecoveryOtp,
      consumePendingRecoveryLink,
      completeWorkerRoleSetup,
      submitForReview,
      signOut,
      refreshProfile,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
