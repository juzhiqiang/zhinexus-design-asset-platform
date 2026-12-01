import Link from 'next/link';

export function NotFoundContent() {
  return (
    <main>
      <section className="not-found-panel">
        <p className="not-found-code">404</p>
        <h1>未找到该页面或组件资产</h1>
        <p className="not-found-desc">
          目标页面不存在，或该组件尚未批准公开。你可以返回公开组件目录，或登录后查看已授权的公司组件。
        </p>
        <div className="empty-state-actions">
          <Link href="/components" className="primary-btn">
            浏览公开组件
          </Link>
          <Link href="/library" className="ghost-btn" prefetch={false}>
            查看公司组件
          </Link>
          <Link href="/" className="ghost-btn">
            返回首页
          </Link>
        </div>
      </section>
    </main>
  );
}
