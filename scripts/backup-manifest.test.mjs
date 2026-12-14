// node:test cases for scripts/backup-manifest.mjs and scripts/r2-lifecycle.json
// (AD-28; F0-REQ-23, F0-REQ-25, F0-REQ-28, INV-16). Run: npm run test:guards
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildManifest,
  checkDocuments,
  compareCounts,
  copyRows,
  countCopyRows,
  documentObjectsInDump,
  parseObjectsTsv,
  pendingMigrations,
  unescapeCopyField,
  countsQuery,
  listFiles,
  missingDocuments,
  objectKey,
  pickLatestKey,
  prefixFor,
} from './backup-manifest.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(HERE, 'backup-manifest.mjs');

/** Run the CLI and return { code, stdout, stderr }. */
function cli(args, input) {
  const r = spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8', input });
  return { code: r.status, stdout: r.stdout, stderr: r.stderr };
}

const DATA_SQL = [
  'SET session_replication_role = replica;',
  '',
  'SET statement_timeout = 0;',
  '--',
  '-- Data for Name: users; Type: TABLE DATA; Schema: auth; Owner: supabase_auth_admin',
  '--',
  '',
  'COPY "auth"."users" ("instance_id", "id", "email") FROM stdin;',
  '\\N\tu-1\ta@example.com',
  '\\N\tu-2\tb@example.com',
  '\\.',
  '',
  'COPY "public"."events" ("id", "slug", "description") FROM stdin;',
  '1\tsummit-2027\tLine one\\nLine two\\nLine three',
  '\\.',
  '',
  'COPY "public"."orders" ("id") FROM stdin;',
  '\\.',
  '',
  'COPY "storage"."objects" ("id", "bucket_id", "name") FROM stdin;',
  'o-1\tdocuments\tinvoices/INV-000001.pdf',
  'o-2\tevent-media\tcover.jpg',
  '\\.',
  '',
  "SELECT pg_catalog.setval('\"public\".\"events_id_seq\"', 1, true);",
  'RESET ALL;',
  '',
].join('\n');

test('countCopyRows counts rows per COPY block, including empty tables', () => {
  assert.deepEqual(countCopyRows(DATA_SQL), {
    'auth.users': 2,
    'public.events': 1,
    'public.orders': 0,
    'storage.objects': 2,
  });
});

test('countCopyRows treats escaped newlines as one row and handles CRLF and bare identifiers', () => {
  const sql = 'COPY public.notes (id, body) FROM stdin;\r\n1\ta\\nb\\r\\nc\r\n2\t\\\\.\r\n\\.\r\n';
  assert.deepEqual(countCopyRows(sql), { 'public.notes': 2 });
});

test('countCopyRows unescapes quoted identifiers', () => {
  const sql = 'COPY "public"."we""ird" ("id") FROM stdin;\n1\n\\.\n';
  assert.deepEqual(countCopyRows(sql), { 'public.we"ird': 1 });
});

test('countCopyRows rejects a truncated COPY block', () => {
  assert.throws(() => countCopyRows('COPY "public"."orders" ("id") FROM stdin;\n1\n'), /no terminating/);
});

test('objectKey names backups by UTC time under the kind prefix', () => {
  const at = '2026-12-14T00:30:05.123Z';
  assert.equal(objectKey('nightly', at), 'nightly/afrilink-portal-2026-12-14T00-30-05Z-nightly.tar.gz.age');
  assert.equal(objectKey('pre-migration', new Date(at)), 'nightly/afrilink-portal-2026-12-14T00-30-05Z-pre-migration.tar.gz.age');
  assert.equal(objectKey('post-event', at), 'post-event/afrilink-portal-2026-12-14T00-30-05Z-post-event.tar.gz.age');
  // A non-UTC input is converted to UTC
  assert.equal(objectKey('nightly', '2026-12-14T02:30:05+02:00'), 'nightly/afrilink-portal-2026-12-14T00-30-05Z-nightly.tar.gz.age');
});

test('objectKey and prefixFor reject unknown kinds and bad dates', () => {
  assert.throws(() => objectKey('weekly', '2026-12-14T00:00:00Z'), /Unknown backup kind/);
  assert.throws(() => prefixFor('toString'), /Unknown backup kind/);
  assert.throws(() => objectKey('nightly', 'not a date'), /Invalid backup date/);
});

