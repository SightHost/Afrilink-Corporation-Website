#!/usr/bin/env node
// Copies every object of the private `documents` bucket (issued tax invoices
// and credit notes) into a directory, byte for byte, for the nightly backup
// (AD-28, INV-16). Read-only: it lists and downloads, nothing else.
//
// A missing or empty bucket is not an error (the bucket arrives with E02): the
// directory stays empty and the summary says `bucket_present: false`. Any other
// storage error fails the run.
//
// Usage: SUPABASE_URL=... SUPABASE_SECRET_KEY=... node scripts/backup-documents.mjs <dir>
// Prints a JSON summary on stdout; progress goes to stderr.

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const DOCUMENTS_BUCKET = 'documents';

/**
 * @typedef {{ message?: string, status?: number, statusCode?: string | number }} StorageError
 * @typedef {{ name: string, id: string | null, metadata?: { size?: number } | null }} ListEntry
 * @typedef {{
 *   list(path?: string, options?: { limit?: number, offset?: number, sortBy?: { column: string, order: string } }):
 *     Promise<{ data: ListEntry[] | null, error: StorageError | null }>,
 *   download(path: string): Promise<{ data: Blob | null, error: StorageError | null }>,
 * }} BucketApi
 * @typedef {{
 *   getBucket(id: string): Promise<{ data: unknown, error: StorageError | null }>,
 *   from(id: string): BucketApi,
 * }} StorageApi  the shape of supabase-js `client.storage`
 */

/** @param {StorageError} error */
export function isBucketNotFound(error) {
  return (
    error.status === 404 ||
    String(error.statusCode) === '404' ||
    /bucket not found/i.test(error.message ?? '')
  );
}

/**
 * Every object name in the bucket, walking folders, page by page.
 * In supabase-js `list`, a folder is an entry with `id === null`.
 * @param {BucketApi} bucket
 * @param {string} prefix
 * @param {number} pageSize
 * @returns {Promise<{ name: string, size: number | undefined }[]>}
 */
export async function listAll(bucket, prefix, pageSize) {
  const found = [];
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await bucket.list(prefix, {
      limit: pageSize,
      offset,
      sortBy: { column: 'name', order: 'asc' },
    });
    if (error) throw new Error(`Could not list "${prefix || '/'}" in the documents bucket: ${error.message}`);
    const page = data ?? [];
    for (const entry of page) {
      const name = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.id === null) {
        found.push(...(await listAll(bucket, name, pageSize)));
      } else {
        found.push({ name, size: entry.metadata?.size });
      }
    }
    if (page.length < pageSize) return found;
  }
}

/**
 * Path for an object inside `dir`; refuses names that would escape it.
 * @param {string} dir
 * @param {string} name
 */
export function targetPath(dir, name) {
  const root = resolve(dir);
  const path = resolve(root, ...name.split('/'));
  if (!path.startsWith(root + sep)) throw new Error(`Refusing object name outside the backup directory: ${name}`);
  return path;
}

/**
 * @param {{ storage: StorageApi, dir: string, bucket?: string, pageSize?: number, log?: (msg: string) => void }} options
 * @returns {Promise<{ bucket: string, bucket_present: boolean, files: number, bytes: number }>}
 */
export async function backupDocuments({ storage, dir, bucket = DOCUMENTS_BUCKET, pageSize = 100, log = () => {} }) {
  mkdirSync(dir, { recursive: true });

  const { error: bucketError } = await storage.getBucket(bucket);
  if (bucketError) {
    if (isBucketNotFound(bucketError)) {
      log(`Bucket "${bucket}" does not exist; nothing to copy.`);
      return { bucket, bucket_present: false, files: 0, bytes: 0 };
    }
    throw new Error(`Could not read bucket "${bucket}": ${bucketError.message}`);
  }

  const api = storage.from(bucket);
  const objects = await listAll(api, '', pageSize);
  let bytes = 0;
  for (const { name, size } of objects) {
    const path = targetPath(dir, name);
    const { data, error } = await api.download(name);
    if (error || !data) throw new Error(`Could not download "${name}": ${error?.message ?? 'no data'}`);
    const body = Buffer.from(await data.arrayBuffer());
    if (typeof size === 'number' && body.length !== size) {
      throw new Error(`Downloaded "${name}" is ${body.length} bytes, storage says ${size}`);
    }
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, body);
    bytes += body.length;
  }
  log(`Copied ${objects.length} object(s), ${bytes} bytes, from bucket "${bucket}".`);
  // The I/O matrix treats an empty bucket like a missing one: nothing to restore
  return { bucket, bucket_present: objects.length > 0, files: objects.length, bytes };
}

async function main() {
  const dir = process.argv[2];
  if (!dir) {
    console.error('usage: node scripts/backup-documents.mjs <dir>');
    return 2;
  }
  const missing = ['SUPABASE_URL', 'SUPABASE_SECRET_KEY'].filter((n) => !process.env[n]);
  if (missing.length) {
    console.error(`Missing required settings: ${missing.join(', ')}`);
    return 1;
  }
  // Loaded here, not at the top, so the tests run without `npm ci`
  const { createClient } = await import('@supabase/supabase-js');
  const client = createClient(/** @type {string} */ (process.env.SUPABASE_URL), /** @type {string} */ (process.env.SUPABASE_SECRET_KEY), {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const summary = await backupDocuments({ storage: client.storage, dir, log: (m) => console.error(m) });
  console.log(JSON.stringify(summary));
  return 0;
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main().then(
    (code) => {
      process.exitCode = code;
    },
    (err) => {
      console.error(err instanceof Error ? err.message : err);
      process.exitCode = 1;
    },
  );
}
