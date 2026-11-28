import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createEmptySevenComponentsDraft, createSevenComponentsManifest } from '../../apps/admin/app/lib/uploads/manifest-form.js';

const seam = vi.hoisted(() => ({ job: null as unknown, manifest: null as unknown, mode: 'metadata', filter: 'all', validation: null as unknown, fileIssues: null as unknown, arrayIndex: 0, booleanIndex: 0, selectedIds: null as string[] | null, submitting: false }));
vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: any) => createElement('a', { href, ...rest }, children) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn() }), useSearchParams: () => new URLSearchParams() }));
vi.mock('../../apps/admin/app/lib/auth.js', () => ({
  getStoredSession: () => ({ token: 'test', subject: 'publisher', roles: ['publisher'], channel: 'web' }),
  loadCompanySession: async () => null, platformApiOrigin: 'http://localhost:3000',
  getAuthCredentials: () => 'omit', getAuthHeaders: () => ({}), notifySessionExpired: () => undefined,
}));
vi.mock('react', async (original) => {
  const actual = await original<typeof import('react')>();
  return { ...actual, use: () => ({ jobId: 'job-1' }), useState: (initial: unknown) => {
    if (initial === null && seam.job) return [seam.job, () => undefined];
    if (initial === 'all') return [seam.filter, () => undefined];
    if (initial && typeof initial === 'object' && 'missingVariantIds' in initial && seam.validation) return [seam.validation, () => undefined];
    if (initial === false) { seam.booleanIndex++; if (seam.booleanIndex === 3 && seam.submitting) return [true, () => undefined]; }
    if (Array.isArray(initial)) { seam.arrayIndex++; if (seam.arrayIndex === 1 && seam.selectedIds) return [seam.selectedIds, () => undefined]; if (seam.arrayIndex === 2 && seam.fileIssues) return [seam.fileIssues, () => undefined]; }
    if (initial === 'metadata') return [seam.mode, () => undefined];
    if (initial && typeof initial === 'object' && 'schemaVersion' in initial && seam.manifest) return [seam.manifest, () => undefined];
    return actual.useState(initial as never);
  } };
});
import Upload from '../../apps/admin/app/upload/page.js';
import Jobs from '../../apps/admin/app/jobs/page.js';
import Job from '../../apps/admin/app/jobs/[jobId]/page.js';
import Match from '../../apps/admin/app/match/page.js';

