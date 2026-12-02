import type { ArtifactRef, Framework, PackageRef, ReleaseManifestV1, ValidationResult, VariantRef } from './release-manifest.js';
import type { ApiError } from './errors.js';
import type { CheckReportV1 } from './reports.js';
import { API_ERROR_CODES, CONTRACT_ERROR_CODES } from './errors.js';
import { array, artifactPath, choice, exactVersion, hash, integer, object, text, timestamp, validateSchema } from './schema.js';
import type { Schema } from './schema.js';
import { artifactSchema, manifestSchema, packageSchema, variantSchema, reportSchema } from './schemas.js';
import { validateManifest } from './validation.js';
import type { ManifestValidationContext } from './validation.js';

export const RELEASE_STATES = ['UPLOADING', 'VALIDATING', 'PENDING', 'PUBLISHING', 'READY', 'REJECTED', 'RETRY_WAIT', 'CONFLICT'] as const;
export const PUBLISHING_CHECKPOINTS = ['FINALIZE_OBJECTS', 'ENSURE_PACKAGES', 'REGISTER_ASSETS', 'CHECK_AVAILABILITY', 'READY_TX'] as const;
export type ReleaseState = typeof RELEASE_STATES[number];
export type PublishingCheckpoint = typeof PUBLISHING_CHECKPOINTS[number];
export type PublicVariantSummary = { variantReleaseId: string; variantId: string; framework: Framework; packageName: string; packageVersion: string };
export type AcceptedCompatibilityRecord = {
  compatibilityId: string; variantReleaseId: string; packageName: string; packageVersion: string;
  packageSha256: string; framework: Framework; frameworkVersion: string; echartsVersion: string;
  candidateIntegrity: string; candidateSource: string; status: 'passed'; evidenceSha256: string; createdAt: string;
};
export type ApiMessages = {
  renewTokenResponse: { accessToken: string; expiresIn: number };
  createUploadRequest: { manifestDigest: string; files: ArtifactRef[] };
  refreshUploadRequest: { manifestDigest: string };
  createUploadResponse: { uploadSessionId: string; files: { path: string; uploadUrl: string; expiresAt: string; multipart?: { uploadId: string; partSize: number; parts: { partNumber: number; uploadUrl: string; expiresAt: string }[] } }[] };
  completeUploadRequest: { parts: { path: string; partNumber: number; etag: string }[] };
  completeUploadResponse: { status: 'complete'; verifiedFiles: ArtifactRef[] };
  createReleaseRequest: { uploadSessionId: string; manifest: ReleaseManifestV1 };
  createReleaseResponse: { jobId: string; state: ReleaseState };
  releaseJobResponse: { state: ReleaseState; stage: ReleaseState | PublishingCheckpoint; attempt: number; lastError?: ApiError; missingArtifacts: string[]; pollAfterMs: number; baselineCandidates?: { screenshotId: string; sourceScreenshotId: string; variantId: string; exampleId: string; environmentKey: string }[] };
  retryReleaseResponse: { jobId: string; state: ReleaseState };
  componentsQuery: { framework?: Framework; category?: string; query?: string; page?: number; pageSize?: number };
  componentsResponse: { items: { componentId: string; variants: PublicVariantSummary[] }[]; page: number; pageSize: number; total: number };
  variantReleaseResponse: { channel?: 'cli' | 'web'; variantReleaseId: string; variant: VariantRef; package: PackageRef; availability: 'Ready' | 'DEPRECATED'; reportSource: 'local-automatic' | 'manual-upload' | 'none'; baselineStatus: 'unconfirmed' | 'accepted' | 'incompatible'; indexStatus: 'pending' | 'indexed' | 'failed'; isPublic?: boolean; deprecatedReason?: string; baselineHeads?: { exampleId: string; environmentKey: string; revisionId: string; screenshotId: string }[] };
  variantReportsResponse: { variantReleaseId: string; reports: CheckReportV1[] };
  createBaselineRequest: { variantId: string; exampleId: string; environmentKey: string; screenshotId: string; reason: string; expectedRevision?: string };
  createBaselineResponse: { revisionId: string };
  /** Shape only. Evidence remains untrusted until the compatibility service checks the release and execution details. */
  createCompatibilityRequest: { packageSha256: string; reason: string; candidate: { version: string; integrity: string; source: string }; evidence: Record<string, unknown> };
  createCompatibilityResponse: AcceptedCompatibilityRecord & { variantId: string; reason: string; subject: string };
  variantCompatibilityResponse: { variantReleaseId: string; items: AcceptedCompatibilityRecord[] };
  myVariantCompatibilityResponse: { variantReleaseId: string; items: (AcceptedCompatibilityRecord & { reason?: string; subject?: string })[] };
  deprecateRequest: { reason: string };
  deprecateResponse: { variantReleaseId: string; status: 'DEPRECATED' };
  previewGrantRequest: { variantReleaseId: string; entry?: 'preview' | 'playground' };
  previewGrantResponse: { bootstrapUrl: string; expiresAt: string; mode?: 'domain' | 'ip-port' };
  error: ApiError;
};
const identifier: Schema = { ...text, maxLength: 128, pattern: '^[A-Za-z0-9][A-Za-z0-9._-]*$' };
const url: Schema = { ...text, pattern: '^https?://[^\\s]+$' };
const release = object({ jobId: identifier, state: choice(...RELEASE_STATES) });
const issue = object({ code: choice(...CONTRACT_ERROR_CODES), path: { type: 'string', pattern: '^(?:/.*)?$' }, message: text });
const error = object({ code: choice(...API_ERROR_CODES), message: text, details: array(issue), requestId: identifier });
const compatibilityFields = {
  compatibilityId: identifier, variantReleaseId: identifier, packageName: packageSchema.properties!.name!,
  packageVersion: exactVersion, packageSha256: hash, framework: choice('vue', 'react'), frameworkVersion: exactVersion,
  echartsVersion: exactVersion, candidateIntegrity: text, candidateSource: url,
  status: choice('passed'), evidenceSha256: hash, createdAt: timestamp,
};
const schemas: Record<keyof ApiMessages, Schema> = {
  renewTokenResponse: object({ accessToken: { ...text, maxLength: 16384, pattern: '^[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+$' }, expiresIn: integer(1) }),
  createUploadRequest: object({ manifestDigest: hash, files: array(artifactSchema, 1) }),
  refreshUploadRequest: object({ manifestDigest: hash }),
  createUploadResponse: object({ uploadSessionId: identifier, files: array(object({ path: artifactPath, uploadUrl: url, expiresAt: timestamp, multipart: object({ uploadId: text, partSize: integer(5242880), parts: array(object({ partNumber: integer(1, 10000), uploadUrl: url, expiresAt: timestamp }), 1) }) }, ['multipart']), 1) }),
  completeUploadRequest: object({ parts: array(object({ path: artifactPath, partNumber: integer(1), etag: text })) }),
  completeUploadResponse: object({ status: { type: 'string', const: 'complete' }, verifiedFiles: array(artifactSchema, 1) }),
  createReleaseRequest: object({ uploadSessionId: identifier, manifest: manifestSchema }),
  createReleaseResponse: release,
  releaseJobResponse: object({ state: choice(...RELEASE_STATES), stage: choice(...RELEASE_STATES, ...PUBLISHING_CHECKPOINTS), attempt: integer(), lastError: error, missingArtifacts: array(artifactPath), pollAfterMs: integer(1), baselineCandidates: array(object({ screenshotId: identifier, sourceScreenshotId: identifier, variantId: identifier, exampleId: identifier, environmentKey: hash })) }, ['lastError', 'baselineCandidates']),
  retryReleaseResponse: release,
  componentsQuery: object({ framework: choice('vue', 'react'), category: text, query: text, page: integer(1), pageSize: integer(1, 100) }, ['framework', 'category', 'query', 'page', 'pageSize']),
  componentsResponse: object({ items: array(object({ componentId: identifier, variants: array(object({ variantReleaseId: identifier, variantId: identifier, framework: choice('vue', 'react'), packageName: packageSchema.properties!.name!, packageVersion: packageSchema.properties!.version! }), 1) })), page: integer(1), pageSize: integer(1, 100), total: integer() }),
  variantReleaseResponse: object({ channel: choice('cli','web'), variantReleaseId: identifier, variant: variantSchema, package: packageSchema, availability: choice('Ready', 'DEPRECATED'), reportSource: choice('local-automatic', 'manual-upload', 'none'), baselineStatus: choice('unconfirmed', 'accepted', 'incompatible'), indexStatus: choice('pending', 'indexed', 'failed'), isPublic: { type: 'boolean' }, deprecatedReason: text, baselineHeads: array(object({ exampleId: identifier, environmentKey: hash, revisionId: identifier, screenshotId: identifier })) }, ['channel', 'isPublic', 'deprecatedReason', 'baselineHeads']),
  variantReportsResponse: object({ variantReleaseId: identifier, reports: array(reportSchema) }),
  createBaselineRequest: object({ variantId: identifier, exampleId: identifier, environmentKey: hash, screenshotId: identifier, reason: text, expectedRevision: identifier }, ['expectedRevision']),
  createBaselineResponse: object({ revisionId: identifier }),
  createCompatibilityRequest: object({ packageSha256: hash, reason: { ...text, maxLength: 2000 }, candidate: object({ version: exactVersion, integrity: text, source: url }), evidence: { type: 'object', additionalProperties: true } }),
  createCompatibilityResponse: object({ ...compatibilityFields, variantId: identifier, reason: text, subject: text }),
  variantCompatibilityResponse: object({ variantReleaseId: identifier, items: array(object(compatibilityFields)) }),
  myVariantCompatibilityResponse: object({ variantReleaseId: identifier, items: array(object({ ...compatibilityFields, reason: text, subject: text }, ['reason', 'subject'])) }),
  deprecateRequest: object({ reason: text }),
  deprecateResponse: object({ variantReleaseId: identifier, status: { type: 'string', const: 'DEPRECATED' } }),
  previewGrantRequest: object({ variantReleaseId: identifier, entry: choice('preview', 'playground') }, ['entry']),
  previewGrantResponse: object({ bootstrapUrl: url, expiresAt: timestamp, mode: choice('domain', 'ip-port') }, ['mode']),
  error,
};
export const API_SCHEMAS: Record<string, Schema> = Object.fromEntries(Object.entries(schemas).map(([name, schema]) => [`api-${name}-v1`, { $schema: 'https://json-schema.org/draft/2020-12/schema', title: name, ...schema }]));

