import { NextResponse } from 'next/server';
import { getPublicApiOrigin } from './app/lib/runtime-config';

export function proxy() {
  const apiOrigin = new URL(getPublicApiOrigin()).origin;
  const response = NextResponse.next();
  response.headers.set('Referrer-Policy', 'strict-origin');
  response.headers.set('X-Robots-Tag', 'noindex, nofollow');
  response.headers.set('Content-Security-Policy', `frame-ancestors 'none'; base-uri 'self'; form-action 'self' ${apiOrigin}`);
  return response;
}

export const config = {
  matcher: '/login',
};
