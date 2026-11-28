'use client';

import type { ReactNode } from 'react';

export function nextTabIndex(key: string, index: number, count: number): number | null {
  if (count < 1) return null;
  if (key === 'ArrowRight') return (index + 1) % count;
  if (key === 'ArrowLeft') return (index + count - 1) % count;
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  return null;
}

export function TabList<T extends string>({ id, label, value, onChange, tabs }: { id: string; label: string; value: T; onChange: (value: T) => void; tabs: readonly { value: T; label: string }[] }) {
  return <div className="zn-tabs" role="tablist" aria-label={label}>
    {tabs.map((tab, index) => <button
      key={tab.value} className="zn-tab" type="button" role="tab" id={`${id}-tab-${tab.value}`}
      aria-selected={value === tab.value} tabIndex={value === tab.value ? 0 : -1}
      onClick={() => onChange(tab.value)}
      onKeyDown={(event) => {
        const next = nextTabIndex(event.key, index, tabs.length);
        if (next === null) return;
        event.preventDefault();
        const buttons = event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role=tab]');
        buttons?.[next]?.focus();
        onChange(tabs[next]!.value);
      }}
    >{tab.label}</button>)}
  </div>;
}

export function TabPanel({ id, value, active, children }: { id: string; value: string; active: boolean; children: ReactNode }) {
  return <div role="tabpanel" id={`${id}-panel-${value}`} aria-labelledby={`${id}-tab-${value}`} hidden={!active} tabIndex={active ? 0 : -1}>{children}</div>;
}
