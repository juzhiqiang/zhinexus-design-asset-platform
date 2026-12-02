'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useSyncExternalStore } from 'react';
import { ZhinexusMark } from '../_home/icons';
import { getStoredSession, loadCompanySession, subscribeToSession } from '../lib/auth';
import styles from './SiteHeader.module.css';

const navItems = [
  { href: '/', label: '首页' },
  { href: '/components', label: '组件画廊' },
  { href: '/guide', label: '使用指南' },
] as const;

/**
 * 全站共用的石墨灰顶部导航：
 * 首页 / 组件画廊（覆盖公开目录与公司组件）/ 使用指南 + 右侧登录入口。
 */
export function SiteHeader() {
  const pathname = usePathname() ?? '/';
  const signedIn = useSyncExternalStore(subscribeToSession, () => Boolean(getStoredSession()), () => false);
  useEffect(() => {
    const refresh = () => { void loadCompanySession(); };
    refresh();
    window.addEventListener('focus', refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      window.removeEventListener('storage', refresh);
    };
  }, [pathname]);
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

        <Link href="/library" className={styles.signin} prefetch={false}>
          {signedIn ? '公司组件' : '登录'}
        </Link>
      </div>
    </header>
  );
}
