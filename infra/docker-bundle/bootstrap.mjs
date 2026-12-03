import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { S3Client, CreateBucketCommand } from '@aws-sdk/client-s3';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function ensureMinioBucket() {
  const endpoint = process.env.PLATFORM_S3_ENDPOINT;
  const bucket = process.env.PLATFORM_S3_BUCKET || 'zhinexus-artifacts';
  const region = process.env.PLATFORM_S3_REGION || 'us-east-1';
  const accessKeyId = process.env.PLATFORM_S3_ACCESS_KEY;
  const secretAccessKey = process.env.PLATFORM_S3_SECRET_KEY;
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
    for (let attempt = 1; attempt <= 20; attempt += 1) {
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
        if (attempt === 20) throw error;
        await sleep(1500);
      }
    }
  } finally {
    client.destroy();
  }
}

async function ensureRegistryToken() {
  const origin = (process.env.PLATFORM_REGISTRY_ORIGIN || 'http://verdaccio:4873').replace(/\/$/, '');
  const password = process.env.VERDACCIO_PUBLISHER_PASSWORD;
  const tokenFile = process.env.PLATFORM_REGISTRY_TOKEN_FILE || '/var/run/zhinexus-init/registry-token';
  if (!password) throw new Error('Missing VERDACCIO_PUBLISHER_PASSWORD');
  for (let attempt = 1; attempt <= 20; attempt += 1) {
    try {
      const response = await fetch(`${origin}/-/user/org.couchdb.user:platform-publisher`, {
        method: 'PUT',
        signal: AbortSignal.timeout(8000),
        headers: {
          'content-type': 'application/json',
          authorization: 'Basic ' + Buffer.from(`platform-publisher:${password}`).toString('base64'),
        },
        body: JSON.stringify({
          name: 'platform-publisher',
          password,
          type: 'user',
          roles: [],
          date: new Date().toISOString(),
        }),
      });
      if (!response.ok) throw new Error(`Verdaccio login HTTP ${response.status}`);
      const payload = await response.json();
      if (!payload || typeof payload.token !== 'string' || !payload.token) {
        throw new Error('Verdaccio response missing token');
      }
      mkdirSync(dirname(tokenFile), { recursive: true });
      writeFileSync(tokenFile, payload.token, { mode: 0o600 });
      console.log('[bootstrap] Verdaccio publisher token ready.');
      return;
    } catch (error) {
      if (attempt === 20) throw error;
      await sleep(1500);
    }
  }
}

console.log('[bootstrap] Running database migrations...');
execFileSync(process.execPath, ['/app/dist/db/migrate.js'], { stdio: 'inherit' });
await ensureMinioBucket();
await ensureRegistryToken();
console.log('[bootstrap] Initialization completed.');
