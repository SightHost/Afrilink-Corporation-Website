#!/usr/bin/env node
// Helpers for the nightly encrypted backups (AD-28; F0-REQ-23, F0-REQ-28, INV-16).
// Pure functions, exported for scripts/backup-manifest.test.mjs, plus a small
// CLI that scripts/backup.sh and scripts/restore-drill.sh call.
//
// Node built-ins only: the CI `guards` job runs the tests without `npm ci`.
//
// CLI:
//   node scripts/backup-manifest.mjs key <kind> <created-at ISO>
//       prints the R2 object key, e.g. nightly/afrilink-portal-2026-12-14T00-30-05Z-nightly.tar.gz.age
//   node scripts/backup-manifest.mjs manifest <kind> <created-at ISO> <git-sha> <data.sql> <documents.json> [migration-version]
//       prints manifest.json (row counts from data.sql, documents summary, production's last applied migration)
//   node scripts/backup-manifest.mjs check-dump-docs <data.sql> <documents dir>
//       fails when a `documents` storage.objects row in data.sql has no file in the directory
//   node scripts/backup-manifest.mjs latest            (keys on stdin, one per line or tab-separated)
//       prints the newest backup key; exits 1 when there is none
//   node scripts/backup-manifest.mjs describe <manifest.json>
//       prints a one-line summary of the backup
//   node scripts/backup-manifest.mjs counts-query <manifest.json>
//       prints SQL returning `table<TAB>count` for every table counted in the manifest
//   node scripts/backup-manifest.mjs compare <manifest.json> <actual.tsv>
//       compares restored row counts with the manifest; exits 1 on any mismatch
//   node scripts/backup-manifest.mjs missing-docs <objects.tsv> <documents dir>
//       objects.tsv: `name<TAB>size` per storage.objects row of bucket `documents`;
//       lists objects missing from the archive or archived with another byte size; exits 1 if any
//   node scripts/backup-manifest.mjs pending-migrations <manifest.json> <migrations dir>
//       prints, in order, the migration files newer than the backup's migration_version

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const BUCKET = 'afrilink-portal-backups';
export const NAME_PREFIX = 'afrilink-portal-';
export const SUFFIX = '.tar.gz.age';

/** Backup kind → R2 prefix. Pre-migration copies expire with the nightly ones. */
export const PREFIXES = Object.freeze({
  nightly: 'nightly/',
  'pre-migration': 'nightly/',
  'post-event': 'post-event/',
});

/** Tables the restore drill always reports on, present or not (gate 8: invoice count). */
export const KEY_TABLES = Object.freeze([
  'public.orders',
  'public.tickets',
  'public.invoices',
  'public.credit_notes',
]);

/**
 * Tables the local stack may add rows to between restore and check (pg_cron
 * logs every run). For these the restored count must be at least the dumped one.
 */
export const GROWING_TABLES = Object.freeze(['cron.job_run_details']);

const KEY_RE = /^(?:.*\/)?afrilink-portal-(\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}Z)-(nightly|pre-migration|post-event)\.tar\.gz\.age$/;

// One identifier: "quoted" (with "" escapes) or bare.
const IDENT = String.raw`(?:"(?:[^"]|"")+"|[^\s."(]+)`;
const COPY_RE = new RegExp(String.raw`^COPY\s+(${IDENT})\.(${IDENT})(?:\s*\(.*\))?\s+FROM\s+stdin;\s*$`, 'i');

/** @param {string} ident */
function unquote(ident) {
  return ident.startsWith('"') ? ident.slice(1, -1).replaceAll('""', '"') : ident;
}

/** @param {string} name */
function quoteIdent(name) {
  return `"${name.replaceAll('"', '""')}"`;
}

/** @param {string} text */
function quoteLiteral(text) {
  return `'${text.replaceAll("'", "''")}'`;
}

/**
 * Rows per table in a `pg_dump --data-only` file written with COPY.
 * Each data line between `COPY "s"."t" (...) FROM stdin;` and `\.` is one row;
 * COPY text format escapes newlines inside values as `\n`, so a row is one line.
 * @param {string} sql
 * @returns {Record<string, number>} keyed `schema.table`
 */
export function countCopyRows(sql) {
  /** @type {Record<string, number>} */
  const counts = {};
  let current = null;
  for (const raw of sql.split('\n')) {
    const line = raw.endsWith('\r') ? raw.slice(0, -1) : raw;
    if (current === null) {
      const m = COPY_RE.exec(line);
      if (m) {
        current = `${unquote(m[1])}.${unquote(m[2])}`;
        counts[current] = counts[current] ?? 0;
      }
      continue;
    }
    if (line === '\\.') {
      current = null;
      continue;
    }
    counts[current] += 1;
  }
  if (current !== null) throw new Error(`COPY block for ${current} has no terminating \\. line`);
  return counts;
}

