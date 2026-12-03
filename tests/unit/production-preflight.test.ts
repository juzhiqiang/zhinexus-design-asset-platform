import { readFile } from 'node:fs/promises';
import { expect, it, vi } from 'vitest';
import { parse } from 'yaml';
import { productionPreflight, validateDeployment } from '../../scripts/verify-deployment.js';
import { environmentOptions } from '../../apps/api/dist/platform.js';

const template = parse(await readFile('infra/compose.production.yaml', 'utf8'), { merge: true });
const digest = `sha256:${'a'.repeat(64)}`;
function environment(): Record<string, string> {
  return {
    PLATFORM_API_IMAGE: digest, PLATFORM_PREVIEW_IMAGE: digest, PLATFORM_MINIO_IMAGE: digest,
    PLATFORM_DATABASE_URL: 'postgresql://api:private-api@postgres/zhinexus',
    PREVIEW_DATABASE_URL: 'postgresql://preview:private-preview@postgres/zhinexus',
    PLATFORM_S3_ENDPOINT: 'https://objects.example.com', PLATFORM_S3_BUCKET: 'private-assets',
    PLATFORM_S3_ACCESS_KEY: 'api-storage', PLATFORM_S3_SECRET_KEY: 'private-api-storage',
    PREVIEW_S3_ACCESS_KEY: 'preview-storage', PREVIEW_S3_SECRET_KEY: 'private-preview-storage',
    PLATFORM_OIDC_ISSUER: 'https://identity.example.com/realm', PLATFORM_OIDC_AUDIENCE: 'platform',
    PLATFORM_OIDC_JWKS_URI: 'https://identity.example.com/realm/keys',
    PLATFORM_OIDC_WEB_CLIENT_IDS: 'gallery', PLATFORM_OIDC_CLI_CLIENT_IDS: 'component-cli',
    PLATFORM_ACCESS_ADMINISTRATORS: JSON.stringify([{ issuer: 'https://identity.example.com/realm', subject: 'deployment-admin' }]),
    PLATFORM_ACCESS_OUTBOUND: JSON.stringify([{ hostname: 'identity.example.com', port: 443, networks: ['192.0.2.0/24'] }]),
    PLATFORM_ACCESS_INITIAL_OIDC: JSON.stringify({
      issuer: 'https://identity.example.com/realm', audience: 'platform', webClientId: 'gallery', cliClientId: 'component-cli',
      webRedirectUri: 'https://api.example.com/v1/auth/oidc/callback', cliRedirectUri: 'http://127.0.0.1:43129/callback',
      roleClaim: 'roles', roleMapping: { reader: 'reader', publisher: 'publisher', maintainer: 'maintainer' },
    }),
    PLATFORM_GALLERY_ORIGIN: 'https://gallery.example.com', PLATFORM_API_ORIGIN: 'https://api.example.com',
    PLATFORM_ADMIN_ORIGIN: 'https://admin.example.com',
    PLATFORM_PREVIEW_ORIGIN: 'https://preview.example-assets.net',
    PLATFORM_METRICS_TOKEN: 'm'.repeat(48), PLATFORM_REGISTRY_ORIGIN: 'https://registry.example.com',
    PLATFORM_REGISTRY_TOKEN: 'private-publishing-token', PLATFORM_EDGE_NETWORK: 'managed-edge',
    POSTGRES_PASSWORD_FILE: '/private/postgres', REGISTRY_USERS_FILE: '/private/registry',
    MINIO_USER_FILE: '/private/minio-user', MINIO_PASSWORD_FILE: '/private/minio-password',
  };
}

