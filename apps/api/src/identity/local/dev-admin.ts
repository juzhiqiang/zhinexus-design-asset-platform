import { randomUUID } from 'node:crypto';
import type { PreviewConfig } from '@company/contracts/preview';
import type { PlatformOptions } from '../../platform.js';
import type { Database } from '../../db/database.js';
import { PlatformError } from '../../errors.js';
import { managedPlatformSubject } from '../../accounts/service.js';
import { hashPassword } from './password.js';

export type DevAdminConfig = { username: string; password: string };

/** Explicit opt-in for closed-LAN HTTP IP trial deployments (never active by default). */
export function isLanHttpTrial(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.PLATFORM_LAN_HTTP_TRIAL === 'true';
}

export function isHttpIpv4Origin(value: string | undefined): value is string {
  if (!value) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'http:'
      && !url.username
      && !url.password
      && !url.search
      && !url.hash
      && url.pathname === '/'
      && value === url.origin
      && /^\d{1,3}(?:\.\d{1,3}){3}$/.test(url.hostname);
  } catch {
    return false;
  }
}

export function isLanHttpTrialPreview(config: PreviewConfig, env: NodeJS.ProcessEnv = process.env): boolean {
  if (!isLanHttpTrial(env) || config.mode !== 'ip-port') return false;
  if (!isHttpIpv4Origin(config.platformOrigin) || !isHttpIpv4Origin(config.apiOrigin) || !isHttpIpv4Origin(config.previewOrigin)) return false;
  const platform = new URL(config.platformOrigin);
  const api = new URL(config.apiOrigin);
  const preview = new URL(config.previewOrigin);
  return Boolean(preview.port)
    && platform.hostname === preview.hostname
    && api.hostname === preview.hostname
    && platform.port !== preview.port
    && api.port !== preview.port;
}

/** Explicit local opt-in only: there is no built-in default password. */
export function devAdminFromEnvironment(env: NodeJS.ProcessEnv, options: PlatformOptions, warn: (message: string) => void = console.warn): DevAdminConfig | undefined {
  const lanTrial = isLanHttpTrial(env);
  if ((!lanTrial && env.NODE_ENV === 'production') || env.PLATFORM_DEV_ADMIN === 'false'
    || options.oidc || options.access || options.localIdentity || options.identity) return undefined;
  const password = env.PLATFORM_DEV_ADMIN_PASSWORD;
  if (!password) {
    warn('PLATFORM_DEV_ADMIN_PASSWORD is unset; local dev admin login is disabled. Set it (and optionally PLATFORM_DEV_ADMIN_USERNAME) to enable it.');
    return undefined;
  }
  return { username: env.PLATFORM_DEV_ADMIN_USERNAME || 'admin', password };
}
const loopbackApiOrigin = 'http://127.0.0.1:3000';
const subject = 'dev-admin';
export const LOOPBACK_DEV_PREVIEW: PreviewConfig = {
  mode: 'ip-port',
  platformOrigin: 'http://127.0.0.1:5173',
  apiOrigin: loopbackApiOrigin,
  previewOrigin: 'http://127.0.0.1:3001',
};
export function isLoopbackDevPreview(config: PreviewConfig): boolean {
  return config.mode === 'ip-port'
    && config.platformOrigin === LOOPBACK_DEV_PREVIEW.platformOrigin
    && config.apiOrigin === LOOPBACK_DEV_PREVIEW.apiOrigin
    && config.previewOrigin === LOOPBACK_DEV_PREVIEW.previewOrigin;
}

