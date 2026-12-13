// Wrapped for Claude: reads what Claude Code keeps on this computer and adds it up. A port of scan.go and the
// agent mode of local.go and link.go in https://github.com/DogukanK/wrapped-for-claude, kept in step with them by
// test/plugin-scan.test.mjs there. Only counts, dates and short labels leave this file: never prompt text, file
// names, project names or full commands.
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { deflateSync } from 'node:zlib';

export const PUBLIC = 'https://wrapped.kurnaz.dev';
// Instants are whole microseconds since 1970, so gaps compare as exactly as Go's nanosecond times do for the
// millisecond and microsecond timestamps Claude Code writes. Durations of work are counted in milliseconds.
const US_MIN = 60e6, MS_MIN = 60e3;
const IDLE = 10 * US_MIN; // gaps longer than this do not count as active time
const MAX_LINK = 60000; // the longest address handed to a browser

// ---------- Reading JSON the way Go's encoding/json does ----------
// Only the named fields are read. A field of the wrong type rejects the whole value, as json.Unmarshal's error does
// in scan.go; null and a missing field read as the zero value. 's' string, 'b' bool, 'f' number, 'i' integer,
// 'raw' any value, ['arr', t] a list, ['map', t] an object of t, {...} a struct.
const BAD = Symbol('bad');
const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);

function decode(v, t) {
  if (t === 'raw') return v;
  if (v === null || v === undefined) return zero(t);
  switch (t) {
    case 's': return typeof v === 'string' ? v : BAD;
    case 'b': return typeof v === 'boolean' ? v : BAD;
    case 'f': return typeof v === 'number' ? v : BAD;
    case 'i': return Number.isInteger(v) ? v : BAD;
  }
  if (Array.isArray(t)) {
    const [kind, et] = t;
    if (kind === 'arr') {
      if (!Array.isArray(v)) return BAD;
      const out = [];
      for (const e of v) {
        const d = decode(e, et);
        if (d === BAD) return BAD;
        out.push(d);
      }
      return out;
    }
    if (!isObj(v)) return BAD;
    const out = {};
    for (const [k, e] of Object.entries(v)) {
      const d = decode(e, et);
      if (d === BAD) return BAD;
      out[k] = d;
    }
    return out;
  }
  if (!isObj(v)) return BAD;
  const out = {};
  for (const k of Object.keys(t)) {
    const d = decode(v[k], t[k]);
    if (d === BAD) return BAD;
    out[k] = d;
  }
  return out;
}

function zero(t) {
  switch (t) {
    case 's': return '';
    case 'b': return false;
    case 'f': case 'i': return 0;
    case 'raw': return undefined;
  }
  if (Array.isArray(t)) return t[0] === 'arr' ? [] : {};
  return decode({}, t);
}

function parseAs(text, t) {
  try {
    return decode(JSON.parse(text), t);
  } catch {
    return BAD;
  }
}

function readText(p) {
  try {
    return fs.readFileSync(p, 'utf8');
  } catch {
    return null;
  }
}

// eachLine calls fn with every line of the file at fh, split on "\n" with a trailing "\r" dropped, like Go's
// bufio.Scanner. It reads in chunks, so a long transcript never has to fit in memory at once.
async function eachLine(fh, fn) {
  let parts = [];
  for await (const chunk of fh.createReadStream({ highWaterMark: 1 << 20 })) {
    let start = 0, i;
    while ((i = chunk.indexOf(10, start)) !== -1) {
      parts.push(chunk.subarray(start, i));
      fn(lineText(parts.length === 1 ? parts[0] : Buffer.concat(parts)));
      parts = [];
      start = i + 1;
    }
    if (start < chunk.length) parts.push(chunk.subarray(start));
  }
  if (parts.length) fn(lineText(Buffer.concat(parts)));
}
const lineText = b => b.toString('utf8', 0, b.length && b[b.length - 1] === 13 ? b.length - 1 : b.length);

// ---------- Time ----------
const RFC3339 = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,9}))?(Z|([+-])(\d{2}):(\d{2}))$/;
const daysIn = (y, m) => new Date(Date.UTC(2000, m, 0)).getUTCDate() - (m === 2 && !(y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0)) ? 1 : 0);

// parseTime reads an RFC 3339 time, as time.Parse(time.RFC3339Nano) does, to microseconds; null if it isn't one.
// shortcut: digits after the microseconds are dropped, which matters only for timestamps written in nanoseconds.
function parseTime(s) {
  const m = typeof s === 'string' ? RFC3339.exec(s) : null;
  if (!m) return null;
  const [y, mo, d, h, mi, se] = m.slice(1, 7).map(Number);
  if (mo < 1 || mo > 12 || d < 1 || d > daysIn(y, mo) || h > 23 || mi > 59 || se > 59) return null;
  const dt = new Date(0);
  dt.setUTCFullYear(y, mo - 1, d);
  const frac = (m[7] || '').padEnd(6, '0');
  dt.setUTCHours(h, mi, se, Number(frac.slice(0, 3)));
  let t = dt.getTime() * 1000 + Number(frac.slice(3, 6));
  if (m[8] !== 'Z') {
    const oh = Number(m[10]), om = Number(m[11]);
    if (oh > 23 || om > 59) return null;
    t -= (m[9] === '-' ? -1 : 1) * (oh * 60 + om) * US_MIN;
  }
  return t;
}

