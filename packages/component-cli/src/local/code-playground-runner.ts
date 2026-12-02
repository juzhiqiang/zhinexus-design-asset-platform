/** Browser code bundled in the isolated consumer. The gateway supplies the allowed parent in its redirect. */
export const runnerSource = String.raw`const parentOrigin = new URLSearchParams(location.hash.slice(1)).get('parent');
let port, revision = 0, active;
function dispose(view) {
  if (!view) return;
  try { view.unmount?.(); } finally { view.node.remove(); view.style.remove(); }
}
function reset() { ++revision; const old = active; active = undefined; dispose(old); }
function report(id) { port.postMessage({ type: 'runtime-error', requestId: id, message: '组件未能完成渲染，请检查示例代码。' }); }
async function run(msg) {
  const generation = ++revision, id = msg.requestId, graph = msg.program;
  port.postMessage({type:'run-started', requestId:id});
  const urls = new Map(); let candidate;
  try {
    if (graph?.format !== 'module-graph-v1' || !Array.isArray(graph.modules) || graph.modules.length < 1 || graph.modules.length > 32 || (graph.styles?.length ?? 0) > 16) throw Error();
    const size = [...graph.modules.map(m=>m.code), ...(graph.styles ?? [])].reduce((n,s)=> n + (typeof s === 'string' ? new Blob([s]).size : Infinity),0);
    if (size > 524288) throw Error();
    for (const mod of graph.modules) {
      if (!/^[a-zA-Z0-9._-]+$/.test(mod.id) || urls.has(mod.id)) throw Error();
      urls.set(mod.id, URL.createObjectURL(new Blob([mod.code],{type:'text/javascript'})));
    }
    if (!urls.has(graph.entry)) throw Error();
    if (urls.size > 1) {
      const map = document.createElement('script'); map.type = 'importmap';
      map.textContent = JSON.stringify({scopes:Object.fromEntries([...urls.values()].map(url=>[url,Object.fromEntries(urls)]))});
      document.head.append(map); map.remove();
    }
    const component = (await import(/* @vite-ignore */ urls.get(graph.entry))).default;
    if (generation !== revision) return;
    const node = document.createElement('div'), style = document.createElement('style');
    candidate = {node,style}; document.body.append(node); style.textContent = (graph.styles ?? []).join('\n'); document.head.append(style);
    candidate.unmount = mount(component, node, () => { if (generation === revision) report(id); });
    if (generation !== revision) return;
    dispose(active); active = candidate; candidate = undefined;
    port.postMessage({type:'run-succeeded',requestId:id});
  } catch { if (generation === revision) report(id); }
  finally { dispose(candidate); for (const url of urls.values()) URL.revokeObjectURL(url); }
}
if (parent !== window && parentOrigin && /^https?:\/\//.test(parentOrigin)) {
  addEventListener('message', event => {
    if (port || event.source !== parent || event.origin !== parentOrigin || event.data?.type !== 'juz-connect' || !/^[A-Za-z0-9_-]{8,128}$/.test(event.data.nonce) || event.ports.length !== 1) return;
    port = event.ports[0]; port.onmessage = ({data}) => {
      if (data?.type === 'run' && typeof data.requestId === 'string' && /^[A-Za-z0-9._:-]{1,128}$/.test(data.requestId) && /^[a-f0-9]{64}$/.test(data.sourceSha256)) void run(data);
      else if (data?.type === 'reset') reset();
      else if (data?.type === 'dispose') { reset(); port.close(); }
    };
    parent.postMessage({type:'juz-connect-ack',nonce:event.data.nonce},parentOrigin); port.postMessage({type:'mounted'});
  });
  parent.postMessage({type:'juz-ready'},parentOrigin);
}
addEventListener('pagehide', reset, { once: true });`;

export function hostSource(framework: 'vue' | 'react') {
  const host = framework === 'vue' ? `import {createApp} from 'vue';
function mount(component,node,report) {
  const app = createApp(component); let failed = false;
  app.config.errorHandler = () => { failed = true; report(); };
  app.mount(node); if (failed) { app.unmount(); throw Error(); } return () => app.unmount();
}` : `import {createElement} from 'react'; import {createRoot} from 'react-dom/client'; import {flushSync} from 'react-dom';
function mount(component,node,report) {
  let failed = false; const root = createRoot(node,{onUncaughtError(){failed=true;report();}});
  try { flushSync(()=>root.render(createElement(component))); if (failed) throw Error(); }
  catch (error) { root.unmount(); throw error; } return () => root.unmount();
}`;
  return host + '\n' + runnerSource;
}
