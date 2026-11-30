import { randomUUID } from 'node:crypto';
import { canonicalJson } from '@company/contracts';
import type { Database } from '../db/database.js';
import { audit, requireComponents, uuid, type RequestContext } from '../db/access.js';
import { PlatformError } from '../errors.js';
import {
  EXACT_SEMVER_RE,
  SHA256_RE,
  SRI_RE,
  isCleanHttpsRegistryUrl,
  isPlainObject,
  sha256Hex,
  validateProbeEvidencePayload,
} from './evidence-validator.js';
import { verifyEvidenceAgainstRelease } from './matrix-verifier.js';

export { isCleanHttpsRegistryUrl };

export class CompatibilityService {
  constructor(private readonly db: Database) {}

  async accept(variantReleaseId: string, input: unknown, context: RequestContext) {
    const id = uuid(variantReleaseId);
    if (!isPlainObject(input)) throw new PlatformError('INVALID_SCHEMA');

    const packageSha256 = typeof input.packageSha256 === 'string' ? input.packageSha256 : '';
    const reason = typeof input.reason === 'string' ? input.reason.trim() : '';
    if (!SHA256_RE.test(packageSha256) || !reason || reason.length > 2000) {
      throw new PlatformError('INVALID_SCHEMA');
    }

    if (!isPlainObject(input.candidate)) throw new PlatformError('INVALID_SCHEMA');
    const candVersion = typeof input.candidate.version === 'string' ? input.candidate.version.trim() : '';
    const candIntegrity = typeof input.candidate.integrity === 'string' ? input.candidate.integrity.trim() : '';
    const candSource = typeof input.candidate.source === 'string' ? input.candidate.source.trim() : '';
    if (!EXACT_SEMVER_RE.test(candVersion) || !SRI_RE.test(candIntegrity) || !isCleanHttpsRegistryUrl(candSource)) {
      throw new PlatformError('INVALID_SCHEMA');
    }

    const evidence = validateProbeEvidencePayload(input.evidence);
    if (!evidence) {
      throw new PlatformError('INVALID_SCHEMA');
    }

    return this.db.transaction(async (client) => {
      const row = (
        await client.query<{
          id: string;
          variant_id: string;
          component_id: string;
          framework: 'vue' | 'react';
          package_release_id: string;
          package_name: string;
          package_version: string;
          package_sha256: string;
          availability: string;
          pkg_state: string;
          job_state: string;
          manifest: unknown;
        }>(
          `SELECT vr.id, vr.variant_id, v.component_id, v.framework, pr.id AS package_release_id,
                  pr.name AS package_name, pr.version AS package_version, pr.sha256 AS package_sha256,
                  vr.availability, pr.state AS pkg_state, rj.state AS job_state, rj.manifest
             FROM variant_releases vr
             JOIN variants v ON v.id = vr.variant_id
             JOIN package_releases pr ON pr.id = vr.package_release_id
             JOIN release_jobs rj ON rj.id = pr.job_id
            WHERE vr.id = $1
            FOR UPDATE OF vr`,
          [id],
        )
      ).rows[0];

      if (!row) throw new PlatformError('NOT_FOUND');
      await requireComponents(client, context.principal.subject, [row.component_id], true);
      if (row.availability !== 'Ready' || row.pkg_state !== 'READY' || row.job_state !== 'READY') {
        throw new PlatformError('CONFLICT');
      }

      if (packageSha256 !== row.package_sha256) {
        throw new PlatformError('DIGEST_MISMATCH');
      }

      const targetCombo = await verifyEvidenceAgainstRelease(
        evidence,
        { version: candVersion, integrity: candIntegrity, source: candSource },
        row,
      );

      const existing = await client.query(
        'SELECT 1 FROM compatibility_evidences WHERE variant_release_id=$1 AND echarts_version=$2',
        [row.id, candVersion],
      );
      if (existing.rowCount) {
        throw new PlatformError('CONFLICT');
      }

      const compatibilityId = randomUUID();
      const evidenceSha256 = sha256Hex(canonicalJson(input.evidence));

      const inserted = (
        await client.query<{ created_at: Date }>(
          `INSERT INTO compatibility_evidences (
             id, variant_release_id, package_release_id, package_name, package_version, package_sha256,
             framework, framework_version, echarts_version, candidate_integrity, candidate_source,
             status, evidence, evidence_sha256, reason, subject
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'passed',$12,$13,$14,$15)
           RETURNING created_at`,
          [
            compatibilityId,
            row.id,
            row.package_release_id,
            row.package_name,
            row.package_version,
            row.package_sha256,
            row.framework,
            targetCombo.frameworkVersion,
            candVersion,
            candIntegrity,
            candSource,
            JSON.stringify(input.evidence),
            evidenceSha256,
            reason,
            context.principal.subject,
          ],
        )
      ).rows[0]!;

      await audit(
        client,
        context.principal.subject,
        'COMPATIBILITY_ACCEPTED',
        compatibilityId,
        {
          variantReleaseId: row.id,
          variantId: row.variant_id,
          echartsVersion: candVersion,
          packageSha256: row.package_sha256,
          candidateIntegrity: candIntegrity,
          evidenceSha256,
        },
        context.requestId,
      );

      return {
        compatibilityId,
        variantReleaseId: row.id,
        variantId: row.variant_id,
        packageName: row.package_name,
        packageVersion: row.package_version,
        packageSha256: row.package_sha256,
        framework: row.framework,
        frameworkVersion: targetCombo.frameworkVersion,
        echartsVersion: candVersion,
        candidateIntegrity: candIntegrity,
        candidateSource: candSource,
        status: 'passed' as const,
        evidenceSha256,
        reason,
        subject: context.principal.subject,
        createdAt: inserted.created_at.toISOString(),
      };
    });
  }

