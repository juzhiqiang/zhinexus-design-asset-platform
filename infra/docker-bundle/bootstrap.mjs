import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const sleep = (ms) => new Promise((resolvePromise) => setTimeout(resolvePromise, ms));

export function resolveRegistryOrigin(rawOrigin) {
  const trimmed = typeof rawOrigin === 'string' ? rawOrigin.trim() : '';
  if (!trimmed) {
    throw new Error('缺少 PLATFORM_REGISTRY_ORIGIN，请在 .env 中配置 REGISTRY_ORIGIN。');
  }
  let url;
  try {
    url = new URL(trimmed);
  } catch {
    throw new Error(`REGISTRY_ORIGIN 格式无效：${trimmed}`);
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash || url.pathname !== '/') {
    throw new Error(`REGISTRY_ORIGIN 必须为不带子路径与凭据的 http(s) 地址（例如 http://192.168.1.100:4873），当前为：${trimmed}`);
  }
  return url.origin;
}

export async function ensureMinioBucket(env = process.env, opts = {}) {
  const { S3Client, CreateBucketCommand } = await import('@aws-sdk/client-s3');
  const maxAttempts = opts.maxAttempts ?? 20;
  const retryDelayMs = opts.retryDelayMs ?? 1500;
  const endpoint = env.PLATFORM_S3_ENDPOINT;
  const bucket = env.PLATFORM_S3_BUCKET || 'zhinexus-artifacts';
  const region = env.PLATFORM_S3_REGION || 'us-east-1';
  const accessKeyId = env.PLATFORM_S3_ACCESS_KEY;
  const secretAccessKey = env.PLATFORM_S3_SECRET_KEY;
  if (!endpoint || !accessKeyId || !secretAccessKey) {
    throw new Error('Missing S3 configuration');
  }
  const client = new S3Client({
    endpoint,
    region,
    forcePathStyle: true,
    maxAttempts: 2,
    credentials: { accessKeyId, secretAccessKey },
  });
  try {
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        await client.send(new CreateBucketCommand({ Bucket: bucket }), {
          abortSignal: AbortSignal.timeout(5000),
        });
        console.log(`[bootstrap] MinIO bucket created: ${bucket}`);
        return;
      } catch (error) {
        if (error instanceof Error && (error.name === 'BucketAlreadyOwnedByYou' || error.name === 'BucketAlreadyExists')) {
          console.log(`[bootstrap] MinIO bucket already exists: ${bucket}`);
          return;
        }
        if (attempt === maxAttempts) throw error;
        await sleep(retryDelayMs);
      }
    }
  } finally {
    client.destroy();
  }
}

async function waitForRegistryPing(origin, maxAttempts, retryDelayMs) {
  let lastError;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const response = await fetch(`${origin}/-/ping`, {
        method: 'GET',
        signal: AbortSignal.timeout(5000),
      });
      if (response.ok) return;
      lastError = new Error(`Verdaccio /-/ping HTTP ${response.status}`);
    } catch (error) {
      lastError = error;
    }
    if (attempt < maxAttempts) await sleep(retryDelayMs);
  }
  throw new Error(
    `无法从容器访问现成 Verdaccio (${origin})：${lastError instanceof Error ? lastError.message : String(lastError)}。`
    + '请确认 REGISTRY_ORIGIN 填写的是服务器真实 IP（非 127.0.0.1）、现成 Verdaccio 监听在 0.0.0.0 或该 IP，且宿主机防火墙放行 Docker 容器访问该端口。',
  );
}

