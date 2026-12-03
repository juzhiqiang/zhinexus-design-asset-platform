import { type IncomingMessage, type ServerResponse } from 'node:http';
import { randomUUID } from 'node:crypto';
import type { PreviewConfig } from '@company/contracts/preview';
import { PreviewRuntime } from './auth.js';
import { isLanHttpTrialPreview, isLoopbackDevPreview } from './config.js';
import { PreviewDenied, previewSessionPrefix, resourcePath, sessionResource, sessionToken } from './path-policy.js';

function previewCsp(platform: string, source: string, sandbox: string, playground = false): string {
  return `default-src 'none'; script-src ${source} 'unsafe-inline'${playground ? ' blob:' : ''}; style-src ${source} 'unsafe-inline'; img-src ${source} data:; font-src ${source}; connect-src 'none'; frame-src 'none'; worker-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors ${platform}; sandbox ${sandbox}`;
}
function frameAncestorsFor(config?: PreviewConfig): string {
  if (!config) return "'none'";
  if (isLoopbackDevPreview(config)) {
    return 'http://127.0.0.1:5173 http://localhost:5173 http://127.0.0.1:5177 http://localhost:5177';
  }
  if (isLanHttpTrialPreview(config)) {
    const adminOrigin = process.env.PLATFORM_ADMIN_ORIGIN;
    if (adminOrigin && /^http:\/\/\d{1,3}(?:\.\d{1,3}){3}(?::\d+)?$/.test(adminOrigin)) {
      return `${config.platformOrigin} ${adminOrigin}`;
    }
  }
  return config.platformOrigin;
}

export function previewHandler(runtime: PreviewRuntime) {
  return async (request: IncomingMessage, response: ServerResponse, next: () => void): Promise<void> => {
    if (request.url === '/healthz') { next(); return; }
    if(request.url==='/access-probe'){
      response.setHeader('Cache-Control','no-store');response.setHeader('Content-Type','application/json');
      if(request.method!=='GET' || request.headers.cookie || request.headers.authorization || !runtime.deploymentId){response.statusCode=404;response.end('{}');return;}
      try {
        const active = await runtime.currentConfig();
        response.end(JSON.stringify({service:'preview-gateway',deploymentId:runtime.deploymentId,generation:active.previewGeneration}));
      } catch {response.statusCode=404;response.end('{}');}
      return;
    }
    const requestId = randomUUID(); response.setHeader('X-Request-Id', requestId);
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('Referrer-Policy', 'no-referrer');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('X-Robots-Tag', 'noindex, nofollow');
    response.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
    let config = runtime.config;
    let ipPort = config?.mode === 'ip-port';
    let platform = frameAncestorsFor(config);
    response.setHeader('Content-Security-Policy', ipPort
      ? `default-src 'none'; frame-ancestors ${platform}; sandbox allow-scripts`
      : previewCsp(platform, "'self'", 'allow-scripts allow-same-origin'));
    const abort = new AbortController();
    const onClose = () => { if (!response.writableEnded) abort.abort(); };
    response.once('close', onClose);
    try {
      if (!config) throw new PreviewDenied();
      config=(await runtime.currentConfig()).config;ipPort=config.mode==='ip-port';platform=frameAncestorsFor(config);
      if (request.method !== 'GET' && request.method !== 'HEAD') { response.statusCode = 405; response.setHeader('Allow', 'GET, HEAD'); response.end(); return; }
      const raw = request.url ?? '';
      const session = ipPort && raw.startsWith(previewSessionPrefix) ? sessionResource(raw) : undefined;
      const path = session?.path ?? resourcePath(raw);
      if (!session && path === 'bootstrap') {
        if (request.method !== 'GET') throw new PreviewDenied();
        const query = new URLSearchParams(raw.split('?')[1]);
        if (raw.split('?').length !== 2 || [...query.keys()].length !== 1 || !query.has('grant')) throw new PreviewDenied();
        const redeemed = await runtime.redeem(query.get('grant')!, request.headers.host);
        ipPort=redeemed.config.mode==='ip-port';
        const entry = redeemed.entry.split('/').map(encodeURIComponent).join('/');
        let location = '/' + entry;
        if (ipPort) {
          location = previewSessionPrefix + redeemed.token + location;
        } else {
          const maxAge = Math.max(0, Math.floor((redeemed.expires.getTime() - Date.now()) / 1000));
          response.setHeader('Set-Cookie', `__Host-preview=${redeemed.token}; Path=/; Max-Age=${maxAge}; Secure; HttpOnly; SameSite=None`);
        }
        if (redeemed.purpose === 'playground') location += '#parent=' + encodeURIComponent(redeemed.config.platformOrigin);
        response.statusCode = 303; response.setHeader('Location', location); response.end(); return;
      }
      if (ipPort && !session) throw new PreviewDenied();
      const result = await runtime.resource(path, session?.token ?? sessionToken(request.headers.cookie), request.headers.host, abort.signal);
      if (response.destroyed || response.writableEnded) return;
      config=result.config;platform=frameAncestorsFor(config);
      response.setHeader('Content-Security-Policy',previewCsp(platform,"'self'",config.mode==='ip-port' ? 'allow-scripts' : 'allow-scripts allow-same-origin', result.entry === 'playground'));
      if (session) {
        response.setHeader('Content-Security-Policy', previewCsp(platform, config.previewOrigin + session.prefix, 'allow-scripts', result.entry === 'playground'));
        // Sandboxed ES modules fetch with an opaque origin. The path authorizes each response.
        response.setHeader('Access-Control-Allow-Origin', '*');
      }
      response.statusCode = 200; response.setHeader('Content-Type', result.mime); response.setHeader('Content-Length', result.bytes.length);
      response.end(request.method === 'HEAD' ? undefined : result.bytes);
    } catch (error) {
      if (response.destroyed || response.writableEnded) return;
      await runtime.recordFailure(request.headers.host, requestId, error instanceof PreviewDenied);
      if (response.destroyed || response.writableEnded) return;
      response.statusCode = 404; response.setHeader('Content-Type', 'text/plain; charset=utf-8'); response.end('Preview unavailable');
    } finally {
      response.off('close', onClose);
    }
  };
}
