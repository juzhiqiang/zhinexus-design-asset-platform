import { afterEach, describe, expect, it, vi } from 'vitest';
import { requestAdminNavigation } from '../../apps/admin/app/lib/design/navigation.js';

afterEach(() => vi.unstubAllGlobals());

describe('后台程序导航保护', () => {
  it('没有未保存保护时直接执行，取消事件时等候页面确认', () => {
    const target = new EventTarget();
    vi.stubGlobal('window', target);
    const proceed = vi.fn();
    requestAdminNavigation(proceed);
    expect(proceed).toHaveBeenCalledTimes(1);
    let confirmed: (() => void) | undefined;
    target.addEventListener('zhinexus:before-admin-navigation', (event) => {
      event.preventDefault();
      confirmed = (event as CustomEvent<{ proceed: () => void }>).detail.proceed;
    });
    requestAdminNavigation(proceed);
    expect(proceed).toHaveBeenCalledTimes(1);
    confirmed?.();
    expect(proceed).toHaveBeenCalledTimes(2);
  });
});
