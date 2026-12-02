import Link from 'next/link';
import { AssetStack } from './AssetStack';
import { FrameworkDemo } from './FrameworkDemo';
import { HomeIcon, ReactMark, VueMark } from './icons';
import { CoreCircuit, ProductChart } from './ProductArtwork';

const steps = [
  ['search', '发现资产', '按用途查找组件，选择项目使用的框架。', 'SEARCH'],
  ['scan-eye', '沙箱预览', '先看效果，再核对 API、依赖和检查来源。', 'PREVIEW'],
  ['package', '精确接入', '按详情页标注的版本安装并导入。', 'INSTALL'],
  ['terminal', '本地验证', '在开发者电脑运行示例、构建并检查。', 'VALIDATE'],
] as const;

function StepScene({ index }: { index: number }) {
  return (
    <div className={`home-step-scene home-step-scene-${index}`} aria-hidden="true">
      {index === 0 ? <><div className="home-mini-search"><HomeIcon name="search" size={14} /><span>图表 / 组件</span></div><div className="home-mini-results"><i /><i /><i /></div></>
        : index === 1 ? <><div className="home-mini-window"><i /><i /><i /></div><ProductChart /></>
          : index === 2 ? <><div className="home-mini-package"><HomeIcon name="package" size={40} /></div><span className="home-mini-version">精确版本</span></>
            : <div className="home-mini-terminal"><span>$ pnpm build</span><span>$ pnpm test</span><span className="home-terminal-cursor">▍</span></div>}
    </div>
  );
}

