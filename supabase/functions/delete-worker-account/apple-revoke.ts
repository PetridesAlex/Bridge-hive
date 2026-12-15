// Revokes a deleted user's Sign in with Apple grant, as Apple requires for
// account deletion. Needs APPLE_TEAM_ID, APPLE_KEY_ID and APPLE_PRIVATE_KEY
// (the .p8 contents). The authorization code is single-use and expires
// five minutes after the user's Apple reauth.

const APPLE_CLIENT_ID = 'com.bridgehive.worker';
const APPLE_AUDIENCE = 'https://appleid.apple.com';

export type AppleRevokeOutcome = 'revoked' | 'skipped' | 'failed';

export type AppleRevokeConfig = {
  teamId: string;
  keyId: string;
  privateKey: string;
};

function base64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function encodeJson(value: Record<string, unknown>): string {
  return base64Url(new TextEncoder().encode(JSON.stringify(value)));
}

export function isAppleAuthorizationCode(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 1024;
}

export async function appleClientSecret(
  config: AppleRevokeConfig,
  nowSec: number,
): Promise<string> {
  const pem = config.privateKey
    .replace(/\\n/g, '')
    .replace(/-----[^-]+-----/g, '')
    .replace(/\s+/g, '');
  const der = Uint8Array.from(atob(pem), (char) => char.charCodeAt(0));
  const key = await crypto.subtle.importKey(
    'pkcs8',
    der,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  );
  const signingInput = `${encodeJson({ alg: 'ES256', kid: config.keyId })}.${encodeJson({
    iss: config.teamId,
    iat: nowSec,
    exp: nowSec + 300,
    aud: APPLE_AUDIENCE,
    sub: APPLE_CLIENT_ID,
  })}`;
  const signature = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    key,
    new TextEncoder().encode(signingInput),
  );
  return `${signingInput}.${base64Url(new Uint8Array(signature))}`;
}

export function appleRevokeConfigFromEnv(
  get: (name: string) => string | undefined,
): AppleRevokeConfig | null {
  const teamId = get('APPLE_TEAM_ID')?.trim();
  const keyId = get('APPLE_KEY_ID')?.trim();
  const privateKey = get('APPLE_PRIVATE_KEY')?.trim();
  if (!teamId || !keyId || !privateKey) return null;
  return { teamId, keyId, privateKey };
}

export async function revokeAppleAuthorization(
  authorizationCode: unknown,
  config: AppleRevokeConfig | null,
  fetchImpl: typeof fetch = fetch,
): Promise<AppleRevokeOutcome> {
  if (!config || !isAppleAuthorizationCode(authorizationCode)) return 'skipped';

  try {
    const clientSecret = await appleClientSecret(config, Math.floor(Date.now() / 1000));

    const tokenResponse = await fetchImpl(`${APPLE_AUDIENCE}/auth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: APPLE_CLIENT_ID,
        client_secret: clientSecret,
        code: authorizationCode,
        grant_type: 'authorization_code',
      }),
    });
    if (!tokenResponse.ok) return 'failed';
    const tokens = (await tokenResponse.json()) as {
      refresh_token?: string;
      access_token?: string;
    };
    const token = tokens.refresh_token ?? tokens.access_token;
    if (!token) return 'failed';

    const revokeResponse = await fetchImpl(`${APPLE_AUDIENCE}/auth/revoke`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: APPLE_CLIENT_ID,
        client_secret: clientSecret,
        token,
        token_type_hint: tokens.refresh_token ? 'refresh_token' : 'access_token',
      }),
    });
    return revokeResponse.ok ? 'revoked' : 'failed';
  } catch {
    return 'failed';
  }
}
