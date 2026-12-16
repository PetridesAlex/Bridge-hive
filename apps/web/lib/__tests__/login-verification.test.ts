jest.mock('server-only', () => ({}));

import fs from 'node:fs/promises';
import path from 'node:path';

import { buildLoginVerificationEmail } from '@/lib/email/login-verification';
import {
  isEmailVerifiedAccessToken,
  isPlausibleLoginCode,
  loginVerifyUrl,
  maskEmail,
  normalizeLoginCode,
  readAccessTokenAmrMethods,
  requiresLoginVerification,
  safeLoginNext,
} from '@/lib/login-verification';

const webRoot = process.cwd();
const readWeb = (...parts: string[]) => fs.readFile(path.join(webRoot, ...parts), 'utf8');

function tokenWith(claims: Record<string, unknown>): string {
  const encode = (value: unknown) =>
    Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode(claims)}.signature`;
}

describe('login email verification session checks', () => {
  it('treats password-only sessions as unverified', () => {
    const token = tokenWith({ amr: [{ method: 'password', timestamp: 1 }] });
    expect(readAccessTokenAmrMethods(token)).toEqual(['password']);
    expect(isEmailVerifiedAccessToken(token)).toBe(false);
  });

  it('accepts sessions created from an emailed token or activation link', () => {
    for (const method of ['otp', 'magiclink', 'recovery', 'invite']) {
      expect(isEmailVerifiedAccessToken(tokenWith({ amr: [{ method }] }))).toBe(true);
    }
    expect(
      isEmailVerifiedAccessToken(
        tokenWith({ amr: [{ method: 'password' }, { method: 'otp' }] }),
      ),
    ).toBe(true);
  });

  it('fails closed for missing or malformed tokens', () => {
    expect(isEmailVerifiedAccessToken(null)).toBe(false);
    expect(isEmailVerifiedAccessToken('not-a-jwt')).toBe(false);
    expect(isEmailVerifiedAccessToken('a.%%%.c')).toBe(false);
    expect(isEmailVerifiedAccessToken(tokenWith({}))).toBe(false);
    expect(isEmailVerifiedAccessToken(tokenWith({ amr: [{ method: 'oauth' }] }))).toBe(false);
  });

  it('gates organization and admin surfaces only', () => {
    for (const p of [
      '/dashboard',
      '/org/st-george/dashboard',
      '/organisation/recruitment',
      '/admin',
      '/admin/workers/1',
      '/api/admin/shifts/export',
    ]) {
      expect(requiresLoginVerification(p)).toBe(true);
    }
    for (const p of [
      '/admin/sign-in',
      '/sign-in',
      '/auth/verify-login',
      '/organization-invitations/accept',
      '/activate-organization-account',
      '/organizations',
      '/administrator',
      '/auth/worker/login',
    ]) {
      expect(requiresLoginVerification(p)).toBe(false);
    }
  });

  it('keeps next destinations same-origin and inside the right portal', () => {
    expect(safeLoginNext('//evil.com')).toBe('/dashboard');
    expect(safeLoginNext('https://evil.com/admin')).toBe('/dashboard');
    expect(safeLoginNext('/admin/workers?tab=1')).toBe('/admin/workers?tab=1');
    expect(safeLoginNext('/org/a/dashboard')).toBe('/org/a/dashboard');
    expect(loginVerifyUrl('/admin')).toBe('/auth/verify-login?next=%2Fadmin');
  });

  it('masks emails and validates codes', () => {
    expect(maskEmail('alex@hospital.cy')).toBe('al••@hospital.cy');
    expect(maskEmail('a@x.io')).toBe('a•@x.io');
    expect(normalizeLoginCode(' 123 456 ')).toBe('123456');
    expect(isPlausibleLoginCode('123456')).toBe(true);
    expect(isPlausibleLoginCode('12345')).toBe(false);
    expect(isPlausibleLoginCode('12a456')).toBe(false);
  });
});

describe('login verification email', () => {
  const email = buildLoginVerificationEmail({
    origin: 'https://bridgehive.app',
    confirmUrl: 'https://bridgehive.app/auth/verify-login/confirm?token_hash=abc&next=%2Fadmin',
    code: '482913',
    portalLabel: 'Admin console',
    requestedAt: new Date('2026-12-15T20:00:00Z'),
  });

  it('includes the confirm link, code, and a not-you warning', () => {
    expect(email.subject).toBe('Confirm your Bridge Hive sign-in');
    expect(email.text).toContain('482913');
    expect(email.text).toContain('/auth/verify-login/confirm?token_hash=abc');
    expect(email.text).toMatch(/not you/i);
    expect(email.html).toContain('482913');
    expect(email.html).toContain('token_hash=abc&amp;next=%2Fadmin');
    expect(email.html).toContain('Admin console');
  });
});

describe('login verification wiring', () => {
  it('org and admin sign-in send the email instead of entering the dashboard', async () => {
    const orgAction = await readWeb('app/actions/auth.ts');
    const adminAction = await readWeb('app/actions/admin.ts');
    expect(orgAction).toMatch(/beginLoginVerification\(\{ email, next \}\)/);
    expect(orgAction).toMatch(/redirect\(verifyUrl\)/);
    expect(adminAction).toMatch(/redirect\(await beginLoginVerification\(\{ email, next \}\)\)/);
  });

  it('confirm page GET never consumes the token', async () => {
    const page = await readWeb('app/(app)/auth/verify-login/confirm/page.tsx');
    expect(page).not.toMatch(/verifyOtp/);
    const actions = await readWeb('app/actions/login-verification.ts');
    expect(actions.match(/\.verifyOtp\(/g)).toHaveLength(2);
  });

  it('middleware, page guards, and the database all enforce verification', async () => {
    const middleware = await readWeb('middleware.ts');
    const adminAuth = await readWeb('lib/admin/auth.ts');
    const orgAuth = await readWeb('lib/auth.ts');
    const migration = await fs.readFile(
      path.join(
        webRoot,
        '../../supabase/migrations/20261215210000_login_email_verification.sql',
      ),
      'utf8',
    );
    expect(middleware).toMatch(/requiresLoginVerification\(pathname\)/);
    expect(adminAuth).toMatch(/getLoginVerificationState/);
    expect(orgAuth).toMatch(/getLoginVerificationState/);
    for (const fn of ['is_platform_admin', 'is_org_member', 'has_org_role']) {
      expect(migration).toMatch(new RegExp(`function public\\.${fn}\\(`));
    }
    expect(migration).toMatch(/'otp', 'magiclink', 'recovery', 'invite'/);
  });
});
