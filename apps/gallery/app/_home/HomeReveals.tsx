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
    const clearPending = () => {
      home.querySelectorAll('[data-home-pending]').forEach(target => target.removeAttribute('data-home-pending'));
    };
    const stopReveals = (event: MediaQueryListEvent) => {
      syncMotion();
      if (!event.matches) return;
      clearPending();
      home.querySelectorAll('[data-home-revealed]').forEach(target => target.removeAttribute('data-home-revealed'));
    };

    const observer = new IntersectionObserver((entries) => {
      for (const { isIntersecting, target } of entries) {
        if (!isIntersecting) continue;
        target.removeAttribute('data-home-pending');
        if (!reducedMotion.matches) target.setAttribute('data-home-revealed', '');
        observer.unobserve(target);
      }
    }, { rootMargin: '0px 0px -6% 0px' });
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

    const revealTargets = home.querySelectorAll('[data-home-reveal]');
    if (!reducedMotion.matches) {
      const fold = window.innerHeight * 0.95;
      home.querySelectorAll('[data-home-scroll-card]').forEach((target) => {
        if (target.getBoundingClientRect().top > fold) {
          target.setAttribute('data-home-pending', '');
        }
      });
    }
    revealTargets.forEach(target => observer.observe(target));
    home.querySelectorAll('[data-home-scene]').forEach(target => sceneObserver.observe(target));
    syncMotion();
    reducedMotion.addEventListener('change', stopReveals);
    document.addEventListener('visibilitychange', syncMotion);
    return () => {
      observer.disconnect();
      sceneObserver.disconnect();
      reducedMotion.removeEventListener('change', stopReveals);
      document.removeEventListener('visibilitychange', syncMotion);
      clearPending();
      visibleScenes.forEach(scene => scene.removeAttribute('data-home-active'));
      home.removeAttribute('data-home-paused');
    };
  }, []);

  return <span ref={marker} hidden />;
}
