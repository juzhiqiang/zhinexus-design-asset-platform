export type AssetListState = {
  query: string;
  framework: 'all' | 'vue' | 'react';
  category: string;
  page: number;
  view: 'components' | 'variants';
};

export function parseAssetListState(params: Pick<URLSearchParams, 'get'>): AssetListState {
  const rawPage = params.get('page');
  const page = Number(rawPage);
  const framework = params.get('framework');
  return {
    query: params.get('q') ?? '',
    framework: framework === 'vue' || framework === 'react' ? framework : 'all',
    category: params.get('category') ?? '',
    page: rawPage && /^\d+$/.test(rawPage) && Number.isSafeInteger(page) && page > 0 ? page : 1,
    view: params.get('view') === 'variants' ? 'variants' : 'components',
  };
}

export function assetListHref(state: AssetListState): string {
  const params = new URLSearchParams();
  if (state.query) params.set('q', state.query);
  if (state.framework !== 'all') params.set('framework', state.framework);
  if (state.category) params.set('category', state.category);
  if (state.page > 1) params.set('page', String(state.page));
  if (state.view === 'variants') params.set('view', state.view);
  return '/assets' + (params.size ? '?' + params.toString() : '');
}

export function safeAssetReturnPath(raw: string | null | undefined): string {
  if (!raw || !/^\/assets(?:\?|$)/.test(raw) || raw.includes('\\') || raw.includes('#')) return '/assets';
  const params = new URLSearchParams(raw.split('?')[1]);
  if ([...params.keys()].some((key) => !['q', 'framework', 'category', 'page', 'view'].includes(key))) return '/assets';
  return assetListHref(parseAssetListState(params));
}

export function assetDetailHref(releaseId: string, returnTo: string): string {
  return '/assets/' + encodeURIComponent(releaseId) + '?returnTo=' + encodeURIComponent(safeAssetReturnPath(returnTo));
}
