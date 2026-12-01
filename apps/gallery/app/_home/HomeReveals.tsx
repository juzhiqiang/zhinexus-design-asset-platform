'use client';

import { useEffect, useRef } from 'react';

export function HomeReveals() {
  const marker = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const home = marker.current?.closest('main');
    if (!home || !('IntersectionObserver' in window)) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const visibleScenes = new Set<Element>();
    const syncMotion = () => {
      const paused = document.hidden || reducedMotion.matches;
      home.toggleAttribute('data-home-paused', paused);
      visibleScenes.forEach(scene => scene.toggleAttribute('data-home-active', !paused));
    };
    const stopReveals = (event: MediaQueryListEvent) => {
      syncMotion();
      if (!event.matches) return;
      home.querySelectorAll('[data-home-revealed]').forEach(target => target.removeAttribute('data-home-revealed'));
    };

    const observer = new IntersectionObserver((entries) => {
      for (const { isIntersecting, target } of entries) {
        if (!isIntersecting) continue;
        if (!reducedMotion.matches) target.setAttribute('data-home-revealed', '');
        observer.unobserve(target);
      }
    }, { rootMargin: '0px 0px -8% 0px' });
    const sceneObserver = new IntersectionObserver((entries) => {
      for (const { isIntersecting, target } of entries) {
        if (isIntersecting) visibleScenes.add(target);
        else {
          visibleScenes.delete(target);
          target.removeAttribute('data-home-active');
        }
      }
      syncMotion();
    });

    home.querySelectorAll('[data-home-reveal]').forEach(target => observer.observe(target));
    home.querySelectorAll('[data-home-scene]').forEach(target => sceneObserver.observe(target));
    syncMotion();
    reducedMotion.addEventListener('change', stopReveals);
    document.addEventListener('visibilitychange', syncMotion);
    return () => {
      observer.disconnect();
      sceneObserver.disconnect();
      reducedMotion.removeEventListener('change', stopReveals);
      document.removeEventListener('visibilitychange', syncMotion);
      visibleScenes.forEach(scene => scene.removeAttribute('data-home-active'));
      home.removeAttribute('data-home-paused');
    };
  }, []);

  return <span ref={marker} hidden />;
}