/** Request/response shape validation; authentication, role checks and storage state belong to T05/T06. */
export function validateApiMessage<K extends keyof ApiMessages>(name: K, input: unknown, context: ManifestValidationContext = {}): ValidationResult<ApiMessages[K]> {
  if (!Object.hasOwn(schemas, name)) return { ok: false, issues: [{ code: 'INVALID_SCHEMA', path: '', message: 'Unknown API contract' }] };
  const result = validateSchema<ApiMessages[K]>(schemas[name], input);
  if (!result.ok) return result;
  if (name === 'createCompatibilityRequest') {
    const source = (result.value as ApiMessages['createCompatibilityRequest']).candidate.source;
    try {
      const parsed = new URL(source);
      if (parsed.protocol !== 'https:' || parsed.username || parsed.password || /[\s\\?#\u0000-\u001f\u007f]/u.test(source)) throw new Error();
    } catch { return { ok: false, issues: [{ code: 'INVALID_SCHEMA', path: '/candidate/source', message: 'Expected HTTPS registry URL without credentials, query or fragment' }] }; }
  }
  if (name === 'createReleaseRequest') {
    const manifest = validateManifest((result.value as ApiMessages['createReleaseRequest']).manifest, context);
    if (!manifest.ok) return { ok: false, issues: manifest.issues.map(issue => ({ ...issue, path: `/manifest${issue.path}` })) };
  }
  return result;
}
