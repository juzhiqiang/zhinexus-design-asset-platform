function readMeta(name: string): string | undefined {
  if (typeof document === 'undefined') return undefined;
  const value = document.querySelector(`meta[name="${name}"]`)?.getAttribute('content')?.trim();
  return value || undefined;
}

export function getPublicApiOrigin(): string {
  const fromMeta = readMeta('zhinexus-api-origin');
  const raw = fromMeta
    || process.env.PLATFORM_PUBLIC_API_URL
    || process.env.NEXT_PUBLIC_PLATFORM_API_URL
    || 'http://127.0.0.1:3000';
  return raw.replace(/\/$/, '');
}

export function getServerApiOrigin(): string {
  if (typeof window === 'undefined' && process.env.PLATFORM_INTERNAL_API_URL) {
    return process.env.PLATFORM_INTERNAL_API_URL.replace(/\/$/, '');
  }
  return getPublicApiOrigin();
}

export function isIpPreviewMode(): boolean {
  const fromMeta = readMeta('zhinexus-preview-mode');
  const raw = fromMeta || process.env.PLATFORM_PREVIEW_MODE || process.env.NEXT_PUBLIC_PLATFORM_PREVIEW_MODE;
  return raw === 'ip-port';
}

export function isLanHttpTrialMode(): boolean {
  const fromMeta = readMeta('zhinexus-lan-http-trial');
  return (fromMeta || process.env.PLATFORM_LAN_HTTP_TRIAL) === 'true';
}