export async function ensureRegistryToken(env = process.env, opts = {}) {
  const maxAttempts = opts.maxAttempts ?? 15;
  const retryDelayMs = opts.retryDelayMs ?? 1500;
  const origin = resolveRegistryOrigin(env.PLATFORM_REGISTRY_ORIGIN);
  const tokenFile = env.PLATFORM_REGISTRY_TOKEN_FILE || '/var/run/zhinexus-init/registry-token';
  const directToken = (env.PLATFORM_REGISTRY_TOKEN || '').trim();
  const username = (env.VERDACCIO_PUBLISHER_USERNAME || '').trim();
  const password = env.VERDACCIO_PUBLISHER_PASSWORD || '';

  if (!directToken && (!username || !password)) {
    throw new Error('缺少外部 Verdaccio 凭据：请在 .env 中填写 REGISTRY_TOKEN，或同时填写 REGISTRY_USERNAME 与 REGISTRY_PASSWORD。');
  }

  await waitForRegistryPing(origin, maxAttempts, retryDelayMs);

  if (directToken) {
    const response = await fetch(`${origin}/-/whoami`, {
      method: 'GET',
      signal: AbortSignal.timeout(8000),
      headers: {
        authorization: `Bearer ${directToken}`,
        accept: 'application/json',
      },
    });
    if (response.status === 401 || response.status === 403) {
      throw new Error(`REGISTRY_TOKEN 鉴权失败（HTTP ${response.status}），请检查现成 Verdaccio 的发包 Token 是否正确或已过期。`);
    }
    if (response.status === 404) {
      console.warn('[bootstrap] External Verdaccio does not expose /-/whoami (HTTP 404); writing provided REGISTRY_TOKEN without whoami check.');
    } else if (!response.ok) {
      throw new Error(`校验 REGISTRY_TOKEN 失败（/-/whoami HTTP ${response.status}）。`);
    } else {
      const payload = await response.json().catch(() => null);
      if (!payload || typeof payload.username !== 'string' || !payload.username.trim()) {
        throw new Error('REGISTRY_TOKEN 未通过现成 Verdaccio 身份校验（/-/whoami 未返回用户名），请检查 Token 是否完整有效。');
      }
      console.log(`[bootstrap] External Verdaccio token verified (user: ${payload.username.trim()}).`);
    }
    mkdirSync(dirname(tokenFile), { recursive: true });
    writeFileSync(tokenFile, directToken, { mode: 0o600 });
    return;
  }

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const response = await fetch(`${origin}/-/user/org.couchdb.user:${encodeURIComponent(username)}`, {
        method: 'PUT',
        signal: AbortSignal.timeout(8000),
        headers: {
          'content-type': 'application/json',
          authorization: 'Basic ' + Buffer.from(`${username}:${password}`).toString('base64'),
        },
        body: JSON.stringify({
          name: username,
          password,
          type: 'user',
          roles: [],
          date: new Date().toISOString(),
        }),
      });
      if (response.status === 401 || response.status === 403 || response.status === 409) {
        throw new Error(
          `使用 REGISTRY_USERNAME/REGISTRY_PASSWORD 登录外部 Verdaccio 失败（HTTP ${response.status}）。`
          + '请检查账号密码，或改用 npm login 获取发包 Token 后填入 .env 的 REGISTRY_TOKEN。',
        );
      }
      if (!response.ok) throw new Error(`Verdaccio login HTTP ${response.status}`);
      const payload = await response.json();
      if (!payload || typeof payload.token !== 'string' || !payload.token) {
        throw new Error('Verdaccio response missing token');
      }
      mkdirSync(dirname(tokenFile), { recursive: true });
      writeFileSync(tokenFile, payload.token, { mode: 0o600 });
      console.log(`[bootstrap] External Verdaccio token ready (user: ${username}).`);
      return;
    } catch (error) {
      if (error instanceof Error && error.message.includes('REGISTRY_USERNAME/REGISTRY_PASSWORD')) {
        throw error;
      }
      if (attempt === maxAttempts) throw error;
      await sleep(retryDelayMs);
    }
  }
}

export async function runBootstrap() {
  console.log('[bootstrap] Running database migrations...');
  execFileSync(process.execPath, ['/app/dist/db/migrate.js'], { stdio: 'inherit' });
  await ensureMinioBucket();
  await ensureRegistryToken();
  console.log('[bootstrap] Initialization completed.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await runBootstrap();
}
