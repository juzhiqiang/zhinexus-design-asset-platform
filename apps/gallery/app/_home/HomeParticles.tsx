const PARTICLES = [
  { x: 5, y: 14, size: 2, delay: -2, duration: 16, tone: 'cyan' },
  { x: 11, y: 42, size: 1.5, delay: -8, duration: 22, tone: 'mint' },
  { x: 17, y: 72, size: 2.5, delay: -14, duration: 19, tone: 'violet' },
  { x: 23, y: 26, size: 1.5, delay: -5, duration: 24, tone: 'cyan' },
  { x: 29, y: 58, size: 2, delay: -17, duration: 21, tone: 'violet' },
  { x: 34, y: 84, size: 1.5, delay: -11, duration: 25, tone: 'cyan' },
  { x: 39, y: 16, size: 2.5, delay: -3, duration: 18, tone: 'mint' },
  { x: 45, y: 48, size: 2, delay: -13, duration: 20, tone: 'cyan' },
  { x: 51, y: 74, size: 1.5, delay: -7, duration: 26, tone: 'violet' },
  { x: 56, y: 22, size: 2, delay: -19, duration: 17, tone: 'cyan' },
  { x: 61, y: 60, size: 3, delay: -4, duration: 23, tone: 'mint' },
  { x: 66, y: 34, size: 1.5, delay: -15, duration: 21, tone: 'violet' },
  { x: 71, y: 78, size: 2, delay: -9, duration: 18, tone: 'cyan' },
  { x: 76, y: 18, size: 2.5, delay: -1, duration: 22, tone: 'violet' },
  { x: 81, y: 46, size: 1.5, delay: -12, duration: 24, tone: 'cyan' },
  { x: 86, y: 68, size: 2, delay: -6, duration: 19, tone: 'mint' },
  { x: 91, y: 28, size: 2.5, delay: -16, duration: 20, tone: 'violet' },
  { x: 95, y: 54, size: 1.5, delay: -10, duration: 25, tone: 'cyan' },
  { x: 8, y: 86, size: 2, delay: -18, duration: 23, tone: 'violet' },
  { x: 42, y: 90, size: 2, delay: -21, duration: 22, tone: 'cyan' },
  { x: 68, y: 12, size: 2, delay: -13, duration: 17, tone: 'cyan' },
  { x: 88, y: 86, size: 1.5, delay: -7, duration: 26, tone: 'violet' },
  { x: 26, y: 8, size: 2, delay: -4, duration: 19, tone: 'mint' },
  { x: 74, y: 58, size: 2, delay: -11, duration: 21, tone: 'cyan' },
] as const;

const STREAMS = [
  { x: 18, y: 64, height: 42, delay: -3, duration: 13, tone: 'cyan' },
  { x: 58, y: 52, height: 52, delay: -9, duration: 16, tone: 'violet' },
  { x: 84, y: 70, height: 38, delay: -6, duration: 14, tone: 'mint' },
] as const;

/**
 * 装饰性星空与数据流光点层。
 * 位置与节奏在服务端确定性渲染，动画完全由 CSS 合成层承担；
 * 离屏、后台标签页或启用减弱动效时自动暂停/静止。
 */
export function HomeParticles() {
  return (
    <span className="home-particles" data-home-scene="" aria-hidden="true">
      {PARTICLES.map((particle, index) => (
        <i
          key={`p-${index}`}
          className={`home-particle home-particle-${particle.tone}`}
          style={{
            insetInlineStart: `${particle.x}%`,
            insetBlockStart: `${particle.y}%`,
            inlineSize: `${particle.size}px`,
            blockSize: `${particle.size}px`,
            animationDelay: `${particle.delay}s`,
            animationDuration: `${particle.duration}s`,
          }}
        />
      ))}
      {STREAMS.map((stream, index) => (
        <i
          key={`s-${index}`}
          className={`home-stream home-stream-${stream.tone}`}
          style={{
            insetInlineStart: `${stream.x}%`,
            insetBlockStart: `${stream.y}%`,
            blockSize: `${stream.height}px`,
            animationDelay: `${stream.delay}s`,
            animationDuration: `${stream.duration}s`,
          }}
        />
      ))}
    </span>
  );
}
