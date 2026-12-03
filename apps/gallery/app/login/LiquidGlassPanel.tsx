'use client';

import { useId, useRef, type PointerEvent, type ReactNode } from 'react';

/**
 * Generates an inline SVG displacement map whose center is neutral (rgb 128,128,128 -> zero distortion
 * behind form text) and whose outer curved bevel bends background light like a thick convex glass lens.
 */
function buildConvexLensMapDataUri(): string {
  const svg = [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" preserveAspectRatio="none">',
    '<defs>',
    '<linearGradient id="gx" x1="0" y1="0" x2="1" y2="0">',
    '<stop offset="0%" stop-color="rgb(245,128,128)"/>',
    '<stop offset="10%" stop-color="rgb(128,128,128)"/>',
    '<stop offset="90%" stop-color="rgb(128,128,128)"/>',
    '<stop offset="100%" stop-color="rgb(11,128,128)"/>',
    '</linearGradient>',
    '<linearGradient id="gy" x1="0" y1="0" x2="0" y2="1">',
    '<stop offset="0%" stop-color="rgb(128,245,128)"/>',
    '<stop offset="10%" stop-color="rgb(128,128,128)"/>',
    '<stop offset="90%" stop-color="rgb(128,128,128)"/>',
    '<stop offset="100%" stop-color="rgb(128,11,128)"/>',
    '</linearGradient>',
    '</defs>',
    '<rect width="200" height="200" rx="14" fill="rgb(128,128,128)"/>',
    '<rect width="200" height="200" rx="14" fill="url(#gx)" style="mix-blend-mode:normal" opacity="0.88"/>',
    '<rect width="200" height="200" rx="14" fill="url(#gy)" style="mix-blend-mode:overlay" opacity="0.88"/>',
    '</svg>',
  ].join('');
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

const LENS_MAP_URI = buildConvexLensMapDataUri();

export function LiquidGlassPanel({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  const frame = useRef(0);
  const rawId = useId().replace(/[^A-Za-z0-9_-]/g, '');
  const filterId = `liquid-glass-refract-${rawId}`;

  const handlePointerMove = (event: PointerEvent<HTMLElement>) => {
    if (event.pointerType !== 'mouse') return;
    if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const node = ref.current;
    if (!node) return;
    const { clientX, clientY } = event;
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      const rect = node.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const x = Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100));
      const y = Math.max(0, Math.min(100, ((clientY - rect.top) / rect.height) * 100));
      node.style.setProperty('--lg-x', `${x.toFixed(1)}%`);
      node.style.setProperty('--lg-y', `${y.toFixed(1)}%`);
      node.dataset.glassActive = 'true';
    });
  };

  const handlePointerLeave = () => {
    cancelAnimationFrame(frame.current);
    const node = ref.current;
    if (!node) return;
    delete node.dataset.glassActive;
    node.style.removeProperty('--lg-x');
    node.style.removeProperty('--lg-y');
  };

  return (
    <section
      ref={ref}
      className="gallery-login-panel"
      aria-labelledby="login-heading"
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
    >
      <svg className="gallery-login-filter-defs" width="0" height="0" aria-hidden="true" focusable="false">
        <defs>
          <filter id={filterId} x="0%" y="0%" width="100%" height="100%" colorInterpolationFilters="sRGB">
            <feImage href={LENS_MAP_URI} x="0" y="0" width="100%" height="100%" preserveAspectRatio="none" result="lensMap" />
            <feDisplacementMap in="SourceGraphic" in2="lensMap" scale="22" xChannelSelector="R" yChannelSelector="G" result="refracted" />
            <feGaussianBlur in="refracted" stdDeviation="2" result="softGlass" />
          </filter>
        </defs>
      </svg>
      <div
        className="gallery-login-panel-lens"
        aria-hidden="true"
        style={{ ['--lg-refract-filter' as string]: `url(#${filterId})` }}
      />
      <div className="gallery-login-panel-caustic" aria-hidden="true" />
      <div className="gallery-login-panel-rim" aria-hidden="true" />
      <div className="gallery-login-panel-sheen" aria-hidden="true" />
      <div className="gallery-login-panel-body">{children}</div>
    </section>
  );
}