const pad = (n, w = 2) => String(n).padStart(w, '0');
// day and stamp take microseconds and use this computer's time zone, like time.Local in scan.go.
function day(t) {
  const d = new Date(Math.floor(t / 1000));
  return `${pad(d.getFullYear(), 4)}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
function stamp(t) {
  const d = new Date(Math.floor(t / 1000));
  return `${day(t)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// ---------- Strings ----------
const WS = '[\\t\\n\\v\\f\\r \\u0085\\u00a0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000]'; // unicode.IsSpace
const WS_RUN = new RegExp(`${WS}+`), WS_EDGES = new RegExp(`^${WS}+|${WS}+$`, 'g');
const fields = s => s.split(WS_RUN).filter(Boolean);
const clip = (s, n) => {
  const r = Array.from(s);
  return r.length > n ? r.slice(0, n).join('') : s;
};
const words = s => new Set(fields(s));
const byteCmp = (a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b));

// ---------- Accumulators ----------
const covRow = id => ({ id, n: 0, from: '', to: '', status: 'missing' }); // status: ok, missing, error

class Sess {
  first = null;
  last = null;
  active = 0;
  prompts = 0;
  tools = 0;
  run = 0;
  fromTranscript = false;
  app = '';
  turnStart = null; // when the current typed prompt was sent
  turnLast = null; // the latest record in the current turn
  turnMs = 0; // working time counted so far in the current turn
  historyPrompts = 0;
  historyActive = 0;
  historyFirst = null;
  historyHasFirst = false;

  // endTurn adds the turn that is open to Claude's working time. Only gaps of up to IDLE between its records
  // count, so a reply that came back hours later adds its work, not the wait.
  endTurn(d, work) {
    if (this.turnMs > 0) {
      work.ms += this.turnMs;
      d.longestTurn = Math.max(d.longestTurn, Math.trunc(this.turnMs / MS_MIN));
    }
    this.turnStart = this.turnLast = null;
    this.turnMs = 0;
  }

  turnStep(t) {
    if (this.turnStart === null || !(t > this.turnLast)) return;
    if (t - this.turnLast <= IDLE) this.turnMs += Math.trunc((t - this.turnLast) / 1000); // whole milliseconds per gap, as in Go
    this.turnLast = t;
  }

  see(t) {
    if (this.first === null || t < this.first) this.first = t;
    if (this.last !== null && t - this.last > 0 && t - this.last <= IDLE) this.active += t - this.last;
    if (this.last === null || t > this.last) this.last = t;
  }
}

// ---------- The scan ----------

// scanClaude reads everything Claude Code keeps under dir (normally ~/.claude), its settings file next to it, and
// what the desktop app keeps under appDir (its sessions index and Cowork). appDir may be empty.
export async function scanClaude(dir, appDir) {
  const agg = { kind: 'claude-code-wrapped', v: 2, sessions: [], tools: {}, models: {}, outTok: 0, projects: 0, daily: null, first: '', detail: null, extras: null, coverage: [] };
  const sess = new Map();
  const get = id => {
    let s = sess.get(id);
    if (!s) sess.set(id, (s = new Sess()));
    return s;
  };
  const projects = new Set();
  const x = { startups: 0, queued: 0, skills: 0, skillRuns: 0, plugins: 0, routines: 0, desktop: 0, turns: 0, sides: 0, cowork: 0, buddy: '', buddyDay: '' };

  agg.coverage.push(scanStatsCache(path.join(dir, 'stats-cache.json'), agg));
  agg.coverage.push(await scanHistory(path.join(dir, 'history.jsonl'), get, projects));
  const d = { from: '', to: '', autopilot: 0, subagents: 0, subTools: 0, planMode: 0, interrupts: 0, compactions: 0, commands: {}, workMins: 0, longestTurn: 0, thinkMins: 0, inTok: 0, added: 0, removed: 0, files: 0, prs: 0, images: 0, searches: 0, effort: {}, usage: {} };
  agg.coverage.push(await scanTranscripts(path.join(dir, 'projects'), '', agg, d, get, projects));
  agg.coverage.push(scanConfig(dir, agg, x));
  x.routines = countRoutines(path.join(dir, 'scheduled-tasks'), appDir);
  if (appDir) {
    agg.coverage.push(scanDesktop(path.join(appDir, 'claude-code-sessions'), x, sess));
    agg.coverage.push(await scanCowork(path.join(appDir, 'local-agent-mode-sessions'), agg, d, x, get, projects));
  }
  if (d.from !== '') {
    agg.detail = d;
    d.commands = topN(d.commands, 12);
    d.effort = topN(d.effort, 8);
  }
  if (Object.values(x).some(Boolean)) agg.extras = x;

  for (const s of sess.values()) {
    let src = 't';
    if (!s.fromTranscript) {
      // History only: estimate one minute of attention per prompt plus the short gaps between them.
      s.first = s.historyFirst;
      s.prompts = s.historyPrompts;
      s.active = s.historyActive + s.historyPrompts * US_MIN;
      src = s.app === 'd' && !s.historyHasFirst ? 'd' : 'h';
    }
    if (s.first === null) continue;
    agg.sessions.push({ start: stamp(s.first), prompts: s.prompts, tools: s.tools, mins: Math.floor((s.active + US_MIN / 2) / US_MIN), src, app: s.app });
  }
  agg.sessions.sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : b.prompts - a.prompts || b.tools - a.tools));
  if (agg.sessions.length && (agg.first === '' || agg.sessions[0].start.slice(0, 10) < agg.first)) agg.first = agg.sessions[0].start.slice(0, 10);
  agg.projects = projects.size;
  agg.tools = topN(agg.tools, 12);
  agg.models = topN(agg.models, 8);
  return clean(agg);
}

