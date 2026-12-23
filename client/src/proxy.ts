import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { isSignedInRoute, rolesForRoute, rolesFromAccessToken } from './lib/routeAccess';

// Proxy middleware for handling requests before they reach the route handlers
// Opt out system: We will protect all routes by default, and only allow access to those who explicitly opt out
export default function proxy(request: NextRequest) {
  // Pages reached from links in emails stay open when signed out
  const unprotectedRoutes = [
    '/',
    '/login',
    '/register',
    '/create-account',
    '/not-found',
    '/forgot-password',
    '/reset-password',
    '/verify-email',
    '/confirm-email',
  ];
  const { pathname } = request.nextUrl;

  if (unprotectedRoutes.includes(pathname)) {
    return NextResponse.next();
  }

  // Catch-all: redirect based on auth state (either access_token or refresh_token)
  const accessToken = request.cookies.get('access_token')?.value;
  const refreshToken = request.cookies.get('refresh_token')?.value;
  const isAuthenticated = !!(accessToken || refreshToken);

  if (isAuthenticated) {
    if (!isSignedInRoute(pathname)) {
      return NextResponse.redirect(new URL('/not-found', request.url));
    }
    // Role sections (/teacher, /student, /ta, admin pages) only open for their roles;
    // an account with several roles may open a section any of them may.
    // With only a refresh token the roles aren't known until the page refreshes the
    // access token, so it is let through; the API checks the roles on every call.
    const allowedRoles = rolesForRoute(pathname);
    const roles = rolesFromAccessToken(accessToken);
    if (allowedRoles && roles && !roles.some((role) => allowedRoles.includes(role))) {
      return NextResponse.redirect(new URL('/not-found', request.url));
    }
    return NextResponse.next();
  }

  // Signed out — redirect to login
  return NextResponse.redirect(new URL('/login', request.url));
}

export const config = {
  matcher: [
    '/((?!api|_next/static|_next/image|favicon.ico|llms\\.txt$|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|map)$).*)'
  ],
};
