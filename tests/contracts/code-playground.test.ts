import { describe, expect, it } from 'vitest';
import {
  validateCodePlayground,
  validateCodePlaygroundMessage,
  validateCompiledProgram,
  validateManifest,
  type CodePlaygroundV1,
} from '@company/contracts';
import { makeFixture } from '../fixtures/releases/g1/factory.js';

const digest = 'a'.repeat(64);
const artifact = (path: string) => ({ path, sha256: digest, bytes: 32 });

function playground(overrides: Partial<CodePlaygroundV1> = {}): CodePlaygroundV1 {
  return {
    schemaVersion: 1,
    language: 'vue',
    fileName: 'App.vue',
    source: artifact('playground/line-vue/source.txt'),
    runnerEntry: 'runner/line-vue/index.html',
    runnerFiles: [artifact('runner/line-vue/index.html'), artifact('runner/line-vue/runner.js'), artifact('runner/line-vue/closure.json')],
    packageName: '@company/charts-vue',
    packageVersion: '0.1.0',
    packageSha256: digest,
    dependencyClosureDigest: digest,
    exportPath: './line',
    exportName: 'LineChart',
    allowedImports: ['@company/charts-vue/line', 'vue'],
    ...overrides,
  };
}

describe('CodePlaygroundV1', () => {
  it('accepts valid Vue and React descriptions', () => {
    expect(validateCodePlayground(playground()).ok).toBe(true);
    expect(validateCodePlayground(playground({ language: 'tsx', fileName: 'App.tsx', source: artifact('playground/line-react/source.txt'), packageName: '@company/charts-react', allowedImports: ['@company/charts-react/line', 'react'] })).ok).toBe(true);
  });

  it.each([
    ['framework language mismatch', { language: 'vue', fileName: 'App.tsx' }],
    ['wildcard import', { allowedImports: ['@company/*'] }],
    ['URL import', { allowedImports: ['https://evil.example/x.js'] }],
    ['unregistered component import', { allowedImports: ['vue'] }],
    ['scheme', { allowedImports: ['node:fs'] }],
    ['relative import', { allowedImports: ['./helper'] }],
  ])('rejects %s', (_name, patch) => {
    expect(validateCodePlayground(playground(patch as Partial<CodePlaygroundV1>)).ok).toBe(false);
  });

  it('rejects unknown worker messages and malformed compiled programs', () => {
    expect(validateCodePlaygroundMessage({ type: 'compile', requestId: '', language: 'vue', fileName: 'App.vue', source: 'x' }).ok).toBe(false);
    expect(validateCodePlaygroundMessage({ type: 'run-succeeded' }).ok).toBe(false);
    expect(validateCodePlaygroundMessage({ type: 'dispose', requestId: 'old' }).ok).toBe(false);
    expect(validateCodePlaygroundMessage({ type: 'unknown', requestId: 'req-1' }).ok).toBe(false);
    expect(validateCompiledProgram({ format: 'module-graph-v1', entry: 'main', modules: [] }).ok).toBe(false);
  });

  it('isolates message directions, validates diagnostic ranges and enforces UTF-8 byte limits', () => {
    const msg = {type:'compile', requestId:'edit-1', language:'vue', fileName:'App.vue', source:'', allowedImports:['vue']};
    expect(validateCodePlaygroundMessage(msg, 'worker-request').ok).toBe(true);
    expect(validateCodePlaygroundMessage(msg, 'to-frame').ok).toBe(false);
    expect(validateCodePlaygroundMessage({...msg, source:'字'.repeat(50000)}).ok).toBe(false);
    const diagnostic = {severity:'error',code:'E1',message:'syntax',fileName:'App.vue',source:'syntax',start:{line:2,column:1},end:{line:1,column:1}};
    expect(validateCodePlaygroundMessage({type:'compile-error',requestId:'r',diagnostics:[diagnostic]}).ok).toBe(false);
    const program = {format:'module-graph-v1',entry:'app', modules:[{id:'app',code:'x'},{id:'app',code:'y'}]};
    expect(validateCodePlaygroundMessage({type:'compile-succeeded',requestId:'r',program,sourceSha256:digest,diagnostics:[]}).ok).toBe(false);
  });

  it('rejects a manifest when playground artifacts or package binding are inconsistent', () => {
    const fixture = makeFixture('cli');
    const variant = fixture.manifest.variants[0]!;
    const source = artifact('playground/line-vue/source.txt');
    const runnerEntry = artifact('runner/line-vue/index.html');
    const runnerScript = artifact('runner/line-vue/runner.js');
    const closure = artifact('runner/line-vue/closure.json');
    fixture.manifest.files.push(source, runnerEntry, runnerScript, closure);
    variant.codePlayground = playground({
      source,
      runnerEntry: runnerEntry.path,
      runnerFiles: [runnerEntry, runnerScript, closure],
      packageName: variant.packageName,
      packageVersion: variant.packageVersion,
      packageSha256: fixture.manifest.packages.find(p => p.name === variant.packageName)!.tarball.sha256,
    });
    expect(validateManifest(fixture.manifest, { reports: fixture.reports }).ok).toBe(true);
    expect(validateManifest({...fixture.manifest,channel:'web'}, {reports:fixture.reports})).toMatchObject({ok:false,issues:expect.arrayContaining([expect.objectContaining({code:'SOURCE_FORBIDDEN'})])});
    const valid = variant.codePlayground;
    variant.codePlayground = {...valid,packageSha256:'b'.repeat(64)};
    expect(validateManifest(fixture.manifest,{reports:fixture.reports}).ok).toBe(false);
    variant.codePlayground = {...valid,language:'tsx',fileName:'App.tsx'};
    expect(validateManifest(fixture.manifest,{reports:fixture.reports}).ok).toBe(false);
    variant.codePlayground = valid;
    variant.codePlayground = { ...variant.codePlayground, runnerEntry: 'runner/missing.html' };
    expect(validateManifest(fixture.manifest, { reports: fixture.reports }).ok).toBe(false);
  });
});
