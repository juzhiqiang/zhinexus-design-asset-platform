import { createRequire } from 'node:module';
import { transformWithOxc } from 'vite';
import { describe, expect, it } from 'vitest';
import type { ComponentApiV1 } from '@company/contracts';
import { releaseUsage } from '../../apps/gallery/app/lib/release-usage.js';
import { releaseFixture } from './echarts-compatibility-fixtures.js';

function apiFixture(framework: 'vue' | 'react'): ComponentApiV1 {
  return {
    schemaVersion: 1, componentId: 'line', framework, exportName: 'LineChart', exportPath: './line', styleExport: './line.css',
    props: [
      { name: 'data', type: 'ChartData', required: true },
      { name: 'label', type: 'string', required: false, schema: { type: 'string', default: '</script>', description: '标题' } },
      { name: 'visible', type: 'boolean', required: false, schema: { type: 'boolean', default: false } },
      { name: 'items', type: 'string[]', required: false, schema: { type: 'array', items: { type: 'string' }, default: [] } },
      { name: 'selection', type: 'null', required: false, schema: { type: 'null', default: null } },
    ],
    events: [{ name: framework === 'vue' ? 'value-change' : 'value_change', payload: 'number' }], notes: ['点击可更新当前值。'],
  };
}

describe('examples generated from the released component API', () => {
  it('compiles React JSX with the package styles, required input and event callback', async () => {
    const usage = releaseUsage(releaseFixture('react'), JSON.stringify(apiFixture('react')));
    expect(usage.usageNote).toContain('data');
    const { code } = await transformWithOxc(usage.usageExample!, 'Example.jsx', { lang: 'jsx' });
    expect(code).toContain('@company/charts-react/line.css');
    expect(code).toContain('onValueChange');
    expect(code).toContain('props["data"]');
    expect(usage.props.map(prop => prop.defaultValue)).toEqual([undefined, '"</script>"', 'false', '[]', 'null']);
  });

  it('compiles a Vue SFC whose authored defaults include markup and whose parent supplies chart data', () => {
    const requireVue = createRequire(new URL('../../examples/vue/package.json', import.meta.url));
    const compiler: {
      parse(source: string): { descriptor: unknown; errors: unknown[] };
      compileScript(descriptor: unknown, options: { id: string; inlineTemplate: boolean }): { content: string };
    } = requireVue('vue/compiler-sfc');
    const usage = releaseUsage(releaseFixture('vue'), JSON.stringify(apiFixture('vue')));
    const { descriptor, errors } = compiler.parse(usage.usageExample!);
    expect(errors).toEqual([]);
    const { content } = compiler.compileScript(descriptor, { id: 'example', inlineTemplate: true });
    expect(content).toContain('@company/charts-vue/line.css');
    expect(content).toContain('onValueChange');
    expect(content).toContain('"data"');
    expect(usage.usageNote).toContain('data');
  });

  it('withholds examples and API fields when the artifact is missing, malformed or belongs to another variant', () => {
    const api = apiFixture('vue');
    for (const artifact of [null, '{', '{}', JSON.stringify(apiFixture('react')), JSON.stringify({ ...api, exportPath: '.' })]) {
      const usage = releaseUsage(releaseFixture('vue'), artifact);
      expect(usage.props).toEqual([]);
      expect(usage.events).toEqual([]);
      expect(usage.usageExample).toBeUndefined();
      expect(usage.usageNote).toContain('暂不可用');
    }
  });
});
