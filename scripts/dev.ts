import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseEnv } from 'node:util';
import { S3Client, CreateBucketCommand } from '@aws-sdk/client-s3';

const LOCAL_REGISTRY_ORIGIN = 'http://127.0.0.1:14873';

function readLocalCredentials(root: string): Record<string, unknown> | undefined {
  try {
    const value: unknown = JSON.parse(readFileSync(join(root, '.tools', 'g2-local', 'credentials.json'), 'utf8'));
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error();
    return value as Record<string, unknown>;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw new Error('Local G2 credentials are invalid; restore them from a protected backup');
  }
}

/** Local overrides belong to this checkout, never to production or a different deployment. */
export function resolveLocalPlatformEnvironment(
  root: string,
  environment: NodeJS.ProcessEnv,
  options: { worker?: boolean } = {},
): NodeJS.ProcessEnv {
  if (environment.NODE_ENV === 'production') return {};
  let local: NodeJS.ProcessEnv;
  try {
    local = parseEnv(readFileSync(join(root, '.env.local'), 'utf8'));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return {};
    throw new Error('Local platform environment could not be read');
  }
  const explicitGroups = ['PLATFORM_S3_', 'PLATFORM_REGISTRY_'].filter((prefix) =>
    Object.keys(environment).some((key) => key.toUpperCase().startsWith(prefix) && environment[key] !== undefined),
  );
  return Object.fromEntries(
    Object.entries(local).filter(
      ([key]) =>
        key.startsWith('PLATFORM_') &&
        environment[key] === undefined &&
        (key !== 'PLATFORM_REGISTRY_TOKEN' || options.worker) &&
        !explicitGroups.some((prefix) => key.startsWith(prefix)),
    ),
  );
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

  const credentials = readLocalCredentials(root);
  if (!credentials) return undefined;
  if (typeof credentials.postgresPassword !== 'string' || !credentials.postgresPassword) {
    throw new Error('Local G2 PostgreSQL credential is missing; restore it from a protected backup');
  }

  const url = new URL('postgresql://zhinexus@127.0.0.1:15432/zhinexus');
  url.password = credentials.postgresPassword;
  return url.toString();
}

export function resolveLocalPlatformStorageEnvironment(
  root: string,
  environment: NodeJS.ProcessEnv,
): NodeJS.ProcessEnv | undefined {
  if (
    environment.NODE_ENV === 'production' ||
    Object.keys(environment).some((key) => key.startsWith('PLATFORM_S3_') && environment[key] !== undefined)
  ) {
    return undefined;
  }
  const local = readLocalCredentials(root);
  if (!local) return undefined;
  if (local.minioUser === undefined && local.minioPassword === undefined) return undefined;
  if (typeof local.minioUser !== 'string' || !local.minioUser || typeof local.minioPassword !== 'string' || !local.minioPassword) {
    throw new Error('Local MinIO credentials are incomplete');
  }
  return {
    PLATFORM_S3_ENDPOINT: 'http://127.0.0.1:19000',
    PLATFORM_S3_BUCKET: 'zhinexus-local-artifacts',
    PLATFORM_S3_REGION: 'us-east-1',
    PLATFORM_S3_ACCESS_KEY: local.minioUser,
    PLATFORM_S3_SECRET_KEY: local.minioPassword,
  };
}

/** Only called for the complete, generated local configuration, never explicit deployments. */
export async function ensureLocalArtifactBucket(environment: NodeJS.ProcessEnv): Promise<void> {
  const client = new S3Client({
    endpoint: environment.PLATFORM_S3_ENDPOINT,
    region: environment.PLATFORM_S3_REGION,
    forcePathStyle: true,
    maxAttempts: 2,
    credentials: {
      accessKeyId: environment.PLATFORM_S3_ACCESS_KEY!,
      secretAccessKey: environment.PLATFORM_S3_SECRET_KEY!,
    },
  });
  try {
    await client.send(new CreateBucketCommand({ Bucket: environment.PLATFORM_S3_BUCKET }), {
      abortSignal: AbortSignal.timeout(15_000),
    });
  } catch (error) {
    if (!(error instanceof Error) || error.name !== 'BucketAlreadyOwnedByYou') {
      throw new Error('Local MinIO bucket initialization failed; check local infrastructure and credentials');
    }
  } finally {
    client.destroy();
  }
}

