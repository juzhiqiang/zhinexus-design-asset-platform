import { previewConfigFromEnv, type PreviewConfig } from '@company/contracts/preview';
export type StorageConfig = { endpoint: string; region: string; bucket: string; accessKeyId: string; secretAccessKey: string };
export type GatewayOptions = { databaseUrl?: string; storage?: StorageConfig; preview?: PreviewConfig; deploymentId?: string; maxInFlightBytes?: number };
export const LOOPBACK_DEV_PREVIEW: PreviewConfig = {
  mode: 'ip-port',
  platformOrigin: 'http://127.0.0.1:5173',
  apiOrigin: 'http://127.0.0.1:3000',
  previewOrigin: 'http://127.0.0.1:3001',
};
export function isLoopbackDevPreview(config: PreviewConfig): boolean {
  return config.mode === 'ip-port'
    && config.platformOrigin === LOOPBACK_DEV_PREVIEW.platformOrigin
    && config.apiOrigin === LOOPBACK_DEV_PREVIEW.apiOrigin
    && config.previewOrigin === LOOPBACK_DEV_PREVIEW.previewOrigin;
}
function isHttpIpv4Origin(value: string | undefined): value is string {
  if (!value) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'http:' && !url.username && !url.password && !url.search && !url.hash && url.pathname === '/'
      && value === url.origin && /^\d{1,3}(?:\.\d{1,3}){3}$/.test(url.hostname);
  } catch { return false; }
}
export function isLanHttpTrialPreview(config: PreviewConfig, env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.PLATFORM_LAN_HTTP_TRIAL !== 'true' || config.mode !== 'ip-port') return false;
  if (!isHttpIpv4Origin(config.platformOrigin) || !isHttpIpv4Origin(config.apiOrigin) || !isHttpIpv4Origin(config.previewOrigin)) return false;
  const platform = new URL(config.platformOrigin), api = new URL(config.apiOrigin), preview = new URL(config.previewOrigin);
  return Boolean(preview.port) && platform.hostname === preview.hostname && api.hostname === preview.hostname
    && platform.port !== preview.port && api.port !== preview.port;
}
export function environmentOptions(): GatewayOptions {
  const env = process.env; const options: GatewayOptions = {};
  if (env.PLATFORM_DATABASE_URL) options.databaseUrl = env.PLATFORM_DATABASE_URL;
  if (env.PLATFORM_PREVIEW_DEPLOYMENT_ID) options.deploymentId=env.PLATFORM_PREVIEW_DEPLOYMENT_ID;
  if (env.PLATFORM_PREVIEW_MAX_INFLIGHT_BYTES) {
    const parsed = Number(env.PLATFORM_PREVIEW_MAX_INFLIGHT_BYTES);
    if (Number.isSafeInteger(parsed) && parsed > 0) options.maxInFlightBytes = parsed;
  }
  if (env.PLATFORM_LAN_HTTP_TRIAL === 'true' && env.PLATFORM_PREVIEW_ORIGIN) {
    options.preview = {
      mode: 'ip-port',
      platformOrigin: env.PLATFORM_GALLERY_ORIGIN ?? '',
      apiOrigin: env.PLATFORM_API_ORIGIN ?? '',
      previewOrigin: env.PLATFORM_PREVIEW_ORIGIN,
    };
  } else {
    options.preview = previewConfigFromEnv(env);
  }
  if (env.PLATFORM_S3_ENDPOINT) options.storage = { endpoint: env.PLATFORM_S3_ENDPOINT, bucket: env.PLATFORM_S3_BUCKET ?? '', region: env.PLATFORM_S3_REGION ?? 'us-east-1',
    accessKeyId: env.PLATFORM_S3_ACCESS_KEY ?? '', secretAccessKey: env.PLATFORM_S3_SECRET_KEY ?? '' };
  if (
    !options.preview
    && env.NODE_ENV !== 'production'
    && env.PLATFORM_BIND_HOST !== '0.0.0.0'
    && env.PLATFORM_DEV_PREVIEW !== 'false'
    && options.databaseUrl
    && options.storage
  ) {
    options.preview = { ...LOOPBACK_DEV_PREVIEW };
  }
  return options;
}