function localEnvironment(origins: Record<string, string> = {}): Record<string, string> {
  const env = { ...environment(), ...origins };
  const issuer = env.PLATFORM_API_ORIGIN + '/identity';
  const initial = { ...JSON.parse(env.PLATFORM_ACCESS_INITIAL_OIDC!), issuer,
    webRedirectUri: env.PLATFORM_API_ORIGIN + '/v1/auth/oidc/callback' };
  return {
    ...env,
    PLATFORM_IDENTITY_MODE: 'local', PLATFORM_SELF_MANAGED_ISSUER: issuer,
    PLATFORM_IDENTITY_AUDIENCE: initial.audience,
    PLATFORM_IDENTITY_WEB_CLIENT_ID: initial.webClientId, PLATFORM_IDENTITY_CLI_CLIENT_ID: initial.cliClientId,
    PLATFORM_IDENTITY_WEB_REDIRECT_URIS: initial.webRedirectUri, PLATFORM_IDENTITY_CLI_REDIRECT_URIS: initial.cliRedirectUri,
    PLATFORM_OIDC_ISSUER: issuer, PLATFORM_OIDC_JWKS_URI: issuer + '/jwks',
    PLATFORM_ACCESS_INITIAL_OIDC: JSON.stringify(initial),
    PLATFORM_ACCESS_ADMINISTRATORS: JSON.stringify([{ issuer, subject: 'deployment-admin' }]),
    PLATFORM_ACCESS_OUTBOUND: JSON.stringify([{ hostname: new URL(env.PLATFORM_API_ORIGIN!).hostname, port: 443, networks: ['10.20.0.0/24'] }]),
  };
}

it('accepts aligned local identity settings and keeps actual local login and HTTPS acceptance pending', () => {
  const env = localEnvironment();
  expect(validateDeployment(template, env)).toEqual([]);
  const report = productionPreflight(template, env);
  expect(report).toMatchObject({ environment: { status: 'passed' }, exitCode: 0, productionAcceptance: false });
  expect(report.pendingAcceptance).toContain('local-identity-login-revocation');
  expect(report.pendingAcceptance).toContain('production-dns-tls-browser-isolation');
  expect(report.pendingAcceptance).not.toContain('company-oidc-login-revocation');
});

it.each([undefined, '', 'keycloak'])('preserves external OIDC with identity mode %s and no local settings', mode => {
  const env = { ...environment(), PLATFORM_IDENTITY_MODE: mode };
  expect(validateDeployment(template, env)).toEqual([]);
  const report = productionPreflight(template, env);
  expect(report.exitCode).toBe(0);
  expect(report.missingVariables).toEqual([]);
  expect(report.pendingAcceptance).toContain('company-oidc-login-revocation');
});

it.each([undefined, '', 'keycloak'])('rejects accidentally enabling managed Keycloak through the local-only template (%s)', mode => {
  for (const issuer of ['https://identity.example.com/realms/company', '   ']) {
    const env = { ...environment(), PLATFORM_IDENTITY_MODE: mode, PLATFORM_SELF_MANAGED_ISSUER: issuer };
    expect(productionPreflight(template, env).exitCode).toBe(1);
    expect(validateDeployment(template, env)).toContain('PLATFORM_SELF_MANAGED_ISSUER requires local mode in this deployment template');
    expect(JSON.stringify(productionPreflight(template, env).environment.errors)).not.toContain(issuer);
  }
});

it.each(['api', 'worker'])('accepted external and local configurations also parse after Compose expansion for %s', service => {
  for (const env of [environment(), { ...environment(), PLATFORM_IDENTITY_MODE: '' }, localEnvironment()]) {
    expect(productionPreflight(template, env).exitCode).toBe(0);
    try {
      for (const key of Object.keys(process.env).filter(key => key.startsWith('PLATFORM_'))) vi.stubEnv(key, undefined);
      for (const [key, value] of Object.entries(template.services[service].environment)) {
        const expanded = String(value).replace(/\$\{([A-Z][A-Z0-9_]*):([-?])([^}]*)\}/g, (_match, variable, operator, fallback) => {
          if (env[variable]) return env[variable];
          if (operator === '?') throw new Error('Missing test environment variable ' + variable);
          return fallback;
        });
        vi.stubEnv(key, expanded);
      }
      const options = environmentOptions();
      if (env.PLATFORM_IDENTITY_MODE === 'local') expect(options.localIdentity?.issuer).toBe(env.PLATFORM_SELF_MANAGED_ISSUER);
      else { expect(options.localIdentity).toBeUndefined(); expect(options.managedAccounts).toBeUndefined(); }
    } finally { vi.unstubAllEnvs(); }
  }
});

