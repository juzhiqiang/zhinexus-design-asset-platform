'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { ScopeTabs } from '../../_site/ScopeTabs';
import type { CatalogResult } from '../../lib/catalog';
import type { ComponentCatalogItem } from '../../lib/types';

function CatalogThumbnail({ item, variant }: { item: ComponentCatalogItem; variant: ComponentCatalogItem['defaultVariant'] }) {
  if (!variant.thumbnail) {
    return (
      <div className="card-thumbnail-frame card-thumbnail-placeholder" role="img" aria-label={item.chineseName + '暂无预览图'}>
        暂无预览图
      </div>
    );
  }

  return (
    <CatalogThumbnailImage key={variant.variantReleaseId + ':' + variant.thumbnail.url} item={item} variant={variant} />
  );
}

function CatalogThumbnailImage({ item, variant }: { item: ComponentCatalogItem; variant: ComponentCatalogItem['defaultVariant'] }) {
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const thumbnail = variant.thumbnail!;
  const imageRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    // A server-rendered image can fail before React attaches its error handler.
    if (imageRef.current?.complete && imageRef.current.naturalWidth === 0) {
      setFailed(true);
    }
  }, [attempt, thumbnail.url]);

  return (
    <div className="card-thumbnail-frame">
      {failed ? (
        <div className="card-thumbnail-fallback" role="status">
          <span>预览图暂时无法加载</span>
          <button
            type="button"
            className="card-thumbnail-retry"
            onClick={() => {
              setAttempt((value) => value + 1);
              setFailed(false);
            }}
          >
            重试预览图
          </button>
        </div>
      ) : (
        <img
          key={attempt}
          ref={imageRef}
          className="card-thumbnail"
          src={thumbnail.url}
          alt={item.chineseName + '（' + variant.frameworkName + '）预览图'}
          width={thumbnail.width}
          height={thumbnail.height}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
        />
      )}
    </div>
  );
}

export function CatalogViewer({
  initialItems,
  initialStatus = initialItems.length > 0 ? 'ready' : 'empty',
}: {
  initialItems: ComponentCatalogItem[];
  initialStatus?: CatalogResult['status'];
}) {
  const [selectedFramework, setSelectedFramework] = useState<'all' | 'vue' | 'react'>('all');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const searchInputRef = useRef<HTMLInputElement>(null);

  const categories = useMemo(
    () => Array.from(new Set(initialItems.map((item) => item.category).filter(Boolean))),
    [initialItems],
  );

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

  const filteredItems = initialItems.filter((item) => {
    if (selectedFramework !== 'all' && !item.variants.some((v) => v.framework === selectedFramework)) {
      return false;
    }
    if (selectedCategory !== 'all' && item.category !== selectedCategory) {
      return false;
    }
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      const match =
        item.name.toLowerCase().includes(q) ||
        item.chineseName.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.id.toLowerCase().includes(q);
      if (!match) return false;
    }
    return true;
  });

  const isFiltered = selectedFramework !== 'all' || selectedCategory !== 'all' || searchQuery.trim().length > 0;

  return (
    <div>
      <header className="gallery-page-head">
        <h1>组件画廊</h1>
      </header>

      <ScopeTabs active="public" />

      {initialStatus === 'ready' && (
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
                placeholder="搜索组件名称或用途"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="搜索组件"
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
            </div>
          </div>

          <div className="catalog-meta-row">
            <span>
              {isFiltered
                ? `${filteredItems.length} / ${initialItems.length} 个组件`
                : `${filteredItems.length} 个组件`}
            </span>
            <span>公开组件 · Ready 资产</span>
          </div>
        </>
      )}

      {initialStatus === 'error' ? (
        <section className="empty-state" role="alert">
          <h2>公开目录暂时不可用</h2>
          <p>目录服务暂时没有响应，请稍后重试。</p>
          <div className="empty-state-actions">
            <button
              type="button"
              className="primary-btn"
              onClick={() => window.location.reload()}
            >
              重试加载目录
            </button>
          </div>
        </section>
      ) : initialStatus === 'empty' ? (
        <section className="empty-state" aria-live="polite">
          <h2>暂无公开组件</h2>
          <p>目前没有已批准公开并可检索的 Ready 组件资产。</p>
          <div className="empty-state-actions">
            <Link href="/library" className="primary-btn" prefetch={false}>
              查看公司组件
            </Link>
          </div>
        </section>
      ) : filteredItems.length > 0 ? (
        <>
          <div className="components-grid">
            {filteredItems.map((item) => {
              const variant = selectedFramework === 'all'
                ? item.variants.find((entry) => entry.thumbnail) ?? item.defaultVariant
                : item.variants.find((entry) => entry.framework === selectedFramework)!;
              const detailHref = `/components/${item.id}`;
              return (
                <article key={item.id} className="component-card">
                  <div className="card-header">
                    <div>
                      <h2 className="card-title">
                        <Link href={detailHref} className="card-primary-link">{item.chineseName}</Link>
                      </h2>
                      <div className="card-subtitle">{item.name} ({item.id})</div>
                    </div>
                    <Link
                      href={detailHref}
                      className="card-arrow"
                      aria-label={`打开 ${item.chineseName} 详情`}
                    >
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M7 17 17 7" />
                        <path d="M7 7h10v10" />
                      </svg>
                    </Link>
                  </div>

                  <p className="card-desc">{item.description}</p>

                  <div className="card-tags">
                    <span className="tag">{item.category}</span>
                    {item.variants.some((v) => v.framework === 'vue') && (
                      <span className="tag tag-framework-vue">Vue 3</span>
                    )}
                    {item.variants.some((v) => v.framework === 'react') && (
                      <span className="tag tag-framework-react">React 19</span>
                    )}
                    {variant.availability && (
                      <span className="tag tag-ready">{variant.availability}</span>
                    )}
                  </div>

                  <CatalogThumbnail item={item} variant={variant} />

                  <div className="card-footer">
                    <span className="card-version">v{variant.packageVersion}</span>
                    <Link href={detailHref} className="card-link">
                      查看详情与预览 →
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>

          <div className="catalog-footer-meta">
            <span>{isFiltered ? `已按当前条件筛选出 ${filteredItems.length} 个组件` : '已显示全部公开组件'}</span>
            <span>第 1 页</span>
          </div>
        </>
      ) : (
        <section className="empty-state" aria-live="polite">
          <h2>没有找到匹配的组件</h2>
          <p>尝试调整搜索词、框架或分类筛选条件。</p>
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
        </section>
      )}
    </div>
  );
}
