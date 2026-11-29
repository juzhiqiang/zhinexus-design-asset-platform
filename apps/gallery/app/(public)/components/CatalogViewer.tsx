'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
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
  const [searchQuery, setSearchQuery] = useState('');

  const filteredItems = initialItems.filter((item) => {
    if (selectedFramework !== 'all') {
      const hasFramework = item.variants.some((v) => v.framework === selectedFramework);
      if (!hasFramework) return false;
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const match =
        item.name.toLowerCase().includes(q) ||
        item.chineseName.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.id.toLowerCase().includes(q);
      if (!match) return false;
    }
    return true;
  });

  return (
    <div>
      <header className="page-head-row">
        <div className="page-head-copy">
          <p className="eyebrow">Zhinexus 组件资产平台 · PUBLIC CATALOG</p>
          <h1>Vue 与 React 组件目录</h1>
          <p className="lead">浏览组件能力、API、示例、版本和验证信息。</p>
        </div>
        {initialStatus === 'ready' && (
          <div className="session-bar">
            <span className="tag">{filteredItems.length} / {initialItems.length} 项公开资产</span>
          </div>
        )}
      </header>

      {initialStatus === 'ready' && (
        <div className="catalog-toolbar">
          <div className="framework-filters" role="tablist" aria-label="按框架筛选">
            <button
              type="button"
              role="tab"
              aria-selected={selectedFramework === 'all'}
              className={`filter-btn ${selectedFramework === 'all' ? 'active' : ''}`}
              onClick={() => setSelectedFramework('all')}
            >
              全部框架
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={selectedFramework === 'vue'}
              className={`filter-btn ${selectedFramework === 'vue' ? 'active' : ''}`}
              onClick={() => setSelectedFramework('vue')}
            >
              Vue 3
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={selectedFramework === 'react'}
              className={`filter-btn ${selectedFramework === 'react' ? 'active' : ''}`}
              onClick={() => setSelectedFramework('react')}
            >
              React 19
            </button>
          </div>

          <input
            type="search"
            className="search-box"
            placeholder="搜索图表或组件名称..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            aria-label="搜索组件"
          />
        </div>
      )}

      {initialStatus === 'error' ? (
        <section className="empty-state" role="alert">
          <p className="empty-state__eyebrow">PUBLIC REGISTRY · TEMPORARILY UNAVAILABLE</p>
          <h2>公开目录暂时不可用</h2>
          <p>目录服务暂时没有响应，请稍后重试。</p>
          <div className="empty-state-actions">
            <button
              type="button"
              className="titanium-btn"
              onClick={() => window.location.reload()}
            >
              重试加载目录
            </button>
          </div>
        </section>
      ) : initialStatus === 'empty' ? (
        <section className="empty-state" aria-live="polite">
          <p className="empty-state__eyebrow">PUBLIC REGISTRY · READY ONLY</p>
          <h2>暂无公开组件</h2>
          <p>目前没有已批准公开并可检索的 Ready 组件资产。</p>
          <div className="empty-state-actions">
            <Link href="/library" className="titanium-btn">
              前往「我的资产库」查看已授权内部组件 →
            </Link>
          </div>
        </section>
      ) : filteredItems.length > 0 ? (
        <div className="components-grid">
          {filteredItems.map((item) => {
            const variant = selectedFramework === 'all'
              ? item.variants.find((entry) => entry.thumbnail) ?? item.defaultVariant
              : item.variants.find((entry) => entry.framework === selectedFramework)!;
            return (
              <article key={item.id} className="component-card">
                <CatalogThumbnail item={item} variant={variant} />
                <div className="card-header">
                  <div>
                    <h2 className="card-title">{item.chineseName}</h2>
                    <div className="card-subtitle">{item.name} ({item.id})</div>
                  </div>
                  {variant.availability && (
                    <span className="tag tag-ready">{variant.availability}</span>
                  )}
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
                </div>

                <div className="card-footer">
                  <span className="card-version">v{variant.packageVersion}</span>
                  <Link href={`/components/${item.id}`} className="card-link">
                    查看详情与隔离预览 →
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <section className="empty-state" aria-live="polite">
          <p className="empty-state__eyebrow">PUBLIC REGISTRY · FILTERED RESULTS</p>
          <h2>没有找到匹配的组件</h2>
          <p>尝试调整搜索词或选择其他框架。</p>
          <div className="empty-state-actions">
            <button type="button" className="titanium-btn" onClick={() => {
              setSearchQuery('');
              setSelectedFramework('all');
            }}>
              清除搜索与筛选
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
