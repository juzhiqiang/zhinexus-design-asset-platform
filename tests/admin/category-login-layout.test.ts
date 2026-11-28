import { createElement, isValidElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const seam = vi.hoisted(() => ({ states: [] as unknown[], cursor: 0, refs: [] as { current: unknown }[], refCursor: 0, create: vi.fn(), update: vi.fn() }));
vi.mock('react', async (original) => {
  const actual = await original<typeof import('react')>();
  return { ...actual, useEffect: () => undefined, useMemo: (fn: () => unknown) => fn(),
    useState: (initial: unknown) => {
      const index = seam.cursor++;
      if (!(index in seam.states)) seam.states[index] = typeof initial === 'function' ? (initial as () => unknown)() : initial;
      return [seam.states[index], (value: unknown) => { seam.states[index] = typeof value === 'function' ? (value as (old: unknown) => unknown)(seam.states[index]) : value; }];
    },
    useRef: (initial: unknown) => seam.refs[seam.refCursor++] ?? (seam.refs[seam.refCursor - 1] = { current: initial }),
  };
});
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn() }) }));
vi.mock('../../apps/admin/app/lib/auth.js', () => ({
  getStoredSession: () => ({ subject: 'admin', token: 'test-token' }), loadCompanySession: async () => null,
  notifySessionExpired: vi.fn(), platformApiOrigin: 'https://api.example.test', companyLoginUrl: '/oidc/start', saveSession: vi.fn(),
}));
vi.mock('../../apps/admin/app/lib/categories-client.js', () => ({
  CategoryApiError: class extends Error {}, listComponentCategories: vi.fn(),
  createComponentCategory: seam.create, updateComponentCategory: seam.update,
}));
import CategoriesConsole from '../../apps/admin/app/categories/page.js';
import { TokenLoginForm } from '../../apps/admin/app/login/TokenLoginForm.js';

type Element = ReactElement<Record<string, unknown>>;
function find(node: unknown, predicate: (element: Element) => boolean): Element | undefined {
  if (Array.isArray(node)) { for (const child of node) { const found = find(child, predicate); if (found) return found; } return undefined; }
  if (!isValidElement(node)) return undefined;
  const element = node as Element;
  return predicate(element) ? element : find(element.props.children, predicate);
}
function render() { seam.cursor = 0; seam.refCursor = 0; return CategoriesConsole(); }
function named(node: unknown, type: string, name: string) {
  const found = find(node, (element) => element.type === type && element.props.children === name);
  expect(found, `${type} ${name}`).toBeDefined();
  return found!;
}
beforeEach(() => { seam.states = []; seam.cursor = 0; seam.refs = []; seam.refCursor = 0; vi.clearAllMocks(); });

describe('分类与登录布局', () => {
  it('分类使用原生模态编辑，创建失败保留输入和对话框', async () => {
    let tree = render();
    seam.states[3] = true; // 分类列表成功鉴权
    tree = render();
    const dialog = find(tree, (element) => element.type === 'dialog');
    expect(dialog).toBeDefined();
    const handle = { showModal: vi.fn(), close: vi.fn() };
    (dialog!.props.ref as { current: unknown }).current = handle;
    (named(tree, 'button', '新建分类').props.onClick as () => void)();
    tree = render();
    const input = find(tree, (element) => element.type === 'input' && element.props.id === 'category-name');
    expect(input).toBeDefined();
    (input!.props.onChange as (event: unknown) => void)({ target: { value: '基础图表' } });
    seam.create.mockRejectedValueOnce(new Error('分类已存在'));
    tree = render();
    const form = find(tree, (element) => element.type === 'form');
    await (form!.props.onSubmit as (event: unknown) => Promise<void>)({ preventDefault: vi.fn() });
    tree = render();
    expect(find(tree, (element) => element.type === 'input' && element.props.id === 'category-name')?.props.value).toBe('基础图表');
    expect(find(tree, (element) => element.props.role === 'alert' && element.props.children === '分类已存在')).toBeDefined();
    expect(handle.showModal).toHaveBeenCalled();
    expect(handle.close).not.toHaveBeenCalled();
  });
  it('企业登录名称明确，令牌入口默认折叠在高级登录中', () => {
    const html = renderToStaticMarkup(createElement(TokenLoginForm));
    expect(html).toContain('企业统一登录');
    expect(html).toContain('<summary>高级登录：使用已有凭证</summary>');
    expect(html).not.toMatch(/<details[^>]* open/);
  });
});
