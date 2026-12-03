import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parse } from 'yaml';
import { getDomain } from 'tldts';
import { previewConfigFromEnv, type PreviewConfig } from '@company/contracts/preview';
import { retentionPolicy } from '../apps/api/dist/operations/retention.js';
import { OidcVerifier } from '../apps/api/dist/auth/oidc.js';
import { validateAccessOptions, type AccessOptions } from '../apps/api/dist/access/service.js';
import { validateAccessConfig } from '@company/contracts';

const pinned = (value: unknown) => typeof value==='string' && /^(?:[a-zA-Z0-9./:_-]+@)?sha256:[a-f0-9]{64}$/.test(value);
const parameter = (value: unknown) => typeof value==='string' && /^\$\{[A-Z][A-Z0-9_]*:\?[^}]+\}$/.test(value);
const previewModeParameter = '${PLATFORM_PREVIEW_MODE:-domain}';
const localIdentityVariables = [
  'PLATFORM_SELF_MANAGED_ISSUER', 'PLATFORM_IDENTITY_AUDIENCE',
  'PLATFORM_IDENTITY_WEB_CLIENT_ID', 'PLATFORM_IDENTITY_CLI_CLIENT_ID',
  'PLATFORM_IDENTITY_WEB_REDIRECT_URIS', 'PLATFORM_IDENTITY_CLI_REDIRECT_URIS',
];
const identityBindings = {
  PLATFORM_IDENTITY_MODE: '${PLATFORM_IDENTITY_MODE:-keycloak}',
  ...Object.fromEntries(localIdentityVariables.map(key => [key, '${' + key + ':-}'])),
};
// Match Compose's :- default for unset or empty values, without accepting whitespace/typos.
const identityMode = (env?: Record<string, string | undefined>) => env?.PLATFORM_IDENTITY_MODE || 'keycloak';
const clients = (value?: string) => (value ?? '').split(',').map(item => item.trim()).filter(Boolean);
function requiredVariables(template: unknown, env?: Record<string, string | undefined>): string[] {
  return [...new Set([
    ...[...JSON.stringify(template).matchAll(/\$\{([A-Z][A-Z0-9_]*):\?[^}]+\}/g)].map(match => match[1]!),
    ...(identityMode(env) === 'local' ? localIdentityVariables : []),
  ])].sort();
}

function validateLocalIdentity(env: Record<string, string | undefined>): string[] {
  const errors: string[] = [];
  try {
    const hosts = ['PLATFORM_GALLERY_ORIGIN', 'PLATFORM_API_ORIGIN', 'PLATFORM_ADMIN_ORIGIN'].map(key => {
      const value = env[key] ?? '', url = new URL(value);
      if (url.protocol !== 'https:' || value !== url.origin || url.username || url.password ||
          !/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z0-9-]+$/.test(url.hostname)) throw new Error();
      return url.hostname;
    });
    // Include private suffixes: different github.io tenants are different cookie sites.
    const sites = hosts.map(host => getDomain(host, { allowPrivateDomains: true }));
    if (new Set(hosts).size !== 3 || sites.some(site => !site || site !== sites[0])) throw new Error();
  } catch { errors.push('Local identity requires distinct same-site HTTPS Gallery, API and admin hosts'); }
  try {
    const parsed = validateAccessConfig('oidc', JSON.parse(env.PLATFORM_ACCESS_INITIAL_OIDC ?? ''));
    if (!parsed.ok) throw new Error();
    const initial = parsed.value, issuer = env.PLATFORM_API_ORIGIN + '/identity';
    const single = (key: string, expected: string) => {
      const values = clients(env[key]);
      return values.length === 1 && values[0] === expected;
    };
    if (env.PLATFORM_SELF_MANAGED_ISSUER !== issuer || env.PLATFORM_OIDC_ISSUER !== issuer || initial.issuer !== issuer ||
        env.PLATFORM_OIDC_JWKS_URI !== issuer + '/jwks' ||
        env.PLATFORM_IDENTITY_AUDIENCE !== initial.audience || env.PLATFORM_OIDC_AUDIENCE !== initial.audience ||
        env.PLATFORM_IDENTITY_WEB_CLIENT_ID !== initial.webClientId || env.PLATFORM_IDENTITY_CLI_CLIENT_ID !== initial.cliClientId ||
        ![initial.webClientId, initial.cliClientId].every(id => /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(id)) ||
        !single('PLATFORM_OIDC_WEB_CLIENT_IDS', initial.webClientId) || !single('PLATFORM_OIDC_CLI_CLIENT_IDS', initial.cliClientId) ||
        initial.webRedirectUri !== env.PLATFORM_API_ORIGIN + '/v1/auth/oidc/callback' ||
        !single('PLATFORM_IDENTITY_WEB_REDIRECT_URIS', initial.webRedirectUri) ||
        !single('PLATFORM_IDENTITY_CLI_REDIRECT_URIS', initial.cliRedirectUri)) throw new Error();
  } catch { errors.push('Invalid local identity issuer, audience, clients or exact callbacks'); }
  return errors;
}

