import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

const mockPathname = vi.fn(() => '/components');

vi.mock('next/navigation', () => ({
  usePathname: () => mockPathname(),
}));

import { CatalogViewer } from '../../apps/gallery/app/(public)/components/CatalogViewer';
import { ComponentDetailViewer } from '../../apps/gallery/app/(public)/components/[slug]/ComponentDetailViewer';
import { NotFoundContent } from '../../apps/gallery/app/_site/NotFoundContent';
import { SiteFooter } from '../../apps/gallery/app/_site/SiteFooter';
import { SiteHeader } from '../../apps/gallery/app/_site/SiteHeader';
import type { ComponentCatalogItem } from '../../apps/gallery/app/lib/types';

const sampleComponent: ComponentCatalogItem = {
  id: 'line',
  name: 'LineChart',
  chineseName: '折线图',
  category: '趋势与对比',
  description: '连续数值趋势展示与面积填充。',
  defaultVariant: {
    variantReleaseId: 'rel-line-vue',
    variantId: 'line-vue',
    framework: 'vue',
    frameworkName: 'Vue 3',
    peerDependencies: { vue: '3.5.45', echarts: '6.1.0' },
    packageName: '@company/charts-vue',
    packageVersion: '0.0.12',
    exportName: 'LineChart',
    exportPath: './line',
    importCode: "import { LineChart } from '@company/charts-vue/line';",
    installCommand: 'pnpm add @company/charts-vue@0.0.12',
    availability: 'Ready',
    reportSource: 'local-automatic',
    baselineStatus: 'accepted',
    indexStatus: 'indexed',
    props: [
      { name: 'data', type: 'ChartData', required: true, description: '折线图数据对象' },
    ],
    events: [
      { name: 'point-click', payload: 'ChartEvent', description: '数据点点击事件' },
    ],
  },
  variants: [],
};
sampleComponent.variants = [
  sampleComponent.defaultVariant,
  {
    ...sampleComponent.defaultVariant,
    variantReleaseId: 'rel-line-react',
    variantId: 'line-react',
    framework: 'react',
    frameworkName: 'React 19',
    peerDependencies: { react: '19.3.1', 'react-dom': '19.3.1' },
    packageName: '@company/charts-react',
    importCode: "import { LineChart } from '@company/charts-react/line';",
    installCommand: 'pnpm add @company/charts-react@0.0.12',
    events: [
      { name: 'onPointClick', payload: '(event: ChartEvent) => void', description: '数据点点击回调' },
    ],
  },
];

describe('画廊子页面设计稿结构对齐', () => {
  it('顶部导航与页脚统一采用首页石墨灰三入口结构，移除旧版「我的资产库」并列入口', () => {
    mockPathname.mockReturnValue('/components');
    const headerHtml = renderToStaticMarkup(createElement(SiteHeader));
    expect(headerHtml).toContain('Zhinexus');
    expect(headerHtml).toContain('href="/"');
    expect(headerHtml).toContain('href="/components"');
    expect(headerHtml).toContain('href="/guide"');
    expect(headerHtml).toContain('使用指南');
    expect(headerHtml).toContain('登录');
    expect(headerHtml).not.toContain('我的资产库');
    expect(headerHtml).not.toContain('GALLERY');

    mockPathname.mockReturnValue('/library');
    const libraryHeaderHtml = renderToStaticMarkup(createElement(SiteHeader));
    expect(libraryHeaderHtml).toMatch(/<a[^>]*aria-current="page"[^>]*href="\/components"|<a[^>]*href="\/components"[^>]*aria-current="page"/);

    const footerHtml = renderToStaticMarkup(createElement(SiteFooter));
    expect(footerHtml).toContain('© 2026 Zhinexus');
    expect(footerHtml).toContain('图表与组件资产平台');
    expect(footerHtml).not.toContain('TITANIUM');
    expect(footerHtml).not.toContain('我的资产库');
  });

  it('公开目录页按设计稿渲染「组件画廊」主标题、范围切换与分类筛选', () => {
    const html = renderToStaticMarkup(
      createElement(CatalogViewer, {
        initialItems: [sampleComponent],
        initialStatus: 'ready',
      }),
    );

    expect(html).toContain('>组件画廊</h1>');
    expect(html).toContain('aria-label="画廊范围"');
    expect(html).toMatch(/<a[^>]*aria-current="page"[^>]*href="\/components"[^>]*>公开组件|<a[^>]*href="\/components"[^>]*aria-current="page"[^>]*>公开组件/);
    expect(html).toMatch(/href="\/library"[^>]*>公司组件/);
    expect(html).toContain('aria-label="按分类筛选"');
    expect(html).toContain('趋势与对比');
    expect(html).toContain('1 个组件');
  });

  it('详情页按设计稿提供返回公开组件、双列预览与接入栏、互斥章节标签、复制反馈区及四项独立状态', () => {
    const html = renderToStaticMarkup(
      createElement(ComponentDetailViewer, { component: sampleComponent }),
    );

    expect(html).toContain('公开组件');
    expect(html).toContain('接入 Vue 项目');
    expect(html).toContain('复制安装命令');
    expect(html).toContain('项目依赖');
    expect(html).toContain('role="tablist" aria-label="详情章节"');
    expect(html).toMatch(/<div[^>]*role="tabpanel"[^>]*aria-labelledby="usage"[^>]*>/);
    expect(html).toMatch(/<div[^>]*role="tabpanel"[^>]*aria-labelledby="compatibility"[^>]*hidden/);
    expect(html).toContain('导入组件');
    expect(html).toContain('验证信息');
    expect(html).toContain('可用状态');
    expect(html).toContain('检查报告来源');
    expect(html).toContain('视觉基线');
    expect(html).toContain('检索索引');
    expect(html).toContain('role="status"');
  });

  it('renders all declared ranges and the local report for a React component without ECharts', () => {
    const react = {
      ...sampleComponent.variants[1]!, dependencies: { clsx: '^2.1.0' },
      peerDependencies: { react: '^19', 'react-dom': '>=19 <20' },
      localReports: [{ id: 'report-button', frameworkVersion: '19.3.1' }],
    };
    const html = renderToStaticMarkup(createElement(ComponentDetailViewer, {
      component: { ...sampleComponent, variants: [react], defaultVariant: react },
    }));
    const panel = html.slice(html.indexOf('id="panel-compatibility"'));
    for (const text of ['clsx', '^2.1.0', 'react-dom', '&gt;=19 &lt;20', 'report-button', 'React 19.3.1']) expect(panel).toContain(text);
    expect(panel).not.toContain('官方 ECharts 发现');
  });

  it('404 页面对齐石墨灰文案，不再引导至旧称「我的资产库」', () => {
    const html = renderToStaticMarkup(createElement(NotFoundContent));
    expect(html).toContain('公司组件');
    expect(html).not.toContain('我的资产库');
  });
});
