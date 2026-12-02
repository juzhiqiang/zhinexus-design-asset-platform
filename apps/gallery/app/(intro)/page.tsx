import type { Metadata } from 'next';
import Link from 'next/link';
import { HeroArtwork } from '../_home/HeroArtwork';
import { HomeParallax } from '../_home/HomeParallax';
import { HomeParticles } from '../_home/HomeParticles';
import { HomeReveals } from '../_home/HomeReveals';
import { HomeSections } from '../_home/HomeSections';
import { IntroFrame } from '../_home/IntroFrame';
import { StructureWindow } from '../_home/StructureWindow';
import { TrendWindow } from '../_home/TrendWindow';
import '../_home/home-sections.css';
import '../_home/home-motion.css';

export const metadata: Metadata = {
  title: { absolute: 'Zhinexus 组件资产平台' },
  description: '为 Vue 与 React 项目找到合适的图表和组件。先预览效果，再按版本接入。',
};

function ChartAxis({ labels }: { labels: string[] }) {
  return <div className="home-art-axis">{labels.map((label) => <span key={label}>{label}</span>)}</div>;
}

export default function PublicIntroPage() {
  return (
    <IntroFrame>
      <main className="home-intro">
        <HomeReveals />
        <div className="home-stage">
          <span className="home-ambient" data-home-scene aria-hidden="true" />
          <HomeParticles />
          <div className="home-shell">
            <section className="home-lead" data-home-reveal data-home-scene aria-labelledby="home-title">
              <div className="home-lead-copy">
                <p className="home-index">ZHINEXUS <span aria-hidden="true">/</span> 图表与组件资产平台</p>
                <h1 id="home-title"><span className="home-title-light">把团队经验，</span><br /><span className="home-title-accent">变成创作的起点。</span></h1>
                <p>为 Vue 与 React 项目找到合适的图表和组件。<br className="home-desktop-break" />先预览效果，再按版本接入。</p>
                <div className="home-lead-actions">
                  <Link href="/components" className="home-primary">探索组件画廊 <span aria-hidden="true">↗</span></Link>
                  <Link href="/guide" className="home-secondary">查看指南 <span aria-hidden="true">→</span></Link>
                </div>
              </div>
              <HomeParallax />
              <HeroArtwork />
            </section>
            <section className="home-showcase" aria-labelledby="showcase-title">
              <div className="home-showcase-header">
                <h2 id="showcase-title">图表效果示意</h2>
                <span>Vue 3 <span aria-hidden="true">/</span> React 19</span>
              </div>
              <div className="home-charts">
                <figure data-home-reveal data-home-scroll-card>
                  <div className="home-art" data-home-reveal data-home-scene role="img" aria-label="冰蓝色趋势曲线与对照线。示意趋势指数：74.8。">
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
                <figure data-home-reveal data-home-scroll-card>
                  <div className="home-art home-art-structure" data-home-reveal data-home-scene role="img" aria-label="八根高低不同的紫蓝色立体柱，右侧柱体最高。">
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
        <HomeSections />
      </main>
    </IntroFrame>
  );
}
