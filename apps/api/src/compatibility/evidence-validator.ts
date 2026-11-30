import { createHash } from 'node:crypto';
import type { EnvironmentV1 } from '@company/contracts';

export const SHA256_RE = /^[a-f0-9]{64}$/;
export const SRI_RE = /^sha(?:256|384|512)-[A-Za-z0-9+/=]{16,}$/;
export const EXACT_SEMVER_RE =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;
const VALID_DIMENSIONS = new Set(['passed', 'failed', 'not-run']);
export const REQUIRED_PRESENTATIONS = ['light-canvas', 'dark-canvas', 'light-svg', 'dark-svg'] as const;
export const PRESENTATION_TO_ENV: Record<
  string,
  { theme: 'light' | 'dark'; renderer: 'canvas' | 'svg'; canvases: number; svgs: number }
> = {
  'light-canvas': { theme: 'light', renderer: 'canvas', canvases: 1, svgs: 0 },
  'dark-canvas': { theme: 'dark', renderer: 'canvas', canvases: 1, svgs: 0 },
  'light-svg': { theme: 'light', renderer: 'svg', canvases: 0, svgs: 1 },
  'dark-svg': { theme: 'dark', renderer: 'svg', canvases: 0, svgs: 1 },
};
const REQUIRED_CHECK_NAMES = ['single-instance', 'no-page-error', 'series-match', 'renderer-match'] as const;
const REQUIRED_CHECK_SET = new Set<string>(REQUIRED_CHECK_NAMES);

export const EXPECTED_FIRST_CLICK: Record<string, { seriesId: string; dataIndex: number; value: unknown[]; nativeType: string }> = {
  line: { seriesId: 'revenue', dataIndex: 0, value: ['周一', 120], nativeType: 'click' },
  bar: { seriesId: 'revenue', dataIndex: 0, value: ['周一', 120], nativeType: 'click' },
  pie: { seriesId: 'share', dataIndex: 0, value: ['搜索', 120], nativeType: 'click' },
  scatter: { seriesId: 'revenue', dataIndex: 0, value: [1, 120], nativeType: 'click' },
  'trend-card': { seriesId: 'active', dataIndex: 0, value: ['周一', 120], nativeType: 'click' },
  ranking: { seriesId: 'hot', dataIndex: 0, value: ['柱状图', 180], nativeType: 'click' },
  proportion: { seriesId: 'source', dataIndex: 0, value: ['搜索', 120], nativeType: 'click' },
};

export type FontFingerprint = {
  stack: string;
  families: Array<{ family: string; available: boolean; advances: number[] }>;
  loadedFonts: string[];
};

export type BrowserRun = {
  component: string;
  presentation: string;
  environment: EnvironmentV1;
  environmentKey: string;
  environmentAudit: {
    projection: unknown;
    canonical: string;
    fontDigest?: string;
    fontFingerprint: FontFingerprint;
  };
  hostCount: number;
  appliedPresentation: { canvases: number; svgs: number };
  pageErrors: unknown[];
  checks: Array<{ name: string; status: string }>;
  clickError: unknown;
  click: unknown[];
  screenshot: { file?: string; bytes: number; sha256: string };
};

export type ValidatedProbeEvidence = {
  schemaVersion: 1;
  kind: 'a-t10-sdk-probe';
  probe: {
    platform: string;
    node: string;
    browserRevision: string;
    fontDigestSource: 'measured';
    fontDigest: string;
  };
  bundle: {
    version: string;
    packages: Array<{ name: string; version: string; sha256: string; bytes: number }>;
    variants: Array<{ variantId: string }>;
  };
  candidate: {
    version: string;
    integrity: string;
    source: string;
    integrityVerified: boolean;
    consumerSources: Array<{
      framework: string;
      verified: boolean;
      reason: string | null;
      resolved: string;
      version: string;
      integrity: string;
    }>;
  };
  combinations: Array<{
    framework: 'vue' | 'react';
    frameworkVersion: string;
    echartsVersion: string;
    baselineEchartsVersion?: string;
    consumer: {
      peerMode: string;
      resolved: Record<string, string | null>;
    };
    dimensions: { typecheck: string; runtime: string; interaction: string; visual: string };
    failures: Array<{ dimension?: string; reason?: string; detail?: string }>;
    evidence: {
      typecheck: Array<{ resolution: string; exitCode: number }>;
      build: { exitCode: number };
      ssrImport: { exitCode: number; windowDefined: boolean; documentDefined: boolean };
      lifecycle: {
        component: string;
        status: string;
        before: { hasHost: boolean; hasInstance: boolean };
        disposed: { aliveBeforeUnmount: boolean; staleInstanceAlive: boolean };
        after: { canvases: number; svgs: number; checks: Array<{ name: string; status: string }> };
        pageErrors: unknown[];
      };
      browser: BrowserRun[];
      visual: Array<{
        component: string;
        presentation: string;
        result: string;
        environmentKey?: string;
        screenshotSha256?: string;
        sha256?: string;
        bytes?: number;
      }>;
    };
  }>;
  policy: {
    peerSatisfied: boolean;
    hasDualFrameworkCoverage: boolean;
    supportedRangeUnchanged?: boolean;
    requiresVisualBaselineConfirmation: boolean;
    candidateIntegrityVerified?: boolean;
  };
  recommendation: string;
  uncovered: string[];
};

