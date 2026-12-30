import * as fs from 'node:fs/promises';
import type { Stats } from 'node:fs';
import { join } from 'node:path';
import { satisfies, valid } from 'semver';
import { PATH_PATTERN } from '../contracts/schema.js';
import type { SourceBundleV1 } from '../contracts/source-bundle.js';
import type { Framework } from '../contracts/release-manifest.js';

export type SourceSelection = {
  componentId: string;
  version: string;
  framework: Framework;
  dependencies: Record<string, string>;
  bundle: SourceBundleV1;
};

const missing = (error: unknown) => (error as NodeJS.ErrnoException)?.code === 'ENOENT';
const portable = new RegExp(PATH_PATTERN);
const npmName = /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/;
function safe(relative: string) {
  if (!portable.test(relative) || !/^[a-z0-9_.\/-]+$/i.test(relative) ||
      relative.split('/').some(part => part.startsWith('.') || part.toLowerCase() === 'node_modules')) throw new Error('SOURCE_PATH_INVALID: ' + relative);
}
async function target(root: string, relative: string, createParents = false): Promise<{ path: string; exists: boolean }> {
  safe(relative);
  let current = root;
  const parts = relative.split('/');
  for (const [i, part] of parts.entries()) {
    const last = i === parts.length - 1;
    const names = await fs.readdir(current);
    const exact = names.includes(part);
    if (names.some(name => name !== part && name.toLowerCase() === part.toLowerCase())) throw new Error('SOURCE_PATH_CONFLICT: ' + relative);
    current = join(current, part);
    if (!exact) {
      if (last || !createParents) return { path: join(root, relative), exists: false };
      try { await fs.mkdir(current); }
      catch (error) { if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error; }
    }
    const stat = await fs.lstat(current);
    if (stat.isSymbolicLink() || (last ? !stat.isFile() : !stat.isDirectory())) throw new Error('SOURCE_PATH_CONFLICT: ' + relative);
  }
  return { path: current, exists: true };
}

async function dependencyPlan(root: string, selections: SourceSelection[]) {
  const project = await target(root, 'package.json');
  if (!project.exists) throw new Error('SOURCE_PROJECT_REQUIRED: 在目标项目目录运行，或使用 --project');
  const manifest = JSON.parse(await fs.readFile(project.path, 'utf8'));
  const required = new Map<string, string>();
  const missing = new Map<string, string>();
  for (const { dependencies } of selections) for (const [name, version] of Object.entries(dependencies)) {
    if (!npmName.test(name) || !valid(version)) throw new Error('SOURCE_DEPENDENCY_INVALID: ' + name);
    const prior = required.get(name);
    if (prior && prior !== version) throw new Error('SOURCE_DEPENDENCY_CONFLICT: ' + name + ' ' + prior + ' / ' + version);
    required.set(name, version);
  }
  for (const [name, version] of required) {
    const declared = ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies'].flatMap(key =>
      manifest?.[key] && Object.hasOwn(manifest[key], name) ? [manifest[key][name]] : []);
    if (!declared.length) missing.set(name, version);
    else if (declared.some(range => typeof range !== 'string' || !satisfies(version, range))) {
      throw new Error('SOURCE_DEPENDENCY_CONFLICT: ' + name + ' 需要 ' + version);
    }
  }
  return Object.fromEntries(missing);
}

async function matches(file: string, content: string) {
  const stat = await fs.lstat(file);
  const bytes = Buffer.from(content);
  return stat.isFile() && !stat.isSymbolicLink() && stat.size === bytes.length && (await fs.readFile(file)).equals(bytes);
}

export async function installSources(project: string, directory: string, selections: SourceSelection[], apply: boolean) {
  const root = await fs.realpath(project);
  safe(directory);
  const missingDependencies = await dependencyPlan(root, selections);
  const destinations = new Set<string>();
  const componentDirs = new Set<string>();
  const files: { path: string; action: 'skip' | 'create'; content: string }[] = [];
  const components = [];
  for (const item of selections) {
    const base = directory + '/' + item.componentId + '/' + item.framework;
    if (componentDirs.has(base.toLowerCase())) throw new Error('SOURCE_PATH_CONFLICT: ' + base);
    componentDirs.add(base.toLowerCase());
    components.push({ componentId: item.componentId, framework: item.framework, version: item.version, entry: base + '/' + item.bundle.entry });
    for (const file of item.bundle.files) {
      const relative = base + '/' + file.path;
      const key = relative.toLowerCase();
      if (destinations.has(key)) throw new Error('SOURCE_PATH_CONFLICT: ' + relative);
      destinations.add(key);
      const destination = await target(root, relative);
      if (destination.exists && !await matches(destination.path, file.content)) throw new Error('SOURCE_PATH_CONFLICT: ' + relative);
      files.push({ path: relative, action: destination.exists ? 'skip' : 'create', content: file.content });
    }
  }
  if (apply) {
    const written: { path: string; content: string; stat: Stats }[] = [];
    try {
      for (const file of files) {
        const destination = await target(root, file.path, file.action === 'create');
        if (file.action === 'skip') {
          if (!destination.exists || !await matches(destination.path, file.content)) throw new Error('SOURCE_PATH_CONFLICT: ' + file.path);
          continue;
        }
        const handle = await fs.open(destination.path, 'wx');
        try {
          written.push({ path: file.path, content: file.content, stat: await handle.stat() });
          await handle.writeFile(file.content, 'utf8');
        } finally { await handle.close(); }
      }
    } catch (error) {
      const retained: string[] = [];
      for (const file of written.reverse()) {
        try {
          const destination = await target(root, file.path);
          if (!destination.exists) continue;
          const current = await fs.lstat(destination.path);
          if (current.ino !== file.stat.ino || current.dev !== file.stat.dev || !await matches(destination.path, file.content)) retained.push(file.path);
          else await fs.unlink(destination.path);
        } catch (cleanupError) { if (!missing(cleanupError)) retained.push(file.path); }
      }
      if (retained.length) throw new Error('SOURCE_WRITE_FAILED: 检查保留文件 ' + retained.join(', '), { cause: error });
      throw error;
    }
  }
  return { applied: apply, components, files: files.map(({ path, action }) => ({ path, action })), missingDependencies };
}
