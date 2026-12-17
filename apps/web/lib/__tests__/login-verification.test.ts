jest.mock('server-only', () => ({}));

import fs from 'node:fs/promises';
import path from 'node:path';

import {
  buildLoginVerificationEmail,
  greetingFirstName,
  timeOfDayGreeting,
} from '@/lib/email/login-verification';
import {
  describeDevice,
  describeLocation,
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
    code: '27916679',
    portalLabel: 'Admin console',
    requestedAt: new Date('2026-12-15T20:00:00Z'),
    accountEmail: 'admin@bridgehive.app',
    recipientName: 'Stylianos Karallis',
    device: 'Chrome on macOS',
    location: 'Nicosia, Cyprus',
  });

  it('includes the confirm link, grouped code, request details, and a not-you warning', () => {
    expect(email.subject).toBe('Stylianos, confirm your Bridge Hive sign-in');
    expect(email.text).toContain('2791 6679');
    expect(email.text).toContain('/auth/verify-login/confirm?token_hash=abc');
    expect(email.text).toMatch(/Didn't sign in/);
    expect(email.html).toContain('2791 6679');
    expect(email.html).toContain('token_hash=abc&amp;next=%2Fadmin');
    expect(email.html).toContain('Admin console');
    expect(email.html).toContain('Good evening, Stylianos');
    expect(email.html).toContain(
      'with your password using Chrome on macOS near Nicosia, Cyprus.',
    );
    expect(email.html).toContain('https://bridgehive.app/brand/bridge-hive-logo-v2-180.png');
    expect(email.html).not.toMatch(/Georgia|monospace/);
    for (const value of ['admin@bridgehive.app', 'Chrome on macOS', 'Nicosia, Cyprus']) {
      expect(email.html).toContain(value);
      expect(email.text).toContain(value);
    }
  });

  it('omits unknown device and location rows and escapes values', () => {
    const plain = buildLoginVerificationEmail({
      origin: 'https://bridgehive.app',
      confirmUrl: 'https://bridgehive.app/x',
      code: '482913',
      portalLabel: 'Organization portal',
      requestedAt: new Date('2026-12-15T20:00:00Z'),
      accountEmail: 'a@b.cy',
      recipientName: '<script>',
    });
    expect(plain.html).not.toContain('>Device<');
    expect(plain.html).not.toContain('>Location<');
    expect(plain.html).not.toContain('<script>');
    expect(plain.html).toContain('482 913');
    expect(plain.subject).toBe('Confirm your Bridge Hive sign-in');
    expect(plain.html).toContain('Good evening</div>');
  });

  it('picks a clean first name and a Cyprus-time greeting', () => {
    expect(greetingFirstName('alex petrides')).toBe('Alex');
    expect(greetingFirstName('ALEX')).toBe('Alex');
    expect(greetingFirstName('McKenzie Smith')).toBe('McKenzie');
    expect(greetingFirstName('Ελένη Γεωργίου')).toBe('Ελένη');
    expect(greetingFirstName('TEST09')).toBeNull();
    expect(greetingFirstName('a@b.cy')).toBeNull();
    expect(greetingFirstName('')).toBeNull();
    expect(timeOfDayGreeting(new Date('2026-12-17T07:00:00Z'))).toBe('Good morning');
    expect(timeOfDayGreeting(new Date('2026-12-17T12:00:00Z'))).toBe('Good afternoon');
    expect(timeOfDayGreeting(new Date('2026-12-17T19:00:00Z'))).toBe('Good evening');
  });
});

describe('request context labels', () => {
  it('describes common browsers and locations', () => {
    expect(
      describeDevice(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
      ),
    ).toBe('Chrome on macOS');
    expect(
      describeDevice(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
      ),
    ).toBe('Safari on iOS');
    expect(
      describeDevice(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 Edg/131.0',
      ),
    ).toBe('Edge on Windows');
    expect(describeDevice(null)).toBeNull();
    expect(describeLocation('Nicosia', 'CY')).toBe('Nicosia, Cyprus');
    expect(describeLocation('S%C3%A3o%20Paulo', 'BR')).toBe('São Paulo, Brazil');
    expect(describeLocation(null, null)).toBeNull();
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