test('pickLatestKey picks the newest stamp and ignores other keys', () => {
  const keys = [
    'nightly/afrilink-portal-2026-12-13T00-30-00Z-nightly.tar.gz.age',
    'nightly/afrilink-portal-2026-12-14T09-15-00Z-pre-migration.tar.gz.age',
    'nightly/afrilink-portal-2026-12-14T00-30-00Z-nightly.tar.gz.age',
    'nightly/notes.txt',
    'nightly/afrilink-portal-2027-01-01T00-00-00Z-nightly.tar.gz',
    '',
    'None',
  ];
  assert.equal(pickLatestKey(keys), 'nightly/afrilink-portal-2026-12-14T09-15-00Z-pre-migration.tar.gz.age');
  assert.equal(pickLatestKey([]), null);
  assert.equal(pickLatestKey(['None']), null);
});

test('buildManifest records kind, time, commit, sorted counts and the documents summary', () => {
  const m = buildManifest({
    kind: 'nightly',
    createdAt: '2026-12-14T00:30:05Z',
    gitSha: 'abc123',
    counts: { 'public.orders': 3, 'auth.users': 2 },
    documents: { bucket: 'documents', bucket_present: false, files: 0, bytes: 0 },
  });
  assert.deepEqual(m, {
    format: 1,
    kind: 'nightly',
    created_at: '2026-12-14T00:30:05Z',
    git_sha: 'abc123',
    migration_version: '',
    counts: { 'auth.users': 2, 'public.orders': 3 },
    documents: { bucket: 'documents', bucket_present: false, files: 0, bytes: 0 },
  });
  assert.deepEqual(Object.keys(m.counts), ['auth.users', 'public.orders']);
  assert.throws(() => buildManifest({ kind: 'bad', createdAt: '', gitSha: '', counts: {}, documents: {} }), /Unknown backup kind/);
});

test('countsQuery quotes identifiers and returns one row per table', () => {
  const sql = countsQuery({ 'public.orders': 3, 'public.we"ird': 1, "public.it's": 0 });
  assert.equal(
    sql,
    [
      `select 'public.it''s', count(*) from "public"."it's"`,
      `select 'public.orders', count(*) from "public"."orders"`,
      `select 'public.we"ird', count(*) from "public"."we""ird"`,
    ].join('\nunion all\n') + ';\n',
  );
  assert.equal(countsQuery({}), 'select null::text, null::bigint where false;\n');
});

test('compareCounts passes when every count matches', () => {
  const expected = { 'public.orders': 3, 'public.tickets': 5, 'public.invoices': 2, 'public.credit_notes': 0 };
  const r = compareCounts(expected, 'public.orders\t3\npublic.tickets\t5\r\npublic.invoices\t2\npublic.credit_notes\t0\n');
  assert.equal(r.ok, true);
  assert.deepEqual(r.mismatches, []);
  assert.ok(r.report.includes('public.invoices: 2 restored / 2 in backup'));
  assert.ok(r.report.includes('public.credit_notes: 0 restored / 0 in backup'));
});

test('compareCounts fails on a mismatch and on a table missing after restore', () => {
  const r = compareCounts({ 'public.orders': 3, 'public.tickets': 5 }, 'public.orders\t2\n');
  assert.equal(r.ok, false);
  assert.deepEqual(r.mismatches, [
    'public.orders: expected 3 rows, restored 2',
    'public.tickets: expected 5 rows, table missing after restore',
  ]);
});

test('compareCounts says "not in this backup" for absent invoice tables and still passes', () => {
  const r = compareCounts({ 'public.orders': 1 }, 'public.orders\t1\n');
  assert.equal(r.ok, true);
  assert.ok(r.report.includes('public.invoices: not in this backup'));
  assert.ok(r.report.includes('public.credit_notes: not in this backup'));
});

test('compareCounts lets pg_cron run logs grow after restore, but not shrink', () => {
  assert.equal(compareCounts({ 'cron.job_run_details': 4 }, 'cron.job_run_details\t6\n').ok, true);
  assert.equal(compareCounts({ 'cron.job_run_details': 4 }, 'cron.job_run_details\t3\n').ok, false);
});

test('missingDocuments lists objects the archive lacks', () => {
  const files = ['invoices/INV-000001.pdf', 'credit-notes\\CN-000002.pdf'];
  assert.deepEqual(missingDocuments(['invoices/INV-000001.pdf', 'credit-notes/CN-000002.pdf', ''], files), []);
  assert.deepEqual(
    missingDocuments(['invoices/INV-000003.pdf', 'invoices/INV-000001.pdf', 'a.pdf', 'a.pdf'], files),
    ['a.pdf', 'invoices/INV-000003.pdf'],
  );
});

test('unescapeCopyField decodes COPY text escapes and null', () => {
  assert.equal(unescapeCopyField('\\N'), null);
  assert.equal(unescapeCopyField('a\\tb\\nc\\\\d'), 'a\tb\nc\\d');
  assert.equal(unescapeCopyField('\\101\\x42'), 'AB');
  assert.equal(unescapeCopyField('plain/path.pdf'), 'plain/path.pdf');
});