it.each(['LOCAL', 'oidc', ' local ', ' '])('rejects unsupported identity mode %s', mode => {
  const report = productionPreflight(template, { ...environment(), PLATFORM_IDENTITY_MODE: mode });
  expect(report.environment.status).toBe('failed');
  expect(report.environment.errors).toContain('Invalid PLATFORM_IDENTITY_MODE');
  expect(report.exitCode).toBe(1);
});

it.each([
  'PLATFORM_SELF_MANAGED_ISSUER', 'PLATFORM_IDENTITY_AUDIENCE',
  'PLATFORM_IDENTITY_WEB_CLIENT_ID', 'PLATFORM_IDENTITY_CLI_CLIENT_ID',
  'PLATFORM_IDENTITY_WEB_REDIRECT_URIS', 'PLATFORM_IDENTITY_CLI_REDIRECT_URIS',
])('requires %s only when local identity is selected', key => {
  for (const value of [undefined, '', '   ']) {
    const env = { ...localEnvironment(), [key]: value };
    const report = productionPreflight(template, env);
    expect(report).toMatchObject({ environment: { status: 'unconfigured' }, exitCode: 2, productionAcceptance: false });
    expect(report.missingVariables).toContain(key);
    expect(validateDeployment(template, env)).toContain(`Missing ${key}`);
  }
});

it.each([
  ['PLATFORM_SELF_MANAGED_ISSUER', 'https://api.example.com/other-identity'],
  ['PLATFORM_SELF_MANAGED_ISSUER', 'https://api.example.com/identity/'],
  ['PLATFORM_OIDC_ISSUER', 'https://external.example.com/identity'],
  ['PLATFORM_OIDC_JWKS_URI', 'https://api.example.com/other-keys'],
  ['PLATFORM_OIDC_AUDIENCE', 'other-audience'],
  ['PLATFORM_IDENTITY_AUDIENCE', 'other-audience'],
  ['PLATFORM_OIDC_WEB_CLIENT_IDS', 'gallery,other-web'],
  ['PLATFORM_OIDC_CLI_CLIENT_IDS', 'other-cli'],
  ['PLATFORM_IDENTITY_WEB_CLIENT_ID', 'other-web'],
  ['PLATFORM_IDENTITY_CLI_CLIENT_ID', 'other-cli'],
  ['PLATFORM_IDENTITY_WEB_REDIRECT_URIS', 'https://gallery.example.com/v1/auth/oidc/callback'],
  ['PLATFORM_IDENTITY_WEB_REDIRECT_URIS', 'https://api.example.com/v1/auth/oidc/callback?return=private'],
  ['PLATFORM_IDENTITY_WEB_REDIRECT_URIS', 'https://api.example.com/v1/auth/oidc/callback,https://api.example.com/extra'],
  ['PLATFORM_IDENTITY_CLI_REDIRECT_URIS', 'http://127.0.0.1:43130/callback'],
  ['PLATFORM_IDENTITY_CLI_REDIRECT_URIS', 'http://localhost:43129/callback'],
  ['PLATFORM_IDENTITY_CLI_REDIRECT_URIS', 'http://127.0.0.1:*/callback'],
  ['PLATFORM_IDENTITY_CLI_REDIRECT_URIS', 'http://127.0.0.1:43129/callback,http://127.0.0.1:43130/callback'],
])('rejects local/bootstrap OIDC mismatch in %s (%s)', (key, value) => {
  const report = productionPreflight(template, { ...localEnvironment(), [key]: value });
  expect(report.environment.status).toBe('failed');
  expect(report.exitCode).toBe(1);
});

