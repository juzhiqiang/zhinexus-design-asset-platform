'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import type { ApiMessages } from '@company/contracts';
import { ScopeTabs } from '../_site/ScopeTabs';
import { clearSession, companyLoginUrl, getSessionSnapshot, loadCompanySession, subscribeToSession, type UserSession } from '../lib/auth';
import { getDisplayEnhancement } from '../lib/catalog';
import { fetchMyComponents } from '../lib/library-client';

type LibraryItem = ApiMessages['componentsResponse']['items'][number];

type ViewState =
  | { kind: 'loading' }
  | { kind: 'unauthenticated' }
  | { kind: 'forbidden' }
  | { kind: 'error'; message: string }
  | { kind: 'ready'; items: LibraryItem[] };

function LockIcon() {
  return (
    <svg width="42" height="42" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="4" y="11" width="16" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
      <circle cx="12" cy="16" r="1" fill="currentColor" />
    </svg>
  );
}

export default function CompanyLibraryPage() {
  const [session, setSession] = useState<UserSession | null>(null);
  const [view, setView] = useState<ViewState>({ kind: 'loading' });
  const [selectedFramework, setSelectedFramework] = useState<'all' | 'vue' | 'react'>('all');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const searchInputRef = useRef<HTMLInputElement>(null);

  const generationRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  const clearPrivateData = useCallback((next: ViewState, clearAuth = false) => {
    generationRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
    if (clearAuth) {
      setSession(null);
    }
    setView(next);
  }, []);

  const refreshLibrary = useCallback(async () => {
    const gen = ++generationRef.current;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    // 重检开始立即清空旧账号/旧权限的 ready 数据，防止切换账号延迟期间继续展示旧资产
    setView({ kind: 'loading' });

    const currentSession = await loadCompanySession();
    if (gen !== generationRef.current || controller.signal.aborted) return;

    if (!currentSession) {
      setSession(null);
      setView({ kind: 'unauthenticated' });
      return;
    }

    setSession(currentSession);
    const result = await fetchMyComponents(currentSession, { signal: controller.signal });
    if (gen !== generationRef.current || controller.signal.aborted) return;

    if (result.status === 'unauthenticated') {
      clearSession();
      clearPrivateData({ kind: 'unauthenticated' }, true);
      return;
    }
    if (result.status === 'forbidden') {
      clearPrivateData({ kind: 'forbidden' });
      return;
    }
    if (result.status !== 'ok') {
      clearPrivateData({ kind: 'error', message: result.status === 'error' ? result.message : '无法加载已授权组件目录。' });
      return;
    }

    setView({ kind: 'ready', items: result.data.items });
  }, [clearPrivateData]);

  useEffect(() => {
    void refreshLibrary();
    const onFocus = () => {
      void refreshLibrary();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void refreshLibrary();
      }
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    const unsubscribe = subscribeToSession(() => {
      if (!getSessionSnapshot()) {
        clearPrivateData({ kind: 'unauthenticated' }, true);
      }
    });
    return () => {
      generationRef.current += 1;
      abortRef.current?.abort();
      unsubscribe();
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [clearPrivateData, refreshLibrary]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) {
        return;
      }
      if (searchInputRef.current) {
        event.preventDefault();
        searchInputRef.current.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleLogout = () => {
    clearSession();
    clearPrivateData({ kind: 'unauthenticated' }, true);
  };

  const items = view.kind === 'ready' ? view.items : [];
  const categories = useMemo(
    () => Array.from(new Set(items.map((item) => getDisplayEnhancement(item.componentId)?.category).filter((value): value is string => Boolean(value)))),
    [items],
  );

  const filteredItems = items.filter((item) => {
    if (selectedFramework !== 'all' && !item.variants.some((v) => v.framework === selectedFramework)) {
      return false;
    }
    const display = getDisplayEnhancement(item.componentId);
    if (selectedCategory !== 'all' && display?.category !== selectedCategory) {
      return false;
    }
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      const hit =
        item.componentId.toLowerCase().includes(q) ||
        (display?.name.toLowerCase().includes(q) ?? false) ||
        (display?.chineseName.toLowerCase().includes(q) ?? false) ||
        (display?.description.toLowerCase().includes(q) ?? false);
      if (!hit) return false;
    }
    return true;
  });

  const isFiltered = selectedFramework !== 'all' || selectedCategory !== 'all' || searchQuery.trim().length > 0;

  return (
    <main>
      <header className="gallery-page-head">
        <h1>组件画廊</h1>

        {session && (
          <div className="session-bar">
            <span className="tag" data-testid="library-subject">{session.subject}</span>
            <button type="button" className="subtle-btn" onClick={() => void refreshLibrary()}>
              刷新权限与目录
            </button>
            <button type="button" className="subtle-btn" onClick={handleLogout}>
              退出登录
            </button>
          </div>
        )}
      </header>

      <ScopeTabs active="company" />

      {view.kind === 'loading' && (
        <section className="auth-gate-card" role="status">
          <h2>正在校验登录状态与资产权限…</h2>
          <p>公司组件仅在客户端实时校验身份与权限后读取。</p>
        </section>
      )}

      {view.kind === 'unauthenticated' && (
        <section className="auth-gate-card" data-testid="library-unauthenticated">
          <div className="auth-gate-icon">
            <LockIcon />
          </div>
          <h2>登录后查看公司组件</h2>
          <p>仅展示你有权限访问的内部组件。</p>
          <div className="empty-state-actions">
            <a href={companyLoginUrl} className="primary-btn">
              使用公司账号登录
            </a>
          </div>
        </section>
      )}

      {view.kind === 'forbidden' && (
        <section className="auth-gate-card" role="alert" data-testid="library-forbidden">
          <h2>暂无访问权限</h2>
          <p>当前账号未被授予内部组件目录读取权限，或权限已被撤销。</p>
        </section>
      )}

      {view.kind === 'error' && (
        <section className="auth-gate-card" role="alert">
          <h2>目录读取失败</h2>
          <p>{view.message}</p>
          <div className="empty-state-actions">
            <button type="button" className="primary-btn" onClick={() => void refreshLibrary()}>
              重新加载
            </button>
          </div>
        </section>
      )}

      {view.kind === 'ready' && (
        <>
          {items.length > 0 && (
            <>
              <div className="catalog-toolbar">
                <div className="search-field">
                  <span className="search-field__icon" aria-hidden="true">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                      <circle cx="11" cy="11" r="7" />
                      <path d="m20 20-3.6-3.6" />
                    </svg>
                  </span>
                  <input
                    ref={searchInputRef}
                    type="search"
                    className="search-box"
                    placeholder="搜索已授权组件名称或用途"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    aria-label="搜索已授权组件"
                  />
                  <span className="search-field__kbd" aria-hidden="true">/</span>
                </div>

                <div className="toolbar-controls">
                  <div className="segmented-control" role="tablist" aria-label="按框架筛选">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={selectedFramework === 'all'}
                      className="segmented-btn"
                      onClick={() => setSelectedFramework('all')}
                    >
                      全部框架
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={selectedFramework === 'vue'}
                      className="segmented-btn"
                      onClick={() => setSelectedFramework('vue')}
                    >
                      Vue 3
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={selectedFramework === 'react'}
                      className="segmented-btn"
                      onClick={() => setSelectedFramework('react')}
                    >
                      React 19
                    </button>
                  </div>

                  {categories.length > 0 && (
                    <div className="category-select-wrap">
                      <select
                        className="category-select"
                        aria-label="按分类筛选"
                        value={selectedCategory}
                        onChange={(e) => setSelectedCategory(e.target.value)}
                      >
                        <option value="all">全部分类</option>
                        {categories.map((category) => (
                          <option key={category} value={category}>
                            {category}
                          </option>
                        ))}
                      </select>
                      <span className="category-select__chevron" aria-hidden="true">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="m6 9 6 6 6-6" />
                        </svg>
                      </span>
                    </div>
                  )}
                </div>
              </div>

              <div className="catalog-meta-row">
                <span>
                  {isFiltered
                    ? `${filteredItems.length} / ${items.length} 个组件`
                    : `${filteredItems.length} 个组件`}
                </span>
                <span>仅展示你有权限访问的内部组件</span>
              </div>
            </>
          )}

          {filteredItems.length > 0 ? (
            <div className="components-grid" data-testid="library-grid">
              {filteredItems.map((item) => {
                const display = getDisplayEnhancement(item.componentId);
                const activeVariant =
                  selectedFramework === 'all'
                    ? item.variants[0]!
                    : item.variants.find((v) => v.framework === selectedFramework) ?? item.variants[0]!;
                const detailHref = `/library/${encodeURIComponent(activeVariant.variantReleaseId)}`;
                return (
                  <article key={item.componentId} className="component-card">
                    <div className="card-header">
                      <div>
                        <h2 className="card-title">
                          <Link href={detailHref} className="card-primary-link">{display?.chineseName ?? item.componentId}</Link>
                        </h2>
                        <div className="card-subtitle">
                          {display?.name ?? item.componentId} ({item.componentId})
                        </div>
                      </div>
                      <Link
                        href={detailHref}
                        className="card-arrow"
                        aria-label={`打开 ${display?.chineseName ?? item.componentId} 详情`}
                      >
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M7 17 17 7" />
                          <path d="M7 7h10v10" />
                        </svg>
                      </Link>
                    </div>

                    <p className="card-desc">
                      {display?.description ?? `已授权内部组件资产 ${item.componentId}。`}
                    </p>

                    <div className="card-tags">
                      {display?.category && <span className="tag">{display.category}</span>}
                      {item.variants.map((v) => (
                        <Link
                          key={v.variantReleaseId}
                          href={`/library/${encodeURIComponent(v.variantReleaseId)}`}
                          className={`tag ${v.framework === 'vue' ? 'tag-framework-vue' : 'tag-framework-react'}`}
                        >
                          {v.framework === 'vue' ? 'Vue 3' : 'React 19'} · v{v.packageVersion}
                        </Link>
                      ))}
                    </div>

                    <div className="card-footer">
                      <span className="card-version">
                        {activeVariant.packageName}@{activeVariant.packageVersion}
                      </span>
                      <Link href={detailHref} className="card-link">
                        查看已授权详情与预览 →
                      </Link>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <section className="empty-state" data-testid="library-empty">
              <h2>暂无已授权的内部组件资产</h2>
              <p>当前账号已登录，但尚未分配可读取的内部组件资产，或筛选条件无匹配结果。</p>
              {isFiltered && (
                <div className="empty-state-actions">
                  <button
                    type="button"
                    className="primary-btn"
                    onClick={() => {
                      setSearchQuery('');
                      setSelectedFramework('all');
                      setSelectedCategory('all');
                    }}
                  >
                    清除搜索与筛选
                  </button>
                </div>
              )}
            </section>
          )}
        </>
      )}
    </main>
  );
}