// clean drops the empty fields scan.go's JSON leaves out (omitempty).
function clean(agg) {
  for (const s of agg.sessions) if (!s.app) delete s.app;
  for (const r of agg.coverage) {
    if (!r.from) delete r.from;
    if (!r.to) delete r.to;
  }
  if (!agg.daily || !Object.keys(agg.daily).length) delete agg.daily;
  if (!agg.first) delete agg.first;
  if (!agg.detail) delete agg.detail;
  else {
    if (!Object.keys(agg.detail.effort).length) delete agg.detail.effort;
    if (!Object.keys(agg.detail.usage).length) delete agg.detail.usage;
  }
  if (!agg.extras) delete agg.extras;
  else {
    if (!agg.extras.buddy) delete agg.extras.buddy;
    if (!agg.extras.buddyDay) delete agg.extras.buddyDay;
  }
  return agg;
}

const CONFIG = {
  numStartups: 'i',
  promptQueueUseCount: 'i',
  firstStartTime: 's',
  claudeCodeFirstTokenDate: 's',
  skillUsage: ['map', { usageCount: 'i' }],
  pluginUsage: ['map', { usageCount: 'i' }],
  companion: { name: 's', hatchedAt: 'i' },
};

// scanConfig reads the counters in Claude Code's settings file (.claude.json). Only the fields in CONFIG are used;
// the account details in the same file are never looked at and never leave this function.
function scanConfig(dir, agg, x) {
  const row = covRow('config');
  let best = { numStartups: 0, promptQueueUseCount: 0, firstStartTime: '', claudeCodeFirstTokenDate: '', skillUsage: {}, pluginUsage: {}, companion: { name: '', hatchedAt: 0 } };
  // The file sits next to ~/.claude by default and inside CLAUDE_CONFIG_DIR when that is set; take the busier one.
  for (const p of [path.join(path.dirname(dir), '.claude.json'), path.join(dir, '.claude.json')]) {
    const text = readText(p);
    if (text === null) continue;
    let j;
    try {
      j = JSON.parse(text);
    } catch {
      j = BAD;
    }
    if (j === null) j = {};
    if (j === BAD || !isObj(j) || decode(j, CONFIG) === BAD) {
      row.status = 'error';
      continue;
    }
    // A second file overlays the first, as decoding into a copy of best does in Go; the usage maps are shared.
    const c = { ...best, numStartups: -1, companion: { ...best.companion } };
    for (const k of ['numStartups', 'promptQueueUseCount', 'firstStartTime', 'claudeCodeFirstTokenDate']) if (j[k] != null) c[k] = j[k];
    for (const k of ['skillUsage', 'pluginUsage']) if (j[k] != null) for (const [n, u] of Object.entries(j[k])) c[k][n] = { usageCount: u?.usageCount ?? 0 };
    if (j.companion) for (const k of ['name', 'hatchedAt']) if (j.companion[k] != null) c.companion[k] = j.companion[k];
    if (c.numStartups > best.numStartups || row.status !== 'ok') {
      best = c;
      row.status = 'ok';
    }
  }
  if (row.status !== 'ok') return row;
  x.startups = Math.max(0, best.numStartups);
  x.queued = Math.max(0, best.promptQueueUseCount);
  for (const u of Object.values(best.skillUsage)) {
    if (u.usageCount > 0) {
      x.skills++;
      x.skillRuns += u.usageCount;
    }
  }
  for (const u of Object.values(best.pluginUsage)) if (u.usageCount > 0) x.plugins++;
  const n = buddyName(best.companion.name);
  if (n) {
    x.buddy = n;
    if (best.companion.hatchedAt > 0) x.buddyDay = day(best.companion.hatchedAt * 1000);
  }
  for (const f of [best.firstStartTime, best.claudeCodeFirstTokenDate]) {
    const t = parseTime(f);
    if (t === null) continue;
    const k = day(t);
    if (agg.first === '' || k < agg.first) agg.first = k;
  }
  row.n = x.startups;
  row.from = agg.first;
  return row;
}

// buddyName keeps a generated pet name only if it looks like one: a single short word of letters.
function buddyName(s) {
  s = s.replace(WS_EDGES, '');
  const n = Array.from(s).length;
  return n > 0 && n <= 16 && /^\p{L}+$/u.test(s) ? s : '';
}