export function isPlainObject(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

export function sha256Hex(input: string | Buffer): string {
  return createHash('sha256').update(input).digest('hex');
}

export function hasExactPassedChecks(checks: Array<{ name: string; status: string }>): boolean {
  if (checks.length !== REQUIRED_CHECK_NAMES.length) return false;
  const seen = new Set<string>();
  for (const ch of checks) {
    if (ch.status !== 'passed' || !REQUIRED_CHECK_SET.has(ch.name) || seen.has(ch.name)) {
      return false;
    }
    seen.add(ch.name);
  }
  return seen.size === REQUIRED_CHECK_NAMES.length;
}

export function isCleanHttpsRegistryUrl(raw: string): boolean {
  if (!raw || /\s/.test(raw) || raw.includes('\\') || raw.includes('?') || raw.includes('#')) {
    return false;
  }
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password || parsed.search || parsed.hash) return false;
    return true;
  } catch {
    return false;
  }
}

export function validateProbeEvidencePayload(raw: unknown): ValidatedProbeEvidence | null {
  if (!isPlainObject(raw)) return null;
  if (raw.schemaVersion !== 1 || raw.kind !== 'a-t10-sdk-probe') return null;

  if (!isPlainObject(raw.probe)) return null;
  const probe = raw.probe;
  if (
    typeof probe.platform !== 'string' ||
    !probe.platform ||
    typeof probe.node !== 'string' ||
    !probe.node ||
    typeof probe.browserRevision !== 'string' ||
    !probe.browserRevision ||
    probe.fontDigestSource !== 'measured' ||
    typeof probe.fontDigest !== 'string' ||
    !SHA256_RE.test(probe.fontDigest)
  ) {
    return null;
  }

  if (
    !isPlainObject(raw.bundle) ||
    typeof raw.bundle.version !== 'string' ||
    !Array.isArray(raw.bundle.packages) ||
    raw.bundle.packages.length === 0
  ) {
    return null;
  }
  for (const pkg of raw.bundle.packages) {
    if (
      !isPlainObject(pkg) ||
      typeof pkg.name !== 'string' ||
      !pkg.name ||
      typeof pkg.version !== 'string' ||
      !pkg.version ||
      typeof pkg.sha256 !== 'string' ||
      !SHA256_RE.test(pkg.sha256) ||
      typeof pkg.bytes !== 'number' ||
      !Number.isFinite(pkg.bytes) ||
      pkg.bytes < 0
    ) {
      return null;
    }
  }
  if (!Array.isArray(raw.bundle.variants) || raw.bundle.variants.length === 0) return null;
  for (const v of raw.bundle.variants) {
    if (!isPlainObject(v) || typeof v.variantId !== 'string' || !v.variantId) return null;
  }

  if (
    !isPlainObject(raw.candidate) ||
    typeof raw.candidate.version !== 'string' ||
    !EXACT_SEMVER_RE.test(raw.candidate.version) ||
    typeof raw.candidate.integrity !== 'string' ||
    !SRI_RE.test(raw.candidate.integrity) ||
    typeof raw.candidate.source !== 'string' ||
    !raw.candidate.source ||
    typeof raw.candidate.integrityVerified !== 'boolean'
  ) {
    return null;
  }
  if (!Array.isArray(raw.candidate.consumerSources) || raw.candidate.consumerSources.length === 0) return null;
  for (const cs of raw.candidate.consumerSources) {
    if (
      !isPlainObject(cs) ||
      typeof cs.framework !== 'string' ||
      typeof cs.verified !== 'boolean' ||
      typeof cs.resolved !== 'string' ||
      typeof cs.version !== 'string' ||
      typeof cs.integrity !== 'string' ||
      !SRI_RE.test(cs.integrity)
    ) {
      return null;
    }
  }

  if (!Array.isArray(raw.combinations) || raw.combinations.length === 0) return null;
  for (const c of raw.combinations) {
    if (
      !isPlainObject(c) ||
      (c.framework !== 'vue' && c.framework !== 'react') ||
      typeof c.frameworkVersion !== 'string' ||
      !c.frameworkVersion ||
      typeof c.echartsVersion !== 'string' ||
      !EXACT_SEMVER_RE.test(c.echartsVersion) ||
      !isPlainObject(c.consumer) ||
      typeof c.consumer.peerMode !== 'string' ||
      !isPlainObject(c.consumer.resolved) ||
      !isPlainObject(c.dimensions) ||
      !Array.isArray(c.failures) ||
      !isPlainObject(c.evidence)
    ) {
      return null;
    }
    for (const dim of ['typecheck', 'runtime', 'interaction', 'visual'] as const) {
      if (typeof c.dimensions[dim] !== 'string' || !VALID_DIMENSIONS.has(c.dimensions[dim] as string)) {
        return null;
      }
    }
    for (const f of c.failures) {
      if (!isPlainObject(f)) return null;
      for (const field of ['dimension', 'reason', 'detail'] as const) {
        if (f[field] !== undefined && typeof f[field] !== 'string') return null;
      }
    }

    const ev = c.evidence;
    if (
      !Array.isArray(ev.typecheck) ||
      ev.typecheck.length === 0 ||
      !isPlainObject(ev.build) ||
      typeof ev.build.exitCode !== 'number' ||
      !isPlainObject(ev.ssrImport) ||
      typeof ev.ssrImport.exitCode !== 'number' ||
      typeof ev.ssrImport.windowDefined !== 'boolean' ||
      typeof ev.ssrImport.documentDefined !== 'boolean' ||
      !isPlainObject(ev.lifecycle) ||
      typeof ev.lifecycle.component !== 'string' ||
      !ev.lifecycle.component ||
      typeof ev.lifecycle.status !== 'string' ||
      !isPlainObject(ev.lifecycle.before) ||
      typeof ev.lifecycle.before.hasHost !== 'boolean' ||
      typeof ev.lifecycle.before.hasInstance !== 'boolean' ||
      !isPlainObject(ev.lifecycle.disposed) ||
      typeof ev.lifecycle.disposed.aliveBeforeUnmount !== 'boolean' ||
      typeof ev.lifecycle.disposed.staleInstanceAlive !== 'boolean' ||
      !isPlainObject(ev.lifecycle.after) ||
      typeof ev.lifecycle.after.canvases !== 'number' ||
      !Number.isInteger(ev.lifecycle.after.canvases) ||
      ev.lifecycle.after.canvases < 0 ||
      typeof ev.lifecycle.after.svgs !== 'number' ||
      !Number.isInteger(ev.lifecycle.after.svgs) ||
      ev.lifecycle.after.svgs < 0 ||
      !Array.isArray(ev.lifecycle.after.checks) ||
      ev.lifecycle.after.checks.some(
        (ch) => !isPlainObject(ch) || typeof ch.name !== 'string' || !ch.name || typeof ch.status !== 'string',
      ) ||
      !Array.isArray(ev.lifecycle.pageErrors) ||
      !Array.isArray(ev.browser) ||
      ev.browser.length === 0 ||
      !Array.isArray(ev.visual) ||
      ev.visual.length === 0
    ) {
      return null;
    }
    for (const tc of ev.typecheck) {
      if (!isPlainObject(tc) || typeof tc.resolution !== 'string' || typeof tc.exitCode !== 'number') return null;
    }
    if (
      c.baselineEchartsVersion !== undefined &&
      (typeof c.baselineEchartsVersion !== 'string' || !EXACT_SEMVER_RE.test(c.baselineEchartsVersion))
    ) {
      return null;
    }
    for (const v of ev.visual) {
      if (
        !isPlainObject(v) ||
        typeof v.component !== 'string' ||
        typeof v.presentation !== 'string' ||
        typeof v.result !== 'string'
      ) {
        return null;
      }
      if (v.environmentKey !== undefined && (typeof v.environmentKey !== 'string' || !SHA256_RE.test(v.environmentKey))) {
        return null;
      }
      if (
        v.screenshotSha256 !== undefined &&
        (typeof v.screenshotSha256 !== 'string' || !SHA256_RE.test(v.screenshotSha256))
      ) {
        return null;
      }
      if (v.sha256 !== undefined && (typeof v.sha256 !== 'string' || !SHA256_RE.test(v.sha256))) {
        return null;
      }
      if (v.bytes !== undefined && (typeof v.bytes !== 'number' || !Number.isInteger(v.bytes) || v.bytes <= 0)) {
        return null;
      }
    }
    for (const run of ev.browser) {
      if (
        !isPlainObject(run) ||
        typeof run.component !== 'string' ||
        typeof run.presentation !== 'string' ||
        !isPlainObject(run.environment) ||
        typeof run.environmentKey !== 'string' ||
        !SHA256_RE.test(run.environmentKey) ||
        !isPlainObject(run.environmentAudit) ||
        !isPlainObject(run.environmentAudit.projection) ||
        typeof run.environmentAudit.canonical !== 'string' ||
        !isPlainObject(run.environmentAudit.fontFingerprint) ||
        typeof run.environmentAudit.fontFingerprint.stack !== 'string' ||
        !run.environmentAudit.fontFingerprint.stack.trim() ||
        !Array.isArray(run.environmentAudit.fontFingerprint.families) ||
        run.environmentAudit.fontFingerprint.families.length === 0 ||
        run.environmentAudit.fontFingerprint.families.some(
          (fam) =>
            !isPlainObject(fam) ||
            typeof fam.family !== 'string' ||
            !fam.family.trim() ||
            typeof fam.available !== 'boolean' ||
            !Array.isArray(fam.advances) ||
            fam.advances.some((a) => typeof a !== 'number' || !Number.isFinite(a)),
        ) ||
        !Array.isArray(run.environmentAudit.fontFingerprint.loadedFonts) ||
        run.environmentAudit.fontFingerprint.loadedFonts.some((f) => typeof f !== 'string' || !f.trim()) ||
        typeof run.hostCount !== 'number' ||
        !isPlainObject(run.appliedPresentation) ||
        typeof run.appliedPresentation.canvases !== 'number' ||
        !Number.isInteger(run.appliedPresentation.canvases) ||
        run.appliedPresentation.canvases < 0 ||
        typeof run.appliedPresentation.svgs !== 'number' ||
        !Number.isInteger(run.appliedPresentation.svgs) ||
        run.appliedPresentation.svgs < 0 ||
        !Array.isArray(run.pageErrors) ||
        !Array.isArray(run.checks) ||
        run.checks.some((ch) => !isPlainObject(ch) || typeof ch.name !== 'string' || !ch.name || typeof ch.status !== 'string') ||
        (run.clickError !== null && typeof run.clickError !== 'string') ||
        !Array.isArray(run.click) ||
        !isPlainObject(run.screenshot) ||
        typeof run.screenshot.sha256 !== 'string' ||
        !SHA256_RE.test(run.screenshot.sha256) ||
        typeof run.screenshot.bytes !== 'number' ||
        !Number.isInteger(run.screenshot.bytes) ||
        run.screenshot.bytes <= 0
      ) {
        return null;
      }
    }
  }

  if (!isPlainObject(raw.policy)) return null;
  const p = raw.policy;
  if (
    typeof p.peerSatisfied !== 'boolean' ||
    typeof p.hasDualFrameworkCoverage !== 'boolean' ||
    typeof p.requiresVisualBaselineConfirmation !== 'boolean' ||
    (p.candidateIntegrityVerified !== undefined && typeof p.candidateIntegrityVerified !== 'boolean')
  ) {
    return null;
  }
  if (typeof raw.recommendation !== 'string' || !raw.recommendation) return null;
  if (!Array.isArray(raw.uncovered) || raw.uncovered.some((u) => typeof u !== 'string')) return null;
  return raw as unknown as ValidatedProbeEvidence;
}
