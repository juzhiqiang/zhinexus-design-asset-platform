import { artifactPath, array, hash, object, validateSchema } from './schema.js';

export const SOURCE_BUNDLE_LIMIT = 1024 * 1024;
export type SourceBundleV1 = {
  schemaVersion: 1;
  variantId: string;
  packageSha256: string;
  entry: string;
  files: { path: string; content: string }[];
};

const schema = object({
  schemaVersion: { type: 'integer', const: 1 }, variantId: { type: 'string', minLength: 1, maxLength: 128 }, packageSha256: hash, entry: artifactPath,
  files: { ...array(object({ path: artifactPath, content: { type: 'string', maxLength: SOURCE_BUNDLE_LIMIT } }), 1), maxItems: 100 },
});
const sourceModule = /\.(?:vue|tsx?|[mc]?js|jsx)$/i;

export function sourceBundlePath(variantId: string): string {
  return 'sources/' + variantId + '/bundle.json';
}

export function readSourceBundle(bytes: Uint8Array, identity: Pick<SourceBundleV1, 'variantId' | 'packageSha256'>): SourceBundleV1 {
  if (bytes.byteLength > SOURCE_BUNDLE_LIMIT) throw new Error('SOURCE_BUNDLE_TOO_LARGE');
  const checked = validateSchema<SourceBundleV1>(schema, JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)));
  if (!checked.ok || checked.value.variantId !== identity.variantId || checked.value.packageSha256 !== identity.packageSha256) throw new Error('SOURCE_BUNDLE_INVALID');
  const filePaths = new Set<string>();
  const segments = new Map<string, string>();
  for (const file of checked.value.files) {
    const parts = file.path.split('/');
    if ((!sourceModule.test(file.path) && !/\.css$/i.test(file.path)) || parts.some(part => !/^[a-z0-9_-][a-z0-9_.-]*$/i.test(part) || /^(?:node_modules|__proto__|constructor|prototype)$/i.test(part)) || file.content.includes('\0')) throw new Error('SOURCE_FILE_INVALID');
    for (let i = 1; i <= parts.length; i++) {
      const name = parts.slice(0, i).join('/');
      const normalized = name.toLowerCase();
      const previous = segments.get(normalized);
      if (previous !== undefined && previous !== name) throw new Error('SOURCE_FILE_CONFLICT');
      segments.set(normalized, name);
    }
    if (filePaths.has(file.path)) throw new Error('SOURCE_FILE_CONFLICT');
    filePaths.add(file.path);
  }
  for (const name of filePaths) if ([...filePaths].some(other => other.startsWith(name + '/'))) throw new Error('SOURCE_FILE_CONFLICT');
  if (!filePaths.has(checked.value.entry) || !sourceModule.test(checked.value.entry)) throw new Error('SOURCE_ENTRY_MISSING');
  return checked.value;
}