test('copyRows maps each row by the COPY column list, whatever the column order', () => {
  const sql = [
    'COPY "storage"."objects" ("name", "id", "bucket_id", "metadata") FROM stdin;',
    'invoices/INV-1.pdf\to-1\tdocuments\t{"size": 10}',
    'cover.jpg\to-2\tevent-media\t\\N',
    'folder/with\\ttab.pdf\to-3\tdocuments\t\\N',
    '\\.',
    'COPY public.other (id, name) FROM stdin;',
    '1\tx',
    '\\.',
  ].join('\n');
  assert.deepEqual(copyRows(sql, 'storage.objects')[1], { name: 'cover.jpg', id: 'o-2', bucket_id: 'event-media', metadata: null });
  assert.deepEqual(copyRows(sql, 'public.other'), [{ id: '1', name: 'x' }]);
  assert.deepEqual(copyRows(sql, 'public.absent'), []);
  assert.deepEqual(documentObjectsInDump(sql), ['folder/with\ttab.pdf', 'invoices/INV-1.pdf']);
  assert.deepEqual(documentObjectsInDump(DATA_SQL), ['invoices/INV-000001.pdf']);
  assert.deepEqual(documentObjectsInDump('SET x = 1;\n'), []);
});

test('pendingMigrations returns files newer than the backup, in order', () => {
  const files = [
    '20261220000000_e01_roles.sql',
    '20261214000000_baseline_events_schema.sql',
    '20261215000000_f0_outbox.sql',
    'README.md',
    'notes_20261230.sql',
  ];
  assert.deepEqual(pendingMigrations(files, '20261214000000'), ['20261215000000_f0_outbox.sql', '20261220000000_e01_roles.sql']);
  assert.deepEqual(pendingMigrations(files, '20261220000000'), []);
  assert.deepEqual(pendingMigrations(files, '20261201000000').length, 3);
  assert.deepEqual(pendingMigrations(files, ''), []);
  assert.deepEqual(pendingMigrations(files, undefined), []);
});

test('checkDocuments fails on missing files and on byte-size differences', () => {
  const files = new Map([['invoices/INV-1.pdf', 10], ['invoices/INV-2.pdf', 7]]);
  assert.deepEqual(checkDocuments([{ name: 'invoices/INV-1.pdf', size: 10 }, { name: 'invoices/INV-2.pdf', size: null }], files), {
    missing: [],
    wrongSize: [],
  });
  assert.deepEqual(
    checkDocuments([{ name: 'invoices/INV-1.pdf', size: 11 }, { name: 'invoices/INV-3.pdf', size: 5 }, { name: '' }], files),
    { missing: ['invoices/INV-3.pdf'], wrongSize: ['invoices/INV-1.pdf: archived 10 bytes, storage.objects says 11'] },
  );
  assert.deepEqual(parseObjectsTsv('a.pdf\t10\r\nb.pdf\t\nc.pdf\n'), [
    { name: 'a.pdf', size: 10 },
    { name: 'b.pdf', size: null },
    { name: 'c.pdf', size: null },
  ]);
});

test('r2-lifecycle.json expires nightly/ after 30 days and never touches post-event/ (F0-REQ-25)', () => {
  const config = JSON.parse(readFileSync(join(HERE, 'r2-lifecycle.json'), 'utf8'));
  assert.equal(config.Rules.length, 1);
  const [rule] = config.Rules;
  assert.equal(rule.Status, 'Enabled');
  assert.deepEqual(rule.Filter, { Prefix: 'nightly/' });
  assert.deepEqual(rule.Expiration, { Days: 30 });
  assert.deepEqual(rule.AbortIncompleteMultipartUpload, { DaysAfterInitiation: 1 });
  assert.ok(!JSON.stringify(config).includes('post-event'));
});