beforeEach(() => { seam.job = null; seam.manifest = null; seam.mode = 'metadata'; seam.filter = 'all'; seam.validation = null; seam.fileIssues = null; seam.arrayIndex = 0; seam.booleanIndex = 0; seam.selectedIds = null; seam.submitting = false; });
describe('发布工作流布局', () => {
  it('空工作区只引导导入，先呈现导入入口并保持提交禁用', () => {
    const html = renderToStaticMarkup(createElement(Upload));
    expect(html).toContain('先导入发布清单');
    expect(html).not.toContain('发布前检查未通过');
    expect(html).not.toContain('未就绪:');
    expect(html.indexOf('id="import-manifest-input"')).toBeLessThan(html.indexOf('发布实现与分类选择'));
    expect(html).toMatch(/disabled=""[^>]*>确认并提交发布/);
  });
  it('导入双框架缺图清单后仍阻断发布并提供缺图定位', () => {
    seam.manifest = createEmptySevenComponentsDraft('0.0.6').manifest;
    const html = renderToStaticMarkup(createElement(Upload));
    expect(html).toContain('只看缺图');
    expect(html).toContain('只看异常');
    expect(html).toContain('定位首个缺图');
    expect(html).toContain('Vue 3');
    expect(html).toContain('React 19');
    expect(html).toContain('缺少有效展示截图');
    expect(html).toMatch(/disabled=""[^>]*>确认并提交发布/);
  });
  it('缺图过滤仅隐藏已有截图的行，不改变完整发布校验与提交阻断', () => {
    const draft = createSevenComponentsManifest('0.0.6').manifest;
    draft.variants[0]!.screenshots = [];
    seam.manifest = draft;
    seam.filter = 'missing';
    const html = renderToStaticMarkup(createElement(Upload));
    expect((html.match(/class="variant-shot-card"/g) ?? []).length).toBe(1);
    expect(html).toContain('id="variant-' + draft.variants[0]!.variantId + '"');
    expect(html).toMatch(/disabled=""[^>]*>确认并提交发布/);
  });
  it('API 文档异常可筛选到关联实现并提供定位入口', () => {
    const draft = createEmptySevenComponentsDraft('0.0.6').manifest;
    seam.manifest = draft;
    seam.filter = 'error';
    seam.fileIssues = [{ code: 'CHECKSUM_MISMATCH', path: draft.variants[0]!.api.path, message: 'API 文档摘要不一致' }];
    const html = renderToStaticMarkup(createElement(Upload));
    expect(html).toContain('id="variant-' + draft.variants[0]!.variantId + '"');
    expect(html).toContain('定位 ' + draft.variants[0]!.variantId);
    expect((html.match(/class="variant-shot-card"/g) ?? []).length).toBe(1);
  });
  it.each([false, true])('检查通过且提交状态为 %s 时不误报检查失败', (submitting) => {
    const draft = createSevenComponentsManifest('0.0.6').manifest;
    for (const variant of draft.variants) delete variant.category;
    seam.manifest = draft;
    seam.selectedIds = draft.variants.map(variant => variant.variantId);
    seam.validation = { ok: true, missingVariantIds: [], issues: [] };
    seam.submitting = submitting;
    const html = renderToStaticMarkup(createElement(Upload));
    expect(html).toContain('发布前检查已通过');
    expect(html).toContain('全部 14 个实现均已关联有效截图');
    expect(html).not.toContain('仍有截图或文件检查未通过');
    if (submitting) expect(html).toMatch(/disabled=""[^>]*>正在执行上传流水线/);
    else expect(html).not.toMatch(/disabled=""[^>]*>确认并提交发布/);
  });
  it('列表明确最近50条范围，使用发布任务名称', () => {
    const html = renderToStaticMarkup(createElement(Jobs));
    expect(html).toContain('<h1>发布任务</h1>');
    expect(html).toContain('最近 50 条');
    expect(html.indexOf('>发布包 / 版本</th>')).toBeLessThan(html.indexOf('>任务 ID</th>'));
  });
  it.each(['READY', 'CONFLICT', 'REJECTED'])('终态 %s 不再显示正在检查或进行中的当前操作', (state) => {
    seam.job = { state, stage: state === 'READY' ? 'READY' : 'ENSURE_PACKAGES', attempt: 0 };
    const html = renderToStaticMarkup(createElement(Job, { params: Promise.resolve({ jobId: 'job-1' }) }));
    expect(html).toContain('阶段进度');
    expect(html).not.toContain('作业动态');
    expect(html).not.toContain('正在检查产物可达性');
    expect(html).not.toContain('进行中');
    expect(html).toContain(state === 'READY' ? '发布结果：已就绪' : '发布结果：已终止');
  });
  it.each(['metadata', 'exact', 'design'])('匹配模式 %s 只挂载该模式，项目环境可折叠', (mode) => {
    seam.mode = mode;
    const html = renderToStaticMarkup(createElement(Match));
    expect(html).toContain('role="tablist"');
    expect(html).toContain('<summary>项目环境');
    expect(html.includes('id="search-query-input"')).toBe(mode === 'metadata');
    expect(html.includes('id="cq-submit"')).toBe(mode === 'exact');
    expect(html.includes('id="design-submit"')).toBe(mode === 'design');
    if (mode === 'design') expect(html).toContain('<summary>高级 JSON 配置');
  });
});
