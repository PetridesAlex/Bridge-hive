import { safeAdminNext, safeOrgNext } from '@/lib/auth-redirect';

export const LOGIN_VERIFY_PATH = '/auth/verify-login';
export const LOGIN_VERIFY_CONFIRM_PATH = '/auth/verify-login/confirm';

/** Unix seconds of the last verification email sent to this browser. */
export const LOGIN_VERIFY_SENT_COOKIE = 'bh_login_verify_sent';
export const LOGIN_VERIFY_RESEND_COOLDOWN_SEC = 60;

/**
 * Supabase `amr` methods that prove control of the account mailbox.
 * Must stay in sync with public.is_login_email_verified().
 */
export const EMAIL_PROOF_AMR_METHODS: ReadonlySet<string> = new Set([
  'otp',
  'magiclink',
  'recovery',
  'invite',
]);

const VERIFIED_PATH_ROOTS = ['/dashboard', '/org', '/organisation', '/admin', '/api/admin'];

function decodeBase64Url(segment: string): string {
  const base64 = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

/**
 * Reads `amr` methods from an access token the caller has already validated
 * (e.g. via supabase.auth.getUser()). Does not verify the signature.
 */
export function readAccessTokenAmrMethods(
  accessToken: string | null | undefined,
): string[] {
  if (!accessToken) return [];
  const payload = accessToken.split('.')[1];
  if (!payload) return [];
  try {
    const claims = JSON.parse(decodeBase64Url(payload)) as { amr?: unknown };
    if (!Array.isArray(claims.amr)) return [];
    return claims.amr.flatMap((entry) => {
      const method = (entry as { method?: unknown } | null)?.method;
      return typeof method === 'string' ? [method] : [];
    });
  } catch {
    return [];
  }
}

export function isEmailVerifiedAccessToken(
  accessToken: string | null | undefined,
): boolean {
  return readAccessTokenAmrMethods(accessToken).some((m) =>
    EMAIL_PROOF_AMR_METHODS.has(m),
  );
}

/** Organization and admin surfaces that need an email-confirmed session. */
export function requiresLoginVerification(pathname: string): boolean {
  if (pathname === '/admin/sign-in') return false;
  return VERIFIED_PATH_ROOTS.some(
    (root) => pathname === root || pathname.startsWith(`${root}/`),
  );
}

export function isAdminLoginNext(next: string): boolean {
  const pathname = next.split('?')[0] ?? next;
  return pathname === '/admin' || pathname.startsWith('/admin/');
}

export function safeLoginNext(raw: string | null | undefined): string {
  const org = safeOrgNext(raw);
  return isAdminLoginNext(org) ? safeAdminNext(org) : org;
}

export function loginVerifyUrl(next: string, extra?: Record<string, string>): string {
  const params = new URLSearchParams({ next, ...extra });
  return `${LOGIN_VERIFY_PATH}?${params.toString()}`;
}

export function maskEmail(email: string): string {
  const [local, domain] = email.split('@');
  if (!local || !domain) return email;
  const visible = local.length <= 2 ? local.slice(0, 1) : local.slice(0, 2);
  return `${visible}${'•'.repeat(Math.max(1, Math.min(local.length - visible.length, 6)))}@${domain}`;
}

export function describeDevice(userAgent: string | null | undefined): string | null {
  if (!userAgent) return null;
  const ua = userAgent;
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /OPR\/|Opera/.test(ua)
      ? 'Opera'
      : /Firefox\/|FxiOS/.test(ua)
        ? 'Firefox'
        : /Chrome\/|CriOS/.test(ua)
          ? 'Chrome'
          : /Safari\//.test(ua)
            ? 'Safari'
            : null;
  const os = /iPhone|iPad|iPod/.test(ua)
    ? 'iOS'
    : /Android/.test(ua)
      ? 'Android'
      : /Mac OS X|Macintosh/.test(ua)
        ? 'macOS'
        : /Windows/.test(ua)
          ? 'Windows'
          : /CrOS/.test(ua)
            ? 'ChromeOS'
            : /Linux/.test(ua)
              ? 'Linux'
              : null;
  if (browser && os) return `${browser} on ${os}`;
  return browser ?? os;
}

export function describeLocation(
  city: string | null | undefined,
  countryCode: string | null | undefined,
): string | null {
  let cityName: string | null = null;
  if (city) {
    try {
      cityName = decodeURIComponent(city);
    } catch {
      cityName = city;
    }
  }
  let country: string | null = null;
  if (countryCode && /^[A-Za-z]{2}$/.test(countryCode)) {
    try {
      country =
        new Intl.DisplayNames(['en'], { type: 'region' }).of(countryCode.toUpperCase()) ??
        countryCode.toUpperCase();
    } catch {
      country = countryCode.toUpperCase();
    }
  }
  const parts = [cityName, country].filter(Boolean);
  return parts.length ? parts.join(', ') : null;
}

export function normalizeLoginCode(raw: string): string {
  return raw.replace(/\s+/g, '');
}

export function isPlausibleLoginCode(code: string): boolean {
  return /^\d{6,10}$/.test(code);
}
