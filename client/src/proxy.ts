import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

console.log('[proxy] proxy.ts loaded');

export default function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  console.log('[proxy] matched route:', pathname);

  // Always allow access to the frontpage and login page
  if (pathname === '/' || pathname === '/login') {
    console.log('[proxy] allowing public route:', pathname);
    return NextResponse.next();
  }

  // Protect the dashboard — require the auth cookie
  if (pathname.startsWith('/dashboard')) {
    const token = request.cookies.get('access_token')?.value;
    console.log('[proxy] dashboard route:', pathname, 'has token:', !!token);
    if (!token) {
      console.log('[proxy] no token, redirecting to /login');
      return NextResponse.redirect(new URL('/login', request.url));
    }
    console.log('[proxy] token found, allowing dashboard');
    return NextResponse.next();
  }

  console.log('[proxy] allowing through:', pathname);
  return NextResponse.next();
}

export const config = {
  matcher: ['/', '/login', '/dashboard', '/dashboard/:path*'],
};
