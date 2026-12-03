import { createHash, randomBytes } from 'node:crypto';
import { Pool, type PoolClient } from 'pg';
import type { VariantRef } from '@company/contracts';
import { previewOriginFor, validatePreviewConfig, type PreviewConfig } from '@company/contracts/preview';
import { isLanHttpTrialPreview, isLoopbackDevPreview, type GatewayOptions } from './config.js';
import { PreviewStorage } from './storage.js';
import { PreviewDenied, resourcePath, resourceMime } from './path-policy.js';

const hash = (token: string) => createHash('sha256').update(token).digest('hex');
type Access = {
  variant_release_id: string;
  entry: 'preview' | 'playground';
  subject: string | null;
  origin: string;
  expires_at: Date;
  metadata: VariantRef;
  job_id: string;
  preview_generation: string;
  oidc_generation: string;
  account_version: string | null;
};
type SessionRow = Access & {
  account_enabled: boolean | null;
  account_current_version: string | null;
  active_preview_generation: string | null;
  active_gateway_generation: string | null;
  active_preview_config: Record<string, unknown> | null;
  active_oidc_generation: string | null;
};
type ActiveState = { config: PreviewConfig; previewGeneration: string; oidcGeneration: string };

/** A grant issued for a self-managed account stays valid only while that account version does. */
async function accountCurrent(sql: Pool | PoolClient, subject: string | null, version: string | null): Promise<boolean> {
  if (version === null) return true;
  if (subject === null) return false;
  const row = (await sql.query<{ version: string; enabled: boolean }>('SELECT version,enabled FROM managed_accounts WHERE platform_subject=$1', [subject])).rows[0];
  return !!row && row.enabled && row.version === version;
}

export type PreviewRuntimeDeps = {
  pool?: Pool;
  storage?: PreviewStorage;
};

export class PreviewRuntime {
  readonly config?: PreviewConfig;
  private readonly pool?: Pool;
  private readonly storage?: PreviewStorage;
  readonly deploymentId?: string;

  constructor(options: GatewayOptions, deps: PreviewRuntimeDeps = {}) {
    if (options.preview) {
      const loopbackDev = process.env.NODE_ENV !== 'production' && process.env.PLATFORM_BIND_HOST !== '0.0.0.0' && isLoopbackDevPreview(options.preview);
      const lanTrial = isLanHttpTrialPreview(options.preview);
      this.config = (loopbackDev || lanTrial) ? { ...options.preview } : validatePreviewConfig(options.preview);
    }
    this.deploymentId = options.deploymentId;
    if (deps.storage) {
      this.storage = deps.storage;
    } else if (options.storage) {
      this.storage = new PreviewStorage(options.storage, { maxInFlightBytes: options.maxInFlightBytes });
    }
    if (deps.pool) {
      this.pool = deps.pool;
    } else if (options.databaseUrl) {
      this.pool = new Pool({ connectionString: options.databaseUrl, max: 8, connectionTimeoutMillis: 5000, query_timeout: 15_000, statement_timeout: 15_000 });
      this.pool.on('error', () => {});
    }
  }

  private async syncGatewayGeneration(previewGeneration: string, gatewayGeneration: string | null): Promise<void> {
    if (!this.pool || gatewayGeneration === previewGeneration) return;
    await this.pool.query(
      "UPDATE access_active SET gateway_generation=generation WHERE section='preview' AND generation=$1 AND gateway_generation IS DISTINCT FROM generation",
      [previewGeneration],
    );
  }

  async currentConfig(sql: Pool | PoolClient | undefined = this.pool): Promise<ActiveState> {
    if (!sql || !this.config) throw new PreviewDenied();
    const states = (await sql.query<{ section: string; generation: string; gateway_generation: string | null; config: Record<string, unknown> | null }>(
      'SELECT a.section,a.generation,a.gateway_generation,r.config FROM access_active a LEFT JOIN access_revisions r ON r.id=a.active_revision_id ORDER BY a.section',
    )).rows;
    const preview = states.find(r => r.section === 'preview'), oidc = states.find(r => r.section === 'oidc');
    if (!preview || !oidc) throw new PreviewDenied();
    const config = preview.config ? validatePreviewConfig({ ...this.config, ...preview.config }) : this.config;
    if (sql === this.pool) await this.syncGatewayGeneration(preview.generation, preview.gateway_generation);
    return { config, previewGeneration: preview.generation, oidcGeneration: oidc.generation };
  }

