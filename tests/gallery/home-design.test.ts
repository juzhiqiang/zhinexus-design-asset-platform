import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { describe, expect, it } from 'vitest';
import PublicIntroPage from '../../apps/gallery/app/(intro)/page';
import sitemap from '../../apps/gallery/app/sitemap';

const markup = () => renderToStaticMarkup(createElement(PublicIntroPage));

describe('公开首页', () => {
  it('直接渲染首页标题与首屏两张可描述的图表', () => {
    const html = markup();
    const showcase = html.match(/<section[^>]*aria-labelledby="showcase-title"[^>]*>([\s\S]*?)<\/section>/)?.[1] ?? '';
    expect(html).toContain('把团队经验，');
    expect(html).toContain('变成创作的起点。');
    expect(showcase).toContain('viewBox="0 0 772 328"');
    expect(showcase).toContain('viewBox="0 0 482 328"');
    expect(showcase).toContain('趋势与洞察');
    expect(showcase).toContain('排列与结构');
  });

  it('将公众、指南和公司组件入口连接到对应的应用路由', () => {
    const html = markup();
    expect(html).toMatch(/href="\/components"[^>]*>探索组件画廊/);
    expect(html).toMatch(/href="\/guide"[^>]*>查看指南/);
    expect(html).toMatch(/href="\/library"[^>]*>进入公司组件/);
  });

  it('在配置了公开域名时只收录公开页面', () => {
    const previous = process.env.NEXT_PUBLIC_SITE_URL;
    process.env.NEXT_PUBLIC_SITE_URL = 'https://gallery.example.test';
    try {
      expect(sitemap().map(({ url }) => url)).toEqual([
        'https://gallery.example.test/',
        'https://gallery.example.test/components',
        'https://gallery.example.test/guide',
      ]);
    } finally {
      if (previous === undefined) delete process.env.NEXT_PUBLIC_SITE_URL;
      else process.env.NEXT_PUBLIC_SITE_URL = previous;
    }
  });
});
