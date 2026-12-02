import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { build } from 'esbuild';

const galleryDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(path.join(galleryDir, 'package.json'));
const vueSfcBrowserEntry = require.resolve('@vue/compiler-sfc/dist/compiler-sfc.esm-browser.js');

const outFile = path.join(galleryDir, 'public', 'playground', 'compiler.worker.js');
await fs.mkdir(path.dirname(outFile), { recursive: true });

await build({
  entryPoints: [path.join(galleryDir, 'app', 'playground', 'compiler.worker.ts')],
  outfile: outFile,
  bundle: true,
  minify: true,
  format: 'iife',
  platform: 'browser',
  target: ['es2022'],
  mainFields: ['browser', 'module', 'main'],
  conditions: ['browser', 'module', 'import'],
  define: {
    'process.env.NODE_ENV': '"production"',
  },
  alias: {
    '@vue/compiler-sfc': vueSfcBrowserEntry,
  },
  logLevel: 'silent',
});
