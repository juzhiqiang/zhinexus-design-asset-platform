import { canonicalJson, environmentKey, environmentProjection } from '@company/contracts';
import { PlatformError } from '../errors.js';
import {
  EXACT_SEMVER_RE,
  EXPECTED_FIRST_CLICK,
  PRESENTATION_TO_ENV,
  REQUIRED_PRESENTATIONS,
  SHA256_RE,
  hasExactPassedChecks,
  isCleanHttpsRegistryUrl,
  isPlainObject,
  sha256Hex,
  type ValidatedProbeEvidence,
} from './evidence-validator.js';

export type AuthoritativeReleaseMatrix = {
  supported: Array<{ framework: 'vue' | 'react'; frameworkVersion: string; echartsVersion: string }>;
  baselineEchartsVersion: string | null;
  peerEcharts: string | null;
  sdkPackages: Map<string, string>;
  bundlePackages: Map<string, { name: string; version: string; sha256: string; bytes: number }>;
};

export type ReleaseTargetRow = {
  variant_id: string;
  component_id: string;
  framework: 'vue' | 'react';
  package_name: string;
  package_version: string;
  package_sha256: string;
  manifest: unknown;
};

export type CandidateSpec = {
  version: string;
  integrity: string;
  source: string;
};

export function extractAuthoritativeReleaseMatrix(manifest: unknown, packageName: string): AuthoritativeReleaseMatrix {
  const supportedMap = new Map<string, { framework: 'vue' | 'react'; frameworkVersion: string; echartsVersion: string }>();
  const baselineVersions = new Set<string>();
  const sdkPackages = new Map<string, string>();
  const bundlePackages = new Map<string, { name: string; version: string; sha256: string; bytes: number }>();
  const peerVersions = new Set<string>();

  if (isPlainObject(manifest) && Array.isArray(manifest.variants)) {
    for (const variant of manifest.variants) {
      if (!isPlainObject(variant) || !Array.isArray(variant.compatibility)) continue;
      for (const compat of variant.compatibility) {
        if (!isPlainObject(compat)) continue;
        if (compat.status !== undefined && compat.status !== 'passed') continue;
        if (
          (compat.framework === 'vue' || compat.framework === 'react') &&
          typeof compat.frameworkVersion === 'string' &&
          compat.frameworkVersion &&
          typeof compat.echartsVersion === 'string' &&
          EXACT_SEMVER_RE.test(compat.echartsVersion)
        ) {
          const key = `${compat.framework}@${compat.frameworkVersion}@${compat.echartsVersion}`;
          if (!supportedMap.has(key)) {
            supportedMap.set(key, {
              framework: compat.framework,
              frameworkVersion: compat.frameworkVersion,
              echartsVersion: compat.echartsVersion,
            });
          }
          baselineVersions.add(compat.echartsVersion);
        }
      }
    }
  }

  if (isPlainObject(manifest) && Array.isArray(manifest.packages)) {
    for (const pkg of manifest.packages) {
      if (!isPlainObject(pkg) || typeof pkg.name !== 'string' || typeof pkg.version !== 'string') continue;
      if (
        isPlainObject(pkg.tarball) &&
        typeof pkg.tarball.sha256 === 'string' &&
        SHA256_RE.test(pkg.tarball.sha256) &&
        typeof pkg.tarball.bytes === 'number' &&
        Number.isInteger(pkg.tarball.bytes) &&
        pkg.tarball.bytes > 0
      ) {
        bundlePackages.set(pkg.name, {
          name: pkg.name,
          version: pkg.version,
          sha256: pkg.tarball.sha256,
          bytes: pkg.tarball.bytes,
        });
      }
      if (
        pkg.name === packageName ||
        pkg.name === '@company/charts-core' ||
        pkg.name === '@company/charts-vue' ||
        pkg.name === '@company/charts-react'
      ) {
        sdkPackages.set(pkg.name, pkg.version);
        if (
          (pkg.name === packageName || pkg.name === '@company/charts-core') &&
          isPlainObject(pkg.peerDependencies) &&
          typeof pkg.peerDependencies.echarts === 'string'
        ) {
          peerVersions.add(pkg.peerDependencies.echarts);
        }
      }
    }
  }

  return {
    supported: [...supportedMap.values()],
    baselineEchartsVersion: baselineVersions.size === 1 ? ([...baselineVersions][0] ?? null) : null,
    peerEcharts: peerVersions.size === 1 ? ([...peerVersions][0] ?? null) : null,
    sdkPackages,
    bundlePackages,
  };
}

