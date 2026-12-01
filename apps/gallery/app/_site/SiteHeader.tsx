'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ZhinexusMark } from '../_home/icons';

const navItems = [
  { href: '/', label: '首页' },
  { href: '/components', label: '组件画廊' },
  { href: '/guide', label: '使用指南' },
] as const;

/**
 * 画廊子页面共用的石墨灰顶部导航，与首页 `IntroFrame` 保持同一三入口结构：
 * 首页 / 组件画廊（覆盖公开目录与公司组件）/ 使用指南 + 右侧登录入口。
 */
export function SiteHeader() {
  const pathname = usePathname() ?? '/';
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
    <header className="site-header">
      <div className="site-nav">
        <Link href="/" className="site-logo">
          <ZhinexusMark size={26} />
          <span className="site-wordmark">Zhinexus</span>
        </Link>

        <nav className="nav-links" aria-label="主导航">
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

        <Link href="/library" className="site-signin" prefetch={false}>
          登录
        </Link>
      </div>
    </header>
  );
}
