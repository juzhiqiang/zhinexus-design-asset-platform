import { describe, expect, it } from 'vitest';
import { readSourceBundle } from '@company/contracts';

const source = { schemaVersion: 1, variantId: 'card-react', packageSha256: 'a'.repeat(64), entry: 'src/Card.tsx',
  files: [{ path: 'src/Card.tsx', content: 'export const Card = () => null;' }] };
const bytes = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));
const read = (value: unknown, variantId = source.variantId, packageSha256 = source.packageSha256) => readSourceBundle(bytes(value), { variantId, packageSha256 });
describe('source delivery bundle', () => {
  it('accepts editable implementation source bound to the frozen package', () => {
    expect(read(source)).toEqual(source);
    expect(() => read(source, 'card-vue')).toThrow();
    expect(() => read(source, 'other-react')).toThrow();
    expect(() => read(source, source.variantId, 'b'.repeat(64))).toThrow();
  });
  it.each(['../Card.tsx', 'src/CON.ts', 'src/.env.ts', 'src/package.json', 'src/node_modules/internal.ts'])('rejects %s', path => {
    expect(() => read({ ...source, entry: path, files: [{ path, content: 'x' }] })).toThrow();
  });
  it('rejects ambiguous case and ancestor collisions', () => {
    for (const path of ['SRC/Card.tsx', 'src/Card.tsx/next.ts']) {
      expect(() => read({ ...source, files: [...source.files, { path, content: 'x' }] })).toThrow();
    }
  });
});
