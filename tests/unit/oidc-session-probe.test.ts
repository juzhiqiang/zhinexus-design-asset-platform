import { describe, expect, it } from 'vitest';
import { buildServer } from '../../apps/api/dist/app.js';

describe('GET /v1/auth/oidc/session browser probe vs fail-closed auth', () => {
  it('returns 200 { authenticated: false } for anonymous probes from allowed gallery/admin origins, while keeping non-web, untrusted-origin, and invalid-bearer calls fail-closed with 401', async () => {
    const app = await buildServer({
      galleryOrigin: 'http://127.0.0.1:5173',
      adminOrigin: 'http://127.0.0.1:5177',
    });
    await app.listen(0, '127.0.0.1');
    try {
      const base = await app.getUrl();

      // Allowed gallery origin without credentials -> 200 { authenticated: false }
      const galleryProbe = await fetch(`${base}/v1/auth/oidc/session`, {
        headers: { Origin: 'http://127.0.0.1:5173' },
      });
      expect(galleryProbe.status).toBe(200);
      expect(await galleryProbe.json()).toEqual({ authenticated: false });

      // Allowed admin origin without credentials -> 200 { authenticated: false }
      const adminProbe = await fetch(`${base}/v1/auth/oidc/session`, {
        headers: { Origin: 'http://127.0.0.1:5177' },
      });
      expect(adminProbe.status).toBe(200);
      expect(await adminProbe.json()).toEqual({ authenticated: false });

      // Stale session cookie from allowed browser origin -> clears dead cookie and returns 200 { authenticated: false }
      const staleCookieProbe = await fetch(`${base}/v1/auth/oidc/session`, {
        headers: {
          Origin: 'http://127.0.0.1:5173',
          Cookie: `__Host-platform=${'a'.repeat(43)}`,
        },
      });
      expect(staleCookieProbe.status).toBe(200);
      expect(await staleCookieProbe.json()).toEqual({ authenticated: false });
      expect(staleCookieProbe.headers.get('set-cookie')).toContain('Max-Age=0');

      // Direct non-browser call without Origin -> remains 401 fail-closed
      const direct = await fetch(`${base}/v1/auth/oidc/session`);
      expect(direct.status).toBe(401);

      // Untrusted Origin -> remains 401 fail-closed
      const untrusted = await fetch(`${base}/v1/auth/oidc/session`, {
        headers: { Origin: 'https://evil.example.com' },
      });
      expect(untrusted.status).toBe(401);

      // Invalid Bearer token even from allowed Origin -> remains 401 fail-closed
      const invalidBearer = await fetch(`${base}/v1/auth/oidc/session`, {
        headers: {
          Origin: 'http://127.0.0.1:5177',
          Authorization: 'Bearer invalid.jwt.token',
        },
      });
      expect(invalidBearer.status).toBe(401);
    } finally {
      await app.close();
    }
  });
});