/**
 * Verifies probe evidence against the authoritative release manifest, candidate provenance,
 * dual-framework matrix, nested execution details, and cryptographic environment digests.
 */
export async function verifyEvidenceAgainstRelease(
  evidence: ValidatedProbeEvidence,
  candidate: CandidateSpec,
  row: ReleaseTargetRow,
): Promise<ValidatedProbeEvidence['combinations'][number]> {
  const { version: candVersion, integrity: candIntegrity, source: candSource } = candidate;
  const matrix = extractAuthoritativeReleaseMatrix(row.manifest, row.package_name);
  const bundlePackages = [...matrix.bundlePackages.values()];
  const bundleVersion = new Set(bundlePackages.map((pkg) => pkg.version)).size === 1
    ? bundlePackages[0]?.version
    : bundlePackages.map((pkg) => `${pkg.name}@${pkg.version}`).join(', ');
  if (!bundleVersion || evidence.bundle.version !== bundleVersion) {
    throw new PlatformError('REPORT_MISMATCH');
  }
  const matchedPkg = evidence.bundle.packages.find(
    (p) => p.name === row.package_name && p.version === row.package_version && p.sha256 === row.package_sha256,
  );
  if (!matchedPkg) {
    throw new PlatformError('DIGEST_MISMATCH');
  }
  if (!evidence.bundle.variants.some((v) => v.variantId === row.variant_id)) {
    throw new PlatformError('REPORT_MISMATCH');
  }

  if (
    evidence.candidate.version !== candVersion ||
    evidence.candidate.integrity !== candIntegrity ||
    !isCleanHttpsRegistryUrl(evidence.candidate.source) ||
    evidence.candidate.source !== candSource
  ) {
    throw new PlatformError('REPORT_MISMATCH');
  }

  if (evidence.candidate.integrityVerified !== true || evidence.policy.candidateIntegrityVerified !== true) {
    throw new PlatformError('COMPATIBILITY_EVIDENCE_REQUIRED');
  }
  const candHost = new URL(candSource).host;
  const csFrameworks = new Set<string>();
  for (const cs of evidence.candidate.consumerSources) {
    if (
      (cs.framework !== 'vue' && cs.framework !== 'react') ||
      csFrameworks.has(cs.framework) ||
      !cs.verified ||
      cs.version !== candVersion ||
      cs.integrity !== candIntegrity ||
      !isCleanHttpsRegistryUrl(cs.resolved) ||
      new URL(cs.resolved).host !== candHost
    ) {
      throw new PlatformError('COMPATIBILITY_EVIDENCE_REQUIRED');
    }
    csFrameworks.add(cs.framework);
  }
  if (!csFrameworks.has('vue') || !csFrameworks.has('react')) {
    throw new PlatformError('COMPATIBILITY_EVIDENCE_REQUIRED');
  }

  // 精确核对双框架权威支持矩阵、完整 SDK 包集合、peer 策略与实际安装版本（禁止缺失、额外、重复或伪造）
  if (matrix.bundlePackages.size === 0 || evidence.bundle.packages.length !== matrix.bundlePackages.size) {
    throw new PlatformError('DIGEST_MISMATCH');
  }
  const seenBundlePkgs = new Set<string>();
  for (const pkg of evidence.bundle.packages) {
    const authPkg = matrix.bundlePackages.get(pkg.name);
    if (
      !authPkg ||
      seenBundlePkgs.has(pkg.name) ||
      pkg.version !== authPkg.version ||
      pkg.sha256 !== authPkg.sha256 ||
      pkg.bytes !== authPkg.bytes
    ) {
      throw new PlatformError('DIGEST_MISMATCH');
    }
    seenBundlePkgs.add(pkg.name);
  }

  if (
    matrix.supported.length === 0 ||
    !matrix.baselineEchartsVersion ||
    !matrix.peerEcharts ||
    candVersion !== matrix.peerEcharts
  ) {
    throw new PlatformError('COMPATIBILITY_EVIDENCE_REQUIRED');
  }
  const expectedComboKeys = new Set(
    matrix.supported.map((s) => `${s.framework}@${s.frameworkVersion}@${s.echartsVersion}`),
  );
  if (evidence.combinations.length !== expectedComboKeys.size) {
    throw new PlatformError('COMPATIBILITY_EVIDENCE_REQUIRED');
  }

  const seenComboKeys = new Set<string>();
  const seenFrameworks = new Set<string>();
  for (const combo of evidence.combinations) {
    const comboKey = `${combo.framework}@${combo.frameworkVersion}@${combo.baselineEchartsVersion ?? matrix.baselineEchartsVersion}`;
    if (!expectedComboKeys.has(comboKey) || seenComboKeys.has(comboKey)) {
      throw new PlatformError('COMPATIBILITY_EVIDENCE_REQUIRED');
    }
    seenComboKeys.add(comboKey);
    seenFrameworks.add(combo.framework);

    if (combo.echartsVersion !== candVersion) {
      throw new PlatformError('REPORT_MISMATCH');
    }
    const resolved = combo.consumer.resolved;
    const frameworkPkgName = combo.framework === 'vue' ? '@company/charts-vue' : '@company/charts-react';
    const otherFrameworkPkgName = combo.framework === 'vue' ? '@company/charts-react' : '@company/charts-vue';
    const expectedWrapperVersion =
      matrix.sdkPackages.get(frameworkPkgName) ??
      (frameworkPkgName === row.package_name ? row.package_version : undefined);
    if (
      combo.consumer.peerMode !== 'strict' ||
      resolved.echarts !== candVersion ||
      resolved[combo.framework] !== combo.frameworkVersion ||
      !expectedWrapperVersion ||
      resolved[frameworkPkgName] !== expectedWrapperVersion ||
      (resolved[otherFrameworkPkgName] !== undefined && resolved[otherFrameworkPkgName] !== null)
    ) {
      throw new PlatformError('COMPATIBILITY_EVIDENCE_REQUIRED');
    }
    const coreVersion = matrix.sdkPackages.get('@company/charts-core');
    if (coreVersion && resolved['@company/charts-core'] !== coreVersion) {
      throw new PlatformError('COMPATIBILITY_EVIDENCE_REQUIRED');
    }
    if (
      combo.dimensions.typecheck !== 'passed' ||
      combo.dimensions.runtime !== 'passed' ||
      combo.dimensions.interaction !== 'passed' ||
      combo.dimensions.visual !== 'passed' ||
      combo.failures.length > 0
    ) {
      throw new PlatformError('COMPATIBILITY_EVIDENCE_REQUIRED');
    }

    // 核对完整嵌套执行明细（不依赖客户端本机路径、不执行任何组件代码）
    const ev = combo.evidence;
    const resolutions = new Set(ev.typecheck.map((t) => t.resolution));
    if (
      !resolutions.has('Bundler') ||
      !resolutions.has('NodeNext') ||
      ev.typecheck.some((t) => t.exitCode !== 0) ||
      ev.build.exitCode !== 0 ||
      ev.ssrImport.exitCode !== 0 ||
      ev.ssrImport.windowDefined !== false ||
      ev.ssrImport.documentDefined !== false ||
      ev.lifecycle.status !== 'passed' ||
      !ev.lifecycle.before.hasHost ||
      !ev.lifecycle.before.hasInstance ||
      !ev.lifecycle.disposed.aliveBeforeUnmount ||
      ev.lifecycle.disposed.staleInstanceAlive ||
      ev.lifecycle.after.canvases + ev.lifecycle.after.svgs !== 1 ||
      !hasExactPassedChecks(ev.lifecycle.after.checks) ||
      ev.lifecycle.pageErrors.length > 0
    ) {
      throw new PlatformError('COMPATIBILITY_EVIDENCE_REQUIRED');
    }

    if (ev.visual.length !== ev.browser.length) {
      throw new PlatformError('COMPATIBILITY_EVIDENCE_REQUIRED');
    }
    const visualByKey = new Map<string, (typeof ev.visual)[number]>();
    for (const v of ev.visual) {
      if (v.result !== 'PASS') {
        throw new PlatformError('COMPATIBILITY_EVIDENCE_REQUIRED');
      }
      const key = `${v.component}/${v.presentation}`;
      if (visualByKey.has(key)) {
        throw new PlatformError('COMPATIBILITY_EVIDENCE_REQUIRED');
      }
      visualByKey.set(key, v);
    }

    const browserKeys = new Set<string>();
    for (const run of ev.browser) {
      const key = `${run.component}/${run.presentation}`;
      const visualEntry = visualByKey.get(key);
      if (!visualEntry || browserKeys.has(key)) {
        throw new PlatformError('COMPATIBILITY_EVIDENCE_REQUIRED');
      }
      browserKeys.add(key);

      if (
        (visualEntry.environmentKey !== undefined && visualEntry.environmentKey !== run.environmentKey) ||
        (visualEntry.screenshotSha256 !== undefined && visualEntry.screenshotSha256 !== run.screenshot.sha256) ||
        (visualEntry.sha256 !== undefined && visualEntry.sha256 !== run.screenshot.sha256) ||
        (visualEntry.bytes !== undefined && visualEntry.bytes !== run.screenshot.bytes)
      ) {
        throw new PlatformError('COMPATIBILITY_EVIDENCE_REQUIRED');
      }

      const expectedPresentation = PRESENTATION_TO_ENV[run.presentation];
      if (
        !expectedPresentation ||
        run.environment.theme !== expectedPresentation.theme ||
        run.environment.renderer !== expectedPresentation.renderer ||
        run.appliedPresentation.canvases !== expectedPresentation.canvases ||
        run.appliedPresentation.svgs !== expectedPresentation.svgs
      ) {
        throw new PlatformError('COMPATIBILITY_EVIDENCE_REQUIRED');
      }

      const expectedClick = EXPECTED_FIRST_CLICK[run.component];
      const firstClick = run.click.length === 1 && isPlainObject(run.click[0]) ? run.click[0] : null;
      if (
        !expectedClick ||
        !firstClick ||
        firstClick.seriesId !== expectedClick.seriesId ||
        firstClick.dataIndex !== expectedClick.dataIndex ||
        firstClick.nativeType !== expectedClick.nativeType ||
        JSON.stringify(firstClick.value) !== JSON.stringify(expectedClick.value)
      ) {
        throw new PlatformError('COMPATIBILITY_EVIDENCE_REQUIRED');
      }

      if (
        run.hostCount !== 1 ||
        run.pageErrors.length > 0 ||
        !hasExactPassedChecks(run.checks) ||
        run.clickError !== null
      ) {
        throw new PlatformError('COMPATIBILITY_EVIDENCE_REQUIRED');
      }

      const env = run.environment;
      if (
        env.browserRevision !== evidence.probe.browserRevision ||
        env.fontDigest !== evidence.probe.fontDigest ||
        env.frameworkVersion !== combo.frameworkVersion ||
        env.echartsVersion !== candVersion
      ) {
        throw new PlatformError('COMPATIBILITY_EVIDENCE_REQUIRED');
      }

      const computedEnvKey = await environmentKey(env);
      if (computedEnvKey !== run.environmentKey) {
        throw new PlatformError('COMPATIBILITY_EVIDENCE_REQUIRED');
      }
      const expectedProj = environmentProjection(env);
      const expectedCanonical = canonicalJson(expectedProj);
      if (
        canonicalJson(run.environmentAudit.projection) !== expectedCanonical ||
        run.environmentAudit.canonical !== expectedCanonical
      ) {
        throw new PlatformError('COMPATIBILITY_EVIDENCE_REQUIRED');
      }

      const ff = run.environmentAudit.fontFingerprint;
      const computedFontDigest = sha256Hex(
        canonicalJson({
          kind: 'font-fingerprint-v1',
          stack: ff.stack.trim().normalize('NFC'),
          families: ff.families.map((fam) => ({
            family: fam.family,
            available: fam.available === true,
            advances: fam.advances.map((a) => Math.round(a * 1000) / 1000),
          })),
          loadedFonts: ff.loadedFonts.map(String).sort(),
        }),
      );
      if (computedFontDigest !== env.fontDigest) {
        throw new PlatformError('COMPATIBILITY_EVIDENCE_REQUIRED');
      }
    }

    // 核对目标组件及其全部 4 个展示组合均在实测中覆盖并 PASS（防止仅跑 bar 扩散到 line）
    for (const presentation of REQUIRED_PRESENTATIONS) {
      if (!browserKeys.has(`${row.component_id}/${presentation}`)) {
        throw new PlatformError('COMPATIBILITY_EVIDENCE_REQUIRED');
      }
    }
  }

  if (!seenFrameworks.has('vue') || !seenFrameworks.has('react')) {
    throw new PlatformError('COMPATIBILITY_EVIDENCE_REQUIRED');
  }

  if (
    evidence.uncovered.length > 0 ||
    !evidence.policy.peerSatisfied ||
    !evidence.policy.hasDualFrameworkCoverage ||
    evidence.policy.supportedRangeUnchanged !== true ||
    evidence.policy.requiresVisualBaselineConfirmation ||
    evidence.recommendation !== 'adopt'
  ) {
    throw new PlatformError('COMPATIBILITY_EVIDENCE_REQUIRED');
  }

  return evidence.combinations.find((c) => c.framework === row.framework)!;
}