it.each([
  { issuer: 'https://external.example.com/identity' }, { audience: 'other-audience' },
  { webClientId: 'other-web' }, { cliClientId: 'other-cli' },
  { webRedirectUri: 'https://other.example.com/v1/auth/oidc/callback' },
  { cliRedirectUri: 'http://127.0.0.1:43130/callback' },
])('rejects a local initial OIDC mismatch: %j', change => {
  const env = localEnvironment();
  env.PLATFORM_ACCESS_INITIAL_OIDC = JSON.stringify({ ...JSON.parse(env.PLATFORM_ACCESS_INITIAL_OIDC!), ...change });
  expect(productionPreflight(template, env).exitCode).toBe(1);
});

it.each(['bad:client', 'x'.repeat(65)])('rejects consistently configured client IDs the local authorize endpoint cannot accept', client => {
  const env = localEnvironment();
  env.PLATFORM_IDENTITY_WEB_CLIENT_ID = env.PLATFORM_OIDC_WEB_CLIENT_IDS = client;
  env.PLATFORM_ACCESS_INITIAL_OIDC = JSON.stringify({ ...JSON.parse(env.PLATFORM_ACCESS_INITIAL_OIDC!), webClientId: client });
  expect(productionPreflight(template, env).exitCode).toBe(1);
});

const invalidLocalOrigins: Record<string, string>[] = [
  { PLATFORM_GALLERY_ORIGIN: 'http://gallery.example.com' },
  { PLATFORM_ADMIN_ORIGIN: 'http://admin.example.com' },
  { PLATFORM_API_ORIGIN: 'http://api.example.com' },
  { PLATFORM_GALLERY_ORIGIN: 'https://gallery.other.net' },
  { PLATFORM_ADMIN_ORIGIN: 'https://admin.other.net' },
  { PLATFORM_ADMIN_ORIGIN: 'https://admin.example.com.evil.net' },
  { PLATFORM_ADMIN_ORIGIN: 'https://admin.example.com/' },
  { PLATFORM_ADMIN_ORIGIN: 'https://private:credential@admin.example.com' },
  { PLATFORM_ADMIN_ORIGIN: 'https://*.example.com' },
  { PLATFORM_ADMIN_ORIGIN: 'https://api.example.com:8443' },
  { PLATFORM_GALLERY_ORIGIN: 'https://gallery.github.io', PLATFORM_API_ORIGIN: 'https://api.github.io', PLATFORM_ADMIN_ORIGIN: 'https://admin.github.io' },
  { PLATFORM_GALLERY_ORIGIN: 'https://a.co.uk', PLATFORM_API_ORIGIN: 'https://b.co.uk', PLATFORM_ADMIN_ORIGIN: 'https://c.co.uk' },
];
it.each(invalidLocalOrigins)('requires distinct same-site HTTPS local login hosts: %j', origins => {
  const report = productionPreflight(template, localEnvironment(origins));
  expect(report.environment.errors).toContain('Local identity requires distinct same-site HTTPS Gallery, API and admin hosts');
  expect(report.exitCode).toBe(1);
});

it('rejects same-IP local login even when the separate HTTPS preview-port configuration is valid', () => {
  const env = localEnvironment({ PLATFORM_PREVIEW_MODE: 'ip-port',
    PLATFORM_GALLERY_ORIGIN: 'https://192.0.2.13', PLATFORM_API_ORIGIN: 'https://192.0.2.13:8444',
    PLATFORM_ADMIN_ORIGIN: 'https://192.0.2.13:8445', PLATFORM_PREVIEW_ORIGIN: 'https://192.0.2.13:8443' });
  env.PLATFORM_ACCESS_OUTBOUND = JSON.stringify([{ hostname: '192.0.2.13', port: 8444, networks: ['192.0.2.13/32'] }]);
  const report = productionPreflight(template, env);
  expect(report.environment.errors).toContain('Local identity requires distinct same-site HTTPS Gallery, API and admin hosts');
  expect(report.environment.errors).not.toContain('Invalid preview origin or mode configuration');
  expect(report.exitCode).toBe(1);
});

