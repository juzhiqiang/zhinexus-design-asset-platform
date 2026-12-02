import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { build } from 'vite';
import { canonicalJson } from '../contracts/schema.js';
import { validateCodePlayground, type CodePlaygroundV1 } from '../contracts/code-playground.js';
import type { ArtifactRef, Framework } from '../contracts/release-manifest.js';
import { computeBufferSha256, createArtifactRef } from './digest.js';
import { verifyFrozenTarball, type FrozenArtifact } from './freeze.js';
import { hostSource } from './code-playground-runner.js';

export function sampleSource(framework: Framework, specifier: string, exportName: string, props: Record<string,unknown>) {
  if (!/^(?:@[a-z0-9._-]+\/)?[a-z0-9][a-z0-9._-]*(?:\/[a-zA-Z0-9_-]+)*$/.test(specifier) || !/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(exportName)) throw Error('Invalid frozen export');
  const declaration = 'import { ' + exportName + ' as Example } from ' + JSON.stringify(specifier) + ';';
  const values = 'const props = ' + JSON.stringify(props,null,2).replaceAll('<','\\u003c') + ';';
  return framework === 'vue' ? ['<script setup lang="ts">',declaration,values,'</script>','<template><div style="height: 360px"><Example v-bind="props" style="height: 100%; width: 100%" /></div></template>',''].join('\n') : [declaration,values,'export default function App() {','  return <div style={{ height: 360 }}><Example {...props} style={{ height: "100%", width: "100%" }} /></div>;','}',''].join('\n');
}

