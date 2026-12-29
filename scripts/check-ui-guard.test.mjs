// node:test cases for scripts/check-ui-guard.mjs (AD-21 raw-element guard,
// F0-REQ-15). Each fixture is a temp repo; the root is passed as argument.
// Run: npm run test:guards
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkUiGuard, findRawElements } from './check-ui-guard.mjs';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), 'check-ui-guard.mjs');

/** A minimal migrated repo that passes; `extra` adds files. */
function fixture(extra = {}) {
  const root = mkdtempSync(join(tmpdir(), 'ui-guard-'));
  const files = {
    'src/ui/index.js': `export { Button } from './primitives/Button.jsx';\n`,
    // Raw elements are allowed inside src/ui
    'src/ui/primitives/Button.jsx': `export const Button = (p) => <button {...p} />;\nexport const I = () => <input />;\n`,
    'src/ui/dates/Native.jsx': `export const N = () => <select><option /></select>;\nexport const T = () => <textarea />;\n`,
    'src/views/HomePage.jsx': `import { Button } from '../ui/index.js';\nexport default () => <Button variant="primary">Go</Button>;\n`,
    'README.md': '<button> in docs is not scanned\n',
    ...extra,
  };
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
  return root;
}

/** Run the guard as CI does and return { code, output }. */
function runCli(root) {
  const r = spawnSync(process.execPath, [SCRIPT, root], { encoding: 'utf8' });
  return { code: r.status, output: r.stdout + r.stderr };
}

test('clean repo, raw elements only inside src/ui: exit 0', () => {
  const root = fixture();
  try {
    assert.deepEqual(checkUiGuard(root), []);
    const { code, output } = runCli(root);
    assert.equal(code, 0, output);
    assert.match(output, /ok/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

for (const element of ['button', 'input', 'select', 'textarea']) {
  test(`raw <${element}> in a page fails, naming path:line and the element`, () => {
    const root = fixture({ 'src/views/ContactPage.jsx': `export default () => (\n  <div>\n    <${element} className="x" />\n  </div>\n);\n` });
    try {
      const { code, output } = runCli(root);
      assert.equal(code, 1, output);
      assert.match(output, new RegExp(`src/views/ContactPage\\.jsx:3 <${element}>`));
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
}

test('createElement of a raw control fails', () => {
  const root = fixture({ 'src/lib/form.js': `const a = document.createElement('input');\nconst b = React.createElement("button", null);\nconst c = document.createElement('form');\n` });
  try {
    const { code, output } = runCli(root);
    assert.equal(code, 1, output);
    assert.match(output, /src\/lib\/form\.js:1 createElement\('input'\)/);
    assert.match(output, /src\/lib\/form\.js:2 createElement\('button'\)/);
    assert.doesNotMatch(output, /createElement\('form'\)/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('every scanned extension is checked (.astro, .mjs, .ts, .tsx, .js)', () => {
  const root = fixture({
    'src/pages/x.astro': '<button>x</button>\n',
    'src/lib/a.mjs': 'const s = "<input>";\n',
    'src/lib/b.ts': 'const s = "<select>";\n',
    'src/lib/c.tsx': 'export const C = () => <textarea />;\n',
    'src/lib/d.js': 'const s = "<button>";\n',
    'src/lib/e.css': '/* <button> */\n',
  });
  try {
    const found = checkUiGuard(root);
    assert.deepEqual(found, [
      'src/lib/a.mjs:1 <input>',
      'src/lib/b.ts:1 <select>',
      'src/lib/c.tsx:1 <textarea>',
      'src/lib/d.js:1 <button>',
      'src/pages/x.astro:1 <button>',
    ]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('look-alikes are not flagged: <Button, <ButtonGroup, "<inputs" in a string', () => {
  assert.deepEqual(findRawElements(`<Button>a</Button>\n<ButtonGroup />\nconst s = "<inputs and outputs>";\n<Selectable />\n<buttons />\n`), []);
});

test('src/ui-old is outside src/ui and is scanned', () => {
  const root = fixture({ 'src/ui-old/Button.jsx': `export const B = () => <button />;\n` });
  try {
    const { code, output } = runCli(root);
    assert.equal(code, 1, output);
    assert.match(output, /src\/ui-old\/Button\.jsx:1 <button>/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('several findings on one line are all reported', () => {
  assert.deepEqual(findRawElements('<label><input /><button /></label>'), [
    { line: 1, element: '<input>' },
    { line: 1, element: '<button>' },
  ]);
});

test('a repository with no readable src/ fails, it does not pass', () => {
  const root = mkdtempSync(join(tmpdir(), 'ui-guard-'));
  try {
    assert.throws(() => checkUiGuard(root));
    assert.notEqual(spawnSync(process.execPath, [SCRIPT, root], { encoding: 'utf8' }).status, 0);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('the real repository passes', () => {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  assert.deepEqual(checkUiGuard(root), []);
});
