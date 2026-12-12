// Keeps the plugin's JavaScript scanner (plugin-directory/mcp/scan.mjs) in step with scan.go: both must turn
// testdata into the same aggregate. Run with: TZ=UTC node --test test/
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { commandNames, compactSummary, scanClaude } from '../plugin-directory/mcp/scan.mjs';

const here = fileURLToPath(new URL('..', import.meta.url));

test('matches scan.go on testdata', async () => {
  assert.equal(new Date(0).getTimezoneOffset(), 0, 'run with TZ=UTC, as the Go golden test does');
  const got = await scanClaude(here + 'testdata/claude', here + 'testdata/app');
  const want = JSON.parse(fs.readFileSync(here + 'testdata/scan.golden.json', 'utf8'));
  assert.deepEqual(got, want);
  const out = JSON.stringify(got);
  for (const secret of ['secret', 'Secret', '/tmp/demo', 'fix the test', './...', '/sessions', 'personality', 'lastCost', '12.5']) {
    assert.ok(!out.includes(secret), `aggregate leaks ${secret}`);
  }
});

test('packs sessions as minutes since Jan 1', async () => {
  const c = JSON.parse(compactSummary(await scanClaude(here + 'testdata/claude', here + 'testdata/app')));
  assert.equal(c.v, 3);
  assert.equal(c.y0, 2026);
  assert.deepEqual(c.s[0], [0, 2, 0, 5, 'h', '']);
  assert.deepEqual(c.s[1], [1440, 3, 5, 4, 't', 'c']);
  assert.equal(c.coverage, undefined);
});

test('command names, as TestCommandNames in scan_test.go', () => {
  const cases = {
    'cd /x && git status': ['git status'],
    'GOOS=linux go build -o x . | tee log': ['go build', 'tee'],
    'git -C /repo push origin main': ['git'],
    'grep -r "a|b" . ; ./deploy.sh --token=x': ['grep', 'other'],
    'sudo rtk docker compose up': ['docker compose'],
    "python3 - <<'X'\nimport os | sys\nX": ['python3'],
  };
  for (const [cmd, want] of Object.entries(cases)) assert.deepEqual(commandNames(cmd), want, cmd);
});