export function HomeSections() {
  return (
    <div className="home-shell home-details">
      <section className="home-framework" aria-labelledby="framework-title">
        <span className="home-ambient home-ambient-quiet" data-home-scene aria-hidden="true" />
        <div className="home-chapter" data-home-reveal>
          <span className="home-chapter-index" aria-hidden="true">01 / NATIVE BY DESIGN</span>
          <div className="home-chapter-head"><h2 id="framework-title">一种资产，两套原生实现</h2><p>不用改变熟悉的开发方式。<br />Vue 与 React 共享 ECharts 6 核心，<br />各自实现、发布和验证。</p></div>
        </div>
        <div className="home-framework-pair" data-home-reveal data-home-scroll-card data-home-scene>
          <CoreCircuit />
          <div className="home-framework-node home-framework-vue">
            <div className="home-framework-badge" data-home-reveal><VueMark /></div>
            <h3>Vue 3</h3><p>原生组件 · 响应式接入</p>
          </div>
          <div className="home-core-platform">
            <div className="home-core-chip"><HomeIcon name="layers" size={38} /><strong>ECharts 6</strong><span>SHARED CORE</span></div>
            <span className="home-core-caption">同一核心，独立实现</span>
          </div>
          <div className="home-framework-node home-framework-react">
            <div className="home-framework-badge" data-home-reveal><ReactMark /></div>
            <h3>React 19</h3><p>原生组件 · 声明式接入</p>
          </div>
        </div>
        <FrameworkDemo />
      </section>

      <section className="home-capabilities" aria-labelledby="capability-title">
        <div className="home-chapter" data-home-reveal>
          <span className="home-chapter-index" aria-hidden="true">02 / MORE THAN A PREVIEW</span>
          <div className="home-chapter-head"><h2 id="capability-title">从看见效果，<br />到放心落地。</h2><p>画面之外，接入需要的信息同样重要。<br />预览、API、依赖和检查来源，逐项确认。</p></div>
        </div>
        <div className="home-capability-grid">
          <article className="home-capability home-capability-preview" data-home-reveal data-home-scroll-card>
            <div className="home-feature-copy"><span className="home-feature-label">DISCOVER / PREVIEW</span><h3>先看见，再决定。</h3><p>从效果出发挑选组件，在隔离的沙箱里预览。</p></div>
            <div className="home-catalog-scene" data-home-reveal data-home-scene aria-hidden="true">
              <div className="home-catalog-toolbar"><span><HomeIcon name="search" size={15} /> 发现你的下一个组件</span><span>示意界面</span></div>
              <div className="home-catalog-visuals">
                <div className="home-catalog-line"><div><span>Line chart</span><span>01 / TREND</span></div><ProductChart /><span className="home-catalog-kind">折线图</span></div>
                <div className="home-catalog-ring"><ProductChart kind="ring" /><span className="home-catalog-kind">占比图</span></div>
                <div className="home-catalog-bars"><ProductChart kind="bars" /><span className="home-catalog-kind">柱状图</span></div>
              </div>
              <div className="home-catalog-floating"><HomeIcon name="scan-eye" size={20} /><span>先预览，再接入</span><span>↗</span></div>
            </div>
            <Link className="story-link" href="/components">发现组件 <span aria-hidden="true">↗</span></Link>
          </article>
          <article className="home-capability home-capability-evidence" data-home-reveal data-home-scroll-card>
            <div className="home-feature-copy"><span className="home-feature-label">CLARITY / CONFIDENCE</span><h3>检查信息，各有依据。</h3><p>资源可达不等于验证通过，四种信息独立呈现。</p></div>
            <dl className="home-evidence-rows" data-home-reveal>
              {[['资源可达性', '包与预览资源'], ['检查来源', '自动检查 / 手动上传'], ['视觉基线', '单独确认'], ['检索状态', '独立更新']].map(([name, detail], index) => <div key={name}><dt><span aria-hidden="true">0{index + 1}</span>{name}</dt><dd>{detail}</dd></div>)}
            </dl>
          </article>
          <article className="home-capability home-capability-version" data-home-reveal data-home-scroll-card>
            <div className="home-feature-copy"><span className="home-feature-label">EXPLICIT / REPEATABLE</span><h3>每一次接入，都明确。</h3><p>选定框架、核对依赖，再安装精确版本。</p></div>
            <div className="home-version-art" data-home-scene aria-hidden="true"><div className="home-version-cube"><HomeIcon name="package" size={44} /></div><div className="home-version-path"><span>组件</span><i /><span>框架</span><i /><strong>版本</strong></div></div>
          </article>
        </div>
      </section>

      <section className="home-process" aria-labelledby="process-title">
        <div className="home-chapter" data-home-reveal>
          <span className="home-chapter-index" aria-hidden="true">03 / FROM DISCOVERY TO DELIVERY</span>
          <div className="home-chapter-head"><h2 id="process-title">从发现到本地验证</h2><Link className="story-link" href="/guide">查看使用指南 <span aria-hidden="true">↗</span></Link></div>
        </div>
        <ol role="list">
          {steps.map(([icon, title, description, label], index) => (
            <li key={title} data-home-reveal data-home-scroll-card data-home-scene>
              <div className="home-step-node" aria-hidden="true"><HomeIcon name={icon} size={21} /><span>0{index + 1}</span></div>
              <div className="home-step-copy"><span className="home-step-label" aria-hidden="true">{label}</span><h3>{title}</h3><p>{description}</p></div>
              <StepScene index={index} />
            </li>
          ))}
        </ol>
      </section>

      <section className="home-company" aria-labelledby="company-title">
        <div className="home-company-copy" data-home-reveal data-home-scroll-card>
          <span className="home-chapter-index" aria-hidden="true">04 / BUILT TOGETHER</span>
          <h2 id="company-title">让一次创造，<br />成为团队的下一次起点。</h2>
          <p>把项目里的好组件，沉淀为可以反复使用的团队资产。<br className="home-section-break" />登录后查看你有权限访问的公司组件。</p>
          <Link className="home-primary" href="/library" prefetch={false}>进入公司组件 <span aria-hidden="true">→</span></Link>
        </div>
        <div className="home-company-universe" data-home-reveal data-home-scroll-card data-home-scene>
          <div className="home-company-orbit home-company-orbit-back" aria-hidden="true" />
          <div className="home-company-orbit" aria-hidden="true" />
          <AssetStack />
          <span className="home-asset-satellite home-asset-satellite-package"><HomeIcon name="package" size={16} />组件包</span>
          <span className="home-asset-satellite home-asset-satellite-preview"><HomeIcon name="scan-eye" size={16} />预览资源</span>
          <span className="home-asset-satellite home-asset-satellite-docs"><HomeIcon name="layers" size={16} />接入信息</span>
        </div>
        <div className="home-company-foot"><span>公开发现 <span aria-hidden="true">/</span> 授权使用 <span aria-hidden="true">/</span> 团队复用</span><span aria-hidden="true">ZHINEXUS — CREATE. CONNECT. REUSE.</span></div>
      </section>
    </div>
  );
}
