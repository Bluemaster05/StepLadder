import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

// Proxy middleware for handling requests before they reach the route handlers
// Opt out system: We will protect all routes by default, and only allow access to those who explicitly opt out
export default function proxy(request: NextRequest) {
  const unprotectedRoutes = ['/', '/login', '/register', '/create-account', '/not-found'];

  if (unprotectedRoutes.includes(request.nextUrl.pathname)) {
    return NextResponse.next();
  }

  // Catch-all: redirect based on auth state (either access_token or refresh_token)
  const accessToken = request.cookies.get('access_token')?.value;
  const refreshToken = request.cookies.get('refresh_token')?.value;
  const isAuthenticated = !!(accessToken || refreshToken);

  if (isAuthenticated) {
    // Signed in — allow dashboard, courses, assignments, and role routes
    if (
      request.nextUrl.pathname.startsWith('/dashboard') ||
      request.nextUrl.pathname.startsWith('/courses') ||
      request.nextUrl.pathname.startsWith('/assignments') ||
      request.nextUrl.pathname.startsWith('/teacher') ||
      request.nextUrl.pathname.startsWith('/student') ||
      request.nextUrl.pathname.startsWith('/ta')
    ) {
      return NextResponse.next();
    }
    return NextResponse.redirect(new URL('/not-found', request.url));
  }

  // Signed out — redirect to login
  return NextResponse.redirect(new URL('/login', request.url));
}

export const config = {
  matcher: [
    '/((?!api|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|map)$).*)'
  ],
};
