'use client';

import { useEffect, useRef } from 'react';

/**
 * hero-ring 的鼠标 3D 视差跟随。
 *
 * 监听首屏区域 `.home-lead` 的指针移动，使用单帧 rAF 节流直接更新 `.home-ring-tilt`
 * 的 transform（不通过父级 CSS 变量级联触发子树样式重算），由 CSS transition 负责顺滑回弹；
 * 触屏设备、无脚本、离屏或系统减弱动效下自动跳过，保持静态构图。
 */
export function HomeParallax() {
  const marker = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const lead = marker.current?.closest<HTMLElement>('.home-lead');
    const tilt = lead?.querySelector<HTMLElement>('.home-ring-tilt');
    if (!lead || !tilt || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0;
    let nextX = 0;
    let nextY = 0;

    const apply = () => {
      frame = 0;
      if (reducedMotion.matches) {
        tilt.style.removeProperty('transform');
        return;
      }
      const rotateY = (nextX * 14).toFixed(2);
      const rotateX = (-nextY * 12).toFixed(2);
      const shiftX = (nextX * 10).toFixed(2);
      const shiftY = (nextY * 8).toFixed(2);
      tilt.style.transform = `translate3d(${shiftX}px, ${shiftY}px, 0) rotateX(${rotateX}deg) rotateY(${rotateY}deg)`;
    };

    const reset = () => {
      if (frame) {
        cancelAnimationFrame(frame);
        frame = 0;
      }
      tilt.style.removeProperty('transform');
    };

    const onPointerMove = (event: PointerEvent) => {
      if (reducedMotion.matches || event.pointerType === 'touch') return;
      const bounds = lead.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return;
      nextX = Math.max(-0.5, Math.min(0.5, (event.clientX - bounds.left) / bounds.width - 0.5));
      nextY = Math.max(-0.5, Math.min(0.5, (event.clientY - bounds.top) / bounds.height - 0.5));
      if (!frame) frame = requestAnimationFrame(apply);
    };

    lead.addEventListener('pointermove', onPointerMove, { passive: true });
    lead.addEventListener('pointerleave', reset);
    window.addEventListener('blur', reset);
    reducedMotion.addEventListener('change', reset);
    return () => {
      lead.removeEventListener('pointermove', onPointerMove);
      lead.removeEventListener('pointerleave', reset);
      window.removeEventListener('blur', reset);
      reducedMotion.removeEventListener('change', reset);
      reset();
    };
  }, []);

  return <span ref={marker} hidden />;
}
