import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { readConsumerVersions } from '../../packages/component-cli/src/local/consumer-versions.js';
import { readCliToolVersion } from '../../packages/component-cli/src/integration/report.js';

const roots: string[] = [];
afterEach(async () => { await Promise.all(roots.splice(0).map(root => fs.rm(root, { recursive: true, force: true }))); });

async function consumer(installed: Record<string, string>) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'cli-consumer-versions-')); roots.push(root);
  for (const [name, version] of Object.entries(installed)) {
    await fs.mkdir(path.join(root, 'node_modules', name), { recursive: true });
    await fs.writeFile(path.join(root, 'node_modules', name, 'package.json'), JSON.stringify({ name, version }));
  }
  return root;
}

describe('release reports record the versions actually installed in the clean consumer', () => {
  it('reads framework and ECharts versions from the consumer node_modules', async () => {
    const vue = await consumer({ vue: '3.5.46', echarts: '6.2.0' });
    expect(readConsumerVersions(vue, 'vue')).toEqual({ frameworkVersion: '3.5.46', echartsVersion: '6.2.0' });
    const react = await consumer({ react: '19.3.2', 'react-dom': '19.3.2', echarts: '6.2.0' });
    expect(readConsumerVersions(react, 'react')).toEqual({ frameworkVersion: '19.3.2', reactDomVersion: '19.3.2', echartsVersion: '6.2.0' });
  });

  it('fails closed when a version cannot be read or is not exact', async () => {
    expect(() => readConsumerVersions(path.join(os.tmpdir(), 'missing-consumer'), 'vue')).toThrow(/CONSUMER_VERSION_UNKNOWN: vue/);
    const noEcharts = await consumer({ vue: '3.5.45' });
    expect(() => readConsumerVersions(noEcharts, 'vue')).toThrow(/CONSUMER_VERSION_UNKNOWN: echarts/);
    const ranged = await consumer({ react: '^19.3.1', 'react-dom': '19.3.1', echarts: '6.1.0' });
    expect(() => readConsumerVersions(ranged, 'react')).toThrow(/CONSUMER_VERSION_UNKNOWN: react/);
  });

  it('report tool version is the CLI package version', async () => {
    const pkg = JSON.parse(await fs.readFile(new URL('../../packages/component-cli/package.json', import.meta.url), 'utf8'));
    expect(readCliToolVersion()).toBe(pkg.version);
  });
});
