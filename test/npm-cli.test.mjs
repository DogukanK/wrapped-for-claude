// Verifies the pure-JavaScript npx CLI (packaging/npm/bin/wrapped-for-claude.js): synced files, --dry-run parity
// with scan.golden.json, --install-skill / --uninstall-skill, and --keep-year settings preservation.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const cli = path.join(root, 'packaging/npm/bin/wrapped-for-claude.js');

function runCLI(args, extraEnv = {}) {
  return execFileSync(process.execPath, [cli, ...args], {
    encoding: 'utf8',
    env: { ...process.env, TZ: 'UTC', CLAUDECODE: '', CLAUDE_CODE_REMOTE: '', ...extraEnv },
  });
}

test('npm bundled files stay byte-identical to plugin-directory/mcp and web/skill.md', () => {
  assert.equal(
    fs.readFileSync(path.join(root, 'packaging/npm/lib/scan.mjs'), 'utf8'),
    fs.readFileSync(path.join(root, 'plugin-directory/mcp/scan.mjs'), 'utf8'),
  );
  assert.equal(
    fs.readFileSync(path.join(root, 'packaging/npm/lib/mcp.mjs'), 'utf8'),
    fs.readFileSync(path.join(root, 'plugin-directory/mcp/server.mjs'), 'utf8'),
  );
  assert.equal(
    fs.readFileSync(path.join(root, 'packaging/npm/skill.md'), 'utf8'),
    fs.readFileSync(path.join(root, 'web/skill.md'), 'utf8'),
  );
  assert.equal(
    fs.readFileSync(path.join(root, 'skills/wrapped/SKILL.md'), 'utf8'),
    fs.readFileSync(path.join(root, 'web/skill.md'), 'utf8').replaceAll('__WRAPPED_ORIGIN__', 'https://wrapped.kurnaz.dev'),
  );
});

test('npx CLI --dry-run runs in pure JS without network and matches scan.golden.json', () => {
  const emptyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'w4c-dl-'));
  try {
    const out = runCLI([
      '--dry-run',
      '--claude-dir', path.join(root, 'testdata/claude'),
      '--app-dir', path.join(root, 'testdata/app'),
      '--downloads', emptyDir,
    ]);
    assert.match(out, /^Found on this machine:\n/);
    assert.ok(!out.includes('Downloading '), 'must not download a binary in --dry-run');
    const jsonStart = out.indexOf('{\n');
    assert.ok(jsonStart > 0, 'missing aggregate JSON output');
    const got = JSON.parse(out.slice(jsonStart));
    const want = JSON.parse(fs.readFileSync(path.join(root, 'testdata/scan.golden.json'), 'utf8'));
    want.coverage.push({ id: 'chats', n: 0, status: 'missing' });
    assert.deepEqual(got, want);
  } finally {
    fs.rmSync(emptyDir, { recursive: true, force: true });
  }
});

test('npx CLI --install-skill, --uninstall-skill and --keep-year work safely', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'w4c-claude-'));
  try {
    const settingsPath = path.join(dir, 'settings.json');
    const orig = JSON.stringify({ cleanupPeriodDays: 15, theme: 'dark', permissions: { allow: ['Bash(ls)'] } });
    fs.writeFileSync(settingsPath, orig);

    const out1 = runCLI(['--install-skill', '--keep-year', '--claude-dir', dir, '--public', 'https://wrapped.example.com']);
    assert.match(out1, /Installed \/wrapped skill/);
    assert.match(out1, /cleanupPeriodDays/);

    const skillPath = path.join(dir, 'skills/wrapped/SKILL.md');
    const skillText = fs.readFileSync(skillPath, 'utf8');
    assert.ok(skillText.includes('https://wrapped.example.com/install.sh'));
    assert.ok(!skillText.includes('__WRAPPED_ORIGIN__'));

    const updated = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
    assert.equal(updated.cleanupPeriodDays, 365);
    assert.equal(updated.theme, 'dark');
    assert.deepEqual(updated.permissions, { allow: ['Bash(ls)'] });
    assert.equal(fs.readFileSync(`${settingsPath}.bak`, 'utf8'), orig);

    // Idempotent when already 365
    const out2 = runCLI(['--keep-year', '--claude-dir', dir]);
    assert.match(out2, /already keeps 365 days/);

    // Uninstall removes SKILL.md
    const out3 = runCLI(['--uninstall-skill', '--claude-dir', dir]);
    assert.match(out3, /Removed \/wrapped skill/);
    assert.equal(fs.existsSync(skillPath), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