/**
 * @param {string} kind
 * @returns {string}
 */
export function prefixFor(kind) {
  const prefix = PREFIXES[/** @type {keyof typeof PREFIXES} */ (kind)];
  if (!prefix || !Object.hasOwn(PREFIXES, kind)) {
    throw new Error(`Unknown backup kind "${kind}" (expected ${Object.keys(PREFIXES).join(', ')})`);
  }
  return prefix;
}

/**
 * R2 object key for a backup taken at `date` (UTC).
 * @param {string} kind nightly | pre-migration | post-event
 * @param {Date | string} date
 */
export function objectKey(kind, date) {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) throw new Error(`Invalid backup date "${date}"`);
  const stamp = d.toISOString().replace(/\.\d{3}Z$/, 'Z').replaceAll(':', '-');
  return `${prefixFor(kind)}${NAME_PREFIX}${stamp}-${kind}${SUFFIX}`;
}

/**
 * Newest backup key by the UTC stamp in its name; other keys are ignored.
 * @param {Iterable<string>} keys
 * @returns {string | null}
 */
export function pickLatestKey(keys) {
  let best = null;
  let bestStamp = '';
  for (const key of keys) {
    const m = KEY_RE.exec(key.trim());
    if (!m) continue;
    // The stamp format sorts lexically in time order
    if (m[1] > bestStamp || (m[1] === bestStamp && key.trim() > /** @type {string} */ (best))) {
      best = key.trim();
      bestStamp = m[1];
    }
  }
  return best;
}

/**
 * @param {{ kind: string, createdAt: string, gitSha: string, counts: Record<string, number>, documents: object, migrationVersion?: string }} input
 */
export function buildManifest({ kind, createdAt, gitSha, counts, documents, migrationVersion = '' }) {
  prefixFor(kind);
  return {
    format: 1,
    kind,
    created_at: createdAt,
    git_sha: gitSha,
    migration_version: migrationVersion,
    counts: Object.fromEntries(Object.entries(counts).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))),
    documents,
  };
}

/**
 * One-line summary of a manifest for the restore log.
 * @param {ReturnType<typeof buildManifest>} m
 */
export function describeManifest(m) {
  const d = /** @type {{ files?: number, bucket_present?: boolean }} */ (m.documents ?? {});
  return `Backup: kind ${m.kind}, taken ${m.created_at}, commit ${m.git_sha}, migration ${m.migration_version || 'unknown'}, ${Object.keys(m.counts).length} tables, ${d.files ?? 0} documents (bucket present: ${d.bucket_present})`;
}

/**
 * SQL returning one `table<TAB>count` row per counted table (run with psql -At -F tab).
 * @param {Record<string, number>} counts keyed `schema.table`
 */
export function countsQuery(counts) {
  const tables = Object.keys(counts).sort();
  if (tables.length === 0) return 'select null::text, null::bigint where false;\n';
  const parts = tables.map((table) => {
    const dot = table.indexOf('.');
    const schema = table.slice(0, dot);
    const name = table.slice(dot + 1);
    return `select ${quoteLiteral(table)}, count(*) from ${quoteIdent(schema)}.${quoteIdent(name)}`;
  });
  return `${parts.join('\nunion all\n')};\n`;
}

/**
 * @param {Record<string, number>} expected manifest counts
 * @param {string} actualTsv psql -At -F '\t' output of countsQuery
 * @returns {{ ok: boolean, mismatches: string[], report: string[] }}
 */
export function compareCounts(expected, actualTsv) {
  /** @type {Map<string, number>} */
  const actual = new Map();
  for (const raw of actualTsv.split('\n')) {
    const line = raw.replace(/\r$/, '');
    if (!line.trim()) continue;
    const tab = line.lastIndexOf('\t');
    if (tab < 0) throw new Error(`Unexpected count line: ${line}`);
    actual.set(line.slice(0, tab), Number(line.slice(tab + 1)));
  }

  const mismatches = [];
  for (const [table, want] of Object.entries(expected)) {
    const got = actual.get(table);
    if (got === undefined) {
      mismatches.push(`${table}: expected ${want} rows, table missing after restore`);
    } else if (GROWING_TABLES.includes(table) ? got < want : got !== want) {
      mismatches.push(`${table}: expected ${want} rows, restored ${got}`);
    }
  }

  const report = KEY_TABLES.map((table) =>
    Object.hasOwn(expected, table)
      ? `${table}: ${actual.get(table) ?? 'missing'} restored / ${expected[table]} in backup`
      : `${table}: not in this backup`,
  );
  report.push(`${Object.keys(expected).length} tables compared, ${mismatches.length} mismatches`);
  return { ok: mismatches.length === 0, mismatches, report };
}

