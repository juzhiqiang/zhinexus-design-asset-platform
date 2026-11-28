'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { ComponentCategory } from '@company/contracts';
import { getStoredSession, loadCompanySession, notifySessionExpired, platformApiOrigin, type UserSession } from '../lib/auth';
import { CategoryApiError, createComponentCategory, listComponentCategories, updateComponentCategory } from '../lib/categories-client';
import { ZnIcon } from '../lib/design/icons';
import { ServiceUnavailableState } from '../lib/design/ServiceUnavailableState';

export default function CategoriesConsole() {
  const [session, setSession] = useState<UserSession | null>(() => getStoredSession());
  const [apiUrl, setApiUrl] = useState(platformApiOrigin);
  const [items, setItems] = useState<ComponentCategory[]>([]);
  const [allowed, setAllowed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [mutating, setMutating] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [draft, setDraft] = useState({ id: '', name: '' });
  const [editing, setEditing] = useState<ComponentCategory | null>(null);
  const [editor, setEditor] = useState<'create' | 'edit' | null>(null);
  const [error, setError] = useState<{ status?: number; message: string } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const requestGeneration = useRef(0);
  const scope = useRef<{ apiUrl: string; session: UserSession | null }>({ apiUrl: platformApiOrigin, session: getStoredSession() });

  const clearPrivateState = () => {
    requestGeneration.current++;
    setItems([]);
    setAllowed(false);
    dialogRef.current?.close();
    setEditor(null);
    setEditing(null);
    setDraft({ id: '', name: '' });
    setNotice(null);
    setError(null);
    setLoading(false);
    setMutating(false);
  };

  const changeSession = (value: UserSession | null) => {
    if (scope.current.session?.subject !== value?.subject || scope.current.session?.token !== value?.token) {
      clearPrivateState();
    }
    scope.current.session = value;
    setSession(value);
  };

  useEffect(() => {
    let active = true;
    const query = new URLSearchParams(window.location.search).get('apiUrl');
    if (query) {
      scope.current.apiUrl = query;
      setApiUrl(query);
    }
    changeSession(getStoredSession());
    void loadCompanySession().then((value) => {
      if (active && value) changeSession(value);
    });
    return () => {
      active = false;
      requestGeneration.current++;
    };
  }, []);

  useEffect(() => {
    setItems([]);
    setAllowed(false);
    setError(null);
    if (!session) return;
    const controller = new AbortController();
    const generation = requestGeneration.current;
    const current = () => !controller.signal.aborted && generation === requestGeneration.current;
    setLoading(true);
    void listComponentCategories({ apiUrl, token: session.token, signal: controller.signal })
      .then((value) => {
        if (!current()) return;
        setItems(value.items);
        setAllowed(true);
      })
      .catch((failure) => {
        if (!current()) return;
        const status = failure instanceof CategoryApiError ? failure.status : undefined;
        if (status === 401) {
          clearPrivateState();
          notifySessionExpired();
          return;
        }
        if (status === 403) clearPrivateState();
        setError({ status, message: failure instanceof Error ? failure.message : '读取分类失败。' });
      })
      .finally(() => {
        if (current()) setLoading(false);
      });
    return () => controller.abort();
  }, [apiUrl, session, refresh]);

  const metrics = useMemo(() => {
    const enabled = items.filter((i) => i.enabled).length;
    return { total: items.length, enabled, disabled: items.length - enabled };
  }, [items]);

  const busy = loading || mutating;

  const act = async (operation: () => Promise<ComponentCategory>, message: string) => {
    const generation = requestGeneration.current;
    setMutating(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await operation();
      if (generation !== requestGeneration.current) return false;
      setItems((current) =>
        current.some((item) => item.id === updated.id)
          ? current.map((item) => (item.id === updated.id ? updated : item))
          : [...current, updated],
      );
      setEditing((current) => (current?.id === updated.id ? updated : current));
      setNotice(message);
      return true;
    } catch (failure) {
      if (generation !== requestGeneration.current) return false;
      const status = failure instanceof CategoryApiError ? failure.status : undefined;
      if (status === 401) {
        clearPrivateState();
        notifySessionExpired();
        return false;
      }
      if (status === 403) clearPrivateState();
      setError({ status, message: failure instanceof Error ? failure.message : '分类操作失败，请刷新后重试。' });
      return false;
    } finally {
      if (generation === requestGeneration.current) setMutating(false);
    }
  };

  const connection = { apiUrl, token: session?.token };
  const openEditor = (item?: ComponentCategory) => {
    setEditing(item ?? null);
    setDraft({ id: item?.id ?? '', name: item?.name ?? '' });
    setEditor(item ? 'edit' : 'create');
    setError(null);
    setNotice(null);
    dialogRef.current?.showModal();
  };

  return (
    <main>
      <div className="zn-page-header">
        <div className="zn-header-copy">
          <h1>组件分类</h1>
          <p className="lead">维护上传发布时可选的分类。停用后不再用于新发布，历史记录保留。</p>
        </div>
        <div className="zn-header-actions">
          <button type="button" className="zn-btn" disabled={busy} onClick={() => setRefresh((value) => value + 1)}>
            <ZnIcon name="refresh-cw" size={15} color="currentColor" />刷新列表
          </button>
          <button type="button" className="zn-btn zn-btn-primary" disabled={!allowed || busy} onClick={() => openEditor()}>新建分类</button>
        </div>
      </div>
      {error?.status === 503 && !editor ? (
        <ServiceUnavailableState status={503} message={error.message} onRetry={() => setRefresh((value) => value + 1)} />
      ) : (
        <>
          {error && !editor ? <p className="access-error" role="alert">{error.message}</p> : null}
          {notice ? <p className="access-message" role="status">{notice}</p> : null}
          <div className="zn-metrics">
            {[['分类总数', metrics.total, '含停用分类'], ['启用中', metrics.enabled, '发布可选'], ['已停用', metrics.disabled, '保留历史记录']].map(([label, value, hint]) => (
              <div className="zn-metric" key={label}>
                <span className="zn-metric-rail" />
                <span className="zn-metric-copy"><span className="zn-metric-label">{label}</span><span className="zn-metric-value">{allowed ? value : '—'}</span><span className="zn-hint">{hint}</span></span>
              </div>
            ))}
          </div>
          <section className="zn-card" aria-label="分类列表">
            <div className="zn-table-scroll" role="region" aria-label="组件分类表" tabIndex={0}>
              <table className="zn-table">
                <thead><tr><th scope="col">分类 ID</th><th scope="col">名称</th><th scope="col">状态</th><th scope="col">修订</th><th scope="col">操作</th></tr></thead>
                <tbody>
                  {items.map((item) => (
                    <tr key={item.id}>
                      <th scope="row" className="zn-table-cell-strong zn-table-cell-mono">{item.id}</th>
                      <td>{item.name}</td>
                      <td><span className={`zn-badge ${item.enabled ? 'zn-badge-success' : 'zn-badge-warning'}`}><span className="zn-badge-dot" />{item.enabled ? '已启用' : '已停用'}</span></td>
                      <td className="zn-table-cell-mono">{item.revision}</td>
                      <td><div className="zn-row">
                        <button type="button" className="zn-btn" disabled={!allowed || busy} onClick={() => openEditor(item)}>编辑</button>
                        <button type="button" className="zn-btn" disabled={!allowed || busy} onClick={() => void act(
                          () => updateComponentCategory(connection, item.id, { name: item.name, enabled: !item.enabled, expectedRevision: item.revision }),
                          item.enabled ? '分类已停用，不再提供新的发布选择。' : '分类已启用。',
                        )}>{item.enabled ? '停用' : '启用'}</button>
                      </div></td>
                    </tr>
                  ))}
                  {!items.length ? <tr><td colSpan={5}>{loading ? '正在读取分类…' : allowed ? '暂无分类，点击“新建分类”开始。' : '尚未取得分类管理权限。'}</td></tr> : null}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
      <dialog ref={dialogRef} className="zn-dialog" aria-labelledby="category-editor-title" onCancel={(event) => { if (mutating) event.preventDefault(); }} onClose={() => { setEditor(null); setEditing(null); setDraft({ id: '', name: '' }); }}>
        <div className="zn-dialog-head"><div><h2 id="category-editor-title" className="zn-card-title">{editor === 'edit' ? '编辑分类' : '新建分类'}</h2><p className="zn-card-subtitle">分类 ID 创建后不可更改。</p></div></div>
        <form className="zn-stack" onSubmit={async (event) => {
          event.preventDefault();
          if (!allowed || busy || !editor) return;
          const success = await act(
            () => editor === 'edit' && editing
              ? updateComponentCategory(connection, editing.id, { name: draft.name.trim(), enabled: editing.enabled, expectedRevision: editing.revision })
              : createComponentCategory(connection, { id: draft.id.trim(), name: draft.name.trim() }),
            editor === 'edit' ? '分类已保存。' : '分类已创建。',
          );
          if (success) dialogRef.current?.close();
        }}>
          {error && editor ? <p className="access-error" role="alert">{error.message}</p> : null}
          {error?.status === 409 ? <button type="button" className="zn-btn" disabled={busy} onClick={() => { dialogRef.current?.close(); setRefresh((value) => value + 1); }}>取消并刷新列表</button> : null}
          <label className="zn-field" htmlFor="category-id"><span className="zn-field-label">分类 ID</span><input id="category-id" className="zn-input zn-input-mono" required maxLength={128} value={draft.id} disabled={editor === 'edit' || mutating} placeholder="例如 charts" onChange={(event) => setDraft({ ...draft, id: event.target.value })} /><span className="zn-hint">使用字母、数字、点、下划线或连字符，以字母或数字开头。</span></label>
          <label className="zn-field" htmlFor="category-name"><span className="zn-field-label">分类名称</span><input id="category-name" className="zn-input" autoFocus required maxLength={128} value={draft.name} disabled={mutating} placeholder="例如 基础图表" onChange={(event) => setDraft({ ...draft, name: event.target.value })} /></label>
          {editing ? <p className="zn-hint">当前修订：{editing.revision}</p> : null}
          <div className="zn-dialog-actions"><button type="button" className="zn-btn" disabled={mutating} onClick={() => dialogRef.current?.close()}>取消</button><button type="submit" className="zn-btn zn-btn-primary" disabled={!allowed || busy || !draft.id.trim() || !draft.name.trim()}>{mutating ? '正在保存…' : '保存分类'}</button></div>
        </form>
      </dialog>
    </main>
  );
}
