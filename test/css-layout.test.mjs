// Guards layout rules that a global `*{min-width:0}` (web/core.css) makes easy to break: with it, a flex item may
// shrink below its own text, so a nowrap label in a flex row overflows onto its neighbour instead of holding its
// width. Run with: node --test test/
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const css = fs.readFileSync(fileURLToPath(new URL('../web/core.css', import.meta.url)), 'utf8');
const rule = (sel) => {
  const m = css.match(new RegExp('(?:^|[}\\n])\\s*' + sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*\\{([^}]*)\\}'));
  assert.ok(m, `missing rule ${sel}`);
  return m[1].replace(/\s+/g, '');
};

test('core.css still zeroes min-width globally (if this goes, the guards below can go too)', () => {
  assert.match(css, /\*\{[^}]*min-width:0/);
});

test('list labels (dates, times) never shrink under a long title', () => {
  // "1 Ocak" / "03:53" on the Bookends and late-night slides used to overlap the title next to them
  assert.match(rule('.list time'), /(^|;)flex:none(;|$)/);
  const span = rule('.list span');
  assert.match(span, /(^|;)flex:1(;|$)/);
  assert.match(span, /overflow:hidden/);
  assert.match(span, /text-overflow:ellipsis/);
});
