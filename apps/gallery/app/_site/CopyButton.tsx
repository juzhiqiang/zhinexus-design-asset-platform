'use client';

import { useEffect, useRef, useState } from 'react';

let lastAnnouncement = '';

function legacyCopy(text: string): boolean {
  if (typeof document === 'undefined') return false;
  const previousFocus = document.activeElement as HTMLElement | null;
  const field = document.createElement('textarea');
  field.value = text;
  field.setAttribute('readonly', '');
  field.style.cssText = 'position:fixed;inset-block-start:0;opacity:0';
  document.body.append(field);
  field.select();
  try {
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    field.remove();
    previousFocus?.focus({ preventScroll: true });
  }
}

export function CopyButton({
  text,
  label,
  variant = 'primary',
}: {
  text: string;
  label: string;
  variant?: 'primary' | 'subtle';
}) {
  const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [announcement, setAnnouncement] = useState('');
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (timerRef.current) clearTimeout(timerRef.current);
  }, []);

  const report = (ok: boolean) => {
    if (timerRef.current) clearTimeout(timerRef.current);
    setStatus(ok ? 'copied' : 'failed');
    let message = ok ? '已复制' : '复制失败';
    if (message === lastAnnouncement) {
      message += '\u00A0';
    }
    lastAnnouncement = message;
    setAnnouncement(message);
    timerRef.current = setTimeout(() => {
      setStatus('idle');
      setAnnouncement('');
    }, 2000);
  };

  const handleCopy = async () => {
    if (!text.trim()) return;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        report(true);
        return;
      }
      report(legacyCopy(text));
    } catch {
      report(legacyCopy(text));
    }
  };

  return (
    <span className="copy-control">
      <button
        type="button"
        className={variant === 'primary' ? 'primary-btn copy-btn' : 'subtle-btn copy-btn'}
        data-copied={status === 'copied' ? '' : undefined}
        data-failed={status === 'failed' ? '' : undefined}
        onClick={() => void handleCopy()}
      >
        {status === 'copied' ? (
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M20 6 9 17l-5-5" />
          </svg>
        ) : (
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="9" y="9" width="13" height="13" rx="2" />
            <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
          </svg>
        )}
        <span>{label}</span>
      </button>
      <span
        className={`copy-tip ${status !== 'idle' ? 'is-visible' : ''} ${status === 'failed' ? 'is-failed' : ''}`}
        role="status"
      >
        {announcement}
      </span>
    </span>
  );
}
