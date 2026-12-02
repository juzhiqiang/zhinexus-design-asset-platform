'use client';

import { useId, useState } from 'react';
import Link from 'next/link';
import { ProductChart } from './ProductArtwork';

const examples = [
  { name: 'Vue 3', file: 'Trend.vue', package: '@company/charts-vue', usage: '<LineChart :data="data" :config="{ height: 240 }" />' },
  { name: 'React 19', file: 'Trend.tsx', package: '@company/charts-react', usage: '<LineChart data={data} config={{ height: 240 }} />' },
] as const;

export function FrameworkDemo() {
  const [selected, setSelected] = useState(0);
  const id = useId();
  const example = examples[selected]!;

  return (
    <div className="home-code-stage" data-home-reveal data-home-scroll-card>
      <div className="home-code-editor">
        <div className="home-code-toolbar">
          <div role="tablist" aria-label="框架接入示例">
            {examples.map(({ name }, index) => (
              <button key={name} type="button" role="tab" id={`${id}-tab-${index}`} aria-controls={`${id}-panel`} aria-selected={selected === index} tabIndex={selected === index ? 0 : -1}
                onClick={() => setSelected(index)}
                onKeyDown={event => {
                  const key = event.key;
                  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(key)) return;
                  event.preventDefault();
                  const next = key === 'Home' ? 0 : key === 'End' ? examples.length - 1 : (selected + (key === 'ArrowRight' ? 1 : -1) + examples.length) % examples.length;
                  setSelected(next);
                  event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role=tab]')[next]?.focus();
                }}>
                <span className={`home-tab-dot home-tab-dot-${index}`} aria-hidden="true" />{name}
              </button>
            ))}
          </div>
          <span className="home-code-filename">{example.file}</span>
        </div>
        <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-tab-${selected}`} tabIndex={0} className="home-code-panel">
          <p className="home-code-comment">// 01 安装所选框架的精确版本</p>
          <pre><code><span className="home-code-prompt">$ </span>{`pnpm add ${example.package}@0.0.12`}</code></pre>
          <p className="home-code-comment">// 02 按需导入，用项目数据接入</p>
          <pre><code><span className="home-code-line"><span className="home-code-keyword">import</span>{' { LineChart } '}<span className="home-code-keyword">from</span></span><span className="home-code-line home-code-string">{`  '${example.package}/line';`}</span><span className="home-code-line home-code-usage">{example.usage}</span></code></pre>
        </div>
        <div className="home-code-bottom"><span>语法片段 · 实际版本以组件详情为准</span><Link href="/guide#install">接入说明 <span aria-hidden="true">↗</span></Link></div>
      </div>
      <div className="home-code-result" data-home-reveal>
        <div className="home-code-result-heading"><span>LINE CHART</span><span>效果示意</span></div>
        <div className="home-result-title">同样的表现力。<br /><span>熟悉的开发方式。</span></div>
        <ProductChart />
        <div className="home-result-axis" aria-hidden="true"><span>01</span><span>04</span><span>08</span><span>12</span></div>
        <p>原生语法 <span aria-hidden="true">/</span> 按需导入 <span aria-hidden="true">/</span> 共享核心</p>
      </div>
    </div>
  );
}
