import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseEnv } from 'node:util';

type LocalCredentials = { postgresPassword?: unknown };

/** Local overrides belong to this checkout, never to production or a different deployment. */
export function resolveLocalPlatformEnvironment(
  root: string,
  environment: NodeJS.ProcessEnv,
  options: { worker?: boolean } = {},
): NodeJS.ProcessEnv {
  if (environment.NODE_ENV === 'production') return {};
  let local: NodeJS.ProcessEnv;
  try { local = parseEnv(readFileSync(join(root, '.env.local'), 'utf8')); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return {};
    throw new Error('Local platform environment could not be read');
  }
  const explicitGroups = ['PLATFORM_S3_', 'PLATFORM_REGISTRY_'].filter(prefix =>
    Object.keys(environment).some(key => key.toUpperCase().startsWith(prefix) && environment[key] !== undefined));
  return Object.fromEntries(Object.entries(local).filter(([key]) =>
    key.startsWith('PLATFORM_') && environment[key] === undefined &&
    (key !== 'PLATFORM_REGISTRY_TOKEN' || options.worker) &&
    !explicitGroups.some(prefix => key.startsWith(prefix))));
}

export function requirePlatformDatabaseUrlForMigration(
  environment: Partial<Pick<NodeJS.ProcessEnv, 'NODE_ENV' | 'PLATFORM_DATABASE_URL'>>,
): string {
  if (!environment.PLATFORM_DATABASE_URL) {
    throw new Error('PLATFORM_DATABASE_URL is required before running migrations');
  }
  return environment.PLATFORM_DATABASE_URL;
}

export function resolveLocalPlatformDatabaseUrl(
  root: string,
  environment: Partial<Pick<NodeJS.ProcessEnv, 'NODE_ENV' | 'PLATFORM_DATABASE_URL'>>,
): string | undefined {
  if (environment.PLATFORM_DATABASE_URL) return environment.PLATFORM_DATABASE_URL;
  if (environment.NODE_ENV === 'production') return undefined;

  let credentials: LocalCredentials;
  try {
    const parsed: unknown = JSON.parse(readFileSync(join(root, '.tools', 'g2-local', 'credentials.json'), 'utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error();
    credentials = parsed as LocalCredentials;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw new Error('Local G2 credentials are invalid; restore them from a protected backup');
  }
  if (typeof credentials.postgresPassword !== 'string' || !credentials.postgresPassword) {
    throw new Error('Local G2 PostgreSQL credential is missing; restore it from a protected backup');
  }

  const url = new URL('postgresql://zhinexus@127.0.0.1:15432/zhinexus');
  url.password = credentials.postgresPassword;
  return url.toString();
}