  private origin(id: string, host: string | undefined, config: PreviewConfig): string {
    const origin = previewOriginFor(id, config);
    if (host !== new URL(origin).host) throw new PreviewDenied();
    return origin;
  }

  async redeem(token: string, host: string | undefined): Promise<{ token: string; expires: Date; entry: string; purpose: Access['entry']; config: PreviewConfig }> {
    if (!this.pool || !/^[A-Za-z0-9_-]{43}$/.test(token)) throw new PreviewDenied();
    const sql = await this.pool.connect();
    try {
      await sql.query('BEGIN');
      await sql.query('SELECT section FROM access_active ORDER BY section FOR SHARE');
      const current = await this.currentConfig(sql);
      const grant = (await sql.query<Access>(`SELECT g.*,vr.metadata FROM preview_grants g JOIN variant_releases vr ON vr.id=g.variant_release_id
        WHERE token_hash=$1 AND redeemed_at IS NULL AND revoked_at IS NULL AND expires_at>clock_timestamp()
          AND preview_can_read(g.variant_release_id,g.subject) AND (g.entry='preview' OR playground_materials_registered(g.variant_release_id))
          AND (
            (g.subject IS NULL AND cardinality(g.read_roles)=0)
            OR (g.subject IS NOT NULL AND EXISTS(SELECT 1 FROM unnest(g.read_roles) AS granted(read_role) WHERE NOT EXISTS(SELECT 1 FROM subject_role_restrictions r WHERE r.subject=g.subject AND r.role=granted.read_role)))
          ) FOR UPDATE OF g`, [hash(token)])).rows[0];
      if (!grant || grant.origin !== this.origin(grant.variant_release_id, host, current.config) || grant.preview_generation !== current.previewGeneration || (grant.subject !== null && grant.oidc_generation !== current.oidcGeneration)) throw new PreviewDenied();
      if (!await accountCurrent(sql, grant.subject, grant.account_version)) throw new PreviewDenied();
      const entry = grant.entry === 'playground' ? grant.metadata.codePlayground?.runnerEntry : grant.metadata.examples[0]?.previewEntry;
      if (!entry || resourcePath(`/${entry}`) !== entry) throw new PreviewDenied();
      const session = randomBytes(32).toString('base64url');
      await sql.query('UPDATE preview_grants SET redeemed_at=clock_timestamp() WHERE token_hash=$1', [hash(token)]);
      await sql.query('INSERT INTO preview_sessions(token_hash,grant_hash) VALUES ($1,$2)', [hash(session), hash(token)]);
      await sql.query('COMMIT');
      return { token: session, expires: grant.expires_at, entry, purpose: grant.entry, config: current.config };
    } catch (error) { await sql.query('ROLLBACK').catch(() => {}); throw error; }
    finally { sql.release(); }
  }

