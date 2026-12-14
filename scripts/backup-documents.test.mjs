// node:test cases for scripts/backup-documents.mjs (AD-28, INV-16), with an
// in-memory stand-in for supabase-js `client.storage`. Run: npm run test:guards
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { backupDocuments, isBucketNotFound, targetPath } from './backup-documents.mjs';

/**
 * Fake storage holding `objects` (name → bytes) in one bucket. `list` behaves
 * like Supabase Storage: entries directly under the prefix, folders with id null.
 * @param {Record<string, string | Uint8Array>} objects
 * @param {{ bucketError?: object, listError?: object, downloadError?: object, lieAboutSize?: boolean }} [opts]
 */
function fakeStorage(objects, opts = {}) {
  const calls = { list: [], download: [] };
  const storage = {
    calls,
    async getBucket(id) {
      if (opts.bucketError) return { data: null, error: opts.bucketError };
      return { data: { id, public: false }, error: null };
    },
    from() {
      return {
        async list(prefix = '', { limit = 100, offset = 0 } = {}) {
          calls.list.push({ prefix, limit, offset });
          if (opts.listError) return { data: null, error: opts.listError };
          const base = prefix ? `${prefix}/` : '';
          /** @type {Map<string, object>} */
          const entries = new Map();
          for (const [name, body] of Object.entries(objects)) {
            if (!name.startsWith(base)) continue;
            const rest = name.slice(base.length);
            const slash = rest.indexOf('/');
            if (slash >= 0) {
              const folder = rest.slice(0, slash);
              entries.set(folder, { name: folder, id: null, metadata: null });
            } else {
              const size = typeof body === 'string' ? Buffer.byteLength(body) : body.length;
              entries.set(rest, { name: rest, id: `id-${name}`, metadata: { size: opts.lieAboutSize ? size + 1 : size } });
            }
          }
          const sorted = [...entries.values()].sort((a, b) => (a.name < b.name ? -1 : 1));
          return { data: sorted.slice(offset, offset + limit), error: null };
        },
        async download(name) {
          calls.download.push(name);
          if (opts.downloadError) return { data: null, error: opts.downloadError };
          if (!(name in objects)) return { data: null, error: { message: 'Object not found', statusCode: '404' } };
          return { data: new Blob([objects[name]]), error: null };
        },
      };
    },
  };
  return storage;
}

function withDir(fn) {
  const dir = mkdtempSync(join(tmpdir(), 'backup-docs-'));
  return Promise.resolve(fn(join(dir, 'documents'))).finally(() => rmSync(dir, { recursive: true, force: true }));
}

test('copies every object byte for byte, walking nested folders', () =>
  withDir(async (dir) => {
    const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x00, 0xff, 0x0a, 0x0d]);
    const storage = fakeStorage({
      'invoices/2026/12/INV-000001.pdf': pdf,
      'invoices/2026/12/INV-000002.pdf': 'second',
      'credit-notes/CN-000003.pdf': 'credit',
      'top.pdf': 'top',
    });
    const summary = await backupDocuments({ storage, dir });
    assert.deepEqual(summary, { bucket: 'documents', bucket_present: true, files: 4, bytes: 8 + 6 + 6 + 3 });
    assert.deepEqual(new Uint8Array(readFileSync(join(dir, 'invoices', '2026', '12', 'INV-000001.pdf'))), pdf);
    assert.equal(readFileSync(join(dir, 'credit-notes', 'CN-000003.pdf'), 'utf8'), 'credit');
    assert.equal(readFileSync(join(dir, 'top.pdf'), 'utf8'), 'top');
  }));

test('pages through large folders', () =>
  withDir(async (dir) => {
    /** @type {Record<string, string>} */
    const objects = {};
    for (let i = 0; i < 7; i += 1) objects[`invoices/INV-${String(i).padStart(6, '0')}.pdf`] = `doc ${i}`;
    const storage = fakeStorage(objects);
    const summary = await backupDocuments({ storage, dir, pageSize: 3 });
    assert.equal(summary.files, 7);
    assert.equal(readdirSync(join(dir, 'invoices')).length, 7);
    const offsets = storage.calls.list.filter((c) => c.prefix === 'invoices').map((c) => c.offset);
    assert.deepEqual(offsets, [0, 3, 6]);
  }));

test('an empty bucket gives an empty directory and bucket_present false', () =>
  withDir(async (dir) => {
    const summary = await backupDocuments({ storage: fakeStorage({}), dir });
    assert.deepEqual(summary, { bucket: 'documents', bucket_present: false, files: 0, bytes: 0 });
    assert.ok(existsSync(dir));
    assert.deepEqual(readdirSync(dir), []);
  }));

test('a missing bucket is not an error: empty directory and bucket_present false', () =>
  withDir(async (dir) => {
    for (const bucketError of [
      { message: 'Bucket not found', statusCode: '404' },
      { message: 'Bucket not found', status: 400 },
      { message: 'missing', status: 404 },
    ]) {
      const storage = fakeStorage({ 'x.pdf': 'x' }, { bucketError });
      const summary = await backupDocuments({ storage, dir });
      assert.deepEqual(summary, { bucket: 'documents', bucket_present: false, files: 0, bytes: 0 });
      assert.deepEqual(readdirSync(dir), []);
      assert.equal(storage.calls.list.length, 0);
    }
  }));

test('any other storage error fails the backup', () =>
  withDir(async (dir) => {
    await assert.rejects(
      backupDocuments({ storage: fakeStorage({}, { bucketError: { message: 'Invalid Compact JWS', statusCode: '403' } }), dir }),
      /Could not read bucket "documents": Invalid Compact JWS/,
    );
    await assert.rejects(
      backupDocuments({ storage: fakeStorage({ 'a.pdf': 'a' }, { listError: { message: 'upstream timeout', status: 504 } }), dir }),
      /Could not list/,
    );
    await assert.rejects(
      backupDocuments({ storage: fakeStorage({ 'a.pdf': 'a' }, { downloadError: { message: 'Object not found', statusCode: '404' } }), dir }),
      /Could not download "a\.pdf": Object not found/,
    );
    await assert.rejects(
      backupDocuments({ storage: fakeStorage({ 'a.pdf': 'a' }, { lieAboutSize: true }), dir }),
      /is 1 bytes, storage says 2/,
    );
  }));

test('isBucketNotFound recognises only not-found errors', () => {
  assert.equal(isBucketNotFound({ message: 'Bucket not found' }), true);
  assert.equal(isBucketNotFound({ message: 'x', statusCode: 404 }), true);
  assert.equal(isBucketNotFound({ message: 'permission denied', statusCode: '403' }), false);
});

test('targetPath refuses names that escape the directory', () => {
  assert.throws(() => targetPath('/tmp/docs', '../etc/passwd'), /outside the backup directory/);
  assert.throws(() => targetPath('/tmp/docs', 'a/../../b'), /outside the backup directory/);
  assert.throws(() => targetPath('/tmp/docs', ''), /outside the backup directory/);
  assert.match(targetPath('/tmp/docs', 'invoices/INV-1.pdf'), /invoices.INV-1\.pdf$/);
});