/** Only internally generated loopback settings — or explicit LAN HTTP trial — receive the HTTP exception. */
export function developmentOptions(options: PlatformOptions): PlatformOptions {
  const lanTrial = isLanHttpTrial();
  if (lanTrial) {
    const galleryOrigin = options.galleryOrigin ?? process.env.PLATFORM_GALLERY_ORIGIN;
    const adminOrigin = options.adminOrigin ?? process.env.PLATFORM_ADMIN_ORIGIN;
    const apiOrigin = process.env.PLATFORM_API_ORIGIN;
    const previewOrigin = process.env.PLATFORM_PREVIEW_ORIGIN;
    if (!options.databaseUrl || options.oidc || options.access || options.localIdentity || options.identity || options.managedAccounts
      || !isHttpIpv4Origin(galleryOrigin) || !isHttpIpv4Origin(adminOrigin) || !isHttpIpv4Origin(apiOrigin) || !isHttpIpv4Origin(previewOrigin)) {
      throw new PlatformError('INVALID_SCHEMA');
    }
    const preview: PreviewConfig = options.preview ?? { mode: 'ip-port', platformOrigin: galleryOrigin, apiOrigin, previewOrigin };
    if (!isLanHttpTrialPreview(preview)) throw new PlatformError('INVALID_SCHEMA');
    const issuer = apiOrigin + '/identity';
    const initialOidc = { issuer, audience: 'zhinexus-admin', webClientId: 'zhinexus-web', cliClientId: 'zhinexus-cli', webRedirectUri: apiOrigin + '/v1/auth/oidc/callback', cliRedirectUri: 'http://127.0.0.1:54321/callback', roleClaim: 'roles', roleMapping: { reader: 'reader', publisher: 'publisher', maintainer: 'maintainer' } };
    return { ...options, galleryOrigin, adminOrigin, preview,
      access: { apiOrigin, administrators: [{ issuer, subject }], outbound: [], initialOidc },
      managedAccounts: { issuer, realm: 'local' },
      localIdentity: { issuer, audience: initialOidc.audience, webClientId: initialOidc.webClientId, cliClientId: initialOidc.cliClientId, webRedirectUris: [initialOidc.webRedirectUri], cliRedirectUris: [initialOidc.cliRedirectUri] },
      oidc: { issuer, audience: initialOidc.audience, jwksUri: issuer + '/jwks', webClientIds: [initialOidc.webClientId], cliClientIds: [initialOidc.cliClientId] },
    };
  }
  if (process.env.NODE_ENV === 'production' || process.env.PLATFORM_BIND_HOST === '0.0.0.0'
    || !options.databaseUrl || options.oidc || options.access || options.localIdentity || options.identity || options.managedAccounts
    || (options.adminOrigin && options.adminOrigin !== 'http://127.0.0.1:5177')
    || (options.galleryOrigin && options.galleryOrigin !== 'http://127.0.0.1:5173')) throw new PlatformError('INVALID_SCHEMA');
  const issuer = loopbackApiOrigin + '/identity';
  const initialOidc = { issuer, audience: 'zhinexus-admin', webClientId: 'zhinexus-web', cliClientId: 'zhinexus-cli', webRedirectUri: loopbackApiOrigin + '/v1/auth/oidc/callback', cliRedirectUri: 'http://127.0.0.1:54321/callback', roleClaim: 'roles', roleMapping: { reader: 'reader', publisher: 'publisher', maintainer: 'maintainer' } };
  return { ...options, galleryOrigin: 'http://127.0.0.1:5173', adminOrigin: 'http://127.0.0.1:5177',
    preview: options.preview ?? LOOPBACK_DEV_PREVIEW,
    access: { apiOrigin: loopbackApiOrigin, administrators: [{ issuer, subject }], outbound: [], initialOidc },
    managedAccounts: { issuer, realm: 'local' },
    localIdentity: { issuer, audience: initialOidc.audience, webClientId: initialOidc.webClientId, cliClientId: initialOidc.cliClientId, webRedirectUris: [initialOidc.webRedirectUri], cliRedirectUris: [initialOidc.cliRedirectUri] },
    oidc: { issuer, audience: initialOidc.audience, jwksUri: issuer + '/jwks', webClientIds: [initialOidc.webClientId], cliClientIds: [initialOidc.cliClientId] },
  };
}

/** First boot only. Serialises concurrent boots and never resets an existing account. */
export async function bootstrapDevelopment(db: Database, config: DevAdminConfig, issuer = loopbackApiOrigin + '/identity'): Promise<void> {
  const username = config.username.trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9._-]{1,63}$/.test(username)) throw new PlatformError('INVALID_SCHEMA');
  await db.transaction(async sql => {
    await sql.query("SELECT pg_advisory_xact_lock(hashtext('zhinexus-local-development-bootstrap'))");
    if ((await sql.query("SELECT 1 FROM access_active WHERE section='oidc' AND active_revision_id IS NOT NULL")).rowCount) throw new PlatformError('UNAUTHENTICATED');
    if ((await sql.query('SELECT 1 FROM managed_accounts WHERE issuer=$1 AND subject=$2', [issuer, subject])).rowCount) return;
    const id = randomUUID();
    await sql.query(`INSERT INTO managed_accounts(id,issuer,subject,platform_subject,username,display_name,roles,administrator,enabled,awaiting_activation,credentials_set,sync_state,remote_user_id,desired_revision,access_epoch,version)
      VALUES ($1,$2,$3,$4,$5,'本地管理员',$6,true,true,false,true,'synced',$7,1,0,1)`,
    [id, issuer, subject, managedPlatformSubject(issuer, subject), username, ['reader', 'publisher', 'maintainer'], id]);
    await sql.query('INSERT INTO local_credentials(account_id,password_hash,must_change) VALUES ($1,$2,false)', [id, await hashPassword(config.password)]);
    await sql.query('INSERT INTO audit_events(subject,event,target_id,data) VALUES ($1,$2,$3,$4)', ['deployment:local-development', 'MANAGED_ACCOUNT_CREATE', id, JSON.stringify({ username, result: 'passed', administrator: true })]);
  });
}
