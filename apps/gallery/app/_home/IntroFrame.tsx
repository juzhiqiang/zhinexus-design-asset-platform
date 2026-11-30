import Link from 'next/link';
import type { ReactNode } from 'react';
import { ZhinexusMark } from './icons';
import './home.css';

const links = [
  { href: '/', label: '首页' },
  { href: '/components', label: '组件画廊' },
  { href: '/guide', label: '使用指南' },
] as const;

export function IntroFrame({ current, children }: { current: '/' | '/guide'; children: ReactNode }) {
  return (
    <div className="home-page">
      <header className="home-header">
        <div className="home-shell home-nav">
          <Link href="/" className="home-brand"><ZhinexusMark /> Zhinexus</Link>
          <nav aria-label="主导航">
            {links.map(({ href, label }) => (
              <Link key={href} href={href} aria-current={current === href ? 'page' : undefined}>{label}</Link>
            ))}
          </nav>
          <Link href="/library" className="home-signin" prefetch={false}>登录</Link>
        </div>
      </header>
      {children}
      <footer className="home-footer">
        <div className="home-shell"><span>© 2026 Zhinexus</span><span>图表与组件资产平台</span></div>
      </footer>
    </div>
  );
}