// glob matches base joined with segs, where a segment may hold "*", like filepath.Glob: names starting with a dot
// match too, and the results come in name order.
function glob(base, segs) {
  let paths = [base];
  for (const seg of segs) {
    const next = [];
    if (!seg.includes('*')) {
      for (const p of paths) next.push(path.join(p, seg));
    } else {
      const re = new RegExp('^' + seg.split('*').map(s => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$', 's');
      for (const p of paths) {
        let names;
        try {
          names = fs.readdirSync(p).sort(byteCmp);
        } catch {
          continue;
        }
        for (const n of names) if (re.test(n)) next.push(path.join(p, n));
      }
    }
    paths = next;
  }
  return paths.filter(p => {
    try {
      fs.lstatSync(p);
      return true;
    } catch {
      return false;
    }
  });
}

// countRoutines counts scheduled tasks: one folder each under ~/.claude/scheduled-tasks, and the desktop app's own
// lists. The same task can show up in both, so the larger count wins.
function countRoutines(dir, appDir) {
  let n = 0;
  try {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) if (e.isDirectory()) n++;
  } catch {}
  if (!appDir) return n;
  for (const p of glob(appDir, ['local-agent-mode-sessions', '*', '*', 'scheduled-tasks.json'])) {
    const text = readText(p);
    const f = text === null ? BAD : parseAs(text, { scheduledTasks: ['arr', 'raw'] });
    if (f !== BAD) n = Math.max(n, f.scheduledTasks.length);
  }
  return n;
}

// The part of a desktop app session record that is read: times and counts, never titles or folders.
const APP_REC = { cliSessionId: 's', createdAt: 'i', lastActivityAt: 'i', completedTurns: 'i', spawnedFrom: 'raw' };

function readAppIndex(dir) {
  const row = covRow('');
  const out = [];
  for (const p of glob(dir, ['*', '*', 'local_*.json'])) {
    const text = readText(p);
    if (text === null) continue;
    const r = parseAs(text, APP_REC);
    if (r === BAD || r.createdAt <= 0) {
      row.status = 'error';
      continue;
    }
    out.push(r);
    const from = day(r.createdAt * 1000), to = day(Math.max(r.createdAt, r.lastActivityAt) * 1000);
    if (row.from === '' || from < row.from) row.from = from;
    if (to > row.to) row.to = to;
  }
  if (out.length) {
    row.n = out.length;
    row.status = 'ok';
  }
  return [out, row];
}

// scanDesktop reads the desktop app's index of Claude Code sessions. Sessions it lists are tagged as desktop ones;
// a session whose transcript is gone is still counted, from its start time and turn count.
function scanDesktop(dir, x, sess) {
  const [recs, row] = readAppIndex(dir);
  row.id = 'desktop';
  for (const r of recs) {
    x.desktop++;
    x.turns += Math.max(0, r.completedTurns);
    const from = r.spawnedFrom === undefined ? '' : JSON.stringify(r.spawnedFrom);
    if (from.length > 2 && from !== 'null') x.sides++;
    if (r.cliSessionId === '') continue;
    let s = sess.get(r.cliSessionId);
    if (!s) sess.set(r.cliSessionId, (s = new Sess()));
    if (s.app === '') s.app = 'd';
    if (!s.fromTranscript && !s.historyHasFirst) {
      s.historyFirst = r.createdAt * 1000;
      s.historyPrompts = Math.max(1, r.completedTurns);
    }
  }
  return row;
}

// scanCowork counts Cowork tasks and reads their transcripts, which have the same shape as Claude Code's.
async function scanCowork(dir, agg, d, x, get, projects) {
  const [recs, row] = readAppIndex(dir);
  row.id = 'cowork';
  x.cowork = recs.length;
  for (const r of glob(dir, ['*', '*', 'local_*', '.claude', 'projects'])) await scanTranscripts(r, 'w', agg, d, get, projects);
  return row;
}

function topN(m, n) {
  const all = Object.entries(m).sort((a, b) => b[1] - a[1] || byteCmp(a[0], b[0]));
  return Object.fromEntries(all.slice(0, n));
}

const STATS = { dailyActivity: ['arr', { date: 's', messageCount: 'i', sessionCount: 'i', toolCallCount: 'i' }], firstSessionDate: 's' };

// scanStatsCache reads the undocumented daily totals file. Unknown shapes are reported, never fatal.
function scanStatsCache(p, agg) {
  const row = covRow('stats');
  const text = readText(p);
  if (text === null) return row;
  const sc = parseAs(text, STATS);
  if (sc === BAD || !sc.dailyActivity.length) {
    row.status = 'error';
    return row;
  }
  agg.daily = {};
  for (const e of sc.dailyActivity) {
    if (e.date.length < 10) continue;
    const k = e.date.slice(0, 10);
    agg.daily[k] = { msgs: Math.max(0, e.messageCount), sessions: Math.max(0, e.sessionCount), tools: Math.max(0, e.toolCallCount) };
    if (row.from === '' || k < row.from) row.from = k;
    if (k > row.to) row.to = k;
  }
  if (sc.firstSessionDate.length >= 10) agg.first = sc.firstSessionDate.slice(0, 10);
  row.n = Object.keys(agg.daily).length;
  row.status = 'ok';
  return row;
}

async function openFile(p) {
  try {
    return await fs.promises.open(p, 'r');
  } catch {
    return null;
  }
}

async function scanHistory(p, get, projects) {
  const row = covRow('history');
  const fh = await openFile(p);
  if (!fh) return row;
  const evs = [];
  let failed = false;
  try {
    await eachLine(fh, line => {
      const h = parseAs(line, { timestamp: 'i', project: 's', sessionId: 's' });
      if (h === BAD || h.timestamp <= 0) return;
      const t = h.timestamp * 1000;
      // Older history lines carry no session: one session per project per day.
      const sid = h.sessionId || `h:${h.project}:${day(t)}`;
      if (h.project) projects.add(h.project);
      evs.push({ t, sid });
    });
  } catch {
    failed = true;
  }
  if (failed && !evs.length) {
    row.status = 'error';
    return row;
  }
  evs.sort((a, b) => a.t - b.t);
  const last = new Map();
  for (const e of evs) {
    const s = get(e.sid);
    if (!s.historyHasFirst) {
      s.historyFirst = e.t;
      s.historyHasFirst = true;
    }
    const prev = last.get(e.sid);
    if (prev !== undefined && e.t - prev <= IDLE) s.historyActive += e.t - prev;
    last.set(e.sid, e.t);
    s.historyPrompts++;
  }
  row.n = evs.length;
  row.status = 'ok';
  if (evs.length) {
    row.from = day(evs[0].t);
    row.to = day(evs[evs.length - 1].t);
  }
  return row;
}

const T_REC = {
  type: 's',
  subtype: 's',
  uuid: 's',
  sessionId: 's',
  timestamp: 's',
  isSidechain: 'b',
  agentId: 's',
  isMeta: 'b',
  isCompactSummary: 'b',
  cwd: 's',
  permissionMode: 's',
  entrypoint: 's',
  effort: 's',
  durationMs: 'f',
  thinkingDurationMs: 'f',
  prNumber: 'i',
  prRepository: 's',
  prUrl: 's',
  toolUseResult: 'raw',
  message: {
    id: 's',
    model: 's',
    content: 'raw',
    usage: { input_tokens: 'i', cache_read_input_tokens: 'i', cache_creation_input_tokens: 'i', cache_creation: { ephemeral_1h_input_tokens: 'i' }, output_tokens: 'i', server_tool_use: { web_search_requests: 'i' } },
  },
};
// What an Edit or Write leaves behind: a diff, or the whole new file.
const EDIT = { type: 's', content: 's', structuredPatch: ['arr', { lines: ['arr', 's'] }] };
const EFFORTS = new Set(['low', 'medium', 'high', 'xhigh', 'max']);

// appOf names where a session ran from the entrypoint Claude Code writes on every record.
function appOf(entry) {
  const e = entry.toLowerCase();
  if (e === 'cli') return 'c';
  if (e.includes('desktop')) return 'd';
  if (e.includes('local-agent') || e.includes('cowork')) return 'w';
  if (e.includes('vscode') || e.includes('jetbrains') || e.includes('ide')) return 'i';
  if (e.startsWith('sdk') || e.includes('action')) return 's';
  return '';
}

function lineCount(s) {
  if (s === '') return 0;
  return (s.replace(/\n$/, '').match(/\n/g) || []).length + 1;
}

// walk yields the files under root in name order, depth first, as filepath.WalkDir visits them. Links to folders
// are not followed.
function* walk(root) {
  let entries;
  try {
    entries = fs.readdirSync(root, { withFileTypes: true }).sort((a, b) => byteCmp(a.name, b.name));
  } catch {
    return;
  }
  for (const e of entries) {
    const p = path.join(root, e.name);
    if (e.isDirectory()) yield* walk(p);
    else yield p;
  }
}

// scanTranscripts reads every transcript under root into agg and d. app, when set, overrides where the sessions ran.
async function scanTranscripts(root, app, agg, d, get, projects) {
  const row = covRow('transcripts');
  try {
    fs.statSync(root);
  } catch {
    return row;
  }
  const seenRec = new Set(), seenMsg = new Set(), planSess = new Set(), prs = new Set(), agents = new Set(), touched = new Map();
  let files = 0, bad = 0, lo = null, hi = null, thinkMs = 0;
  let calls = 0; // Agent and Task calls; workflow and nested agents only show up as subagent transcripts
  const tool = b => {
    const label = toolLabel(b.name);
    agg.tools[label] = (agg.tools[label] || 0) + 1;
    if (b.name === 'Bash') for (const c of commandNames(b.command)) d.commands[c] = (d.commands[c] || 0) + 1;
  };
  const work = { ms: 0 };
  const onLine = line => {
    const r = parseAs(line, T_REC);
    if (r === BAD || r.sessionId === '') return;
    if (r.uuid !== '') {
      if (seenRec.has(r.uuid)) return; // forked and resumed sessions repeat earlier records
      seenRec.add(r.uuid);
    }
    if (r.type === 'pr-link' && r.prNumber > 0) {
      prs.add(`${r.prRepository}#${r.prNumber}${r.prUrl}`);
      return;
    }
    const m = r.message;
    // Subagent work counts toward tokens, lines written, models and top tools; sessions, prompts and per-session tools stay main-thread only.
    if (r.type === 'assistant' && (m.id === '' || !seenMsg.has(m.id))) {
      const u = m.usage;
      agg.outTok += u.output_tokens;
      d.inTok += u.input_tokens + u.cache_read_input_tokens + u.cache_creation_input_tokens;
      d.searches += u.server_tool_use.web_search_requests;
      if (m.model.startsWith('claude-')) {
        // Per model: input, cache writes (5 min), cache writes (1 hour), cache reads, output (scan.go detail.Usage).
        const c = (d.usage[clip(m.model, 48)] ||= [0, 0, 0, 0, 0]), hour = Math.min(u.cache_creation.ephemeral_1h_input_tokens, u.cache_creation_input_tokens);
        c[0] += u.input_tokens; c[1] += u.cache_creation_input_tokens - hour; c[2] += hour; c[3] += u.cache_read_input_tokens; c[4] += u.output_tokens;
      }
      if (!r.isSidechain && EFFORTS.has(r.effort)) d.effort[r.effort] = (d.effort[r.effort] || 0) + 1;
      seenMsg.add(m.id);
    }
    if (r.type === 'user' && isObj(r.toolUseResult)) {
      const er = decode(r.toolUseResult, EDIT);
      if (er !== BAD) {
        if (er.type === 'create' && er.structuredPatch.length === 0) {
          d.added += lineCount(er.content);
          d.files++;
        }
        for (const h of er.structuredPatch) {
          for (const l of h.lines) {
            if (l.startsWith('+')) d.added++;
            else if (l.startsWith('-')) d.removed++;
          }
        }
      }
    }
    if (r.isSidechain) {
      if (r.agentId !== '') agents.add(r.agentId);
      if (r.type === 'assistant') {
        if (m.model !== '' && !m.model.startsWith('<')) {
          const k = clip(m.model, 32);
          agg.models[k] = (agg.models[k] || 0) + 1;
        }
        for (const b of contentBlocks(m.content)[0]) {
          if (b.type === 'tool_use' && b.name !== 'SubagentHandback') { // the handback is plumbing, not work
            tool(b);
            d.subTools++;
          }
        }
      }
      return;
    }
    if (r.type === 'system' && r.subtype === 'compact_boundary') {
      d.compactions++;
      return;
    }
    if (r.permissionMode === 'plan') planSess.add(r.sessionId);
    if (r.type !== 'user' && r.type !== 'assistant') return;
    const t = parseTime(r.timestamp);
    if (t === null) return;
    if (lo === null || t < lo) lo = t;
    if (hi === null || t > hi) hi = t;
    const s = get(r.sessionId);
    s.fromTranscript = true;
    s.see(t);
    touched.set(r.sessionId, s);
    if (app) s.app = app;
    else if (s.app === '') s.app = appOf(r.entrypoint);
    if (r.cwd !== '') projects.add(r.cwd);
    const [blocks, text0] = contentBlocks(m.content);
    let text = text0;
    if (r.type === 'user') {
      if (r.isMeta || r.isCompactSummary) return;
      for (const b of blocks) {
        if (b.type === 'text') text += b.text;
        else if (b.type === 'image') d.images++;
      }
      if (text !== '') s.run = 0; // any new turn ends an autopilot run; only typed text counts as a prompt
      if (text.includes('[Request interrupted by user')) d.interrupts++;
      else if (text !== '' && !text.startsWith('<')) {
        s.prompts++;
        s.endTurn(d, work);
        s.turnStart = s.turnLast = t;
      } else s.turnStep(t); // tool results belong to the turn
      return;
    }
    s.turnStep(t);
    if (m.model !== '' && !m.model.startsWith('<')) {
      const k = clip(m.model, 32);
      agg.models[k] = (agg.models[k] || 0) + 1;
    }
    // A reply split across records repeats its thinking time on each, so count it once per message.
    const k = 'think:' + m.id;
    if (r.thinkingDurationMs > 0 && r.thinkingDurationMs < 3600e3 && (m.id === '' || !seenMsg.has(k))) {
      thinkMs += r.thinkingDurationMs;
      seenMsg.add(k);
    }
    for (const b of blocks) {
      if (b.type !== 'tool_use') continue;
      tool(b);
      s.tools++;
      s.run++;
      d.autopilot = Math.max(d.autopilot, s.run);
      if (b.name === 'Agent' || b.name === 'Task') calls++;
      else if (b.name === 'ExitPlanMode') planSess.add(r.sessionId);
    }
  };
  for (const p of walk(root)) {
    if (!p.endsWith('.jsonl')) continue;
    const fh = await openFile(p);
    if (!fh) {
      bad++;
      continue;
    }
    files++;
    try {
      await eachLine(fh, onLine);
    } catch {
      bad++;
    }
  }
  for (const s of touched.values()) s.endTurn(d, work);
  d.subagents += Math.max(calls, agents.size);
  d.planMode += planSess.size;
  d.prs += prs.size;
  d.workMins += Math.trunc(work.ms / MS_MIN);
  d.thinkMins += Math.trunc(thinkMs / MS_MIN);
  row.n = files;
  row.status = files === 0 && bad > 0 ? 'error' : 'ok';
  if (lo === null) return row;
  row.from = day(lo);
  row.to = day(hi);
  if (d.from === '' || row.from < d.from) d.from = row.from;
  if (row.to > d.to) d.to = row.to;
  return row;
}

// contentBlocks accepts a message content that is either a string or a list of blocks.
function contentBlocks(raw) {
  if (typeof raw === 'string') return [[], raw];
  if (!Array.isArray(raw)) return [[], ''];
  const str = v => (typeof v === 'string' ? v : '');
  return [
    raw.map(b => {
      const o = isObj(b) ? b : {};
      return { type: str(o.type), name: str(o.name), text: str(o.text), command: isObj(o.input) ? str(o.input.command) : '' };
    }),
    '',
  ];
}

// toolLabel collapses MCP tool names to their server so private tool ids are not exported.
function toolLabel(n) {
  if (n.startsWith('mcp__')) {
    const p = n.split('__');
    const server = p.length > 2 ? p[1] : 'mcp';
    const low = server.toLowerCase();
    if (low.includes('chrome') || low.includes('browser')) return 'Browser';
    if (Buffer.byteLength(server) > 20 || (server.match(/\d/g) || []).length > 4) return 'MCP';
    return clip('MCP:' + server, 24);
  }
  return n === '' ? '?' : clip(n, 24);
}

// Commands are reduced to a known program and, for a few, its subcommand; everything else is "other", so
// arguments (paths, hosts, secrets) can never reach a card.
const SUBCMD_TOOLS = words('git go npm pnpm yarn bun docker kubectl cargo gh brew terraform pip pip3 uv poetry rtk swift helm aws gcloud wrangler vercel');
const PLAIN_TOOLS = words('ls cat grep rg find sed awk curl wget make python python3 node npx deno jq yq head tail echo cd mkdir rm cp mv chmod ln ssh scp rsync psql sqlite3 mysql redis-cli pytest tsc eslint prettier vim nano open touch wc sort uniq diff tar zip unzip ps kill pkill lsof sleep env which du df xargs tee date base64 openssl dig nslookup ping nc nmap whoami pwd file stat xxd hexdump strings shasum sha256sum md5 printf test sh bash zsh source export java javac mvn gradle ruby gem bundle php composer dotnet xcodebuild xcrun clang gcc ffmpeg sqlmap nuclei semgrep trivy gofmt golangci-lint ruff black mypy');
const PREFIXES = words('sudo time nohup command exec rtk ( {');
const SUB_RE = /^[a-z][a-z0-9-]{0,19}$/;
const SPLIT_RE = /&&|\|\||[;|]/;
const QUOTED_RE = /'[^']*'|"(?:\\.|[^"\\])*"/g;
const ASSIGN_RE = /^[A-Za-z_][A-Za-z0-9_]*=/;

