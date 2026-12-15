// Verifies web/index.html and web/app.js stay in sync: valid JS syntax, every data-t key translated in both EN and TR,
// every data-cmd key present in commands(), and all installation paths preserved.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const html = fs.readFileSync(path.join(root, 'web/index.html'), 'utf8');
const appJs = fs.readFileSync(path.join(root, 'web/app.js'), 'utf8');

test('JavaScript entrypoints pass node --check syntax validation', () => {
  for (const rel of ['web/app.js', 'web/core.js', 'web/analytics.js', 'packaging/npm/bin/wrapped-for-claude.js']) {
    execFileSync(process.execPath, ['--check', path.join(root, rel)]);
  }
});

test('every data-t key in index.html exists in both EN and TR dictionaries, and EN/TR keys match', () => {
  // Evaluate only the T object safely from app.js by slicing from `const T = {` to `\n};\nconst store`.
  const start = appJs.indexOf('const T = {');
  const end = appJs.indexOf('\n};\nconst store');
  assert.ok(start > 0 && end > start, 'could not locate T dictionary in web/app.js');
  const T = new Function(`${appJs.slice(start, end + 3)}; return T;`)();
  const enKeys = new Set(Object.keys(T.en));
  const trKeys = new Set(Object.keys(T.tr));
  for (const k of enKeys) assert.ok(trKeys.has(k), `TR dictionary missing key: ${k}`);
  for (const k of trKeys) assert.ok(enKeys.has(k), `EN dictionary missing key: ${k}`);

  for (const m of html.matchAll(/data-t(?:-aria)?="([^"]+)"/g)) {
    assert.ok(enKeys.has(m[1]), `index.html data-t="${m[1]}" missing from EN`);
    assert.ok(trKeys.has(m[1]), `index.html data-t="${m[1]}" missing from TR`);
  }
});

test('every data-cmd key in index.html exists in commands() and all install options are preserved', () => {
  const cmdBlock = appJs.match(/const commands = \(\) => \(\{([\s\S]*?)\}\);/);
  assert.ok(cmdBlock, 'could not locate commands() in web/app.js');
  const defined = new Set([...cmdBlock[1].matchAll(/^\s*([a-z]+):/gm)].map(m => m[1]));

  for (const required of ['npx', 'brew', 'sh', 'ps', 'skill', 'skillself', 'skillcurl', 'mcp', 'mkt', 'plug', 'keep']) {
    assert.ok(defined.has(required), `commands() missing ${required}`);
  }
  for (const m of html.matchAll(/data-cmd="([^"]+)"/g)) {
    assert.ok(defined.has(m[1]), `index.html data-cmd="${m[1]}" missing from commands()`);
  }
  for (const act of ['copyagent', 'sendpc', 'demo', 'setup', 'copycmd', 'desktop', 'cli', 'setuphelp']) {
    assert.ok(html.includes(`data-act="${act}"`), `index.html missing action ${act}`);
  }
  assert.ok(html.includes('id="chat-import"'), 'index.html missing chat export dropzone');
});
