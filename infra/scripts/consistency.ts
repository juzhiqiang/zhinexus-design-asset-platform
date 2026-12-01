import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { manifestDigest, validateManifest, type ReleaseManifestV1, type CheckReportV1 } from '@company/contracts';
import type { Database } from '../../apps/api/dist/db/database.js';
import type { ArtifactStore } from '../../apps/api/dist/storage/artifact-store.js';
import type { RegistryClient } from '../../apps/api/dist/releases/registry-client.js';

/** Read-only restored-reference audit; no package execution and no repair writes. */
export async function checkConsistency(db: Database, store: ArtifactStore, registry: RegistryClient) {
  let packages = 0; let variants = 0;
  const fail = () => { throw new Error('Restored references or immutable digests are inconsistent'); };
  const rows = (await db.query('SELECT * FROM release_artifacts')).rows;
  for (const row of rows) {
    if (row.object_key !== `releases/${row.job_id}/${row.path}`) fail();
    const bytes = await store.read(row.object_key,Number(row.bytes));
    if (createHash('sha256').update(bytes).digest('hex') !== row.sha256) fail();
  }
  for (const job of (await db.query("SELECT * FROM release_jobs WHERE state='READY'")).rows) {
    const manifest = job.manifest as ReleaseManifestV1;
    const reports: Record<string,CheckReportV1> = {};
    for (const ref of manifest.reports) {
      const row = rows.find(r=>r.job_id===job.id && r.path===ref.path); if (!row) fail();
      reports[ref.path] = JSON.parse(Buffer.from(await store.read(row!.object_key,ref.bytes)).toString());
    }
    if (!validateManifest(manifest,{reports}).ok) fail();
    if (await manifestDigest(manifest) !== job.manifest_digest) fail();
    for (const file of manifest.files) if (!rows.some(r => r.job_id === job.id && r.path === file.path && r.sha256 === file.sha256 && Number(r.bytes) === file.bytes)) fail();
    const registered = (await db.query('SELECT * FROM package_releases WHERE job_id=$1',[job.id])).rows;
    const implementations = (await db.query('SELECT v.* FROM variant_releases v JOIN package_releases p ON p.id=v.package_release_id WHERE p.job_id=$1',[job.id])).rows;
    const savedReports = (await db.query('SELECT * FROM check_reports WHERE job_id=$1',[job.id])).rows;
    const screenshots = (await db.query('SELECT * FROM screenshots WHERE job_id=$1',[job.id])).rows;
    if (registered.length !== manifest.packages.length || implementations.length !== manifest.variants.length) fail();
    if (savedReports.length !== Object.keys(reports).length || screenshots.length !== manifest.variants.reduce((sum,v)=>sum+v.screenshots.length,0)) fail();
    const reportIds = new Map<string,string>();
    for (const report of Object.values(reports)) {
      const saved = savedReports.find(r=>r.client_ref===report.id && r.variant_id===report.variantId);
      if (!saved || await manifestDigest(saved.content) !== await manifestDigest(report)) fail();
      reportIds.set(report.id,saved!.id);
    }
    for (const pkg of manifest.packages) {
      const row = registered.find(p => p.name===pkg.name && p.version===pkg.version && p.sha256===pkg.tarball.sha256 && p.state==='READY');
      if (!row || await manifestDigest(row.metadata) !== await manifestDigest(pkg)) fail();
      await registry.verifyPackage(pkg); packages++;
      for (const variant of manifest.variants.filter(v=>v.packageName===pkg.name && v.packageVersion===pkg.version)) {
        const rowV = implementations.find(v=>v.variant_id===variant.variantId && v.package_release_id===row!.id && ['Ready','DEPRECATED'].includes(v.availability));
        if (!rowV || await manifestDigest(rowV.metadata) !== await manifestDigest(variant)) fail();
        for (const shot of variant.screenshots) {
          const saved = screenshots.find(s=>s.client_ref===shot.id && s.variant_release_id===rowV!.id);
          const object = rows.find(r=>r.job_id===job.id && r.path===shot.image.path);
          if (!saved || !object || saved.object_key!==object.object_key || saved.sha256!==shot.image.sha256 ||
            saved.example_id!==shot.exampleId || saved.environment_key!==shot.environmentKey || saved.source!==shot.source ||
            saved.report_id!==(shot.reportId ? reportIds.get(shot.reportId) : null) ||
            await manifestDigest(saved.metadata)!==await manifestDigest(shot)) fail();
        }
        variants++;
      }
    }
  }
  for (const shot of (await db.query('SELECT * FROM screenshots')).rows) {
    const ref = shot.metadata.image;
    if (shot.sha256 !== ref.sha256 || createHash('sha256').update(await store.read(shot.object_key,ref.bytes)).digest('hex') !== ref.sha256) fail();
  }
  for (const row of (await db.query('SELECT * FROM upload_files WHERE frozen_key IS NOT NULL')).rows) {
    if (createHash('sha256').update(await store.read(row.frozen_key,Number(row.bytes))).digest('hex') !== row.sha256) fail();
  }
  return { packages, variants, objects: rows.length };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [{ environmentOptions }, { Database }, { ArtifactStore }, { RegistryClient }] = await Promise.all([
    import('../../apps/api/dist/platform.js'),
    import('../../apps/api/dist/db/database.js'),
    import('../../apps/api/dist/storage/artifact-store.js'),
    import('../../apps/api/dist/releases/registry-client.js'),
  ]);
  let db: Database | undefined;
  let store: ArtifactStore | undefined;
  try {
    const options = environmentOptions();
    if (!options.databaseUrl || !options.storage || !process.env.PLATFORM_REGISTRY_ORIGIN || !process.env.PLATFORM_REGISTRY_TOKEN) {
      throw new Error();
    }
    db = new Database(options.databaseUrl);
    store = new ArtifactStore(options.storage);
    const registry = new RegistryClient({
      origin: process.env.PLATFORM_REGISTRY_ORIGIN,
      token: process.env.PLATFORM_REGISTRY_TOKEN,
    });
    console.log(JSON.stringify({ consistent: true, ...(await checkConsistency(db, store, registry)) }));
  } catch {
    console.error('Storage consistency verification failed; check private configuration and restored references');
    process.exitCode = 1;
  } finally {
    store?.close();
    await db?.close();
  }
}
