import type { Metadata } from 'next';
import { PlaygroundViewer } from '../PlaygroundViewer';

export const metadata: Metadata = {
  title: '在线调试',
  description: '基于已冻结发布版本的浏览器沙箱在线代码调试环境。',
  robots: {
    index: false,
    follow: false,
  },
};

export default async function PlaygroundPage({
  params,
}: {
  params: Promise<{ variantReleaseId: string }>;
}) {
  const { variantReleaseId } = await params;
  return <PlaygroundViewer variantReleaseId={variantReleaseId} />;
}