it.each([
  { hostname: 'other.example.com', port: 443, networks: ['10.20.0.0/24'] },
  { hostname: '*.example.com', port: 443, networks: ['10.20.0.0/24'] },
  { hostname: 'api.example.com', port: 8443, networks: ['10.20.0.0/24'] },
  { hostname: 'api.example.com', port: 443, networks: [] },
  { hostname: 'api.example.com', port: 443, networks: ['10.20.0.0/99'] },
])('requires an exact outbound HTTPS rule with valid CIDRs for the local issuer: %j', rule => {
  const report = productionPreflight(template, { ...localEnvironment(), PLATFORM_ACCESS_OUTBOUND: JSON.stringify([rule]) });
  expect(report.exitCode).toBe(1);
});

it('does not leak local configuration values in validation errors or preflight output', () => {
  const secret = 'private-local-identity-value-never-log';
  for (const key of ['PLATFORM_IDENTITY_MODE', 'PLATFORM_SELF_MANAGED_ISSUER', 'PLATFORM_IDENTITY_AUDIENCE',
    'PLATFORM_IDENTITY_WEB_CLIENT_ID', 'PLATFORM_IDENTITY_CLI_CLIENT_ID', 'PLATFORM_IDENTITY_WEB_REDIRECT_URIS', 'PLATFORM_IDENTITY_CLI_REDIRECT_URIS']) {
    const env = { ...localEnvironment(), [key]: secret };
    const report = productionPreflight(template, env);
    expect(report.exitCode).toBe(1);
    expect(JSON.stringify(report)).not.toContain(secret);
    expect(validateDeployment(template, env).join('\n')).not.toContain(secret);
  }
});

it.each(['PLATFORM_ACCESS_ADMINISTRATORS', 'PLATFORM_ACCESS_OUTBOUND', 'PLATFORM_ACCESS_INITIAL_OIDC'])(
  'does not pass preparation when the Web login dependency %s is missing', async key => {
    for (const value of [undefined, '', '   ']) {
      const report = productionPreflight(template, { ...environment(), [key]: value });
      expect(report.environment.status).toBe('unconfigured');
      expect(report.missingVariables).toContain(key);
      expect(report.exitCode).toBe(2);
    }
    expect(validateDeployment(template, { ...environment(), [key]: undefined }).length).toBeGreaterThan(0);
  },
);

it('rejects malformed, empty or unusable Web login JSON without leaking its values', async () => {
  const secret = 'private-input-must-not-be-logged';
  for (const key of ['PLATFORM_ACCESS_ADMINISTRATORS', 'PLATFORM_ACCESS_OUTBOUND', 'PLATFORM_ACCESS_INITIAL_OIDC']) {
    for (const value of [secret, 'null', '{}', '[]']) {
      const report = productionPreflight(template, { ...environment(), [key]: value });
      expect(report.environment.status, `${key}: ${value}`).toBe('failed');
      expect(report.exitCode).toBe(1);
      expect(JSON.stringify(report)).not.toContain(secret);
      expect(report.productionAcceptance).toBe(false);
    }
  }
});

it('uses the service validators for Web callbacks, OIDC clients and outbound network rules', () => {
  const env = environment();
  const oidc = JSON.parse(env.PLATFORM_ACCESS_INITIAL_OIDC!);
  for (const change of [
    { PLATFORM_ACCESS_INITIAL_OIDC: JSON.stringify({ ...oidc, webRedirectUri: 'https://other.example.com/v1/auth/oidc/callback' }) },
    { PLATFORM_ACCESS_INITIAL_OIDC: JSON.stringify({ ...oidc, cliClientId: 'gallery' }) },
    { PLATFORM_ACCESS_INITIAL_OIDC: JSON.stringify({ ...oidc, issuer: 'http://identity.example.com/realm' }) },
    { PLATFORM_ACCESS_OUTBOUND: JSON.stringify([{ hostname: 'identity.example.com', port: 443, networks: ['192.0.2.0/999'] }]) },
    { PLATFORM_ACCESS_ADMINISTRATORS: JSON.stringify([{ issuer: 'http://identity.example.com/realm', subject: 'admin' }]) },
  ]) expect(validateDeployment(template, { ...env, ...change }).length).toBeGreaterThan(0);
});

