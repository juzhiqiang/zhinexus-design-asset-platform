import { resolve } from 'node:path';
import { validateApiMessage } from '../contracts/api.js';
import { readSourceBundle, SOURCE_BUNDLE_LIMIT, sourceBundlePath } from '../contracts/source-bundle.js';
import { computeBufferSha256 } from '../local/digest.js';
import { platformApiOrigin, platformAuthorization, platformFetch, resolvePlatformApiUrl, resolvePlatformToken } from '../local/credentials.js';
import { installSources, type SourceSelection } from '../local/source-install.js';

const help = 'juz add <组件 ID...> --framework vue|react [--apply]\n'
  + 'juz add --all --framework vue|react [--apply]\n'
  + 'juz add --list --framework vue|react\n'
  + 'juz add --release <发布 ID> --framework vue|react [--apply]\n'
  + '选项: --project <目录> --dir <项目内相对目录> --api-url <origin>\n'
  + '默认只预检。--apply 写入源码，不安装依赖，也不覆盖不同内容。\n';

async function readBytes(response: Response, limit: number) {
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error('SOURCE_HTTP_' + response.status);
  }
  const reader = response.body?.getReader();
  if (!reader) throw new Error('SOURCE_RESPONSE_INVALID');
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > limit) throw new Error('SOURCE_RESPONSE_TOO_LARGE');
      chunks.push(value);
    }
    return Buffer.concat(chunks, length);
  } finally { await reader.cancel().catch(() => {}); }
}

function parse(args: readonly string[]) {
  const flags = new Set<string>();
  const options = new Map<string, string>();
  const ids = new Set<string>();
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!;
    if (['--all', '--apply', '--list'].includes(arg)) {
      if (flags.has(arg)) throw new Error('ARGUMENT_INVALID: ' + arg);
      flags.add(arg);
    } else if (['--framework', '--project', '--dir', '--api-url', '--release'].includes(arg)) {
      const value = args[++i];
      if (!value || value.startsWith('-') || options.has(arg)) throw new Error('ARGUMENT_INVALID: ' + arg);
      options.set(arg, value);
    } else {
      if (!/^[a-z0-9][a-z0-9._-]{0,127}$/i.test(arg) || ids.has(arg)) throw new Error('ARGUMENT_INVALID: ' + arg);
      ids.add(arg);
    }
  }
  const framework = options.get('--framework');
  const release = options.get('--release');
  const list = flags.has('--list'), all = flags.has('--all'), apply = flags.has('--apply');
  if ((framework !== 'vue' && framework !== 'react') || Number(list) + Number(all) + Number(ids.size > 0) + Number(Boolean(release)) !== 1 || (list && apply)) throw new Error(help.trimEnd());
  if (release && !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(release)) throw new Error('ARGUMENT_INVALID: --release');
  return { framework, list, all, apply, ids, release: release?.toLowerCase(), project: options.get('--project'), directory: options.get('--dir') ?? 'src/components/zhinexus', api: options.get('--api-url') };
}

