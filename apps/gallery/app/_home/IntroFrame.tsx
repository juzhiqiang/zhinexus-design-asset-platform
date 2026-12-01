import type { ReactNode } from 'react';
import { SiteHeader } from '../_site/SiteHeader';
import './home.css';

export function IntroFrame({ children }: { children: ReactNode }) {
  return (
    <div className="home-page">
      <SiteHeader />
      {children}
      <footer className="home-footer">
        <div className="home-shell"><span>© 2026 Zhinexus</span><span>图表与组件资产平台</span></div>
      </footer>
    </div>
  );
}
