import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { TabList, TabPanel, nextTabIndex } from '../../apps/admin/app/lib/design/tabs.js';

describe('后台标签页交互', () => {
  it('方向键循环且 Home/End 到达边界，无关按键不改变焦点', () => {
    expect(nextTabIndex('ArrowRight', 2, 3)).toBe(0);
    expect(nextTabIndex('ArrowLeft', 0, 3)).toBe(2);
    expect(nextTabIndex('Home', 2, 3)).toBe(0);
    expect(nextTabIndex('End', 0, 3)).toBe(2);
    expect(nextTabIndex('Enter', 0, 3)).toBeNull();
  });
  it('只把选中标签加入 Tab 顺序，面板关联对应标签', () => {
    const tabs = [{ value: 'overview', label: '概览' }, { value: 'report', label: '验证记录' }];
    const html = renderToStaticMarkup(createElement(TabList, { id: 'asset', label: '资产详情', value: 'overview', tabs, onChange: () => undefined }));
    expect(html).toContain('id="asset-tab-overview"');
    expect(html).toContain('aria-selected="true" tabindex="0"');
    expect(html).toContain('aria-selected="false" tabindex="-1"');
    const panel = renderToStaticMarkup(createElement(TabPanel, { id: 'asset', value: 'report', active: false, children: '报告' }));
    expect(panel).toContain('aria-labelledby="asset-tab-report"');
    expect(panel).toContain('hidden=""');
  });
});
