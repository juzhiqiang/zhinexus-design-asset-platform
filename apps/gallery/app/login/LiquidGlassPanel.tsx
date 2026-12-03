'use client';

import { useRef, type PointerEvent, type ReactNode } from 'react';

export function LiquidGlassPanel({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  const frame = useRef(0);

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
      <div className="gallery-login-panel-rim" aria-hidden="true" />
      <div className="gallery-login-panel-sheen" aria-hidden="true" />
      <div className="gallery-login-panel-body">{children}</div>
    </section>
  );
}
