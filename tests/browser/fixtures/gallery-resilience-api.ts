import { createServer } from 'node:http';
import { catalogFixture, packageSha256, releaseFixture } from '../../gallery/echarts-compatibility-fixtures.js';

let catalogMode: 'ready' | 'empty' | 'error' = 'ready';
let artifactMode: 'success' | 'error' = 'error';
let componentId = 'line';
const artifactAttempts = new Map<string, number>();
const releases = [releaseFixture('vue'), releaseFixture('react')];
const sourceRelease = releases[0]!;
sourceRelease.variantReleaseId = 'af1dbc72-4927-43b2-a243-4676bd99c309';
sourceRelease.channel = 'cli';
sourceRelease.variant.sourceBundle = { path: 'sources/line-vue/bundle.json', bytes: 10, sha256: packageSha256 };

for (const release of releases) {
  release.variant.screenshots.push({
    id: 'shot-' + release.variant.framework,
    variantId: release.variant.variantId,
    framework: release.variant.framework,
    packageVersion: release.variant.packageVersion,
    packageSha256,
    exampleId: release.variant.variantId + '-default',
    state: 'default',
    source: 'manual-upload',
    environmentKey: 'unknown-manual',
    image: {
      path: 'screenshots/' + release.variant.variantId + '-default.png',
      bytes: 68,
      sha256: 'b'.repeat(64),
    },
  });
}

const server = createServer((request, response) => {
  const url = new URL(request.url ?? '/', 'http://127.0.0.1:3183');
  response.setHeader('cache-control', 'no-store');

  if (url.pathname === '/__test/health') {
    response.writeHead(200).end('ok');
    return;
  }

  if (url.pathname === '/__test/state') {
    const nextCatalog = url.searchParams.get('catalog');
    const nextArtifact = url.searchParams.get('artifact');
    if (nextCatalog === 'ready' || nextCatalog === 'empty' || nextCatalog === 'error') catalogMode = nextCatalog;
    if (nextArtifact === 'success' || nextArtifact === 'error') artifactMode = nextArtifact;
    componentId = url.searchParams.get('componentId') ?? 'line';
    for (const release of releases) release.variant.componentId = componentId;
    artifactAttempts.clear();
    response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ catalogMode, artifactMode }));
    return;
  }

  if (url.pathname === '/__test/artifact-attempts') {
    response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(Object.fromEntries(artifactAttempts)));
    return;
  }

  if (url.pathname === '/v1/components') {
    if (catalogMode === 'error') {
      response.writeHead(503, { 'content-type': 'application/json' }).end(JSON.stringify({ code: 'INFRA_UNAVAILABLE' }));
      return;
    }
    const body = catalogMode === 'empty'
      ? { items: [], page: 1, pageSize: 20, total: 0 }
      : {
          ...catalogFixture('vue'),
          items: [{
            componentId,
            variants: releases.map((release) => ({
              variantReleaseId: release.variantReleaseId,
              variantId: release.variant.variantId,
              framework: release.variant.framework,
              packageName: release.package.name,
              packageVersion: release.package.version,
            })),
          }],
        };
    response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(body));
    return;
  }

  const releasePrefix = '/v1/variant-releases/';
  if (url.pathname.startsWith(releasePrefix) && !url.pathname.endsWith('/artifacts')) {
    const release = releases.find((item) => item.variantReleaseId === url.pathname.slice(releasePrefix.length));
    response.writeHead(release ? 200 : 404, { 'content-type': 'application/json' }).end(JSON.stringify(release ?? { code: 'NOT_FOUND' }));
    return;
  }

  if (url.pathname.startsWith(releasePrefix) && url.pathname.endsWith('/artifacts')) {
    const releaseId = url.pathname.slice(releasePrefix.length, -'/artifacts'.length);
    artifactAttempts.set(releaseId, (artifactAttempts.get(releaseId) ?? 0) + 1);
    if (artifactMode === 'error') {
      response.writeHead(503).end();
      return;
    }
    const image = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aUs8AAAAASUVORK5CYII=', 'base64');
    response.writeHead(200, { 'content-type': 'image/png', 'content-length': image.length }).end(image);
    return;
  }

  response.writeHead(404).end();
});

server.listen(3183, '127.0.0.1');
