ALTER TABLE preview_grants ADD COLUMN entry text NOT NULL DEFAULT 'preview'
  CHECK (entry IN ('preview','playground'));

-- Check the immutable inventory once per release lookup. Ordinary previews keep their existing ACL query.
CREATE FUNCTION playground_materials_registered(release uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT EXISTS (
    SELECT 1 FROM variant_releases vr JOIN package_releases p ON p.id=vr.package_release_id
    JOIN release_jobs j ON j.id=p.job_id
    WHERE vr.id=release AND vr.availability='Ready' AND p.state='READY' AND j.state='READY' AND j.channel='cli'
      AND jsonb_typeof(vr.metadata->'codePlayground'->'runnerFiles')='array'
      AND vr.metadata->'codePlayground'->>'packageSha256'=p.metadata->'tarball'->>'sha256'
      AND NOT EXISTS (
        SELECT 1 FROM jsonb_array_elements((vr.metadata->'codePlayground'->'runnerFiles') || jsonb_build_array(vr.metadata->'codePlayground'->'source')) AS files(ref)
        WHERE NOT EXISTS (SELECT 1 FROM release_artifacts a WHERE a.job_id=j.id AND a.path=ref->>'path'
          AND a.sha256=ref->>'sha256' AND a.bytes::text=ref->>'bytes' AND a.object_key='releases/'||j.id::text||'/'||a.path)
      )
  )
$$;
