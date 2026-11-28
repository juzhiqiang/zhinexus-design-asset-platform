import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { assetListHref, parseAssetListState, safeAssetReturnPath } from '../../apps/admin/app/assets/asset-navigation';
import AssetsPage from '../../apps/admin/app/assets/page';
import AssetDetail from '../../apps/admin/app/assets/asset-detail';
import AssetDetailPage from '../../apps/admin/app/assets/[variantReleaseId]/page';

const renderSeam = vi.hoisted(() => ({ items: undefined as unknown[] | undefined, detail: undefined as unknown, search: '' }));
vi.mock('react', async (loadOriginal) => {
  const actual = await loadOriginal<typeof import('react')>();
  return { ...actual, useState: (init: unknown) => {
    if (Array.isArray(init) && renderSeam.items !== undefined) {
      const items = renderSeam.items;
      renderSeam.items = undefined;
      return [items, () => undefined];
    }
    if (init === null && renderSeam.detail !== undefined) {
      const detail = renderSeam.detail;
      renderSeam.detail = undefined;
      return [detail, () => undefined];
    }
    return actual.useState(init as never);
  } };
});

vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(renderSeam.search), useRouter: () => ({ replace: vi.fn(), push: vi.fn() }) }));
vi.mock('next/link', () => ({ default: ({ href, children, ...props }: { href: string; children: unknown }) => createElement('a', { href, ...props }, children as never) }));

beforeEach(() => { renderSeam.items = undefined; renderSeam.detail = undefined; renderSeam.search = ''; });

const variants = [
  { variantReleaseId: 'line-vue-1', variantId: 'line-vue', framework: 'vue', packageName: '@company/charts-vue', packageVersion: '0.1.0' },
  { variantReleaseId: 'line-react-1', variantId: 'line-react', framework: 'react', packageName: '@company/charts-react', packageVersion: '0.1.0' },
];

const detail = {
  variantReleaseId: 'line-vue-1', availability: 'Ready', reportSource: 'local-automatic', baselineStatus: 'accepted', indexStatus: 'pending', isPublic: false,
  baselineHeads: [{ exampleId: 'default', environmentKey: 'environment', revisionId: 'revision-1', screenshotId: 'shot-1' }],
  package: { name: '@company/charts-vue', version: '0.1.0', tarball: { path: 'charts.tgz', sha256: 'a'.repeat(64), bytes: 1024 } },
  variant: { componentId: 'line', variantId: 'line-vue', framework: 'vue', category: 'charts', exportName: 'LineChart', exportPath: './line', api: { path: 'api.json' }, docs: { path: 'docs.md' }, screenshots: [{ id: 'shot-1', source: 'local-automatic', variantId: 'line-vue', exampleId: 'default', environmentKey: 'environment', image: { path: 'line.png', sha256: 'b'.repeat(64), bytes: 512 } }] },
};

describe('asset layout navigation', () => {
  it('round trips search, framework, category, view and page', () => {
    const state = { query: '折线 & 图', framework: 'vue' as const, category: 'chart', page: 3, view: 'variants' as const };
    expect(parseAssetListState(new URL(assetListHref(state), 'https://admin.example').searchParams)).toEqual(state);
    expect(parseAssetListState(new URLSearchParams())).toEqual({ query: '', framework: 'all', category: '', page: 1, view: 'components' });
  });
  it.each(['0', '-1', '1.5', 'abc', 'Infinity', '9007199254740992'])('normalizes illegal page %s', (page) => {
    expect(parseAssetListState(new URLSearchParams({ page })).page).toBe(1);
  });
  it.each(['https://evil.example/assets', '//evil.example/assets', '/assets/other', '/assets#other', '/assets?returnTo=https://evil.example', '/assets\evil'])('rejects unsafe or unrelated return path %s', (path) => {
    expect(safeAssetReturnPath(path)).toBe('/assets');
  });
  it('preserves only list filter state in a safe return path', () => {
    expect(safeAssetReturnPath('/assets?q=chart&framework=react&category=line&page=2')).toBe('/assets?q=chart&framework=react&category=line&page=2');
  });
  it('renders a full width list without an empty detail inspector', () => {
    const html = renderToStaticMarkup(createElement(AssetsPage));
    expect(html).toContain('组件资产列表');
    expect(html).toContain('逻辑组件');
    expect(html).not.toContain('zn-grid-2');
    expect(html).not.toContain('版本详情与维护');
    expect(html).toContain('tabindex="0"');
  });
});


describe('asset list and detail presentation', () => {
  it('groups both frameworks in one logical component row and keeps filter context in detail links', () => {
    renderSeam.items = [{ componentId: 'line', variants }];
    renderSeam.search = 'q=line&framework=vue&category=charts&page=2';
    const html = renderToStaticMarkup(createElement(AssetsPage));
    expect((html.match(/scope="row"/g) ?? []).length).toBe(1);
    expect(html).toContain('Vue 3');
    expect(html).toContain('React 19');
    expect(html).toContain('/assets/line-vue-1?returnTo=%2Fassets%3Fq%3Dline');
    expect(html).toContain('/assets/line-react-1?returnTo=');
  });
  it('preserves the implementation detail list view', () => {
    renderSeam.items = [{ componentId: 'line', variants }];
    renderSeam.search = 'view=variants';
    const html = renderToStaticMarkup(createElement(AssetsPage));
    expect((html.match(/scope="row"/g) ?? []).length).toBe(2);
  });
  it('renders independent trust states, protected preview and all maintenance scopes in the detail', () => {
    renderSeam.detail = detail;
    const html = renderToStaticMarkup(createElement(AssetDetail, { releaseId: 'line-vue-1', returnTo: '/assets?q=line' }));
    expect(html).toContain('VUE · line-vue · @company/charts-vue@0.1.0');
    for (const text of ['可用状态（包与预览可达）', '检查报告来源', '视觉基线确认', '检索索引状态', 'asset-panel-overview', 'asset-panel-preview', 'asset-panel-docs', 'asset-panel-reports', '启动沙箱预览', '复制摘要', '修改组件可见性', '确认或更新视觉基线', '废弃当前版本', '登记兼容实测证据', '作用范围：逻辑组件', '作用范围：当前框架实现', '作用范围：当前实现版本', 'default / environment']) expect(html).toContain(text);
    expect((html.match(/<details/g) ?? []).length).toBe(4);
    expect(html).not.toContain('<details open');
    expect(html).toContain('aria-labelledby="asset-tab-docs"');
  });
  it('resolves direct route context and rejects an external back link', async () => {
    const element = await AssetDetailPage({ params: Promise.resolve({ variantReleaseId: 'line-react-1' }), searchParams: Promise.resolve({ returnTo: 'https://evil.example' }) });
    expect(element.props.releaseId).toBe('line-react-1');
    expect(element.props.returnTo).toBe('/assets');
    expect(element.key).toBe('line-react-1');
  });
});
