import Link from 'next/link';

/**
 * 画廊范围切换导航：在视觉上表现为同一画廊内的双范围切换，
 * 在实现上保持 `/components`（公开只读）与 `/library`（授权读取）两条独立路由边界。
 */
export function ScopeTabs({ active }: { active: 'public' | 'company' }) {
  return (
    <nav className="scope-tabs" aria-label="画廊范围">
      <Link href="/components" aria-current={active === 'public' ? 'page' : undefined}>
        公开组件
      </Link>
      <Link href="/library" prefetch={false} aria-current={active === 'company' ? 'page' : undefined}>
        公司组件
      </Link>
    </nav>
  );
}
