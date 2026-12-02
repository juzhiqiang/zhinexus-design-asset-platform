import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import type { BrowserContext } from '@playwright/test';
import type { VariantRef } from '@company/contracts';
import { expect } from 'vitest';
import {transformWithOxc} from 'vite';

// Independent compiler verifies that the copied example works without Gallery-specific transforms.
async function compile(source: string, framework: string): Promise<string> {
  let entry = 'import * as React from "react";\n' + source;
  if (framework === 'vue') {
    const consumer = createRequire(resolve('examples/vue/package.json'));
    const compiler = consumer('vue/compiler-sfc');
    const parsed = compiler.parse(source, {filename:'App.vue'});
    expect(parsed.errors).toEqual([]);
    entry = compiler.compileScript(parsed.descriptor, {id:'app',inlineTemplate:true}).content;
  }
  return (await transformWithOxc(entry, 'App.tsx', {jsx:{runtime:'classic'}})).code;
}

export async function checkCodePlayground(ctx: BrowserContext, platform: string, preview: string, frames: Map<string,string>, id: string, variant: VariantRef, token: string) {
  const headers = { authorization: 'Bearer ' + token };
  const detailUrl = platform + '/v1/me/variant-releases/'+id;
  const detail = await (await ctx.request.get(detailUrl,{headers})).json();
  expect(detail.channel).toBe('cli'); expect(detail.variant.codePlayground).toEqual(variant.codePlayground);
  const descriptor = variant.codePlayground!;
  const sourceUrl = detailUrl + '/artifacts?path=' + encodeURIComponent(descriptor.source.path);
  const initial = await ctx.request.get(sourceUrl,{headers}); expect(initial.status()).toBe(200);
  const source = await initial.text(); expect(createHash('sha256').update(source).digest('hex')).toBe(descriptor.source.sha256);
  expect((await ctx.request.get(detailUrl+'/artifacts?path='+encodeURIComponent(descriptor.runnerEntry),{headers})).status()).toBe(404);
  const grant = await ctx.request.post(platform+'/v1/preview-grants',{headers,data:{variantReleaseId:id,entry:'playground'}});
  expect(grant.status()).toBe(201);
  const shell = '/runner-check/' + variant.framework;
  frames.set(shell,(await grant.json()).bootstrapUrl);
  const page = await ctx.newPage();
  try {
    await page.goto(platform+shell);
    const child = page.frames().find(f => f !== page.mainFrame())!;
    const url = new URL(child.url()); expect(url.origin).toBe(preview);
    const prefix = url.pathname.slice(0,-descriptor.runnerEntry.length);
    expect((await ctx.request.get(preview+prefix+variant.examples[0]!.previewEntry)).status()).toBe(404);
    const entry = await ctx.request.get(url.href); const csp = entry.headers()['content-security-policy'];
    expect(csp).toContain('blob:'); expect(csp).toContain("connect-src 'none'"); expect(csp).toContain("worker-src 'none'");
    expect(await child.locator('canvas').count()).toBe(0);
    await page.evaluate(() => {
      const frame = document.querySelector('iframe')!; const wire = new MessageChannel();
      const app = window as Window & { p1Run?: (m:unknown)=>Promise<string> };
      app.p1Run = msg => new Promise(resolve => { const timer = setTimeout(()=>resolve('timeout'),5000); wire.port1.onmessage = ({data}) => { if (data.type === 'runtime-error' || data.type === 'run-succeeded') {clearTimeout(timer); resolve(data.type);} }; wire.port1.postMessage(msg); });
      frame.contentWindow!.postMessage({type:'juz-connect',nonce:crypto.randomUUID()},'*',[wire.port2]);
    });
    for (const [i, text] of [source,source.replace('360','410')].entries()) {
      const program = {format:'module-graph-v1',entry:'main',modules:[{id:'main',code:await compile(text,variant.framework)}]};
      const result = await page.evaluate(msg => (window as Window & {p1Run?:(m:unknown)=>Promise<string>}).p1Run!(msg), {type:'run',requestId:'run-'+i,sourceSha256:createHash('sha256').update(text).digest('hex'),program});
      expect(result).toBe('run-succeeded'); await child.locator('canvas').first().waitFor({state:'visible',timeout:8000});
      expect(await child.locator('div[style*="height: '+(i ? 410 : 360)+'px"]').count()).toBeGreaterThan(0);
    }
  } finally { await page.close(); frames.delete(shell); }
}
