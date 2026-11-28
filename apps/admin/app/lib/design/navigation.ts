'use client';

/** 让页面有机会在程序导航前保存或放弃未提交内容。 */
export function requestAdminNavigation(proceed: () => void | Promise<void>): void {
  const event = new CustomEvent('zhinexus:before-admin-navigation', { cancelable: true, detail: { proceed } });
  if (window.dispatchEvent(event)) void proceed();
}
