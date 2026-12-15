import { generateKeyPairSync, verify } from 'node:crypto';

import {
  appleClientSecret,
  appleRevokeConfigFromEnv,
  revokeAppleAuthorization,
} from '../../../../supabase/functions/delete-worker-account/apple-revoke';

const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const config = {
  teamId: 'TEAM123456',
  keyId: 'KEY1234567',
  privateKey: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
};

function decodePart(part: string) {
  return JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
}

function response(ok: boolean, body: unknown = {}) {
  return { ok, json: async () => body } as Response;
}

describe('Apple token revocation on account deletion', () => {
  it('skips without Apple key secrets or an authorization code', async () => {
    const fetchImpl = jest.fn();
    expect(appleRevokeConfigFromEnv(() => undefined)).toBeNull();
    await expect(revokeAppleAuthorization('code', null, fetchImpl)).resolves.toBe('skipped');
    await expect(revokeAppleAuthorization(undefined, config, fetchImpl)).resolves.toBe('skipped');
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('signs an ES256 client secret Apple can verify', async () => {
    const secret = await appleClientSecret(config, 1_700_000_000);
    const [header, payload, signature] = secret.split('.');
    expect(decodePart(header)).toEqual({ alg: 'ES256', kid: 'KEY1234567' });
    expect(decodePart(payload)).toMatchObject({
      iss: 'TEAM123456',
      sub: 'com.bridgehive.worker',
      aud: 'https://appleid.apple.com',
      exp: 1_700_000_300,
    });
    const valid = verify(
      'sha256',
      Buffer.from(`${header}.${payload}`),
      { key: publicKey, dsaEncoding: 'ieee-p1363' },
      Buffer.from(signature, 'base64url'),
    );
    expect(valid).toBe(true);
  });

  it('exchanges the code and revokes the refresh token', async () => {
    const fetchImpl = jest
      .fn()
      .mockResolvedValueOnce(response(true, { refresh_token: 'rt_1' }))
      .mockResolvedValueOnce(response(true));
    await expect(revokeAppleAuthorization('code_1', config, fetchImpl)).resolves.toBe('revoked');
    expect(fetchImpl.mock.calls[0][0]).toBe('https://appleid.apple.com/auth/token');
    expect(fetchImpl.mock.calls[1][0]).toBe('https://appleid.apple.com/auth/revoke');
    const revokeBody = fetchImpl.mock.calls[1][1].body as URLSearchParams;
    expect(revokeBody.get('token')).toBe('rt_1');
    expect(revokeBody.get('token_type_hint')).toBe('refresh_token');
  });

  it('reports failure without throwing when Apple rejects the code', async () => {
    const fetchImpl = jest.fn().mockResolvedValueOnce(response(false));
    await expect(revokeAppleAuthorization('expired', config, fetchImpl)).resolves.toBe('failed');
  });
});