const commands: Record<string,string[]> = {api:['node','dist/server.js'],worker:['node','dist/releases/runner.js'],'preview-gateway':['node','dist/server.js']};
const networks: Record<string,string[]> = {api:['backend','edge','egress'],worker:['backend','edge','egress'],
  'preview-gateway':['backend','edge','egress'],postgres:['backend'],verdaccio:['backend','edge'],minio:['backend','edge']};
export function validateDeployment(input: unknown, env?: Record<string,string|undefined>): string[] {
  const errors: string[] = []; const config = input as {services?:Record<string,any>;networks?:Record<string,any>};
  if (!config?.services) return ['services are required'];
  const expected = ['api','worker','preview-gateway','postgres','verdaccio','minio'];
  if (Object.keys(config.services).sort().join()!==expected.sort().join()) errors.push('Unexpected service topology');
  for (const [name,s] of Object.entries(config.services)) {
    if (!pinned(s.image) && !(parameter(s.image) && /_IMAGE:/.test(s.image))) errors.push(`${name}: immutable image required`);
    if (s.ports?.length || s.privileged || s.network_mode==='host' || s.build || s.entrypoint) errors.push(`${name}: unsafe exposure or execution`);
    if (name in commands && (s.read_only!==true || !s.cap_drop?.includes('ALL') || !s.security_opt?.includes('no-new-privileges:true') ||
      s.user!=='1000:1000' || s.volumes?.length || s.devices?.length || JSON.stringify(s.tmpfs)!==JSON.stringify(['/tmp:size=64m']) ||
      JSON.stringify(s.command)!==JSON.stringify(commands[name]))) errors.push(`${name}: unsafe runtime`);
    if (name in commands && s.environment?.PLATFORM_PREVIEW_MODE !== previewModeParameter) {
      errors.push(`${name}: shared preview mode configuration required`);
    }
    if (['api', 'worker'].includes(name) && !parameter(s.environment?.PLATFORM_ADMIN_ORIGIN)) {
      errors.push(`${name}: internal admin origin configuration required`);
    }
    if (['api', 'worker'].includes(name) && Object.entries(identityBindings).some(([key, value]) => s.environment?.[key] !== value)) {
      errors.push(`${name}: shared identity configuration required`);
    }
    const assigned = Array.isArray(s.networks) ? s.networks : Object.keys(s.networks??{});
    if (JSON.stringify([...assigned].sort())!==JSON.stringify([...(networks[name]??[])].sort())) errors.push(`${name}: unexpected network access`);
    for (const [key,value] of Object.entries(s.environment??{})) {
      if (/(?:DATABASE_URL|SECRET_KEY|ACCESS_KEY|TOKEN)$/.test(key) && !parameter(value)) errors.push(`${name}: credential must be injected`);
    }
  }
  if (config.networks?.backend?.internal!==true || config.networks?.edge?.external!==true) errors.push('Explicit isolated backend and managed TLS edge required');
  if (env) {
    for (const key of requiredVariables(config, env)) if (!env[key]?.trim()) errors.push(`Missing ${key}`);
    if (!['keycloak', 'local'].includes(identityMode(env))) errors.push('Invalid PLATFORM_IDENTITY_MODE');
    if (identityMode(env) === 'local') errors.push(...validateLocalIdentity(env));
    else if (env.PLATFORM_SELF_MANAGED_ISSUER) errors.push('PLATFORM_SELF_MANAGED_ISSUER requires local mode in this deployment template');
    for (const key of ['PLATFORM_API_IMAGE','PLATFORM_PREVIEW_IMAGE','PLATFORM_MINIO_IMAGE']) if (!pinned(env[key])) errors.push(`Invalid ${key} digest`);
    try {
      const value = env.PLATFORM_ADMIN_ORIGIN ?? '';
      const url = new URL(value);
      if (url.protocol !== 'https:' || url.username || url.password || url.hostname.includes('*') || value !== url.origin) throw new Error();
    } catch { errors.push('Invalid PLATFORM_ADMIN_ORIGIN HTTPS origin'); }
    for (const key of ['PLATFORM_S3_ENDPOINT','PLATFORM_REGISTRY_ORIGIN','PLATFORM_OIDC_ISSUER','PLATFORM_OIDC_JWKS_URI']) {
      try { const value=env[key]??''; const u=new URL(value); if(/[\s\\\u0000-\u001f\u007f]/u.test(value)||u.protocol!=='https:'||u.username||u.password||u.search||u.hash) throw new Error(); }
      catch {errors.push(`Invalid ${key} HTTPS configuration`);}
    }
    try {
      // Construction validates the same identifiers as the service; it does not fetch keys.
      new OidcVerifier({
        issuer: env.PLATFORM_OIDC_ISSUER ?? '', audience: env.PLATFORM_OIDC_AUDIENCE ?? '',
        jwksUri: env.PLATFORM_OIDC_JWKS_URI ?? '',
        webClientIds: clients(env.PLATFORM_OIDC_WEB_CLIENT_IDS), cliClientIds: clients(env.PLATFORM_OIDC_CLI_CLIENT_IDS),
      });
    } catch { errors.push('Invalid OIDC issuer, audience or distinct web/CLI clients'); }
    try {
      const initialOidc = validateAccessConfig('oidc', JSON.parse(env.PLATFORM_ACCESS_INITIAL_OIDC ?? ''));
      if (!initialOidc.ok) throw new Error();
      const access: AccessOptions = {
        apiOrigin: env.PLATFORM_API_ORIGIN ?? '',
        administrators: JSON.parse(env.PLATFORM_ACCESS_ADMINISTRATORS ?? ''),
        outbound: JSON.parse(env.PLATFORM_ACCESS_OUTBOUND ?? ''),
        initialOidc: initialOidc.value,
      };
      validateAccessOptions(access);
      const issuer = new URL(initialOidc.value.issuer);
      if (!access.administrators.some(admin => admin.issuer === initialOidc.value.issuer) ||
          !access.outbound.some(rule => rule.hostname === issuer.hostname && rule.port === Number(issuer.port || 443))) throw new Error();
      if (initialOidc.value.secretRef) {
        const binding = config.services.api.environment?.['PLATFORM_OIDC_SECRET_' + initialOidc.value.secretRef];
        const reference = typeof binding === 'string' ? /^\$\{([A-Z][A-Z0-9_]*):\?[^}]+\}$/.exec(binding) : null;
        if (!reference || !env[reference[1]!]?.trim()) throw new Error();
      }
    } catch { errors.push('Invalid Web login administrators, outbound rules or initial OIDC configuration'); }
    const databaseRoles: string[] = [];
    for (const key of ['PLATFORM_DATABASE_URL','PREVIEW_DATABASE_URL']) {
      try {
        const value = env[key] ?? ''; const url = new URL(value);
        if (!['postgres:', 'postgresql:'].includes(url.protocol) || !url.hostname || !url.username ||
          url.pathname.length < 2 || url.hash || url.searchParams.has('user') || /[\s\\\u0000-\u001f\u007f]/u.test(value)) throw new Error();
        databaseRoles.push(decodeURIComponent(url.username));
      } catch { errors.push(`Invalid ${key} database configuration`); }
    }
    if (databaseRoles.length === 2 && databaseRoles[0] === databaseRoles[1]) errors.push('Preview requires a distinct database role');
    try {
      if (!previewConfigFromEnv(env)) throw new Error();
    } catch {
      errors.push('Invalid preview origin or mode configuration');
    }
    if (!/^[A-Za-z0-9_-]{32,256}$/.test(env.PLATFORM_METRICS_TOKEN??'')) errors.push('Invalid metrics token');
    if (env.PLATFORM_DATABASE_URL===env.PREVIEW_DATABASE_URL || env.PLATFORM_S3_ACCESS_KEY===env.PREVIEW_S3_ACCESS_KEY) errors.push('Preview requires a separate limited identity');
    try {retentionPolicy(env);} catch {errors.push('Invalid retention policy');}
  }
  return [...new Set(errors)];
}

