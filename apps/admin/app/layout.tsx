import type { Metadata, Viewport } from 'next';
import { ZnShell } from './lib/design/shell';
import { getPublicApiOrigin, isLanHttpTrialMode } from './lib/runtime-config';
import './globals.css';

export const dynamic = 'force-dynamic';

export const viewport: Viewport = {
  colorScheme: 'light dark',
};

export const metadata: Metadata = {
  title: {
    default: 'Zhinexus 内网管理端',
    template: '%s | Zhinexus 管理端',
  },
  description: 'Zhinexus 组件资产平台内网发布、匹配、权限与接入管理控制台。',
  applicationName: 'Zhinexus 内网管理端',
  robots: {
    index: false,
    follow: false,
  },
};

export default function AdminRootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const apiOrigin = getPublicApiOrigin();
  const lanHttpTrial = isLanHttpTrialMode();
  return (
    <html lang="zh-CN">
      <head>
        <meta name="zhinexus-api-origin" content={apiOrigin} />
        {lanHttpTrial ? <meta name="zhinexus-lan-http-trial" content="true" /> : null}
      </head>
      <body>
        <ZnShell>{children}</ZnShell>
      </body>
    </html>
  );
}
