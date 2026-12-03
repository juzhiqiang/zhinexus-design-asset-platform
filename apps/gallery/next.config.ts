import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  distDir: 'dist',
  async headers() {
    const apiOrigin = new URL(process.env.NEXT_PUBLIC_PLATFORM_API_URL || 'http://127.0.0.1:3000').origin;
    return [{ source: '/login', headers: [
      { key: 'Referrer-Policy', value: 'strict-origin' },
      { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
      { key: 'Content-Security-Policy', value: `frame-ancestors 'none'; base-uri 'self'; form-action 'self' ${apiOrigin}` },
    ] }];
  },
};

export default nextConfig;
