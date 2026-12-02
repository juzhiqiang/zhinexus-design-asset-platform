import { createHash } from 'node:crypto';
import { mkdtemp, realpath, readFile, cp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { expect, it } from 'vitest';
import type {ReleaseManifestV1} from '@company/contracts';

const bundle = process.env.P1_FROZEN_BUNDLE;
it.skipIf(!bundle)('builds the edited single file in clean React and Vue consumer projects with the exact released tarballs', async()=>{
  const manifest: ReleaseManifestV1 = JSON.parse(await readFile(join(bundle!,'manifest.json'),'utf8'));
  for (const variant of manifest.variants.filter(v => v.componentId === 'line')) {
    const root = await mkdtemp(join(tmpdir(),'p1-copy-'+variant.framework+'-'));
    await cp(resolve('tests/consumers',variant.framework), root, {recursive:true,filter:p=>!['node_modules','dist','.turbo'].includes(p.split(/[\\/]/).at(-1)!)});
    const pkg = JSON.parse(await readFile(join(root,'package.json'),'utf8'));
    for (const item of manifest.packages.filter(p=>p.name===variant.packageName || p.name==='@company/charts-core')) {
      const tar = join(bundle!,item.tarball.path);
      expect(createHash('sha256').update(await readFile(tar)).digest('hex')).toBe(item.tarball.sha256);
      pkg.dependencies[item.name]='file:'+tar.split('\\').join('/');
      if(item.name==='@company/charts-core') pkg.overrides[item.name]=pkg.dependencies[item.name];
    }
    await writeFile(join(root,'package.json'),JSON.stringify(pkg));
    const descriptor = variant.codePlayground!;
    const copied = (await readFile(join(bundle!,descriptor.source.path),'utf8')).replace('360','410');
    await writeFile(join(root,'src',descriptor.fileName),copied);
    for(const args of [['install','--ignore-scripts','--no-audit','--no-fund'],['run','typecheck'],['run','build']]) {
      const result = spawnSync(process.platform==='win32'?'npm.cmd':'npm',args,{cwd:root,shell:process.platform==='win32',encoding:'utf8',timeout:85000});
      expect(result.status,result.stderr+'\n'+result.stdout).toBe(0);
    }
    expect(await realpath(join(root,'node_modules',variant.packageName))).toContain(root);
  }
},180000);
