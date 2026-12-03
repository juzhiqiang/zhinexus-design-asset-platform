import {
  PencilLinearGradient,
  PencilRadialGradient,
  type GradientStop,
} from './gradients';

/**
 * 资产分区「排列与结构」艺术窗（设计稿 482 × 328）。
 *
 * 图层与取值逐条取自 `gallery.pen` 的 `nq7Y5` 子树：八根缎面金属序列柱，每根由
 * 侧面深钛反射、正面多段缎面反射 + 环境叠加、顶面银紫磨砂高光、左右两条倒角、
 * 窄幅柔亮反射与顶面前缘细光带七层构成；下方是浮空底座（深色前立面 + 光学玻璃
 * 承重台面 + 九道精密纵向蚀刻 + 前缘/中线微反射）与金属序列接触柔影。
 * 编号 01–08 与「TITANIUM / 08」均为设计示意。
 */

type Tone = 'blue' | 'iris';

type Column = { x: number; y: number; height: number; tone: Tone; accent: boolean; label: string };

/** 设计稿八根序列柱的 x / y / 高度；6–8 换鸢尾紫，第 8 根顶面改用高亮银。 */
const COLUMNS: Column[] = [
  { x: 53, y: 209, height: 54, tone: 'blue', accent: false, label: '01' },
  { x: 98, y: 177, height: 86, tone: 'blue', accent: false, label: '02' },
  { x: 143, y: 192, height: 71, tone: 'blue', accent: false, label: '03' },
  { x: 188, y: 151, height: 112, tone: 'blue', accent: false, label: '04' },
  { x: 233, y: 166, height: 97, tone: 'blue', accent: false, label: '05' },
  { x: 278, y: 125, height: 138, tone: 'iris', accent: false, label: '06' },
  { x: 323, y: 143, height: 120, tone: 'iris', accent: false, label: '07' },
  { x: 368, y: 98, height: 165, tone: 'iris', accent: true, label: '08' },
];

const SIDE: GradientStop[] = [
  { color: '#465458', position: 0 },
  { color: '#242B2F', position: 0.5 },
  { color: '#111517', position: 1 },
];

const FRONT_BLUE: GradientStop[] = [
  { color: '#A3D8C6', position: 0 },
  { color: '#3F655B', position: 0.3333333333333333 },
  { color: '#699C8E', position: 0.6666666666666666 },
  { color: '#1B2A27', position: 1 },
];

const FRONT_IRIS: GradientStop[] = [
  { color: '#BCC8F5', position: 0 },
  { color: '#4D567A', position: 0.3333333333333333 },
  { color: '#7D89B8', position: 0.6666666666666666 },
  { color: '#222638', position: 1 },
];

const OVERLAY_BLUE: GradientStop[] = [
  { color: '#82D6BB22', position: 0 },
  { color: '#222C2A1E', position: 0.5 },
  { color: '#0A0D0F88', position: 1 },
];

const OVERLAY_IRIS: GradientStop[] = [
  { color: '#B7C5FF38', position: 0 },
  { color: '#24283820', position: 0.5 },
  { color: '#0A0C1088', position: 1 },
];

const TOP: GradientStop[] = [
  { color: '#E0F2EC', position: 0 },
  { color: '#84B5A7', position: 0.5 },
  { color: '#B5DBD0', position: 1 },
];

const TOP_ACCENT: GradientStop[] = [
  { color: '#EEF1FF', position: 0 },
  { color: '#9BA9DF', position: 0.5 },
  { color: '#C5D0FF', position: 1 },
];

const BEVEL_LEFT: GradientStop[] = [
  { color: '#D8EBE588', position: 0 },
  { color: '#8FB0A73F', position: 0.5 },
  { color: '#556B6626', position: 1 },
];

const BEVEL_RIGHT: GradientStop[] = [
  { color: '#B7C5FF90', position: 0 },
  { color: '#636D946E', position: 0.5 },
  { color: '#282D3F4D', position: 1 },
];

const SOFT_REFLECTION: GradientStop[] = [
  { color: '#DCE8E41A', position: 0 },
  { color: '#C0CCD810', position: 0.5 },
  { color: '#C0CCD800', position: 1 },
];