// Only the first line is read (later lines are usually heredoc bodies), quotes are blanked before splitting, and
// "cd" is skipped because it only sets up the real command.
export function commandNames(cmd) {
  const out = [];
  for (const seg of cmd.split('\n', 1)[0].replace(QUOTED_RE, 'Q').split(SPLIT_RE)) {
    let f = fields(seg);
    while (f.length && (ASSIGN_RE.test(f[0]) || PREFIXES.has(f[0]))) f = f.slice(1);
    if (!f.length || f[0] === 'cd') continue;
    const name = path.basename(f[0]).replace(/^[({]+/, '');
    if (SUBCMD_TOOLS.has(name)) {
      let label = name;
      for (const a of f.slice(1)) {
        if (a.startsWith('-')) continue;
        if (SUB_RE.test(a)) label += ' ' + a;
        break;
      }
      out.push(label);
    } else out.push(PLAIN_TOOLS.has(name) ? name : 'other');
  }
  return out;
}

// ---------- The link ----------

// compactSummary packs the summary the page reads back in fromHash (web/app.js): each session becomes [minutes since
// Jan 1 of y0, prompts, tools, mins, src, app], and the coverage table is left out. Times stay wall-clock: both sides
// count minutes on the calendar, not in a time zone.
export function compactSummary(agg) {
  const wall = s => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10), +s.slice(11, 13), +s.slice(14, 16));
  let y0 = 0;
  for (const s of agg.sessions) {
    const y = +s.start.slice(0, 4);
    if (y0 === 0 || y < y0) y0 = y;
  }
  if (y0 === 0) y0 = new Date().getFullYear();
  const jan1 = Date.UTC(y0, 0, 1);
  const c = { v: 3, y0, s: agg.sessions.map(s => [(wall(s.start) - jan1) / MS_MIN, s.prompts, s.tools, s.mins, s.src, s.app || '']), tools: agg.tools, models: agg.models, outTok: agg.outTok, projects: agg.projects };
  for (const k of ['daily', 'first', 'detail', 'extras']) if (agg[k] !== undefined) c[k] = agg[k];
  return Buffer.from(JSON.stringify(c));
}