/**
 * Decode one field of COPY text format (`\\N` is null).
 * @param {string} field
 * @returns {string | null}
 */
export function unescapeCopyField(field) {
  if (field === '\\N') return null;
  const simple = { b: '\b', f: '\f', n: '\n', r: '\r', t: '\t', v: '\v' };
  return field.replace(/\\(?:([0-7]{1,3})|x([0-9a-fA-F]{1,2})|(.))/g, (_, oct, hex, ch) => {
    if (oct) return String.fromCharCode(parseInt(oct, 8));
    if (hex) return String.fromCharCode(parseInt(hex, 16));
    return simple[/** @type {keyof typeof simple} */ (ch)] ?? ch;
  });
}

/**
 * Rows of one table's COPY block, as objects keyed by the block's column list.
 * @param {string} sql data-only dump written with COPY
 * @param {string} table `schema.table`
 * @returns {Record<string, string | null>[]}
 */
export function copyRows(sql, table) {
  const rows = [];
  /** @type {string[] | null} */
  let columns = null;
  for (const raw of sql.split('\n')) {
    const line = raw.endsWith('\r') ? raw.slice(0, -1) : raw;
    if (columns === null) {
      const m = COPY_RE.exec(line);
      if (m && `${unquote(m[1])}.${unquote(m[2])}` === table) {
        const list = /\((.*)\)\s+FROM\s+stdin;\s*$/i.exec(line);
        if (!list) throw new Error(`COPY block for ${table} has no column list`);
        columns = (list[1].match(/"(?:[^"]|"")+"|[^\s,"]+/g) ?? []).map(unquote);
      }
      continue;
    }
    if (line === '\\.') {
      columns = null;
      continue;
    }
    const fields = line.split('\t');
    const cols = /** @type {string[]} */ (columns);
    rows.push(Object.fromEntries(cols.map((c, i) => [c, unescapeCopyField(fields[i] ?? '\\N')])));
  }
  return rows;
}

/**
 * Names of the `documents` bucket's storage.objects rows in a data dump.
 * @param {string} sql
 * @returns {string[]}
 */
export function documentObjectsInDump(sql) {
  return copyRows(sql, 'storage.objects')
    .filter((r) => r.bucket_id === 'documents' && r.name)
    .map((r) => /** @type {string} */ (r.name))
    .sort();
}

/**
 * Migration files (`<version>_name.sql`) newer than `version`, in filename order.
 * An empty version means unknown: apply none.
 * @param {Iterable<string>} files
 * @param {string | null | undefined} version
 * @returns {string[]}
 */
export function pendingMigrations(files, version) {
  if (!version || !/^\d+$/.test(version)) return [];
  const base = BigInt(version);
  return [...files]
    .filter((f) => /^\d+_.*\.sql$/.test(f) && BigInt(/** @type {RegExpExecArray} */ (/^\d+/.exec(f))[0]) > base)
    .sort();
}

/**
 * Archived documents checked against storage.objects rows (INV-16): each must
 * exist and, when the row records a size, have exactly that many bytes.
 * @param {Iterable<{ name: string, size?: number | null }>} objects
 * @param {Map<string, number>} fileSizes archive path → bytes
 * @returns {{ missing: string[], wrongSize: string[] }}
 */
export function checkDocuments(objects, fileSizes) {
  const missing = new Set();
  const wrongSize = new Set();
  for (const { name, size } of objects) {
    if (!name) continue;
    const got = fileSizes.get(name);
    if (got === undefined) missing.add(name);
    else if (typeof size === 'number' && Number.isFinite(size) && got !== size) {
      wrongSize.add(`${name}: archived ${got} bytes, storage.objects says ${size}`);
    }
  }
  return { missing: [...missing].sort(), wrongSize: [...wrongSize].sort() };
}

/**
 * Parse `name<TAB>size` lines (size may be empty).
 * @param {string} tsv
 * @returns {{ name: string, size: number | null }[]}
 */
export function parseObjectsTsv(tsv) {
  return tsv
    .split('\n')
    .map((l) => l.replace(/\r$/, ''))
    .filter((l) => l !== '')
    .map((line) => {
      const tab = line.lastIndexOf('\t');
      if (tab < 0) return { name: line, size: null };
      const raw = line.slice(tab + 1).trim();
      return { name: line.slice(0, tab), size: raw === '' ? null : Number(raw) };
    });
}

/**
 * Every file under `dir` with its size, keyed by relative `/`-separated path.
 * @param {string} dir
 * @returns {Map<string, number>}
 */
