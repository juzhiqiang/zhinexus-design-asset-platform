import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { PATH_PATTERN } from '../contracts/schema.js';
import { readSourceBundle, SOURCE_BUNDLE_LIMIT, sourceBundlePath } from '../contracts/source-bundle.js';
import { createArtifactRef } from './digest.js';

export async function makeSourceBundle(packageDir: string, bundleDir: string, variantId: string, packageSha256: string, entry: string, selected: string[]) {
  const root = await fs.realpath(packageDir);
  const files = [];
  let total = 0;
  for (const relative of selected) {
    if (!new RegExp(PATH_PATTERN).test(relative)) throw new Error('SOURCE_FILE_INVALID: ' + relative);
    const absolute = path.join(root, relative);
    if (await fs.realpath(absolute) !== absolute) throw new Error('SOURCE_FILE_NOT_REGULAR: ' + relative);
    const stat = await fs.lstat(absolute);
    total += stat.size;
    if (!stat.isFile() || total > SOURCE_BUNDLE_LIMIT) throw new Error('SOURCE_FILE_INVALID: ' + relative);
    const content = new TextDecoder('utf-8', { fatal: true }).decode(await fs.readFile(absolute));
    files.push({ path: relative, content });
  }
  files.sort((a, b) => a.path.localeCompare(b.path, 'en'));
  const bytes = Buffer.from(JSON.stringify({ schemaVersion: 1, variantId, packageSha256, entry, files }));
  readSourceBundle(bytes, { variantId, packageSha256 });
  const relative = sourceBundlePath(variantId);
  const destination = path.join(bundleDir, relative);
  await fs.mkdir(path.dirname(destination), { recursive: true });
  await fs.writeFile(destination, bytes, { flag: 'wx' });
  return createArtifactRef(destination, relative);
}

export function sdkSourceFiles(component: string, exportName: string, framework: 'vue' | 'react') {
  const fileName = ['ranking', 'proportion'].includes(component) ? exportName + 'Chart' : exportName;
  const entry = 'src/' + fileName + (framework === 'vue' ? '.vue' : '.tsx');
  return { entry, files: [entry, 'src/useChart.ts', 'src/style.css', 'src/' + component + '-chart.types.ts'] };
}
