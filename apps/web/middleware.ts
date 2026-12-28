import { type NextRequest, NextResponse } from 'next/server';

import { applySafeNext, safeOrgNext } from '@/lib/auth-redirect';
import {
  LOGIN_VERIFY_PATH,
  requiresLoginVerification,
  safeLoginNext,
} from '@/lib/login-verification';
import { updateSession } from '@/lib/supabase/middleware';

const PUBLIC_PATHS = [
  '/',
  '/sign-in',
  '/sign-up',
  '/admin/sign-in',
  '/organization-invitations/accept',
  '/activate-organization-account',
  '/organizations',
  '/professionals',
  '/recruitment',
  '/recruitment/apply',
  '/how-it-works',
  '/about',
  '/contact',
  '/privacy-policy',
  '/cookie-policy',
  '/robots.txt',
  '/sitemap.xml',
  '/manifest.webmanifest',
  '/googleb8913c3256fb0c4a.html',
];

export function isPublicPath(pathname: string): boolean {
  if (PUBLIC_PATHS.includes(pathname)) return true;
  if (pathname.startsWith('/auth/')) return true;
  // Stripe Checkout return → deep-link into the worker app (never marks paid).
  if (pathname === '/invoices' || pathname.startsWith('/invoices/')) {
    return true;
  }
  if (pathname === '/recruitment' || pathname.startsWith('/recruitment/')) {
    return true;
  }
  // Greek marketing mirrors — unknown /el/* must reach the 404 page, not /sign-in.
  if (pathname === '/el' || pathname.startsWith('/el/')) {
    return true;
  }
  return false;
}

/** Keeps refreshed Supabase auth cookies when answering with a redirect. */
function withSessionCookies(response: NextResponse, source: NextResponse): NextResponse {
  source.cookies.getAll().forEach((cookie) => response.cookies.set(cookie));
  return response;
}

export async function middleware(request: NextRequest) {
  const { supabaseResponse, user, emailVerified } = await updateSession(request);
  const { pathname } = request.nextUrl;

  if (
    pathname === '/auth/confirm' ||
    pathname.startsWith('/auth/confirm/') ||
    pathname === LOGIN_VERIFY_PATH ||
    pathname.startsWith(`${LOGIN_VERIFY_PATH}/`)
  ) {
    supabaseResponse.headers.set('Cache-Control', 'no-store, max-age=0');
    supabaseResponse.headers.set('Referrer-Policy', 'no-referrer');
    supabaseResponse.headers.set('X-Robots-Tag', 'noindex, nofollow');
  }

  // Internal cron/dispatch routes authenticate via shared secrets, not session cookies.
  if (
    pathname.startsWith('/api/internal/worker-push') ||
    pathname.startsWith('/api/internal/worker-commission-due-dates') ||
    pathname.startsWith('/api/internal/worker-commission-auto-collect') ||
    pathname.startsWith('/api/internal/worker-invoice-documents') ||
    pathname.startsWith('/api/worker/commission-documents')
  ) {
    return supabaseResponse;
  }

  if (!user && !isPublicPath(pathname)) {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = pathname.startsWith('/admin')
      ? '/admin/sign-in'
      : '/sign-in';
    redirectUrl.searchParams.set('next', pathname);
    return NextResponse.redirect(redirectUrl);
  }

  if (user && !emailVerified && requiresLoginVerification(pathname)) {
    if (pathname.startsWith('/api/')) {
      return NextResponse.json(
        { error: 'Sign-in confirmation required' },
        { status: 403 },
      );
    }
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = LOGIN_VERIFY_PATH;
    redirectUrl.search = '';
    redirectUrl.searchParams.set(
      'next',
      safeLoginNext(`${pathname}${request.nextUrl.search}`),
    );
    return withSessionCookies(NextResponse.redirect(redirectUrl), supabaseResponse);
  }

  if (user && pathname === '/sign-up') {
    const redirectUrl = request.nextUrl.clone();
    const next = safeOrgNext(request.nextUrl.searchParams.get('next'));
    applySafeNext(redirectUrl, next, '/dashboard');
    return NextResponse.redirect(redirectUrl);
  }

  if (user && pathname === '/admin/sign-in') {
    // Leave signed-in non-admins on the form so they can switch accounts.
    // Authenticated platform admins are sent to the console by the page itself.
    return supabaseResponse;
  }

  return supabaseResponse;
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|manifest\\.webmanifest|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};