const PLINTH_FRONT: GradientStop[] = [
  { color: '#39404A80', position: 0 },
  { color: '#1B1F26A8', position: 0.5 },
  { color: '#0E10148C', position: 1 },
];

const PLINTH_TOP: GradientStop[] = [
  { color: '#5A637A34', position: 0 },
  { color: '#282E3B72', position: 0.5 },
  { color: '#14171D50', position: 1 },
];

const TOP_EDGE: GradientStop[] = [
  { color: '#D4DCE800', position: 0 },
  { color: '#D4DCE84A', position: 0.5 },
  { color: '#D4DCE800', position: 1 },
];

const BOTTOM_EDGE: GradientStop[] = [
  { color: '#9BA8C800', position: 0 },
  { color: '#9BA8C826', position: 0.5 },
  { color: '#9BA8C800', position: 1 },
];

const ENV_REFLECTION: GradientStop[] = [
  { color: '#626D9E1E', position: 0 },
  { color: '#0C0E1000', position: 1 },
];

const CONTACT_SHADOW: GradientStop[] = [
  { color: '#000000C0', position: 0 },
  { color: '#0C0E1000', position: 1 },
];

const ETCH_X = [44, 91, 138, 185, 232, 279, 326, 373, 410];


export function StructureWindow() {
  return (
    <svg className="home-window__svg" viewBox="0 0 482 328" aria-hidden="true" focusable="false">
      <defs>
        <PencilLinearGradient id="col-side" rotation={105} stops={SIDE} />
        <PencilLinearGradient id="col-front-blue" rotation={90} stops={FRONT_BLUE} />
        <PencilLinearGradient id="col-front-iris" rotation={90} stops={FRONT_IRIS} />
        <PencilLinearGradient id="col-overlay-blue" rotation={180} stops={OVERLAY_BLUE} />
        <PencilLinearGradient id="col-overlay-iris" rotation={180} stops={OVERLAY_IRIS} />
        <PencilLinearGradient id="col-top" rotation={170} stops={TOP} />
        <PencilLinearGradient id="col-top-accent" rotation={170} stops={TOP_ACCENT} />
        <PencilLinearGradient id="col-bevel-left" rotation={180} stops={BEVEL_LEFT} />
        <PencilLinearGradient id="col-bevel-right" rotation={180} stops={BEVEL_RIGHT} />
        <PencilLinearGradient id="col-soft" rotation={180} stops={SOFT_REFLECTION} />
        <PencilLinearGradient id="plinth-front" rotation={180} stops={PLINTH_FRONT} />
        <PencilLinearGradient id="plinth-top" rotation={155} stops={PLINTH_TOP} />
        <PencilLinearGradient id="struct-top-edge" rotation={90} stops={TOP_EDGE} />
        <PencilLinearGradient id="struct-bottom-edge" rotation={90} stops={BOTTOM_EDGE} />
        <PencilRadialGradient id="struct-env" stops={ENV_REFLECTION} />
        <PencilRadialGradient id="struct-contact" stops={CONTACT_SHADOW} />
        <filter id="struct-contact-blur" x="-30%" y="-60%" width="160%" height="220%">
          <feGaussianBlur stdDeviation="3" />
        </filter>
        <filter id="struct-focus-blur" x="-80%" y="-80%" width="260%" height="260%">
          <feGaussianBlur stdDeviation="4" />
        </filter>
        <linearGradient id="home-structure-prism" x2="0%" y2="100%">
          <stop stopColor="#EEF1FF" /><stop offset="1" stopColor="#B7C5FF" stopOpacity="0" />
        </linearGradient>
      </defs>

      {/* 柔焦环境反射 */}
      <ellipse cx="267.51" cy="189" rx="185.57" ry="132" fill="url(#struct-env)" />
      {/* 顶部玻璃折射边 / 底部隐约反光 */}
      <rect x="16" y="1" width="450" height="1" fill="url(#struct-top-edge)" />
      <rect x="20" y="326" width="442" height="1" fill="url(#struct-bottom-edge)" />
      {/* 仪器角部刻线 */}
      <path d="M16 17v6" stroke="#DDE6EA55" strokeWidth="1" fill="none" />
      <path d="M466 17v6" stroke="#DDE6EA55" strokeWidth="1" fill="none" />

      {/* 金属序列接触柔影 */}
      <ellipse cx="240" cy="272" rx="192" ry="20" fill="url(#struct-contact)" filter="url(#struct-contact-blur)" />

      {/* 浮空底座：深色前立面 → 光学玻璃承重台面 → 纵向蚀刻 → 前缘/中线微反射 */}
      <path
        d="M41 271h368l40-26v6l-40 28H41z"
        fill="url(#plinth-front)"
        stroke="#B7C5FF24"
        strokeWidth="1"
      />
      <path
        d="M41 271h368l40-26H41z"
        fill="url(#plinth-top)"
        stroke="#B7C5FF30"
        strokeWidth="1"
      />
      <g stroke="#A6B0C21C" strokeWidth="1">
        {ETCH_X.map((x) => (
          <path key={x} d={`M${x} 271l39-26`} />
        ))}
      </g>
      <path d="M42 271h367" stroke="#A6B4D438" strokeWidth="1" fill="none" />
      <path d="M61 258h368" stroke="#B7C5FF14" strokeWidth="1" fill="none" />

      {/* 八根缎面金属序列柱 */}
      {COLUMNS.map((column, index) => {
        const { x, y, height, tone, accent, label } = column;
        return (
          <g className="home-structure-column" key={label} style={{ animationDelay: `${index * 55}ms` }}>
            <ellipse
              cx={x + 19}
              cy="263"
              rx="22"
              ry="6"
              fill="#00000066"
              filter="url(#struct-contact-blur)"
            />
            {/* 侧面 · 深钛反射 */}
            <path
              d={`M${x + 25} ${y + 8}l13-8v${height - 8}l-13 8z`}
              fill="url(#col-side)"
              stroke="#ACBCFF18"
              strokeWidth="1"
            />
            {/* 正面 · 缎面金属多段反射 + 环境叠加 */}
            <rect
              x={x}
              y={y + 8}
              width="25"
              height={height - 8}
              fill={`url(#col-front-${tone})`}
              stroke="#A0B5F12B"
              strokeWidth="1"
            />
            <rect x={x} y={y + 8} width="25" height={height - 8} fill={`url(#col-overlay-${tone})`} />
            {/* 顶面 · 银紫磨砂高光 */}
            <path
              d={`M${x} ${y + 8}l13-8h25l-13 8z`}
              fill={accent ? 'url(#col-top-accent)' : 'url(#col-top)'}
              stroke="#E6E9FF68"
              strokeWidth="1"
            />
            <g className="home-structure-prism" style={{ animationDelay: `${145 + index * 55}ms` }}>
              <path d={`M${x} ${y + 8}l13-8h25l-13 8z`} fill="#DAD2FF" />
              <path d={`M${x + 2} ${y + 9}h22v${height - 9}h-22z`} fill="url(#home-structure-prism)" />
            </g>
            <path className="home-structure-live" style={{ animationDelay: `${index * 90}ms` }} d={`M${x} ${y + 8}l13-8h25l-13 8z`} fill="#F0E9FF" />
            {/* 左缘银白倒角 / 右缘紫钛倒角 / 窄幅柔亮反射 */}
            <rect x={x} y={y + 9} width="1" height={height - 9} fill="url(#col-bevel-left)" />
            <rect x={x + 24} y={y + 9} width="0.7" height={height - 9} fill="url(#col-bevel-right)" />
            <rect x={x + 4} y={y + 11} width="1.5" height={height - 13} fill="url(#col-soft)" />
            {/* 顶面前缘细光带 */}
            <rect
              x={x + 0.7}
              y={y + 8}
              width="24"
              height="0.8"
              fill={accent ? '#F4EEFFD9' : '#DBE4FF90'}
              style={{ filter: 'drop-shadow(#8D7AFF26 0 0 2.5px)' }}
            />
          </g>
        );
      })}

      {/* 最高序列聚焦引线与端点 */}
      <path d="M399 98l25-16h22" stroke="#B9BCFF60" strokeWidth="1" fill="none" />
      <circle
        cx="398"
        cy="98"
        r="2"
        fill="#ECE8FF"
        filter="url(#struct-focus-blur)"
      />
    </svg>
  );
}
