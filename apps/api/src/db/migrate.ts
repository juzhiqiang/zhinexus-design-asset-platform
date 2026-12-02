import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Database } from './database.js';
import { registryMigrationFiles } from './migration-files.js';

const tables = ['search_documents', 'compatibility_evidences', 'release_tags', 'release_outbox', 'release_artifacts', 'baseline_heads', 'baseline_revisions', 'screenshots', 'check_reports', 'variant_releases', 'package_releases', 'release_jobs', 'upload_files', 'upload_sessions', 'variants', 'component_permissions', 'package_permissions', 'audit_events', 'components', 'component_categories'] as const;
export async function migrateRegistry(db: Database): Promise<void> {
  const migrations = await Promise.all(registryMigrationFiles.map(async file => {
    const sql = await readFile(new URL(`../../migrations/${file}`, import.meta.url), 'utf8');
    return { version: Number(file.split('_')[0]), sql, digest: createHash('sha256').update(sql.replaceAll('\r\n', '\n')).digest('hex') };
  }));
  await db.transaction(async client => {
    await client.query('SELECT pg_advisory_xact_lock(75605001)');
    await client.query('CREATE TABLE IF NOT EXISTS registry_migrations(version integer PRIMARY KEY, sha256 text NOT NULL)');
    for (const { version, sql, digest } of migrations) {
      const prior = await client.query('SELECT sha256 FROM registry_migrations WHERE version=$1', [version]);
      if (prior.rowCount) {
        if (prior.rows[0].sha256 !== digest) throw new Error('Migration checksum changed; do not rewrite applied migrations');
        continue;
      }
      await client.query(sql);
      await client.query('INSERT INTO registry_migrations VALUES ($1,$2)', [version, digest]);
    }
  });
}
/** Development migration roundtrip only; refuses any registry that contains business data. */
export async function rollbackEmptyRegistry(db: Database): Promise<void> {
  await db.transaction(async client => {
    await client.query('SELECT pg_advisory_xact_lock(75605001)');
    const accessTables = ['access_audit','access_activations','oidc_attempts','oidc_start_tickets','oidc_sessions','identity_bindings','subject_role_restrictions','access_revisions','identity_operations','local_credentials','local_authorization_codes','local_signing_keys'];
    await client.query(`LOCK TABLE ${accessTables.join(',')},access_active,managed_accounts IN ACCESS EXCLUSIVE MODE`);
    for (const table of [...accessTables,'managed_accounts']) if ((await client.query(`SELECT 1 FROM ${table} LIMIT 1`)).rowCount) throw new Error('Refusing rollback of non-empty registry');
    if ((await client.query('SELECT 1 FROM access_active WHERE generation<>0 OR active_revision_id IS NOT NULL OR draft_revision_id IS NOT NULL')).rowCount) throw new Error('Refusing rollback of non-empty registry');
    await client.query(`LOCK TABLE ${tables.join(',')},disabled_subjects,preview_grants,preview_sessions IN ACCESS EXCLUSIVE MODE`);
    for (const table of ['preview_grants', 'preview_sessions']) if ((await client.query(`SELECT 1 FROM ${table} LIMIT 1`)).rowCount) throw new Error('Refusing rollback of non-empty registry');
    if ((await client.query('SELECT 1 FROM disabled_subjects LIMIT 1')).rowCount) throw new Error('Refusing rollback of non-empty registry');
    for (const table of tables) {
      if ((await client.query(`SELECT 1 FROM ${table} LIMIT 1`)).rowCount) throw new Error('Refusing rollback of non-empty registry');
    }
    await client.query('DROP FUNCTION playground_materials_registered(uuid),preview_can_read(uuid,text),catalog_can_read(text,text)');
    await client.query('DROP TABLE preview_sessions,preview_grants');
    await client.query('DROP TABLE access_active,access_audit,access_activations,oidc_attempts,oidc_start_tickets,oidc_sessions,identity_bindings,subject_role_restrictions,access_revisions,identity_operations,local_authorization_codes,local_credentials,local_signing_keys,managed_account_component_grants,managed_account_package_grants,managed_accounts');
    await client.query(`DROP TABLE ${tables.join(',')},disabled_subjects,registry_migrations`);
    await client.query('DROP FUNCTION reject_immutable_change()');
    await client.query('DROP FUNCTION protect_access_revision()');
  });
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const connectionString = process.env.PLATFORM_DATABASE_URL;
  if (!connectionString) { console.error('PLATFORM_DATABASE_URL is required'); process.exitCode = 1; }
  else {
    const db = new Database(connectionString);
    try { await migrateRegistry(db); console.log('Registry migration applied.'); }
    catch { console.error('Registry migration failed; no credential details printed.'); process.exitCode = 1; }
    finally { await db.close(); }
  }
}