it('rejects login rules that cannot reach the initial issuer or authorize its administrator', async () => {
  for (const change of [
    { PLATFORM_ACCESS_OUTBOUND: JSON.stringify([{ hostname: 'unrelated.example.com', port: 443, networks: ['192.0.2.0/24'] }]) },
    { PLATFORM_ACCESS_OUTBOUND: JSON.stringify([{ hostname: 'identity.example.com', port: 444, networks: ['192.0.2.0/24'] }]) },
    { PLATFORM_ACCESS_ADMINISTRATORS: JSON.stringify([{ issuer: 'https://other.example.com/realm', subject: 'deployment-admin' }]) },
  ]) {
    const report = productionPreflight(template, { ...environment(), ...change });
    expect(report.environment.status).toBe('failed');
    expect(report.exitCode).toBe(1);
  }
});

it('requires referenced Web client secrets to be explicitly injected into the API', async () => {
  const env = environment();
  env.PLATFORM_ACCESS_INITIAL_OIDC = JSON.stringify({ ...JSON.parse(env.PLATFORM_ACCESS_INITIAL_OIDC!), secretRef: 'WEB' });
  const secret = 'private-web-client-secret';
  for (const values of [env, { ...env, PLATFORM_OIDC_SECRET_WEB: secret }]) {
    const report = productionPreflight(template, values);
    expect(report.environment.status).toBe('failed');
    expect(report.exitCode).toBe(1);
    expect(JSON.stringify(report)).not.toContain(secret);
  }
  const injected = structuredClone(template);
  injected.services.api.environment.PLATFORM_OIDC_SECRET_WEB = '${PLATFORM_OIDC_SECRET_WEB:?Inject Web client secret}';
  expect(productionPreflight(injected, env).exitCode).toBe(2);
  expect(productionPreflight(injected, { ...env, PLATFORM_OIDC_SECRET_WEB: secret }).exitCode).toBe(0);
});

it('requires exact HTTPS admin origins in production', () => {
  for (const origin of ['http://127.0.0.1:5177', 'https://admin.example.com/', 'https://admin.example.com/path', 'https://*.example.com', 'https://user:password@admin.example.com']) {
    expect(validateDeployment(template, { ...environment(), PLATFORM_ADMIN_ORIGIN: origin })).toContain('Invalid PLATFORM_ADMIN_ORIGIN HTTPS origin');
  }
  const invalid = structuredClone(template);
  delete invalid.services.api.environment.PLATFORM_ADMIN_ORIGIN;
  expect(validateDeployment(invalid)).toContain('api: internal admin origin configuration required');
});

it('rejects identity configuration that the actual OIDC verifier cannot use', () => {
  expect(validateDeployment(template, environment())).toEqual([]);
  for (const change of [
    { PLATFORM_OIDC_WEB_CLIENT_IDS: 'gallery,gallery' },
    { PLATFORM_OIDC_CLI_CLIENT_IDS: 'gallery' },
    { PLATFORM_OIDC_WEB_CLIENT_IDS: ' , ' },
    { PLATFORM_OIDC_CLI_CLIENT_IDS: 'bad client' },
    { PLATFORM_OIDC_AUDIENCE: 'bad audience' },
    { PLATFORM_OIDC_ISSUER: ' https://identity.example.com/realm' },
    { PLATFORM_OIDC_JWKS_URI: 'https://identity.example.com\\keys' },
  ]) expect(validateDeployment(template, { ...environment(), ...change }).length).toBeGreaterThan(0);
});

it('rejects disguised endpoints and the same preview database role with a different password', () => {
  for (const change of [
    { PLATFORM_S3_ENDPOINT: ' https://objects.example.com' },
    { PLATFORM_REGISTRY_ORIGIN: 'https://registry.example.com\\private' },
    { PREVIEW_DATABASE_URL: 'postgresql://api:different-password@postgres/zhinexus' },
    { PLATFORM_DATABASE_URL: 'not-a-database-url' },
    { PLATFORM_S3_BUCKET: '   ' },
  ]) expect(validateDeployment(template, { ...environment(), ...change }).length).toBeGreaterThan(0);
});

