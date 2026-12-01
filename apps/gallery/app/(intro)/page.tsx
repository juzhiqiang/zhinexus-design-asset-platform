import type { Metadata } from 'next';
import Link from 'next/link';
import { AssetStack } from '../_home/AssetStack';
import { HeroArtwork } from '../_home/HeroArtwork';
import { HomeReveals } from '../_home/HomeReveals';
import { HomeIcon, ReactMark, VueMark } from '../_home/icons';
import { IntroFrame } from '../_home/IntroFrame';
import { StructureWindow } from '../_home/StructureWindow';
import { TrendWindow } from '../_home/TrendWindow';
import '../_home/home-motion.css';

export const metadata: Metadata = {
  title: { absolute: 'Zhinexus 组件资产平台' },
  description: '为 Vue 与 React 项目找到合适的图表和组件。先预览效果，再按版本接入。',
};

const steps = [
  ['search', '发现资产', '按用途查找组件，选择项目使用的框架。'],
  ['scan-eye', '沙箱预览', '先看效果，再核对 API、依赖和检查来源。'],
  ['package', '精确接入', '按详情页标注的版本安装并导入。'],
  ['terminal', '本地验证', '在开发者电脑运行示例、构建并检查。'],
] as const;

function ChartAxis({ labels }: { labels: string[] }) {
  return <div className="home-art-axis">{labels.map((label) => <span key={label}>{label}</span>)}</div>;
}

export default function PublicIntroPage() {
  return (
    <IntroFrame current="/">
      <main className="home-intro">
        <HomeReveals />
        <div className="home-stage">
          <div className="home-shell">
            <section className="home-lead" data-home-reveal aria-labelledby="home-title">
              <div className="home-lead-copy">
                <p className="home-index">ZHINEXUS <span aria-hidden="true">/</span> 图表与组件资产平台</p>
                <h1 id="home-title"><span className="home-title-light">把团队经验，</span><br /><span className="home-title-accent">变成创作的起点。</span></h1>
                <p>为 Vue 与 React 项目找到合适的图表和组件。<br className="home-desktop-break" />先预览效果，再按版本接入。</p>
                <div className="home-lead-actions">
                  <Link href="/components" className="home-primary">探索组件画廊 <span aria-hidden="true">↗</span></Link>
                  <Link href="/guide" className="home-secondary">查看指南 <span aria-hidden="true">→</span></Link>
                </div>
              </div>
              <HeroArtwork />
            </section>
            <section className="home-showcase" aria-labelledby="showcase-title">
              <div className="home-showcase-header">
                <h2 id="showcase-title">图表效果示意</h2>
                <span>Vue 3 <span aria-hidden="true">/</span> React 19</span>
              </div>
              <div className="home-charts">
                <figure>
                  <div className="home-art" data-home-reveal role="img" aria-label="冰蓝色趋势曲线与对照线。示意趋势指数：74.8。">
                    <TrendWindow />
                    <span className="home-chart-glass" aria-hidden="true" />
                    <span className="home-art-label">01 / TREND</span>
                    <div className="home-trend-value">74.8 <span>趋势指数 · 示意</span></div>
                    <div className="home-art-legend"><span>本期</span><span>对照</span></div>
                    <span className="home-art-focus">09 / 74.8</span>
                    <ChartAxis labels={['01', '03', '05', '07', '09', '12']} />
                  </div>
                  <figcaption><h3>趋势与洞察</h3><p>观察时间序列的变化与对照。</p></figcaption>
                </figure>
                <figure>
                  <div className="home-art home-art-structure" data-home-reveal role="img" aria-label="八根高低不同的紫蓝色立体柱，右侧柱体最高。">
                    <StructureWindow />
                    <span className="home-chart-glass" aria-hidden="true" />
                    <span className="home-art-label">02 / STRUCTURE</span>
                    <span className="home-structure-label">空间序列</span>
                    <ChartAxis labels={['01', '02', '03', '04', '05', '06', '07', '08']} />
                  </div>
                  <figcaption><h3>排列与结构</h3><p>比较不同类别的大小与差异。</p></figcaption>
                </figure>
              </div>
            </section>
          </div>
        </div>
        <div className="home-shell home-details">
          <section className="home-framework" aria-labelledby="framework-title">
            <div className="home-chapter">
              <span className="home-chapter-index" aria-hidden="true">01 / FRAMEWORKS</span>
              <div className="home-chapter-head">
                <h2 id="framework-title">一种资产，两套原生实现</h2>
                <p>Vue 与 React 共享 ECharts 6 核心能力，各自实现、发布和验证。</p>
              </div>
            </div>
            <div className="home-framework-pair">
              <div className="home-framework-card home-framework-vue">
                <div className="home-framework-badge" data-home-reveal><VueMark /></div>
                <div className="home-framework-copy"><h3>Vue 3</h3><p>按 Vue 项目使用的版本接入，查看 Vue 实现的预览与检查。</p></div>
              </div>
              <div className="home-framework-card home-framework-react">
                <div className="home-framework-badge" data-home-reveal><ReactMark /></div>
                <div className="home-framework-copy"><h3>React 19</h3><p>按 React 项目使用的版本接入，查看 React 实现的预览与检查。</p></div>
              </div>
            </div>
          </section>
          <section className="home-process" aria-labelledby="process-title">
            <div className="home-chapter">
              <span className="home-chapter-index" aria-hidden="true">02 / WORKFLOW</span>
              <div className="home-chapter-head">
                <h2 id="process-title">从发现到本地验证</h2>
                <Link className="story-link" href="/guide">查看使用指南 <span aria-hidden="true">↗</span></Link>
              </div>
            </div>
            <ol role="list">
              {steps.map(([icon, title, description], index) => (
                <li key={title} data-home-reveal>
                  <div className="home-step-node" aria-hidden="true"><HomeIcon name={icon} size={23} /><span>0{index + 1}</span></div>
                  <div className="home-step-copy"><h3>{title}</h3><p>{description}</p></div>
                </li>
              ))}
            </ol>
          </section>
          <section className="home-company" aria-labelledby="company-title">
            <div className="home-company-copy">
              <span className="home-chapter-index" aria-hidden="true">03 / COMPANY LIBRARY</span>
              <h2 id="company-title">在团队项目中<br className="home-company-break" />复用公司组件</h2>
              <p>登录后查看你有权限访问的公司组件。</p>
              <Link className="home-primary" href="/library" prefetch={false}>进入公司组件 <span aria-hidden="true">→</span></Link>
            </div>
            <AssetStack />
          </section>
        </div>
      </main>
    </IntroFrame>
  );
}