test('CLI: key, latest, manifest, counts-query, compare and missing-docs', () => {
  const dir = mkdtempSync(join(tmpdir(), 'backup-manifest-'));
  try {
    assert.equal(cli(['key', 'post-event', '2026-12-14T10:00:00Z']).stdout.trim(), 'post-event/afrilink-portal-2026-12-14T10-00-00Z-post-event.tar.gz.age');
    assert.equal(cli(['key', 'weekly', '2026-12-14T10:00:00Z']).code, 1);

    const latest = cli(['latest'], 'nightly/afrilink-portal-2026-12-13T00-30-00Z-nightly.tar.gz.age\tnightly/afrilink-portal-2026-12-14T00-30-00Z-nightly.tar.gz.age\n');
    assert.equal(latest.code, 0);
    assert.equal(latest.stdout.trim(), 'nightly/afrilink-portal-2026-12-14T00-30-00Z-nightly.tar.gz.age');
    const none = cli(['latest'], 'None\n');
    assert.equal(none.code, 1);
    assert.match(none.stderr, /No backup found/);

    writeFileSync(join(dir, 'data.sql'), DATA_SQL);
    writeFileSync(join(dir, 'documents.json'), JSON.stringify({ bucket: 'documents', bucket_present: true, files: 1, bytes: 10 }));
    const made = cli(['manifest', 'nightly', '2026-12-14T00:30:05Z', 'sha1', join(dir, 'data.sql'), join(dir, 'documents.json'), '20261214000000\n']);
    assert.equal(made.code, 0, made.stderr);
    const manifest = JSON.parse(made.stdout);
    assert.equal(manifest.migration_version, '20261214000000');
    assert.equal(manifest.counts['public.events'], 1);
    assert.equal(manifest.documents.files, 1);
    writeFileSync(join(dir, 'manifest.json'), made.stdout);

    assert.equal(
      cli(['describe', join(dir, 'manifest.json')]).stdout.trim(),
      'Backup: kind nightly, taken 2026-12-14T00:30:05Z, commit sha1, migration 20261214000000, 4 tables, 1 documents (bucket present: true)',
    );
    assert.match(cli(['counts-query', join(dir, 'manifest.json')]).stdout, /from "storage"\."objects"/);

    writeFileSync(join(dir, 'ok.tsv'), 'auth.users\t2\npublic.events\t1\npublic.orders\t0\nstorage.objects\t2\n');
    const ok = cli(['compare', join(dir, 'manifest.json'), join(dir, 'ok.tsv')]);
    assert.equal(ok.code, 0, ok.stderr);
    assert.match(ok.stdout, /public\.invoices: not in this backup/);
    writeFileSync(join(dir, 'bad.tsv'), 'auth.users\t2\npublic.events\t0\npublic.orders\t0\nstorage.objects\t2\n');
    const bad = cli(['compare', join(dir, 'manifest.json'), join(dir, 'bad.tsv')]);
    assert.equal(bad.code, 1);
    assert.match(bad.stderr, /MISMATCH public\.events: expected 1 rows, restored 0/);

    mkdirSync(join(dir, 'documents', 'invoices'), { recursive: true });
    writeFileSync(join(dir, 'documents', 'invoices', 'INV-000001.pdf'), '%PDF-1.7');
    assert.deepEqual(listFiles(join(dir, 'documents')), ['invoices/INV-000001.pdf']);
    writeFileSync(join(dir, 'names.txt'), 'invoices/INV-000001.pdf\t8\n');
    assert.equal(cli(['missing-docs', join(dir, 'names.txt'), join(dir, 'documents')]).code, 0);
    writeFileSync(join(dir, 'names.txt'), 'invoices/INV-000001.pdf\t8\r\ninvoices/INV-000002.pdf\t5\r\n');
    const missing = cli(['missing-docs', join(dir, 'names.txt'), join(dir, 'documents')]);
    assert.equal(missing.code, 1);
    assert.match(missing.stderr, /invoices\/INV-000002\.pdf/);
    writeFileSync(join(dir, 'names.txt'), 'invoices/INV-000001.pdf\t9\n');
    const altered = cli(['missing-docs', join(dir, 'names.txt'), join(dir, 'documents')]);
    assert.equal(altered.code, 1);
    assert.match(altered.stderr, /INV-000001\.pdf: archived 8 bytes, storage\.objects says 9/);

    // Backup-time check: every documents row in data.sql was copied
    assert.equal(cli(['check-dump-docs', join(dir, 'data.sql'), join(dir, 'documents')]).code, 0);
    mkdirSync(join(dir, 'nodocs'));
    const notCopied = cli(['check-dump-docs', join(dir, 'data.sql'), join(dir, 'nodocs')]);
    assert.equal(notCopied.code, 1);
    assert.match(notCopied.stderr, /not copied:\n  invoices\/INV-000001\.pdf/);

    // Migrations newer than the backup
    mkdirSync(join(dir, 'migrations'));
    writeFileSync(join(dir, 'migrations', '20261214000000_baseline.sql'), '');
    writeFileSync(join(dir, 'migrations', '20261215000000_next.sql'), '');
    assert.equal(cli(['pending-migrations', join(dir, 'manifest.json'), join(dir, 'migrations')]).stdout, '20261215000000_next.sql\n');

    // An empty documents/ directory and no referenced objects passes
    mkdirSync(join(dir, 'empty'));
    writeFileSync(join(dir, 'none.txt'), '');
    assert.equal(cli(['missing-docs', join(dir, 'none.txt'), join(dir, 'empty')]).code, 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