type Check = { status: 'passed' | 'failed' | 'unconfigured'; errors: string[] };
export type ProductionPreflightReport = {
  schemaVersion: 1;
  template: Check;
  environment: Check;
  missingVariables: string[];
  previewMode: NonNullable<PreviewConfig['mode']> | null;
  pendingAcceptance: string[];
  productionAcceptance: false;
  exitCode: 0 | 1 | 2;
};

/** Offline preparation only: no discovery requests, login, deployment or secret persistence. */
export function productionPreflight(
  template: unknown,
  env?: Record<string, string | undefined>,
): ProductionPreflightReport {
  const report: ProductionPreflightReport = {
    schemaVersion: 1,
    template: { status: 'passed', errors: [] },
    environment: { status: 'unconfigured', errors: [] },
    missingVariables: [],
    previewMode: null,
    pendingAcceptance: [
      identityMode(env) === 'local' ? 'local-identity-login-revocation' : 'company-oidc-login-revocation',
      'production-dns-tls-browser-isolation',
      'production-images-secrets-least-privilege',
      'monitoring-alert-delivery',
      'production-scale-backup-capacity',
      'real-vue-react-business-pilots',
    ],
    productionAcceptance: false,
    exitCode: 2,
  };
  try {
    report.template.errors = validateDeployment(template);
  } catch {
    report.template.errors = ['Malformed deployment template'];
  }
  if (report.template.errors.length) {
    report.template.status = 'failed';
    report.exitCode = 1;
    return report;
  }
  const required = requiredVariables(template, env);
  report.missingVariables = required.filter((key) => !env?.[key]?.trim());
  if (env === undefined || report.missingVariables.length) return report;
  try {
    report.environment.errors = validateDeployment(template, env);
    if (!report.environment.errors.length) report.previewMode = previewConfigFromEnv(env)?.mode ?? 'domain';
  } catch {
    report.environment.errors = ['Invalid deployment environment'];
  }
  report.environment.status = report.environment.errors.length ? 'failed' : 'passed';
  report.exitCode = report.environment.errors.length ? 1 : 0;
  return report;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  const preflight = args.includes('--preflight');
  try {
    if (args.some((arg) => arg !== '--environment' && arg !== '--preflight')) throw new Error();
    const template = parse(await readFile(new URL('../infra/compose.production.yaml', import.meta.url), 'utf8'), { merge: true });
    const withEnv = args.includes('--environment');
    if (preflight) {
      const report = productionPreflight(template, withEnv ? process.env : undefined);
      console.log(JSON.stringify(report, null, 2));
      process.exitCode = report.exitCode;
    } else {
      const errors = validateDeployment(template, withEnv ? process.env : undefined);
      if (errors.length) {
        for (const error of errors) console.error(error);
        process.exitCode = 1;
      } else {
        console.log(JSON.stringify({ templateValidated: true, environmentValidated: withEnv, productionAcceptance: false }));
      }
    }
  } catch {
    console.error(
      preflight
        ? 'Production preparation failed; check template and arguments. Environment values are not logged.'
        : 'Deployment verification failed',
    );
    process.exitCode = 1;
  }
}
