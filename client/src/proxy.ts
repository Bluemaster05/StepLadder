import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

// Proxy middleware for handling requests before they reach the route handlers
// Opt out system: We will protect all routes by default, and only allow access to those who explicitly opt out
export default function proxy(request: NextRequest) {
  const unprotectedRoutes = [
    '/',
    '/login',
    '/not-found',
    '/student/assignments',
    '/student/courses',
  ];

  const unprotectedPrefixes = [
    '/student/assignments/',
    '/student/courses/',
    '/ta/assignment/',
  ];

  const { pathname } = request.nextUrl;

  if (
    unprotectedRoutes.includes(pathname) ||
    unprotectedPrefixes.some((prefix) => pathname.startsWith(prefix))
  ) {
    return NextResponse.next();
  }

  request.cookies.get('');
  
  // Catch-all: redirect based on auth state
  const token = request.cookies.get('access_token')?.value;
  if (token) {
    // Signed in — only dashboard is accessible
    if (request.nextUrl.pathname.startsWith('/dashboard')) {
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
