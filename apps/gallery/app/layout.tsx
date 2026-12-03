import type { Metadata } from 'next';
import { getPublicApiOrigin, isIpPreviewMode, isLanHttpTrialMode } from './lib/runtime-config';
import './globals.css';

export const dynamic = 'force-dynamic';

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;

export const metadata: Metadata = {
  metadataBase: siteUrl ? new URL(siteUrl) : undefined,
  title: {
    default: 'Zhinexus 组件资产平台',
    template: '%s | Zhinexus',
  },
  description: '面向 Vue 与 React 的组件资产目录。',
  applicationName: 'Zhinexus 组件资产平台',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const apiOrigin = getPublicApiOrigin();
  const previewMode = isIpPreviewMode() ? 'ip-port' : 'domain';
  const lanHttpTrial = isLanHttpTrialMode();
  return (
    <html lang="zh-CN">
      <head>
        <meta name="zhinexus-api-origin" content={apiOrigin} />
        <meta name="zhinexus-preview-mode" content={previewMode} />
        {lanHttpTrial ? <meta name="zhinexus-lan-http-trial" content="true" /> : null}
      </head>
      <body>{children}</body>
    </html>
  );
}