export function listFileSizes(dir) {
  const root = resolve(dir);
  return new Map(listFiles(dir).map((f) => [f, statSync(join(root, ...f.split('/'))).size]));
}

/**
 * `documents` objects referenced by the database but absent from the archive (INV-16).
 * @param {Iterable<string>} objectNames storage.objects names for bucket `documents`
 * @param {Iterable<string>} fileList archive paths relative to documents/, `/`-separated
 * @returns {string[]}
 */
export function missingDocuments(objectNames, fileList) {
  const files = new Set([...fileList].map((f) => f.replaceAll('\\', '/')));
  return [...new Set([...objectNames].filter((n) => n !== '' && !files.has(n)))].sort();
}

/**
 * Every file under `dir`, relative and `/`-separated.
 * @param {string} dir
 * @returns {string[]}
 */
export function listFiles(dir) {
  const root = resolve(dir);
  return readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => relative(root, join(e.parentPath, e.name)).split(sep).join('/'));
}

/** @param {string[]} args */
function main(args) {
  const [cmd, ...rest] = args;
  const need = (n) => {
    if (rest.length < n) usage();
  };
  switch (cmd) {
    case 'key':
      need(2);
      console.log(objectKey(rest[0], rest[1]));
      return 0;
    case 'manifest': {
      need(5);
      const [kind, createdAt, gitSha, dataPath, documentsPath, migrationVersion = ''] = rest;
      const counts = countCopyRows(readFileSync(dataPath, 'utf8'));
      const documents = JSON.parse(readFileSync(documentsPath, 'utf8'));
      console.log(JSON.stringify(buildManifest({ kind, createdAt, gitSha, counts, documents, migrationVersion: migrationVersion.trim() }), null, 2));
      return 0;
    }
    case 'check-dump-docs': {
      need(2);
      const names = documentObjectsInDump(readFileSync(rest[0], 'utf8'));
      const missing = missingDocuments(names, listFiles(rest[1]));
      if (missing.length) {
        console.error(`${missing.length} documents object(s) are in storage.objects but were not copied:`);
        for (const name of missing) console.error(`  ${name}`);
        return 1;
      }
      console.log(`All ${names.length} documents object(s) in storage.objects were copied.`);
      return 0;
    }
    case 'pending-migrations': {
      need(2);
      const manifest = JSON.parse(readFileSync(rest[0], 'utf8'));
      if (!manifest.migration_version) {
        console.error('The backup records no migration_version: applying no migrations.');
      }
      for (const f of pendingMigrations(readdirSync(rest[1]), manifest.migration_version)) console.log(f);
      return 0;
    }
    case 'latest': {
      const key = pickLatestKey(readFileSync(0, 'utf8').split(/[\t\n]/));
      if (!key) {
        console.error('No backup found under that prefix.');
        return 1;
      }
      console.log(key);
      return 0;
    }
    case 'describe':
      need(1);
      console.log(describeManifest(JSON.parse(readFileSync(rest[0], 'utf8'))));
      return 0;
    case 'counts-query':
      need(1);
      process.stdout.write(countsQuery(JSON.parse(readFileSync(rest[0], 'utf8')).counts));
      return 0;
    case 'compare': {
      need(2);
      const manifest = JSON.parse(readFileSync(rest[0], 'utf8'));
      const result = compareCounts(manifest.counts, readFileSync(rest[1], 'utf8'));
      for (const line of result.report) console.log(line);
      for (const line of result.mismatches) console.error(`MISMATCH ${line}`);
      return result.ok ? 0 : 1;
    }
    case 'missing-docs': {
      need(2);
      const objects = parseObjectsTsv(readFileSync(rest[0], 'utf8'));
      const { missing, wrongSize } = checkDocuments(objects, listFileSizes(rest[1]));
      if (missing.length) {
        console.error(`${missing.length} documents object(s) are referenced in storage.objects but missing from the archive:`);
        for (const name of missing) console.error(`  ${name}`);
      }
      if (wrongSize.length) {
        console.error(`${wrongSize.length} archived document(s) differ in size from storage.objects:`);
        for (const line of wrongSize) console.error(`  ${line}`);
      }
      if (missing.length || wrongSize.length) return 1;
      console.log(`Every documents object in storage.objects is in the archive with its recorded size (${objects.length} objects).`);
      return 0;
    }
    default:
      return usage();
  }
}

function usage() {
  console.error('usage: node scripts/backup-manifest.mjs key|manifest|check-dump-docs|describe|latest|counts-query|compare|missing-docs|pending-migrations ... (see the header)');
  process.exit(2);
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (err) {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  }
}