export function fragmentLink(pub, raw) {
  const [kind, data] = raw.length > 3000 ? ['z', deflateSync(raw, { level: 9 })] : ['j', raw];
  return `${pub}/#cc=${kind}${data.toString('base64url')}`;
}

// ---------- Opening the browser ----------

// defaultDirs returns where Claude Code and the desktop app keep their files on this computer.
export function defaultDirs() {
  const home = os.homedir();
  const claudeDir = process.env.CLAUDE_CONFIG_DIR || path.join(home, '.claude');
  let cfg = '';
  if (process.platform === 'darwin') cfg = path.join(home, 'Library', 'Application Support');
  else if (process.platform === 'win32') cfg = process.env.APPDATA || '';
  else {
    const xdg = process.env.XDG_CONFIG_HOME || '';
    cfg = xdg ? (path.isAbsolute(xdg) ? xdg : '') : home ? path.join(home, '.config') : '';
  }
  return { claudeDir, appDir: cfg ? path.join(cfg, 'Claude') : '' };
}

// noLocalBrowser reports whether this session has no screen of its own to open a browser on.
function noLocalBrowser() {
  const e = process.env;
  if (e.SSH_CONNECTION || e.SSH_TTY) return true;
  return process.platform === 'linux' && !e.WSL_DISTRO_NAME && !e.DISPLAY && !e.WAYLAND_DISPLAY;
}