  async list(variantReleaseId: string, subject: string | null = null, roles: readonly string[] = []) {
    const id = uuid(variantReleaseId);
    const release = (
      await this.db.query<{ id: string; component_id: string }>(
        `SELECT vr.id, v.component_id
           FROM variant_releases vr
           JOIN variants v ON v.id = vr.variant_id
           JOIN components c ON c.id = v.component_id
           JOIN package_releases p ON p.id = vr.package_release_id
           JOIN release_jobs j ON j.id = p.job_id
          WHERE vr.id = $1 AND p.state = 'READY' AND j.state = 'READY'
            AND vr.availability IN ('Ready', 'DEPRECATED')
            AND catalog_can_read(c.id, $2)`,
        [id, subject],
      )
    ).rows[0];
    if (!release) throw new PlatformError('NOT_FOUND', [], subject !== null);

    let includeAuditFields = false;
    if (subject !== null && roles.includes('maintainer')) {
      const perm = await this.db.query(
        'SELECT 1 FROM component_permissions WHERE subject=$1 AND component_id=$2 AND can_maintain=true',
        [subject, release.component_id],
      );
      includeAuditFields = Boolean(perm.rowCount);
    }

    const rows = (
      await this.db.query<{
        id: string;
        variant_release_id: string;
        package_name: string;
        package_version: string;
        package_sha256: string;
        framework: 'vue' | 'react';
        framework_version: string;
        echarts_version: string;
        candidate_integrity: string;
        candidate_source: string;
        status: 'passed';
        evidence_sha256: string;
        reason: string;
        subject: string;
        created_at: Date;
      }>(
        `SELECT id, variant_release_id, package_name, package_version, package_sha256,
                framework, framework_version, echarts_version, candidate_integrity, candidate_source,
                status, evidence_sha256, reason, subject, created_at
           FROM compatibility_evidences
          WHERE variant_release_id = $1
          ORDER BY created_at DESC`,
        [id],
      )
    ).rows;

    return {
      variantReleaseId: id,
      items: rows.map((r) => {
        const base = {
          compatibilityId: r.id,
          variantReleaseId: r.variant_release_id,
          packageName: r.package_name,
          packageVersion: r.package_version,
          packageSha256: r.package_sha256,
          framework: r.framework,
          frameworkVersion: r.framework_version,
          echartsVersion: r.echarts_version,
          candidateIntegrity: r.candidate_integrity,
          candidateSource: r.candidate_source,
          status: r.status,
          evidenceSha256: r.evidence_sha256,
          createdAt: r.created_at.toISOString(),
        };
        return includeAuditFields ? { ...base, reason: r.reason, subject: r.subject } : base;
      }),
    };
  }
}
