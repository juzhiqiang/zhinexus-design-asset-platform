import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ values: [] as any[], cursor: 0, expired: vi.fn() }));
vi.mock('react', async (original) => ({
  ...await original<typeof import('react')>(),
  useState: (initial: any) => {
    const index = state.cursor++;
    if (!(index in state.values)) state.values[index] = initial;
    return [state.values[index], (next: any) => { state.values[index] = typeof next === 'function' ? next(state.values[index]) : next; }];
  },
  useRef: (initial: any) => {
    const index = state.cursor++;
    if (!(index in state.values)) state.values[index] = { current: initial };
    return state.values[index];
  },
  useEffect: () => undefined,
}));
vi.mock('../../apps/admin/app/lib/auth', () => ({
  platformApiOrigin: 'https://api.example', getStoredSession: () => ({ token: '__session__' }),
  getAuthCredentials: () => 'include', getAuthHeaders: () => ({}), notifySessionExpired: state.expired,
}));
import AccessSettingsPage from '../../apps/admin/app/access-settings/page';
import { TabList } from '../../apps/admin/app/lib/design/tabs';

const config = {
  issuer: 'https://private-id.example', audience: 'private-audience', webClientId: 'private-web', cliClientId: 'private-cli',
  webRedirectUri: 'https://api.example/v1/auth/oidc/callback', cliRedirectUri: 'http://127.0.0.1:12789/callback',
  roleClaim: 'groups', roleMapping: { reader: 'private-readers', publisher: 'private-publishers', maintainer: 'private-maintainers' },
};
function fixture() {
  return {
    sections: {
      oidc: { generation: '1', draft: { id: 'private-candidate', config, createdAt: '2026-11-28T00:00:00Z', checks: { discovery: 'passed' } }, history: [] },
      preview: { generation: '1', draft: { id: 'private-preview', config: { mode: 'ip-port', previewOrigin: 'https://192.0.2.1:4443' }, createdAt: '2026-11-28T00:00:00Z', checks: {} }, history: [] },
    },
    audit: [{ at: '2026-11-28T00:00:00Z', actor: 'private-actor', action: 'draft', section: 'oidc', revision: 'private-candidate' }],
  };
}
let tree: any;
function render() { state.cursor = 0; tree = AccessSettingsPage(); }
function nodes(node: any): any[] { return node && typeof node === 'object' ? [node, ...[node.props?.children].flat(Infinity).flatMap(nodes)] : []; }
function text(node: any): string { return Array.isArray(node) ? node.map(text).join('') : node && typeof node === 'object' ? text(node.props?.children) : node == null ? '' : String(node); }
function trigger(label: string) { if (label === '保存草稿') nodes(tree).find(node => node.type === 'form').props.onSubmit({ preventDefault: () => undefined }); else button(label).props.onClick(); }
function button(label: string) { const match = nodes(tree).find(node => node.type === 'button' && text(node) === label); expect(match, label).toBeTruthy(); return match; }
async function settle() { await new Promise(resolve => setImmediate(resolve)); render(); }
function openSettings() {
  render(); const view = fixture(); state.values[0] = view; state.values[2] = structuredClone(config);
  state.values[3] = structuredClone(view.sections.preview.draft.config); state.values[5] = false; state.values[6] = 'private-operation-message'; render();
}
const fetchMock = vi.fn();
const assign = vi.fn();
beforeEach(() => { state.values = []; state.cursor = 0; vi.clearAllMocks(); fetchMock.mockReset(); vi.stubGlobal('fetch', fetchMock); vi.stubGlobal('window', { location: { assign } }); });
afterEach(() => vi.unstubAllGlobals());

describe('接入配置失权清理（真实客户端 HTTP 错误）', () => {
  it.each([401, 403].flatMap(status => ['刷新配置', '保存草稿', '运行检查', '验证候选网页登录'].map(action => ({ status, action }))))('$action 收到 $status 清除两个分区、审计和回调', async ({ status, action }) => {
    openSettings(); const tabs = nodes(tree).find(node => node.type === TabList);
    const staleValidate = button('运行检查').props.onClick;
    const staleLogin = button('验证候选网页登录').props.onClick;
    fetchMock.mockResolvedValueOnce(new Response(null, { status }));
    trigger(action); await settle();
    expect(state.values[0]).toBeNull();
    expect(JSON.stringify(state.values)).not.toContain('private-'); expect(JSON.stringify(state.values)).not.toContain('192.0.2.1');
    expect(nodes(tree).some(node => node.type === TabList)).toBe(false);
    expect(nodes(tree).some(node => node.type === 'input')).toBe(false);
    expect(assign).not.toHaveBeenCalled();
    if (status === 401) expect(state.expired).toHaveBeenCalledTimes(1);
    else expect(state.expired).not.toHaveBeenCalled();
    fetchMock.mockClear(); staleValidate(); staleLogin(); tabs.props.onChange('preview'); await settle();
    expect(fetchMock).not.toHaveBeenCalled(); expect(state.values[0]).toBeNull();
  });
  it.each(['刷新配置', '保存草稿', '运行检查', '验证候选网页登录'])('%s 收到 503 保留草稿和其他分区', async (action) => {
    openSettings(); fetchMock.mockResolvedValueOnce(new Response(null, { status: 503 }));
    trigger(action); await settle();
    expect(state.values[0].sections.preview.draft.config.previewOrigin).toBe('https://192.0.2.1:4443');
    expect(nodes(tree).some(node => node.type === 'input' && node.props.value === config.issuer)).toBe(true);
    expect(state.expired).not.toHaveBeenCalled();
  });
  it('失权后丢弃此前启动的读取、保存与候选登录成功响应', async () => {
    openSettings(); let finishRead!: (value: Response) => void; let finishLogin!: (value: Response) => void; let finishMutation!: (value: Response) => void;
    fetchMock.mockReturnValueOnce(new Promise(resolve => { finishRead = resolve; }));
    button('刷新配置').props.onClick();
    fetchMock.mockReturnValueOnce(new Promise(resolve => { finishLogin = resolve; }));
    button('验证候选网页登录').props.onClick();
    fetchMock.mockReturnValueOnce(new Promise(resolve => { finishMutation = resolve; }));
    trigger('保存草稿');
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 403 }));
    button('运行检查').props.onClick(); await settle();
    finishRead(Response.json(fixture())); finishMutation(Response.json(fixture())); finishLogin(Response.json({ ticket: 'a'.repeat(43) })); await settle();
    expect(state.values[0]).toBeNull(); expect(JSON.stringify(state.values)).not.toContain('private-'); expect(assign).not.toHaveBeenCalled();
  });
});
