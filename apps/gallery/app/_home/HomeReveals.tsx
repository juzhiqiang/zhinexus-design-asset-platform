'use client';

import { useEffect, useRef } from 'react';

export function HomeReveals() {
  const marker = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const home = marker.current?.closest('main');
    if (!home || !('IntersectionObserver' in window)) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const stopReveals = (event: MediaQueryListEvent) => {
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

    home.querySelectorAll('[data-home-reveal]').forEach(target => observer.observe(target));
    reducedMotion.addEventListener('change', stopReveals);
    return () => {
      observer.disconnect();
      reducedMotion.removeEventListener('change', stopReveals);
    };
  }, []);

  return <span ref={marker} hidden />;
}
