import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

// Proxy middleware for handling requests before they reach the route handlers
// Opt out system: We will protect all routes by default, and only allow access to those who explicitly opt out
export default function proxy(request: NextRequest) {
  const unprotectedRoutes = ['/', '/login'];

  if (unprotectedRoutes.includes(request.nextUrl.pathname)) {
    return NextResponse.next();
  }

  request.cookies.get('')
  
  // Catch all Case redirect to 404
  return NextResponse.redirect(new URL('/404', request.url));
}

export const config = {
  matcher: [
    '/((?!api|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|map)$).*)'
  ],
};
