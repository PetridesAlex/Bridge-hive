import * as AppleAuthentication from 'expo-apple-authentication';
import { Platform } from 'react-native';

import { supabase } from '@/lib/supabase';

const APPLE_SIGN_IN_FAILED = 'We could not finish Apple sign-in. Please try again.';
const APPLE_SIGN_IN_DISABLED =
  'Apple sign-in is not available right now. Please use email or Google.';

let appleInFlight = false;

export async function isAppleSignInAvailable(): Promise<boolean> {
  if (Platform.OS !== 'ios') return false;
  try {
    return await AppleAuthentication.isAvailableAsync();
  } catch {
    return false;
  }
}

/**
 * Native Sign in with Apple, exchanged for a Supabase session.
 * Apple only returns the user's name on the first authorization, and the
 * identity token never contains it, so it is saved to user metadata here.
 */
export async function signInWithAppleNative(): Promise<{
  error?: string;
  cancelled?: boolean;
  /** Single-use code the deletion function exchanges to revoke the Apple grant. */
  authorizationCode?: string;
}> {
  if (appleInFlight) {
    return { error: 'Apple sign-in is already in progress.' };
  }
  appleInFlight = true;

  try {
    const credential = await AppleAuthentication.signInAsync({
      requestedScopes: [
        AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
        AppleAuthentication.AppleAuthenticationScope.EMAIL,
      ],
    });

    if (!credential.identityToken) {
      return { error: APPLE_SIGN_IN_FAILED };
    }

    const { error } = await supabase.auth.signInWithIdToken({
      provider: 'apple',
      token: credential.identityToken,
    });

    if (error) {
      const lower = error.message.toLowerCase();
      if (lower.includes('provider') || lower.includes('disabled') || lower.includes('not enabled')) {
        return { error: APPLE_SIGN_IN_DISABLED };
      }
      return { error: APPLE_SIGN_IN_FAILED };
    }

    const fullName = credential.fullName
      ? AppleAuthentication.formatFullName(credential.fullName).trim()
      : '';
    if (fullName) {
      await supabase.auth.updateUser({ data: { full_name: fullName } }).catch(() => undefined);
    }

    return { authorizationCode: credential.authorizationCode ?? undefined };
  } catch (e) {
    if ((e as { code?: string } | null)?.code === 'ERR_REQUEST_CANCELED') {
      return { cancelled: true };
    }
    return { error: APPLE_SIGN_IN_FAILED };
  } finally {
    appleInFlight = false;
  }
}
