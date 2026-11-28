import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const harness = vi.hoisted(() => ({ slots: [] as any[], cursor: 0, effects: [] as (() => void)[], accessSeed: null as any }));
vi.mock('react', async (original) => ({
  ...await original<typeof import('react')>(),
  useState: (initial: any) => {
    const index = harness.cursor++;
    if (!(index in harness.slots)) harness.slots[index] = initial === null && harness.accessSeed ? harness.accessSeed : initial;
    return [harness.slots[index], (next: any) => { harness.slots[index] = typeof next === 'function' ? next(harness.slots[index]) : next; }];
  },
  useRef: (initial: any) => { const index = harness.cursor++; if (!(index in harness.slots)) harness.slots[index] = { current: initial }; return harness.slots[index]; },
  useEffect: (effect: () => void) => { harness.effects.push(effect); },
  useMemo: (fn: () => unknown) => fn(),
  useCallback: (fn: unknown) => fn,
}));
const api = vi.hoisted(() => ({ read: vi.fn(), mutate: vi.fn() }));
vi.mock('../../apps/admin/app/lib/managed-accounts-client', async (original) => ({ ...await original<any>(), readManagedAccount: api.read, mutateManagedAccount: api.mutate }));
import Members from '../../apps/admin/app/users/page';
import Access from '../../apps/admin/app/access-settings/page';
import { TabList } from '../../apps/admin/app/lib/design/tabs';
const member = { id: 'alice', username: 'alice', displayName: 'Alice', roles: ['reader'], componentGrants: [], packageGrants: [], enabled: true, credentialState: 'set', syncState: 'synced', desiredRevision: 1, updatedAt: '2026-11-28T00:00:00Z' };
let tree: any;
function render(component = Members) { harness.cursor = 0; harness.effects = []; tree = component(); return tree; }
function nodes(node: any): any[] { return node && typeof node === 'object' ? [node, ...[node.props?.children].flat(Infinity).flatMap(nodes)] : []; }
function textOf(node: any): string { return Array.isArray(node) ? node.map(textOf).join('') : node && typeof node === 'object' ? textOf(node.props?.children) : node == null ? '' : String(node); }
function button(label: string) { const found = nodes(tree).find(n => n.type === 'button' && textOf(n) === label); expect(found, label).toBeTruthy(); return found; }
function tab(value: string) { const found = nodes(tree).find(n => n.type === TabList && n.props.tabs.some((t: any) => t.value === value)); expect(found).toBeTruthy(); found.props.onChange(value); render(); }
async function setupDirty() {
  render(); harness.slots[1] = [member, { ...member, id: 'bob', username: 'bob', displayName: 'Bob' }]; render();
  api.read.mockResolvedValue(member);
  await nodes(tree).find(n => n.type === 'button' && n.props.className === 'zn-member-row').props.onClick(); render();
  tab('profile');
  nodes(tree).find(n => n.type === 'input' && n.props.value === 'Alice').props.onChange({ target: { value: 'Edited Alice' } }); render();
}
beforeEach(() => { harness.slots = []; harness.cursor = 0; harness.accessSeed = null; vi.clearAllMocks(); });
afterEach(() => vi.unstubAllGlobals());

function mountNavigationEffects() {
  const listeners = new Map<string, (event: any) => void>();
  const assign = vi.fn();
  vi.stubGlobal('window', { location: { href: 'https://admin.example/users', origin: 'https://admin.example', pathname: '/users', search: '', assign }, addEventListener: (name: string, handler: any) => listeners.set(name, handler), removeEventListener: () => undefined });
  vi.stubGlobal('document', { addEventListener: (name: string, handler: any) => listeners.set(name, handler), removeEventListener: () => undefined });
  harness.effects.at(-1)!();
  return { listeners, assign };
}

