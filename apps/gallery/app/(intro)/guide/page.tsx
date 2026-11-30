import type { Metadata } from 'next';
import Link from 'next/link';
import { IntroFrame } from '../../_home/IntroFrame';

export const metadata: Metadata = {
  title: '使用指南',
  description: '了解如何查找、预览和提交组件，以及如何在 Vue 与 React 项目中接入指定版本。',
};

const sections = [
  { id: 'discover', number: '01', title: '查找与预览' },
  { id: 'install', number: '02', title: '精确接入' },
  { id: 'submit', number: '03', title: '提交组件' },
] as const;

const examples = [
  { framework: 'Vue 3', package: '@company/charts-vue', version: '0.0.12', deps: 'Vue 3.5.45 · ECharts 6.1.0' },
  { framework: 'React 19', package: '@company/charts-react', version: '0.0.12', deps: 'React / React DOM 19.3.1 · ECharts 6.1.0' },
];

export default function GuidePage() {
  return (
    <IntroFrame current="/guide">
      <main>
        <div className="home-shell guide-main">
          <div className="guide-intro">
            <h1>使用指南</h1>
            <p>查找合适的组件，先预览，再按项目使用的框架接入。</p>
          </div>
          <div className="guide-layout">
            <nav className="guide-toc" aria-label="本页内容">
              <p>本页内容</p>
              <ol>
                {sections.map(({ id, number, title }) => (
                  <li key={id}><a href={`#${id}`}><span aria-hidden="true">{number}</span>{title}</a></li>
                ))}
              </ol>
            </nav>
            <article className="guide-article" aria-label="组件使用和提交">
              <section className="guide-section" id={sections[0].id}>
                <h2><span aria-hidden="true">01</span>{sections[0].title}</h2>
                <p>先确认是否适合当前项目，再决定安装哪个实现。</p>
                <div className="guide-pair">
                  <div className="story-rule">
                    <h3>进入组件画廊</h3>
                    <p>在公开目录按名称或分类关键词搜索，再用框架筛选缩小范围。公司组件登录后按授权范围浏览。</p>
                  </div>
                  <div className="story-rule">
                    <h3>打开组件详情</h3>
                    <p>先选 Vue 或 React，再看沙箱预览、API 与依赖兼容信息。资源可达性、报告来源、视觉基线和索引是不同的状态。</p>
                  </div>
                </div>
                <Link className="story-link" href="/components">浏览组件画廊 <span aria-hidden="true">↗</span></Link>
              </section>
              <section className="guide-section" id={sections[1].id}>
                <h2><span aria-hidden="true">02</span>{sections[1].title}</h2>
                <p>从详情页复制所选实现的精确版本，核对依赖后再安装。以下以折线图为例。</p>
                <div className="guide-pair">
                  {examples.map(({ framework, package: name, version, deps }) => (
                    <div className="guide-code" key={name}>
                      <h3>{framework}</h3>
                      <pre><code>{`pnpm add ${name}@${version}`}</code></pre>
                      <pre><code>{`import { LineChart }\nfrom '${name}/line';`}</code></pre>
                      <p>{deps}</p>
                    </div>
                  ))}
                </div>
                <p className="story-note">安装后在开发者电脑运行示例并构建验证。示例版本取自仓库声明，实际接入以资产详情页为准。</p>
              </section>
              <section className="guide-section" id={sections[2].id}>
                <h2><span aria-hidden="true">03</span>{sections[2].title}</h2>
                <p>向团队提交组件需要发布权限。可以用本地 CLI，也可以通过公司内网后台提交。</p>
                <div className="guide-pair">
                  <div className="story-rule">
                    <h3>本地 CLI</h3>
                    <p>在开发者电脑运行 <code>juz publish</code>。CLI 会构建、打包、验证和截图，确认后提交同一份产物。</p>
                  </div>
                  <div className="story-rule">
                    <h3>内网后台</h3>
                    <p>上传预构建产物，并为每个待发布的框架实现上传对应截图。按提交入口查看发布状态。</p>
                  </div>
                </div>
              </section>
              <div className="guide-action">
                <div><h2>为项目选一个组件</h2><p>先从公开目录浏览，再在组件详情确认接入信息。</p></div>
                <Link className="home-primary" href="/components">打开组件画廊</Link>
              </div>
            </article>
          </div>
        </div>
      </main>
    </IntroFrame>
  );
}
