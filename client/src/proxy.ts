import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

console.log('[proxy] proxy.ts loaded');

export default function proxy(request: NextRequest) {
  
  return NextResponse.next();
}

export const config = {
  matcher: ['/', '/login', '/dashboard', '/dashboard/:path*'],
};