export async function resolveLocalRegistryToken(
  root: string,
  environment: NodeJS.ProcessEnv,
): Promise<string | undefined> {
  if (environment.PLATFORM_REGISTRY_TOKEN) return environment.PLATFORM_REGISTRY_TOKEN;
  if (
    environment.NODE_ENV === 'production' ||
    (environment.PLATFORM_REGISTRY_ORIGIN && environment.PLATFORM_REGISTRY_ORIGIN !== LOCAL_REGISTRY_ORIGIN)
  ) {
    return undefined;
  }
  const local = readLocalCredentials(root);
  if (!local) return undefined;
  if (typeof local.publisherPassword !== 'string' || !local.publisherPassword) {
    throw new Error('Local registry publisher credential is missing');
  }
  try {
    const response = await fetch(`${LOCAL_REGISTRY_ORIGIN}/-/user/org.couchdb.user:g2publisher`, {
      method: 'PUT',
      redirect: 'error',
      signal: AbortSignal.timeout(10_000),
      headers: {
        'content-type': 'application/json',
        authorization: 'Basic ' + Buffer.from('g2publisher:' + local.publisherPassword).toString('base64'),
      },
      body: JSON.stringify({
        name: 'g2publisher',
        password: local.publisherPassword,
        type: 'user',
        roles: [],
        date: new Date().toISOString(),
      }),
    });
    if (!response.ok) throw new Error();
    const result: unknown = await response.json();
    if (
      !result ||
      typeof result !== 'object' ||
      !('token' in result) ||
      typeof result.token !== 'string' ||
      !result.token ||
      result.token.length > 16_384 ||
      /\s/.test(result.token)
    ) {
      throw new Error();
    }
    return result.token;
  } catch {
    throw new Error('Local registry authentication failed');
  }
}

function runPnpm(args: string[]): Promise<number> {
  return new Promise((resolveCode) => {
    const packageManager = process.env.npm_execpath;
    if (!packageManager) {
      console.error('Run this command through pnpm so the configured package manager can be reused');
      resolveCode(1);
      return;
    }
    const child = spawn(packageManager, args, {
      stdio: 'inherit',
      env: process.env,
    });
    child.once('error', () => {
      console.error('Could not start the local development command');
      resolveCode(1);
    });
    child.once('exit', (code) => resolveCode(code ?? 1));
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const mode = process.argv[2];
  if (mode && !['migrate', 'worker'].includes(mode)) {
    console.error('Expected no argument, migrate or worker');
    process.exitCode = 2;
  } else {
    try {
      Object.assign(process.env, resolveLocalPlatformEnvironment(process.cwd(), process.env, { worker: mode === 'worker' }));
      const localUrl = resolveLocalPlatformDatabaseUrl(process.cwd(), process.env);
      if (localUrl) process.env.PLATFORM_DATABASE_URL = localUrl;
      else if (!process.env.PLATFORM_DATABASE_URL && process.env.NODE_ENV !== 'production') {
        if (mode === 'migrate') {
          throw new Error(
            'PLATFORM_DATABASE_URL is unset and local credentials are unavailable; restore .tools/g2-local credentials or configure the URL before migrating',
          );
        }
        console.warn(
          'PLATFORM_DATABASE_URL is unset and local credentials are unavailable; restore .tools/g2-local credentials to enable the API database.',
        );
      }

      if (mode === 'migrate') {
        process.env.PLATFORM_DATABASE_URL = requirePlatformDatabaseUrlForMigration(process.env);
        const buildStatus = await runPnpm(['build:services']);
        if (buildStatus !== 0) process.exitCode = buildStatus;
        else process.exitCode = await runPnpm(['--filter', '@company/platform-api', 'migrate']);
      } else {
        const localStorage = resolveLocalPlatformStorageEnvironment(process.cwd(), process.env);
        if (localStorage) {
          await ensureLocalArtifactBucket(localStorage);
          Object.assign(process.env, localStorage);
          console.log('Local private artifact storage ready.');
        } else if (!process.env.PLATFORM_S3_ENDPOINT) {
          console.warn(
            'PLATFORM_S3_ENDPOINT is unset and local MinIO credentials are unavailable; uploads are disabled. Restore local credentials or explicitly configure storage.',
          );
        }
        if (mode === 'worker') {
          const token = await resolveLocalRegistryToken(process.cwd(), process.env);
          const registryOrigin =
            process.env.PLATFORM_REGISTRY_ORIGIN || (process.env.NODE_ENV !== 'production' ? LOCAL_REGISTRY_ORIGIN : undefined);
          if (!token || !registryOrigin || !process.env.PLATFORM_DATABASE_URL || !process.env.PLATFORM_S3_ENDPOINT) {
            throw new Error(
              'Worker configuration is incomplete; configure the database, private storage and registry publishing identity',
            );
          }
          process.env.PLATFORM_REGISTRY_TOKEN = token;
          process.env.PLATFORM_REGISTRY_ORIGIN = registryOrigin;
          process.exitCode = await runPnpm(['--filter', '@company/platform-api', 'worker']);
        } else {
          console.log('Run pnpm dev:worker in a separate terminal to process releases.');
          process.exitCode = await runPnpm(['exec', 'turbo', 'run', 'dev', '--concurrency=12', '--cache=local:rw']);
        }
      }
    } catch (error) {
      console.error(error instanceof Error ? error.message : 'Could not load local platform configuration');
      process.exitCode = 1;
    }
  }
}
