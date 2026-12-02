import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

const mockPathname = vi.fn(() => '/components');
vi.mock('next/navigation', () => ({
  usePathname: () => mockPathname(),
}));

import {
  clearSession,
  formatUserDisplay,
  getSessionSnapshot,
  saveSession,
} from '../../apps/gallery/app/lib/auth';
import { SiteHeader } from '../../apps/gallery/app/_site/SiteHeader';

function makeToken(payload: Record<string, unknown>): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${header}.${body}.sig`;
}

describe('画廊顶栏登录用户信息展示与会话快照', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('格式化用户名、缩写头像与角色标签，去除 oidc: 前缀', () => {
    expect(formatUserDisplay({ subject: 'gallery-reader', roles: ['reader'] })).toEqual({
      displayName: 'gallery-reader',
      initials: 'GR',
      roleLabel: 'reader',
    });

    expect(formatUserDisplay({ subject: 'oidc:alice@company.com', roles: ['publisher', 'reader'] })).toEqual({
      displayName: 'alice@company.com',
      initials: 'AC',
      roleLabel: 'publisher · reader',
    });

    expect(formatUserDisplay({ subject: 'admin', roles: [] })).toEqual({
      displayName: 'admin',
      initials: 'AD',
      roleLabel: '公司账号',
    });
  });

  it('getSessionSnapshot 在会话未变化时返回稳定引用并在退出登录时清空', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('window', {});
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, v); },
      removeItem: (k: string) => { store.delete(k); },
    });
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(null, { status: 204 }))));

    const token = makeToken({ sub: 'alice', roles: ['reader'], exp: Math.floor(Date.now() / 1000) + 3600 });
    saveSession(token);

    const first = getSessionSnapshot();
    const second = getSessionSnapshot();
    expect(first).not.toBeNull();
    expect(first?.subject).toBe('alice');
    expect(second).toBe(first);

    clearSession();
    expect(getSessionSnapshot()).toBeNull();
  });

  it('SSR 阶段默认渲染登录入口，避免泄露客户端私有会话', () => {
    mockPathname.mockReturnValue('/components');
    const html = renderToStaticMarkup(createElement(SiteHeader));
    expect(html).toContain('href="/library"');
    expect(html).toContain('登录');
  });
});
