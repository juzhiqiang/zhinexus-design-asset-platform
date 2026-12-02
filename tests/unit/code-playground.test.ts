import { describe, it, expect } from 'vitest';
import { sampleSource } from '../../packages/component-cli/src/local/code-playground.js';

describe('copyable single-file example', () => {
  it.each(['vue', 'react'] as const)('uses the published %s export and safely embeds example values', framework => {
    const source = sampleSource(framework, '@company/charts-' + framework + '/line', 'LineChart', { title: '</script>上午' });
    expect(source).toContain('@company/charts-' + framework + '/line');
    expect(source).toContain('LineChart');
    expect(source).not.toContain('</script>上午');
    expect(source).toContain(framework === 'react' ? 'export default function App' : '<template>');
  });
});
