'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ZhinexusMark } from '../_home/icons';
import {
  clearSession,
  companyLoginUrl,
  formatUserDisplay,
  getSessionSnapshot,
  loadCompanySession,
  subscribeToSession,
  syncStoredSession,
} from '../lib/auth';
import styles from './SiteHeader.module.css';

const navItems = [
  { href: '/', label: '首页' },
  { href: '/components', label: '组件画廊' },
  { href: '/guide', label: '使用指南' },
] as const;

/**
 * 全站共用的石墨灰顶部导航：
 * 首页 / 组件画廊（覆盖公开目录与公司组件）/ 使用指南 + 右侧登录或已登录用户信息入口。
 */
export function SiteHeader() {
  const pathname = usePathname() ?? '/';
  const session = useSyncExternalStore(subscribeToSession, getSessionSnapshot, () => null);
  const [accountOpen, setAccountOpen] = useState(false);
  const accountRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const refresh = () => {
      syncStoredSession();
      void loadCompanySession();
    };
    refresh();
    window.addEventListener('focus', refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      window.removeEventListener('storage', refresh);
    };
  }, [pathname]);

  useEffect(() => {
    setAccountOpen(false);
  }, [pathname, session]);

  useEffect(() => {
    if (!accountOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!accountRef.current?.contains(event.target as Node)) {
        setAccountOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setAccountOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [accountOpen]);

  const isGallery =
    pathname === '/components' ||
    pathname.startsWith('/components/') ||
    pathname === '/library' ||
    pathname.startsWith('/library/');

  const isCurrent = (href: string) => {
    if (href === '/') return pathname === '/';
    if (href === '/components') return isGallery;
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  const user = session ? formatUserDisplay(session) : null;

  const handleLogout = () => {
    setAccountOpen(false);
    clearSession();
  };

  return (
    <header className={styles.header}>
      <div className={styles.nav}>
        <Link href="/" className={styles.logo}>
          <ZhinexusMark size={26} />
          <span className={styles.wordmark}>Zhinexus</span>
        </Link>

        <nav className={styles.links} aria-label="主导航">
          {navItems.map(({ href, label }) => (
            <Link
              key={href}
              href={href}
              aria-current={isCurrent(href) ? 'page' : undefined}
            >
              {label}
            </Link>
          ))}
        </nav>

        {session && user ? (
          <div ref={accountRef} className={styles.account} data-testid="header-account">
            <button
              ref={triggerRef}
              type="button"
              className={styles.accountTrigger}
              aria-expanded={accountOpen}
              aria-controls="gallery-account-panel"
              data-testid="header-user-trigger"
              onClick={() => setAccountOpen((open) => !open)}
            >
              <span className={styles.avatar} aria-hidden="true">{user.initials}</span>
              <span className={styles.username} data-testid="header-user-name" title={session.username || session.subject}>
                {user.displayName}
              </span>
              <span className={styles.chevron} aria-hidden="true">{accountOpen ? '▴' : '▾'}</span>
            </button>

            <div
              id="gallery-account-panel"
              className={styles.accountPanel}
              hidden={!accountOpen}
              data-testid="header-account-panel"
            >
              <div className={styles.accountMeta}>
                <div className={styles.accountName} data-testid="header-account-subject" title={session.subject}>
                  {user.displayName}
                </div>
                {user.displayName !== (session.username || session.subject) && (
                  <div className={styles.accountRaw}>{session.username || session.subject}</div>
                )}
                <div className={styles.accountRole} data-testid="header-account-role">{user.roleLabel}</div>
              </div>

              <div className={styles.accountDivider} />

              <Link
                href="/library"
                className={styles.accountLink}
                prefetch={false}
                onClick={() => setAccountOpen(false)}
              >
                公司组件
              </Link>
              <button
                type="button"
                className={styles.accountLogout}
                onClick={handleLogout}
              >
                退出登录
              </button>
            </div>
          </div>
        ) : (
          <a href={companyLoginUrl} className={styles.signin}>
            登录
          </a>
        )}
      </div>
    </header>
  );
}