  private async verifySession(token: string, host: string | undefined): Promise<{ access: Access; current: ActiveState }> {
    if (!this.pool || !this.config) throw new PreviewDenied();
    const row = (await this.pool.query<SessionRow>(`WITH active AS (
        SELECT
          MAX(CASE WHEN a.section='preview' THEN a.generation END) AS active_preview_generation,
          MAX(CASE WHEN a.section='preview' THEN a.gateway_generation END) AS active_gateway_generation,
          (SELECT r.config FROM access_active ap LEFT JOIN access_revisions r ON r.id=ap.active_revision_id WHERE ap.section='preview') AS active_preview_config,
          MAX(CASE WHEN a.section='oidc' THEN a.generation END) AS active_oidc_generation
        FROM access_active a
        WHERE a.section IN ('preview', 'oidc')
      )
      SELECT g.*,vr.metadata,p.job_id,
        ma.enabled AS account_enabled, ma.version AS account_current_version,
        active.active_preview_generation, active.active_gateway_generation,
        active.active_preview_config, active.active_oidc_generation
      FROM preview_sessions s
      JOIN preview_grants g ON g.token_hash=s.grant_hash JOIN variant_releases vr ON vr.id=g.variant_release_id
      JOIN package_releases p ON p.id=vr.package_release_id
      LEFT JOIN managed_accounts ma ON g.account_version IS NOT NULL AND ma.platform_subject=g.subject
      CROSS JOIN active
      WHERE s.token_hash=$1 AND g.redeemed_at IS NOT NULL AND g.revoked_at IS NULL AND g.expires_at>clock_timestamp()
        AND preview_can_read(g.variant_release_id,g.subject) AND (g.entry='preview' OR playground_materials_registered(g.variant_release_id))
        AND (
          (g.subject IS NULL AND cardinality(g.read_roles)=0)
          OR (g.subject IS NOT NULL AND EXISTS(SELECT 1 FROM unnest(g.read_roles) AS granted(read_role) WHERE NOT EXISTS(SELECT 1 FROM subject_role_restrictions r WHERE r.subject=g.subject AND r.role=granted.read_role)))
        )`, [hash(token)])).rows[0];
    if (!row || !row.active_preview_generation || !row.active_oidc_generation) throw new PreviewDenied();
    const config = row.active_preview_config ? validatePreviewConfig({ ...this.config, ...row.active_preview_config }) : this.config;
    await this.syncGatewayGeneration(row.active_preview_generation, row.active_gateway_generation);
    if (row.origin !== this.origin(row.variant_release_id, host, config) || row.preview_generation !== row.active_preview_generation || (row.subject !== null && row.oidc_generation !== row.active_oidc_generation)) {
      throw new PreviewDenied();
    }
    if (row.account_version !== null && (row.subject === null || !row.account_enabled || row.account_current_version !== row.account_version)) {
      throw new PreviewDenied();
    }
    return {
      access: row,
      current: { config, previewGeneration: row.active_preview_generation, oidcGeneration: row.active_oidc_generation },
    };
  }

  async resource(path: string, token: string, host: string | undefined, signal?: AbortSignal): Promise<{ bytes: Buffer; mime: string; entry: Access['entry']; config: PreviewConfig }> {
    const before = await this.verifySession(token, host);
    const files = before.access.entry === 'playground' ? before.access.metadata.codePlayground?.runnerFiles : before.access.metadata.examples.flatMap(example => example.previewFiles);
    const ref = files?.find(file => file.path === path);
    if (!ref || !this.pool || !this.storage) throw new PreviewDenied();
    const mime = resourceMime(path);
    const stored = (await this.pool.query('SELECT object_key,bytes,sha256 FROM release_artifacts WHERE job_id=$1 AND path=$2', [before.access.job_id, path])).rows[0];
    if (!stored || stored.object_key !== `releases/${before.access.job_id}/${path}` || Number(stored.bytes) !== ref.bytes || stored.sha256 !== ref.sha256) throw new PreviewDenied();
    const bytes = await this.storage.read(stored.object_key, ref, signal);
    const after = await this.verifySession(token, host);
    if (after.current.previewGeneration !== before.access.preview_generation || (before.access.subject !== null && after.current.oidcGeneration !== before.access.oidc_generation)) {
      throw new PreviewDenied();
    }
    return { bytes, mime, entry: after.access.entry, config: after.current.config };
  }

  async onApplicationShutdown(): Promise<void> { this.storage?.close(); await this.pool?.end(); }

  async recordFailure(host: string | undefined, requestId: string, denied: boolean): Promise<void> {
    if (!this.pool) return;
    let target = 'preview';
    const id = /^r-([a-f0-9-]{36})\./.exec(host ?? '')?.[1];
    try { if (id && this.config) { this.origin(id, host, this.config); target = id; } } catch { /* Never log an untrusted Host. */ }
    await this.pool.query('INSERT INTO audit_events(event,target_id,request_id,data) VALUES ($1,$2,$3,$4)',
      [denied ? 'PREVIEW_DENIED' : 'PREVIEW_UNAVAILABLE', target, requestId, '{}']).catch(() => {});
  }
}