const tempPages = new Set();
process.on('exit', () => {
  for (const p of tempPages) {
    try {
      fs.unlinkSync(p);
    } catch {}
  }
});

// redirectPage writes a page that sends the browser on to link, readable only by this user, so the link (which
// holds the numbers) never appears on a command line other users of this computer could see.
function redirectPage(link) {
  const js = JSON.stringify(link).replace(/[<>&\u2028\u2029]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
  const p = path.join(os.tmpdir(), `wrapped-${randomBytes(8).toString('hex')}.html`);
  fs.writeFileSync(p, `<!doctype html><meta charset=utf-8><title>Wrapped for Claude</title><script>location.replace(${js})</script>`, { mode: 0o600, flag: 'wx' });
  tempPages.add(p);
  setTimeout(() => {
    tempPages.delete(p);
    fs.rm(p, { force: true }, () => {});
  }, 8000);
  return p;
}

// openBrowser starts the system's URL opener and resolves to true if it started and did not report a failure.
function openBrowser(target) {
  let cmd, args;
  if (process.platform === 'darwin') [cmd, args] = ['open', [target]];
  else if (process.platform === 'win32') [cmd, args] = ['rundll32', ['url.dll,FileProtocolHandler', target]];
  else [cmd, args] = ['xdg-open', [target]];
  return new Promise(resolve => {
    let child;
    try {
      child = spawn(cmd, args, { stdio: 'ignore', windowsHide: true });
    } catch {
      return resolve(false);
    }
    const timer = setTimeout(() => resolve(true), 8000); // still running: a browser that is starting up
    child.on('error', () => {
      clearTimeout(timer);
      resolve(false);
    });
    child.on('exit', code => {
      clearTimeout(timer);
      resolve(code === 0);
    });
  });
}

// openStory scans this computer and opens the story. It returns what to tell the user, never any of their numbers:
// in a coding chat, what a tool returns becomes part of the conversation.
export async function openStory({ claudeDir, appDir } = defaultDirs(), pub = PUBLIC) {
  const ownTerminal = `open ${pub} and run the command under "Run in your terminal" in your own terminal`;
  if (noLocalBrowser() || process.env.CLAUDE_CODE_REMOTE === 'true' || process.env.WSL_DISTRO_NAME) {
    return { ok: false, text: `No browser can be opened from here: ${ownTerminal} on the computer that has your Claude Code history.` };
  }
  const agg = await scanClaude(claudeDir, appDir);
  if (!agg.sessions.length && !agg.daily) {
    return { ok: false, text: `No local Claude Code history was found on this computer. To make a story from your claude.ai chats instead, open ${pub}.` };
  }
  const link = fragmentLink(pub, compactSummary(agg));
  if (link.length > MAX_LINK) {
    return { ok: false, text: `This history is too big to open from here: ${ownTerminal}.` };
  }
  let page;
  try {
    page = redirectPage(link);
  } catch {
    return { ok: false, text: `Couldn't prepare the story: ${ownTerminal}.` };
  }
  const target = process.platform === 'win32' ? page : 'file://' + page.split(path.sep).join('/');
  if (!(await openBrowser(target))) return { ok: false, text: `Couldn't open the browser: ${ownTerminal}.` };
  return { ok: true, text: "Wrapped for Claude is open in the user's browser. Their numbers are in that page only, not in this conversation." };
}
