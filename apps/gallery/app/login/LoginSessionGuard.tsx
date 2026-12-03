'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { isValidOidcSessionPayload } from '@company/contracts/session';
import { getAuthCredentials, getAuthHeaders, platformApiOrigin } from '../lib/auth';

export function LoginSessionGuard({ children }: { children: ReactNode }) {
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    let active: AbortController | undefined;
    const check = async () => {
      active?.abort();
      const controller = new AbortController();
      active = controller;
      setChecking(true);
      try {
        // Only a fresh API response may skip login; stored profiles can be stale.
        const response = await fetch(`${platformApiOrigin}/v1/auth/oidc/session`, {
          credentials: getAuthCredentials(), headers: getAuthHeaders(),
          cache: 'no-store', redirect: 'error', referrerPolicy: 'no-referrer',
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]),
        });
        if (response.ok && isValidOidcSessionPayload(await response.json()) && !controller.signal.aborted) {
          window.location.replace('/library');
          return;
        }
      } catch {
        // A failed check must leave the login form available.
      }
      if (!controller.signal.aborted) setChecking(false);
    };
    const onPageShow = (event: PageTransitionEvent) => { if (event.persisted) void check(); };
    const onPageHide = () => { active?.abort(); };
    void check();
    window.addEventListener('pageshow', onPageShow);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      active?.abort();
      window.removeEventListener('pageshow', onPageShow);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, []);

  return <>
    {checking ? <p role="status">正在确认登录状态…</p> : null}
    <div hidden={checking}>{children}</div>
  </>;
}