describe('成员草稿保护与配置阶段', () => {
  it('切换成员取消后保留草稿，放弃后才切换目标', async () => {
    await setupDirty();
    const selectBob = () => nodes(tree).find(n => n.type === 'button' && n.props.className === 'zn-member-row' && textOf(n).includes('Bob')).props.onClick();
    await selectBob(); render(); button('取消').props.onClick(); render();
    expect(nodes(tree).some(n => n.type === 'input' && n.props.value === 'Edited Alice')).toBe(true);
    await selectBob(); render(); api.read.mockResolvedValue({ ...member, id: 'bob', displayName: 'Bob' });
    await button('放弃更改并继续').props.onClick(); render();
    expect(nodes(tree).some(n => n.type === 'input' && n.props.value === 'Bob')).toBe(true);
  });
  it('保存失败留在同一编辑器并保留输入，成功后继续新建', async () => {
    await setupDirty(); button('新建成员').props.onClick(); render();
    api.mutate.mockRejectedValueOnce(new Error('revision conflict'));
    await button('保存并继续').props.onClick(); render();
    expect(nodes(tree).some(n => n.type === 'input' && n.props.value === 'Edited Alice')).toBe(true);
    expect(textOf(tree)).toContain('revision conflict');
    api.mutate.mockResolvedValue({ ...member, displayName: 'Edited Alice' });
    await button('保存并继续').props.onClick(); render();
    expect(textOf(tree)).not.toContain('保存并继续');
  });
  it('站内链接离开需要确认，取消不跳转且刷新仍提示', async () => {
    await setupDirty();
    const { listeners, assign } = mountNavigationEffects();
    class FakeElement { closest() { return this; } }
    class FakeAnchor extends FakeElement { href = 'https://admin.example/assets'; download = ''; target = ''; }
    vi.stubGlobal('Element', FakeElement); vi.stubGlobal('HTMLAnchorElement', FakeAnchor);
    const click = { button: 0, target: new FakeAnchor(), preventDefault: vi.fn(), stopPropagation: vi.fn() };
    listeners.get('click')!(click); render();
    expect(click.preventDefault).toHaveBeenCalled(); expect(assign).not.toHaveBeenCalled();
    button('取消').props.onClick(); render();
    const unload = { preventDefault: vi.fn(), returnValue: undefined };
    listeners.get('beforeunload')!(unload); expect(unload.preventDefault).toHaveBeenCalled();
  });
  it('搜索和退出触发的可取消导航，保存失败保留当前页，放弃后执行一次', async () => {
    await setupDirty();
    const { listeners } = mountNavigationEffects();
    const proceed = vi.fn();
    const event = new CustomEvent('zhinexus:before-admin-navigation', { cancelable: true, detail: { proceed } });
    const handler = listeners.get('zhinexus:before-admin-navigation'); expect(handler).toBeTruthy();
    handler!(event); render(); expect(event.defaultPrevented).toBe(true);
    api.mutate.mockRejectedValueOnce(new Error('save denied'));
    await button('保存并继续').props.onClick(); render(); expect(proceed).not.toHaveBeenCalled();
    await button('放弃更改并继续').props.onClick(); render(); expect(proceed).toHaveBeenCalledTimes(1);
    const unload = { preventDefault: vi.fn(), returnValue: undefined };
    listeners.get('beforeunload')!(unload); expect(unload.preventDefault).not.toHaveBeenCalled();
  });
  it('统计明确区分当前页启用、待设密码和更新时间', () => {
    render(); expect(textOf(tree)).toContain('本页已启用'); expect(textOf(tree)).toContain('本页待设置密码'); expect(textOf(tree)).toContain('本页最近更新');
  });
  it('已保存草稿仍须通过实际验证，编辑后立即关闭启用门禁', () => {
    const draft = { id: 'candidate', config: {}, createdAt: '2026-11-28T00:00:00Z', checks: { discovery: 'passed', secret: 'passed', webLogin: 'passed', cliLogin: 'passed', roles: 'passed', adminLogin: 'failed' } };
    harness.accessSeed = { sections: { oidc: { generation: '1', draft, history: [] }, preview: { generation: '0', history: [] } }, audit: [] };
    render(Access); harness.slots[5] = false; render(Access); expect(button('启用此版本').props.disabled).toBe(true); expect(textOf(tree)).toContain('启用阻断项：管理员登录');
    draft.checks.adminLogin = 'passed'; render(Access); expect(button('启用此版本').props.disabled).toBe(false);
    const issuer = nodes(tree).find(n => n.type === 'input' && n.props.onChange);
    issuer.props.onChange({ target: { value: 'https://new-id.example' } }); render(Access);
    expect(button('启用此版本').props.disabled).toBe(true); expect(button('运行检查').props.disabled).toBe(true);
  });
  it('配置先说明生效来源、分组草稿，并解释验证前不能启用', () => {
    harness.accessSeed = { sections: { oidc: { generation: '0', history: [] }, preview: { generation: '0', history: [] } }, audit: [] };
    render(Access);
    expect(textOf(tree)).toContain('当前生效来源'); expect(textOf(tree)).toContain('部署配置');
    expect(nodes(tree).filter(n => n.type === 'legend').map(textOf)).toEqual(expect.arrayContaining(['身份服务', '客户端与回调', '角色映射', '高级设置']));
    expect(button('启用此版本').props.disabled).toBe(true);
    expect(textOf(tree)).toContain('请先保存草稿'); expect(textOf(tree)).not.toContain('查看全部');
  });
});
