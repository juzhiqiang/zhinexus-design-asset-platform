import { copyFile, cp, link, mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { packPackage } from '../dist/local/pack.js';
import { computeFileSha256 } from '../dist/local/digest.js';

const cliRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const { values } = parseArgs({ options: { out: { type: 'string' } } });
const outputDir = resolve(values.out ?? join(cliRoot, '.release'));
const source = JSON.parse(await readFile(join(cliRoot, 'package.json'), 'utf8'));
for (const [name, version] of Object.entries(source.dependencies)) {
  if (name.startsWith('@company/') || !/^\d+\.\d+\.\d+(?:-[\w.-]+)?$/.test(version)) throw new Error('Invalid distribution dependency: ' + name);
}
const staging = await mkdtemp(join(tmpdir(), 'juz-distribution-'));
try {
  await cp(join(cliRoot, 'dist'), join(staging, 'dist'), { recursive: true, errorOnExist: true });
  await cp(join(cliRoot, 'README.md'), join(staging, 'README.md'));
  // The workspace name stays internal; this tarball is the standalone npm product.
  await writeFile(join(staging, 'package.json'), JSON.stringify({
    name: 'juz-cli', version: source.version, description: '从真实项目构建、验证和发布组件到平台',
    private: false, type: source.type, files: ['dist'], bin: source.bin,
    scripts: { postinstall: 'node dist/install-browser.js' },
    exports: source.exports, types: source.types, main: source.main,
    engines: source.engines, dependencies: source.dependencies, publishConfig: { access: 'public' },
  }, null, 2) + '\n');
  await mkdir(outputDir, { recursive: true });
  const result = await packPackage({ packageDir: staging, outputDir: join(staging, '.packed') });
  const tarballPath = join(outputDir, result.tarballName);
  const publication = await mkdtemp(join(outputDir, '.juz-distribution-'));
  try {
    const candidate = join(publication, result.tarballName);
    await copyFile(result.tarballPath, candidate);
    try {
      // A complete file on the output volume becomes visible atomically, without replacement.
      await link(candidate, tarballPath);
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      const existingSha256 = await computeFileSha256(tarballPath);
      if (existingSha256 !== result.sha256) {
        throw new Error(`CONFLICT: ${tarballPath} already exists with SHA-256 ${existingSha256}; candidate SHA-256 ${result.sha256}. Increment the package version.`);
      }
    }
  } finally {
    await rm(publication, { recursive: true, force: true });
  }
  process.stdout.write(JSON.stringify({ ...result, tarballPath }) + '\n');
} finally {
  await rm(staging, { recursive: true, force: true });
}