it('rejects database URLs that override the role through a query parameter', () => {
  const result = validateDeployment(template, {
    ...environment(),
    PREVIEW_DATABASE_URL: 'postgresql://preview:different-password@postgres/zhinexus?user=api',
  });
  expect(result.length).toBeGreaterThan(0);
});

it('reports missing resources and valid preparation without ever asserting production acceptance', async () => {
  const missing = productionPreflight(template);
  expect(missing.exitCode).toBe(2);
  expect(missing.environment.status).toBe('unconfigured');
  expect(missing.productionAcceptance).toBe(false);
  expect(missing.pendingAcceptance).toContain('company-oidc-login-revocation');
  const prepared = productionPreflight(template, environment());
  expect(prepared.exitCode).toBe(0);
  expect(prepared.environment.status).toBe('passed');
  expect(prepared.productionAcceptance).toBe(false);
  expect(prepared.pendingAcceptance).toContain('production-dns-tls-browser-isolation');
});

it('keeps missing fields, malformed templates and invalid configuration out of success without leaking values', async () => {
  expect(productionPreflight(template, {}).exitCode).toBe(2);
  const secret = 'sensitive-value-that-must-not-leak';
  const broken = productionPreflight(template, { ...environment(), PLATFORM_OIDC_ISSUER: secret });
  expect(broken.exitCode).toBe(1);
  expect(JSON.stringify(broken)).not.toContain(secret);
  for (const bad of [null, {}, { services: { api: null } }]) {
    const report = productionPreflight(bad, environment());
    expect(report.exitCode).toBe(1);
    expect(report.template.status).toBe('failed');
  }
});

it('selects the opt-in same-IP HTTPS preview port in both services and preflight', async () => {
  for (const service of ['api', 'worker', 'preview-gateway']) {
    expect(template.services[service].environment.PLATFORM_PREVIEW_MODE).toBe('${PLATFORM_PREVIEW_MODE:-domain}');
  }
  const env = {
    ...environment(), PLATFORM_PREVIEW_MODE: 'ip-port',
    PLATFORM_GALLERY_ORIGIN: 'https://192.0.2.13', PLATFORM_API_ORIGIN: 'https://192.0.2.13:8444',
    PLATFORM_PREVIEW_ORIGIN: 'https://192.0.2.13:8443',
    PLATFORM_ACCESS_INITIAL_OIDC: JSON.stringify({ ...JSON.parse(environment().PLATFORM_ACCESS_INITIAL_OIDC!), webRedirectUri: 'https://192.0.2.13:8444/v1/auth/oidc/callback' }),
  };
  expect(validateDeployment(template, env)).toEqual([]);
  const result = productionPreflight(template, env);
  expect(result).toMatchObject({ previewMode: 'ip-port', productionAcceptance: false, exitCode: 0 });
  expect(result.pendingAcceptance).toContain('production-dns-tls-browser-isolation');
  const defaultMode = productionPreflight(template, { ...environment(), PLATFORM_PREVIEW_MODE: '' });
  expect(defaultMode).toMatchObject({ previewMode: 'domain', productionAcceptance: false, exitCode: 0 });
  for (const change of [
    { PLATFORM_PREVIEW_MODE: '' },
    { PLATFORM_PREVIEW_MODE: 'domain' },
    { PLATFORM_PREVIEW_MODE: 'unsupported' },
    { PLATFORM_PREVIEW_ORIGIN: 'https://192.0.2.13:8444' },
    { PLATFORM_PREVIEW_ORIGIN: 'https://192.0.2.13' },
    { PLATFORM_PREVIEW_ORIGIN: 'https://192.0.2.14:8443' },
    { PLATFORM_PREVIEW_ORIGIN: 'https://preview.example.net:8443' },
    { PLATFORM_PREVIEW_ORIGIN: 'http://192.0.2.13:8443' },
  ]) expect(validateDeployment(template, { ...env, ...change })).toContain('Invalid preview origin or mode configuration');
  expect(validateDeployment(template, { ...environment(), PLATFORM_PREVIEW_MODE: 'unsupported' }))
    .toContain('Invalid preview origin or mode configuration');
});