export async function runSourceCommand(args: readonly string[], cwd: string) {
  const success = (data: unknown) => ({ exitCode: 0, stdout: JSON.stringify(data, null, 2) + '\n', stderr: '' });
  if (args.length === 1 && ['--help', '-h'].includes(args[0]!)) return { exitCode: 0, stdout: help, stderr: '' };
  try {
    const options = parse(args);
    const address = await resolvePlatformApiUrl(options.api);
    if (!address) throw new Error('SOURCE_LOGIN_REQUIRED: 请先 juz login');
    const origin = platformApiOrigin(address);
    const token = await resolvePlatformToken(origin);
    if (!token) throw new Error('SOURCE_LOGIN_REQUIRED: 请先 juz login');
    const authorization = platformAuthorization(origin, token);
    const get = async (route: string, limit = 2 * SOURCE_BUNDLE_LIMIT) => readBytes(await platformFetch(origin, origin + route, {
      headers: { authorization: await authorization() }, cache: 'no-store', signal: AbortSignal.timeout(30_000),
    }), limit);
    const json = async (route: string) => JSON.parse((await get(route)).toString('utf8')) as unknown;

    const catalog = new Map<string, { id: string; variantId: string; packageName: string; version: string }>();
    let total: number | undefined;
    for (let page = 1; !options.release; page++) {
      const checked = validateApiMessage('componentsResponse', await json('/v1/me/components?' + new URLSearchParams({ framework: options.framework, page: String(page), pageSize: '100' })));
      if (!checked.ok || checked.value.page !== page || checked.value.pageSize !== 100 || (total !== undefined && total !== checked.value.total)) throw new Error('SOURCE_CATALOG_CHANGED: 请重试');
      total = checked.value.total;
      if (checked.value.items.length !== Math.min(100, total - (page - 1) * 100)) throw new Error('SOURCE_CATALOG_CHANGED: 请重试');
      for (const item of checked.value.items) {
        const relevant = item.variants.filter(variant => variant.framework === options.framework);
        if (catalog.has(item.componentId) || relevant.length !== 1) throw new Error('SOURCE_CATALOG_CONFLICT: ' + item.componentId);
        const variant = relevant[0]!;
        catalog.set(item.componentId, { id: variant.variantReleaseId, variantId: variant.variantId, packageName: variant.packageName, version: variant.packageVersion });
      }
      if (page * 100 >= total) break;
    }
    const selected = options.ids.size ? [...options.ids] : [...catalog.keys()];
    const inaccessible = selected.filter(id => !catalog.has(id));
    if (inaccessible.length) throw new Error('SOURCE_NOT_AVAILABLE: ' + inaccessible.join(', '));
    const sources: SourceSelection[] = [];
    const skipped: string[] = [];
    const available: { componentId: string; version: string; source: boolean }[] = [];
    let bytesDownloaded = 0;
    const requests: { releaseId: string; componentId?: string }[] = options.release
      ? [{ releaseId: options.release }]
      : selected.map(componentId => ({ releaseId: catalog.get(componentId)!.id, componentId }));
    for (const { releaseId, componentId } of requests) {
      const candidate = componentId ? catalog.get(componentId) : undefined;
      const route = '/v1/me/variant-releases/' + encodeURIComponent(releaseId);
      const checked = validateApiMessage('variantReleaseResponse', await json(route));
      if (!checked.ok) throw new Error('SOURCE_RELEASE_INVALID: ' + releaseId);
      const detail = checked.value;
      const variant = detail.variant;
      const id = variant.componentId;
      if (detail.variantReleaseId !== releaseId || detail.availability !== 'Ready' || variant.framework !== options.framework ||
        variant.packageName !== detail.package.name || variant.packageVersion !== detail.package.version ||
        (candidate && (id !== componentId || variant.variantId !== candidate.variantId || variant.packageName !== candidate.packageName || variant.packageVersion !== candidate.version))) throw new Error('SOURCE_RELEASE_CHANGED: ' + id);
      available.push({ componentId: id, version: variant.packageVersion, source: Boolean(variant.sourceBundle) });
      if (options.list) continue;
      const source = variant.sourceBundle;
      if (!source) { skipped.push(id); continue; }
      if (detail.channel !== 'cli' || source.path !== sourceBundlePath(variant.variantId) || source.bytes < 1 || source.bytes > SOURCE_BUNDLE_LIMIT) throw new Error('SOURCE_RELEASE_INVALID: ' + id);
      bytesDownloaded += source.bytes;
      if (bytesDownloaded > 32 * SOURCE_BUNDLE_LIMIT) throw new Error('SOURCE_BATCH_TOO_LARGE: 请指定较小的一批组件');
      const bytes = await get(route + '/artifacts?' + new URLSearchParams({ path: source.path }), source.bytes);
      if (bytes.byteLength !== source.bytes || computeBufferSha256(bytes) !== source.sha256) throw new Error('SOURCE_DIGEST_MISMATCH: ' + id);
      const dependencies = { ...detail.package.dependencies };
      for (const [name, version] of Object.entries(detail.package.peerDependencies)) {
        if (Object.hasOwn(dependencies, name) && dependencies[name] !== version) throw new Error('SOURCE_DEPENDENCY_CONFLICT: ' + name);
        Object.defineProperty(dependencies, name, { value: version, enumerable: true, configurable: true, writable: true });
      }
      const bundle = readSourceBundle(bytes, { variantId: variant.variantId, packageSha256: detail.package.tarball.sha256 });
      sources.push({ componentId: id, version: variant.packageVersion, framework: options.framework, dependencies, bundle });
    }
    if (options.list) return success({ framework: options.framework, components: available });
    if ((!options.all && skipped.length) || !sources.length) throw new Error('SOURCE_NOT_AVAILABLE: ' + (skipped.join(', ') || '没有可安装的组件'));
    return success({ ...await installSources(resolve(cwd, options.project ?? '.'), options.directory, sources, options.apply), skipped });
  } catch (error) {
    return { exitCode: 1, stdout: '', stderr: (error instanceof Error ? error.message : String(error)) + '\n' };
  }
}
