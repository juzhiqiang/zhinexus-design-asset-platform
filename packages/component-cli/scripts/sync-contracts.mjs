import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const contractsSrcDir = path.resolve(__dirname, '../../contracts/src');
const targetContractsDir = path.resolve(__dirname, '../src/contracts');

if (!fs.existsSync(targetContractsDir)) {
  fs.mkdirSync(targetContractsDir, { recursive: true });
}

const filesToSync = [
  'categories.ts',
  'managed-accounts.ts',
  'playground.ts',
  'code-playground.ts',
  'source-bundle.ts',
  'access-settings.ts',
  'schema.ts',
  'schemas.ts',
  'validation.ts',
  'errors.ts',
  'reports.ts',
  'release-manifest.ts',
  'examples.ts',
  'digests.ts',
  'bundle.ts',
  'api.ts',
  'project-context.ts',
  'search.ts',
  'design-id.ts',
  'component-api.ts',
  'component-values.ts',
  'match-plan.ts',
  'component-match.ts',
  'integration-plan.ts',
  'integration-apply.ts',
  'integration-verification.ts',
  'integration-repair.ts',
  'index.ts',
];

const missing = filesToSync.filter(file => !fs.existsSync(path.join(contractsSrcDir, file)));
if (missing.length) {
  console.error(`Contract sources missing in packages/contracts/src: ${missing.join(', ')}`);
  process.exit(1);
}

for (const entry of fs.readdirSync(targetContractsDir)) {
  if (!filesToSync.includes(entry)) fs.rmSync(path.join(targetContractsDir, entry), { recursive: true, force: true });
}

for (const file of filesToSync) {
  const content = fs.readFileSync(path.join(contractsSrcDir, file), 'utf8');
  fs.writeFileSync(path.join(targetContractsDir, file), content, 'utf8');
}

console.log('Contracts successfully synchronized into packages/component-cli/src/contracts');