type Input = { consumer: string; bundleDir: string; frozen: FrozenArtifact; framework: Framework; variantId: string; exportName: string; exportPath: string; props: Record<string,unknown> };
export async function buildCodePlaygroundMaterial(input: Input) {
  const { consumer, bundleDir, frozen, framework, variantId, exportName, exportPath } = input;
  if (!/^[a-z0-9][a-z0-9._-]*$/.test(variantId)) throw Error('Invalid playground variant ID');
  if (!(await verifyFrozenTarball(frozen)).ok) throw Error('Frozen package digest changed');
  const specifier = frozen.packageName + exportPath.slice(1);
  const sourceText = sampleSource(framework,specifier,exportName,input.props);
  const runtime = framework === 'vue' ? 'vue' : 'react';
  const allowedImports = [specifier,runtime];
  const installedDir = await fs.realpath(path.join(consumer,'node_modules',frozen.packageName));
  const installed = JSON.parse(await fs.readFile(path.join(installedDir,'package.json'),'utf8'));
  if (installed.name !== frozen.packageName || installed.version !== frozen.version) throw Error('Installed package differs from frozen release');
  const sources = await fs.mkdtemp(path.join(consumer,'.runner-'));
  const runnerDir = 'runner/' + variantId;
  const out = path.join(bundleDir,runnerDir);
  await fs.mkdir(out,{recursive:true});
  const entries: Record<string,string> = {};
  // CommonJS React cannot provide named ESM re-exports through export-star.
  const runtimeSource = framework === 'vue' ? 'export * from "vue";' :
    'import React from "react"; export default React; export const { Activity, Children, Component, Fragment, Profiler, PureComponent, StrictMode, Suspense, ViewTransition, act, addTransitionType, cache, cacheSignal, captureOwnerStack, cloneElement, createContext, createElement, createRef, forwardRef, isValidElement, lazy, memo, startTransition, use, useActionState, useCallback, useContext, useDebugValue, useDeferredValue, useEffect, useEffectEvent, useId, useImperativeHandle, useInsertionEffect, useLayoutEffect, useMemo, useOptimistic, useReducer, useRef, useState, useSyncExternalStore, useTransition, version } = React;';
  for (const [name,code] of Object.entries({host: hostSource(framework), component: 'export { '+exportName+' } from '+JSON.stringify(specifier)+';', runtime: runtimeSource})) {
    const file = path.join(sources,name+'.js'); await fs.writeFile(file,code); entries[name]=file;
  }
  const closure = new Map<string,string>();
  const root = await fs.realpath(consumer);
  const packages = new Map<string, {name: string; version: string; root: string}>();
  async function owner(dir: string): Promise<{name: string; version: string; root: string}> {
    const cached = packages.get(dir); if (cached) return cached;
    if (!dir.startsWith(root + path.sep)) throw Error('Missing installed package manifest');
    let record;
    try {const pkg = JSON.parse(await fs.readFile(path.join(dir,'package.json'),'utf8')); if (pkg.name && pkg.version) record = {name:String(pkg.name),version:String(pkg.version),root:dir};}
    catch (error) {if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;}
    record ??= await owner(path.dirname(dir)); packages.set(dir,record); return record;
  }
  let includedFrozen = false;
  await build({ root, configFile:false, envFile:false, publicDir:false, base:'./', logLevel:'error', mode:'production', define:{'process.env.NODE_ENV':'"production"', __VUE_OPTIONS_API__: 'true', __VUE_PROD_DEVTOOLS__: 'false', __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: 'false'}, build:{ outDir:out, emptyOutDir:false, minify:true, lib:{entry:entries, formats:['es'], cssFileName:'runtime'}, rolldownOptions:{output:{entryFileNames:'[name].js',chunkFileNames:'chunk-[hash].js',hashCharacters:'hex',assetFileNames:'[name][extname]'}} }, plugins:[{
    name:'frozen-playground-inputs', async generateBundle(){
      for(const id of this.getModuleIds()) {
        if (!path.isAbsolute(id)) continue;
        const file = await fs.realpath(id.split('?')[0]!);
        if (file.startsWith(sources + path.sep)) continue;
        if (!file.startsWith(path.join(root,'node_modules')+path.sep)) throw Error('Runner dependency outside isolated installation: '+id);
        if(file.startsWith(installedDir + path.sep)) includedFrozen = true;
        const pkg = await owner(path.dirname(file));
        const key = pkg.name + '@' + pkg.version + '/' + path.relative(pkg.root,file).split(path.sep).join('/');
        const digest = computeBufferSha256(await fs.readFile(file));
        if (closure.has(key) && closure.get(key) !== digest) throw Error('Conflicting frozen dependency: '+key);
        closure.set(key,digest);
      }
    }
  }] });
  if (!includedFrozen) throw Error('Runner did not bundle the installed component');
  // Package manifests in the closure bind versions without temporary installation paths.
  const names=await fs.readdir(out);
  const styles=names.filter(name=>name.endsWith('.css')).map(name=>'<link rel="stylesheet" href="./'+name+'">').join('');
  const imports = Object.fromEntries([[specifier,'./component.js'],[runtime,'./runtime.js'],['frozen:'+specifier,'./component.js'],['frozen:'+runtime,'./runtime.js']]);
  await fs.writeFile(path.join(out,'index.html'),'<!doctype html><meta charset="utf-8">'+styles+'<script type="importmap">'+JSON.stringify({imports})+'</script><script type="module" src="./host.js"></script><body></body>');
  const sourcePath = 'playground/'+variantId+'/source.txt';
  await fs.mkdir(path.dirname(path.join(bundleDir,sourcePath)),{recursive:true}); await fs.writeFile(path.join(bundleDir,sourcePath),sourceText);
  const source=await createArtifactRef(path.join(bundleDir,sourcePath),sourcePath);
  const provenance = canonicalJson({packageSha256:frozen.sha256,inputs:[...closure].sort(([a],[b])=>a<b?-1:a>b?1:0),allowedImports});
  await fs.writeFile(path.join(out,'closure.json'),provenance);
  const dependencyClosureDigest = computeBufferSha256(provenance);
  const runnerFiles: ArtifactRef[] = await Promise.all([...names,'index.html','closure.json'].sort().map(name=>createArtifactRef(path.join(out,name),runnerDir+'/'+name)));
  const descriptor: CodePlaygroundV1={schemaVersion:1,language:framework==='vue'?'vue':'tsx',fileName:framework==='vue'?'App.vue':'App.tsx',source,runnerEntry:runnerDir+'/index.html',runnerFiles,packageName:frozen.packageName,packageVersion:frozen.version,packageSha256:frozen.sha256,exportName,exportPath,allowedImports,dependencyClosureDigest};
  const check=validateCodePlayground(descriptor); if (!check.ok) throw Error('Invalid frozen playground: '+JSON.stringify(check.issues));
  if (!(await verifyFrozenTarball(frozen)).ok) throw Error('Frozen package digest changed during runner build');
  return { descriptor, files:[source,...runnerFiles] };
}
