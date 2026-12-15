#!/usr/bin/env node
// npx wrapped-for-claude: scans ~/.claude locally in pure JavaScript (zero dependencies, no binary download)
// and opens your story in the browser with aggregate totals after "#cc=" (never sent to any server).
// Also supports --install-skill (/wrapped in Claude Code), --keep-year (365-day transcript retention),
// --mcp (local stdio MCP server), --phone (AES-256-GCM encrypted short link), and --dry-run.
// Modes that need the embedded local HTTP server (--offline, -port, huge >60KB histories, or a single-file
// claude.ai export ZIP waiting in ~/Downloads) automatically fall back to the checksum-verified Go binary.
"use strict";

const { createCipheriv, createHash, randomBytes } = require("node:crypto");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { deflateSync } = require("node:zlib");

const PKG = require("../package.json");
const DEFAULT_ORIGIN = (process.env.WRAPPED_ORIGIN || "https://wrapped.kurnaz.dev").replace(/\/+$/, "");
const ORIGIN_RE = /^https?:\/\/[A-Za-z0-9.-]+(:[0-9]{1,5})?$/;
const MAX_LINK = 60000;
const FULL_YEAR_DAYS = 365;

function fail(msg) {
  console.error(msg);
  process.exit(1);
}

const VALUE_FLAGS = new Set(["claude-dir", "app-dir", "downloads", "public", "port", "max-life"]);
const BOOL_FLAGS = new Set([
  "no-open", "offline", "phone", "dry-run", "agent",
  "install-skill", "uninstall-skill", "keep-year", "mcp", "binary", "help", "h", "version",
]);

function parseArgs(argv) {
  const args = argv.slice();
  const opts = {
    public: DEFAULT_ORIGIN,
    agent: process.env.CLAUDECODE === "1" || process.env.CLAUDE_CODE_REMOTE === "true",
    agentExplicit: false,
  };
  if (args[0] === "local") args.shift();
  else if (args[0] === "install-skill" || args[0] === "uninstall-skill" || args[0] === "keep-year" || args[0] === "mcp" || args[0] === "version") {
    opts[args.shift()] = true;
  }
  for (let i = 0; i < args.length; i++) {
    const raw = args[i];
    if (!raw.startsWith("-")) fail(`Unexpected argument: ${raw}. Run with --help for usage.`);
    let name = raw.replace(/^-+/, "");
    let inlineVal;
    const eq = name.indexOf("=");
    if (eq !== -1) {
      inlineVal = name.slice(eq + 1);
      name = name.slice(0, eq);
    }
    if (name === "no-agent") {
      opts.agent = false;
      opts.agentExplicit = true;
      continue;
    }
    if (VALUE_FLAGS.has(name)) {
      const val = inlineVal !== undefined ? inlineVal : args[++i];
      if (val === undefined) fail(`Flag --${name} needs a value.`);
      opts[name] = val;
      continue;
    }
    if (BOOL_FLAGS.has(name)) {
      const val = inlineVal === undefined ? true : !/^(false|0|no)$/i.test(inlineVal);
      if (name === "h") opts.help = val;
      else opts[name] = val;
      if (name === "agent") opts.agentExplicit = true;
      continue;
    }
    fail(`Unknown flag: ${raw}. Run with --help for usage.`);
  }
  return opts;
}

function printHelp() {
  console.log(`Wrapped for Claude v${PKG.version} — local-first year in review for Claude & Claude Code

Usage:
  npx wrapped-for-claude [options]

Options:
  --dry-run           Print the coverage table and aggregate JSON, then exit (no browser, no network)
  --phone             Also create an AES-256-GCM encrypted 24h short link for your phone
  --offline           Serve the story from 127.0.0.1 instead of ${DEFAULT_ORIGIN}
  --no-open           Print the terminal summary without opening a browser
  --agent             Open the browser silently without printing usage numbers or links
  --install-skill     Install the /wrapped skill into Claude Code (~/.claude/skills/wrapped/SKILL.md)
  --uninstall-skill   Remove the /wrapped skill from Claude Code
  --keep-year         Set "cleanupPeriodDays": 365 in ~/.claude/settings.json to keep a full year of transcripts
  --mcp               Run the local stdio MCP server (for "claude mcp add" or Claude Desktop)
  --binary            Use the prebuilt Go binary instead of the pure-JavaScript scanner
  --claude-dir DIR    Claude Code data folder (default: $CLAUDE_CONFIG_DIR or ~/.claude)
  --app-dir DIR       Claude desktop app data folder
  --downloads DIR     Folder checked for a single-file claude.ai export ZIP (default: ~/Downloads)
  --public URL        Wrapped site origin (default: ${DEFAULT_ORIGIN})
  --version           Print version and exit
  --help              Show this help
`);
}

function installSkill(claudeDir, pub) {
  if (!ORIGIN_RE.test(pub)) fail("Invalid --public origin.");
  const tmpl = fs.readFileSync(path.join(__dirname, "..", "skill.md"), "utf8");
  const content = tmpl.replaceAll("__WRAPPED_ORIGIN__", pub);
  const skillDir = path.join(claudeDir, "skills", "wrapped");
  fs.mkdirSync(skillDir, { recursive: true, mode: 0o755 });
  const dest = path.join(skillDir, "SKILL.md");
  const tmp = `${dest}.tmp`;
  fs.writeFileSync(tmp, content, { mode: 0o644 });
  fs.renameSync(tmp, dest);
  return dest;
}

function uninstallSkill(claudeDir) {
  const skillDir = path.join(claudeDir, "skills", "wrapped");
  const dest = path.join(skillDir, "SKILL.md");
  if (!fs.existsSync(dest)) return { dest, removed: false };
  fs.rmSync(dest, { force: true });
  try { fs.rmdirSync(skillDir); } catch { /* keep non-empty dir */ }
  return { dest, removed: true };
}

function keepFullYear(claudeDir) {
  fs.mkdirSync(claudeDir, { recursive: true, mode: 0o700 });
  const dest = path.join(claudeDir, "settings.json");
  let cfg = {};
  let prev = 0;
  if (fs.existsSync(dest)) {
    const raw = fs.readFileSync(dest, "utf8");
    if (raw.trim()) {
      let parsed;
      try { parsed = JSON.parse(raw); } catch { fail(`Could not parse ${dest} as JSON.`); }
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) fail(`Expected ${dest} to hold a JSON object.`);
      cfg = parsed;
      if (Number.isInteger(cfg.cleanupPeriodDays)) {
        prev = cfg.cleanupPeriodDays;
        if (prev >= FULL_YEAR_DAYS) return { dest, prev, changed: false };
      }
      fs.writeFileSync(`${dest}.bak`, raw, { mode: 0o600 });
    }
  }
  cfg.cleanupPeriodDays = FULL_YEAR_DAYS;
  const tmp = `${dest}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(cfg, null, 2) + "\n", { mode: 0o600 });
  fs.renameSync(tmp, dest);
  return { dest, prev, changed: true };
}

// Inspects the ZIP central directory in the tail of *.zip files to detect a single-file claude.ai export
// without decompressing anything. If one is waiting in ~/Downloads, the Go local server hands it to the browser.
const PART_RE = /^conversations[-_][0-9]+\.(zip|json)$/i;
function hasSingleChatExportZip(dir) {
  let entries;
  try { entries = fs.readdirSync(dir); } catch { return false; }
  const zips = entries
    .filter(n => /\.zip$/i.test(n) && !PART_RE.test(n))
    .map(n => {
      const p = path.join(dir, n);
      try { return { p, st: fs.statSync(p) }; } catch { return null; }
    })
    .filter(x => x && x.st.isFile() && x.st.size >= 22)
    .sort((a, b) => b.st.mtimeMs - a.st.mtimeMs);
  for (const { p, st } of zips) {
    let fd;
    try {
      fd = fs.openSync(p, "r");
      const tailLen = Math.min(st.size, 65557);
      const tail = Buffer.allocUnsafe(tailLen);
      fs.readSync(fd, tail, 0, tailLen, st.size - tailLen);
      let eocd = -1;
      for (let i = tailLen - 22; i >= 0; i--) {
        if (tail.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
      }
      if (eocd < 0) continue;
      const cdSize = tail.readUInt32LE(eocd + 12);
      const cdOffset = tail.readUInt32LE(eocd + 16);
      if (cdOffset === 0xffffffff || cdSize > 4 * 1024 * 1024 || cdOffset + cdSize > st.size) continue;
      const cd = Buffer.allocUnsafe(cdSize);
      fs.readSync(fd, cd, 0, cdSize, cdOffset);
      let hasConv = false;
      for (let pos = 0; pos + 46 <= cd.length;) {
        if (cd.readUInt32LE(pos) !== 0x02014b50) break;
        const nlen = cd.readUInt16LE(pos + 28);
        const elen = cd.readUInt16LE(pos + 30);
        const clen = cd.readUInt16LE(pos + 32);
        const base = path.posix.basename(cd.toString("utf8", pos + 46, pos + 46 + nlen).replace(/\\/g, "/"));
        if (PART_RE.test(base)) { hasConv = false; break; }
        if (base.toLowerCase() === "conversations.json") hasConv = true;
        pos += 46 + nlen + elen + clen;
      }
      if (hasConv) return true;
    } catch {
      /* ignore unreadable zip */
    } finally {
      if (fd !== undefined) try { fs.closeSync(fd); } catch {}
    }
  }
  return false;
}

const PRICES = [
  [/(fable|mythos)-5-2/, 8, 40, 0.2], [/(fable|mythos)-5-1/, 10, 50, 0.25], [/fable|mythos/, 10, 50, 1],
  [/opus-5-5/, 4, 20, 0.2], [/opus-4(-[01])?(-20|$)|3-opus/, 15, 75, 1.5], [/opus/, 5, 25, 0.5],
  [/sonnet-5-5/, 2, 10, 0.1], [/sonnet-5/, 2, 10, 0.2], [/sonnet/, 3, 15, 0.3],
  [/haiku-5-5/, 0.1, 0.5, 0.01], [/3-5-haiku/, 0.8, 4, 0.08], [/3-haiku/, 0.25, 1.25, 0.03], [/haiku/, 1, 5, 0.1],
];

function estimateAPICost(detail) {
  if (!detail || !detail.usage) return 0;
  let total = 0;
  for (const [m, u] of Object.entries(detail.usage)) {
    if (!Array.isArray(u) || u.length !== 5) continue;
    const p = PRICES.find(r => r[0].test(m));
    if (p) total += (u[0] * p[1] + u[1] * p[1] * 1.25 + u[2] * p[1] * 2 + u[3] * p[3] + u[4] * p[2]) / 1e6;
  }
  return total;
}

function transcriptsSwept(rows) {
  let tr = "", oldest = "";
  for (const r of rows) {
    if (r.status !== "ok" || !r.from) continue;
    if (r.id === "transcripts") tr = r.from;
    else if (r.id === "stats" || r.id === "history") {
      if (!oldest || r.from < oldest) oldest = r.from;
    }
  }
  return !!(tr && oldest && Date.parse(tr) - Date.parse(oldest) > 7 * 864e5);
}

function printCoverage(rows) {
  const names = {
    stats: "Claude Code daily totals",
    history: "Claude Code prompts",
    transcripts: "Claude Code transcripts",
    config: "Claude Code counters",
    desktop: "Claude app: Code sessions",
    cowork: "Claude app: Cowork tasks",
    chats: "claude.ai chats",
  };
  const units = {
    stats: "days", history: "prompts", transcripts: "files",
    config: "launches", desktop: "sessions", cowork: "tasks", chats: "chats",
  };
  console.log("Found on this machine:");
  for (const r of rows) {
    if (r.status === "skipped" || (r.status === "missing" && r.id !== "history" && r.id !== "transcripts" && r.id !== "chats")) continue;
    let s = "";
    if (r.status === "ok") {
      const u = r.n === 1 ? units[r.id].replace(/s$/, "") : units[r.id];
      s = `${r.n} ${u}`;
      if (r.from && r.to) s += `, ${r.from} to ${r.to}`;
      else if (r.from) s += `, first used ${r.from}`;
      if (r.id === "transcripts") s += " (Claude Code deletes them after 30 days by default)";
    } else if (r.status === "missing") {
      s = r.id === "chats" ? "no export zip in Downloads yet" : "not found";
    } else if (r.status === "error") {
      s = "couldn't read";
    }
    console.log(`  ${(names[r.id] || r.id).padEnd(26)} ${s}`);
  }
  if (transcriptsSwept(rows)) {
    console.log("  Older months come from your prompts and daily totals, so the detailed numbers only cover the transcript dates.");
    console.log('  To keep a full year next time, run with --keep-year (sets "cleanupPeriodDays": 365 in ~/.claude/settings.json).');
  }
}

const group = n => Math.trunc(n).toLocaleString("en-US");
const plural = (n, one, many) => (n === 1 ? `1 ${one}` : `${group(n)} ${many}`);
const pad2 = n => String(n).padStart(2, "0");

function makeTeaser(agg) {
  const years = new Set();
  for (const s of agg.sessions || []) years.add(+s.start.slice(0, 4));
  for (const k of Object.keys(agg.daily || {})) years.add(+k.slice(0, 4));
  if (!years.size) return null;
  const nowY = new Date().getFullYear();
  const year = years.has(nowY) ? nowY : Math.max(...years);
  const days = new Set();
  const byHour = Array(24).fill(0);
  let sessions = 0, prompts = 0, mins = 0;
  for (const s of agg.sessions || []) {
    if (+s.start.slice(0, 4) !== year) continue;
    sessions++;
    prompts += s.prompts || 0;
    mins += s.mins || 0;
    days.add(s.start.slice(0, 10));
    byHour[+s.start.slice(11, 13)]++;
  }
  for (const [k, v] of Object.entries(agg.daily || {})) {
    if (k.startsWith(`${year}-`) && (v.sessions > 0 || v.msgs > 0)) days.add(k);
  }
  if (!days.size) return null;
  const keys = [...days].sort();
  let streak = 0, run = 0, prev = 0;
  for (let i = 0; i < keys.length; i++) {
    const cur = Date.parse(keys[i]);
    run = i > 0 && Math.round((cur - prev) / 864e5) === 1 ? run + 1 : 1;
    if (run > streak) streak = run;
    prev = cur;
  }
  let peak = 0, best = -1;
  for (let h = 0; h < 24; h++) {
    const v = byHour[h] + byHour[(h + 1) % 24] + byHour[(h + 2) % 24];
    if (v > best) { best = v; peak = h; }
  }
  const tools = Object.entries(agg.tools || {})
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
    .slice(0, 3)
    .map(([k]) => k);
  const hours = Math.max(1, Math.round(mins / 60));
  const apiCost = estimateAPICost(agg.detail);

  const first = [plural(hours, "hour", "hours"), plural(sessions, "session", "sessions")];
  if (prompts > 0) first.push(plural(prompts, "prompt", "prompts"));
  const second = [];
  if (apiCost >= 1) second.push(`~$${group(Math.round(apiCost))} at API rates`);
  if (streak > 1) second.push(`${streak}-day streak`);
  if (sessions > 0) second.push(`busiest ${pad2(peak)}:00–${pad2((peak + 3) % 24)}:00`);
  const lines = [first.join(" · ")];
  if (second.length) lines.push(second.join(" · "));
  if (tools.length) lines.push(`Top tools: ${tools.join(", ")}`);
  return { year, lines };
}

function makeUI() {
  const color = !!(
    process.stdout.isTTY &&
    !process.env.NO_COLOR &&
    process.env.TERM !== "dumb" &&
    (process.platform !== "win32" || process.env.WT_SESSION)
  );
  const wrap = (code, s) => (color ? `\x1b[${code}m${s}\x1b[0m` : s);
  return {
    bold: s => wrap("1", s),
    dim: s => wrap("2", s),
    brand: s => wrap("1;38;5;209", s),
  };
}

function noLocalBrowser() {
  const e = process.env;
  if (e.SSH_CONNECTION || e.SSH_TTY) return [true, "This looks like an SSH session, so no browser was opened here."];
  if (process.platform === "linux" && !e.WSL_DISTRO_NAME && !e.DISPLAY && !e.WAYLAND_DISPLAY) {
    return [true, "There is no screen in this session, so no browser was opened here."];
  }
  return [false, ""];
}

function openBrowserTarget(target) {
  let cmd, args;
  if (process.platform === "darwin") [cmd, args] = ["open", [target]];
  else if (process.platform === "win32") [cmd, args] = ["rundll32", ["url.dll,FileProtocolHandler", target]];
  else if (process.env.WSL_DISTRO_NAME) [cmd, args] = ["rundll32.exe", ["url.dll,FileProtocolHandler", target]];
  else [cmd, args] = ["xdg-open", [target]];
  return new Promise(resolve => {
    let child;
    try { child = spawn(cmd, args, { stdio: "ignore", windowsHide: true }); } catch { return resolve(false); }
    const timer = setTimeout(() => resolve(true), 8000);
    child.on("error", () => { clearTimeout(timer); resolve(false); });
    child.on("exit", code => { clearTimeout(timer); resolve(code === 0); });
  });
}

async function openLinkSafely(link) {
  if (process.env.WSL_DISTRO_NAME) return openBrowserTarget(link);
  const js = JSON.stringify(link).replace(/[<>&\u2028\u2029]/g, c => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));
  const p = path.join(os.tmpdir(), `wrapped-${randomBytes(8).toString("hex")}.html`);
  fs.writeFileSync(p, `<!doctype html><meta charset=utf-8><title>Wrapped for Claude</title><script>location.replace(${js})</script>`, { mode: 0o600, flag: "wx" });
  const target = process.platform === "win32" ? p : "file://" + p.split(path.sep).join("/");
  const ok = await openBrowserTarget(target);
  setTimeout(() => fs.rm(p, { force: true }, () => {}), 8000).unref();
  return ok;
}

async function createPhoneLink(pub, raw) {
  const key = randomBytes(32);
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, nonce);
  const encrypted = Buffer.concat([cipher.update(deflateSync(raw, { level: 9 })), cipher.final()]);
  const blob = Buffer.concat([nonce, encrypted, cipher.getAuthTag()]);
  const resp = await fetch(`${pub}/api/blob`, {
    method: "POST",
    headers: { "Content-Type": "application/octet-stream" },
    body: blob,
  });
  let out = {};
  try { out = await resp.json(); } catch {}
  if (resp.status !== 201 || !/^[a-z0-9]{12}$/.test(out.id || "")) {
    throw new Error(out.error || `${resp.status} ${resp.statusText}`);
  }
  return `${pub}/o/${out.id}#k=${key.toString("base64url")}`;
}

async function getBuf(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status} ${r.statusText}`);
  return Buffer.from(await r.arrayBuffer());
}

// Fallback for modes that require the embedded Go local HTTP server (--offline, -port, >60KB links, or Downloads ZIP handoff).
async function runBinary(origin, forwardArgs) {
  const OS = { darwin: "darwin", linux: "linux", win32: "windows" }[process.platform];
  const ARCH = { x64: "amd64", arm64: "arm64" }[process.arch];
  if (!OS || !ARCH || (OS === "windows" && ARCH !== "amd64")) {
    fail(`No prebuilt binary for ${process.platform}/${process.arch}. Open ${origin} in your browser instead.`);
  }
  const name = `wrapped-${OS}-${ARCH}${OS === "windows" ? ".exe" : ""}`;
  console.log(`Downloading ${name} from ${origin} ...`);
  const sums = await getBuf(`${origin}/dl/SHA256SUMS`);
  const want = sums.toString("ascii").split("\n").map(l => l.trim().split(/\s+/)).find(f => f.length === 2 && f[1] === name);
  if (!want) fail(`No checksum for ${name} on ${origin}, so nothing was downloaded.`);
  const bin = await getBuf(`${origin}/dl/${want[0].toLowerCase()}/${name}`);
  const got = createHash("sha256").update(bin).digest("hex");
  if (want[0].toLowerCase() !== got) fail("The download does not match its checksum, so it was not run.");

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "wrapped-"));
  const exe = path.join(dir, OS === "windows" ? "wrapped.exe" : "wrapped");
  const cleanup = () => fs.rmSync(dir, { recursive: true, force: true });
  fs.writeFileSync(exe, bin, { mode: 0o700 });
  const cleanArgs = forwardArgs.filter(a => a !== "--binary" && a !== "-binary");
  if (cleanArgs[0] === "local") cleanArgs.shift();
  const child = spawn(exe, ["local", "--public", origin, ...cleanArgs], { stdio: "inherit" });
  for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => child.kill(sig));
  child.on("exit", (code, signal) => { cleanup(); process.exit(signal ? 130 : code ?? 0); });
  child.on("error", err => { cleanup(); fail(String(err.message || err)); });
}

async function main() {
  const rawArgs = process.argv.slice(2);
  const opts = parseArgs(rawArgs);

  if (opts.version) {
    console.log(`wrapped-for-claude ${PKG.version}`);
    return;
  }
  if (opts.help) {
    printHelp();
    return;
  }
  if (opts.mcp) {
    await import(pathToFileURL(path.join(__dirname, "..", "lib", "mcp.mjs")).href);
    return;
  }

  const pub = String(opts.public || DEFAULT_ORIGIN).replace(/\/+$/, "");
  if (opts.binary || opts.offline || opts.port !== undefined || opts["max-life"] !== undefined) {
    await runBinary(pub, rawArgs);
    return;
  }

  const scanMod = await import(pathToFileURL(path.join(__dirname, "..", "lib", "scan.mjs")).href);
  const dirs = scanMod.defaultDirs();
  const claudeDir = opts["claude-dir"] || dirs.claudeDir;
  const appDir = opts["app-dir"] !== undefined ? opts["app-dir"] : dirs.appDir;
  const downloads = opts.downloads || path.join(os.homedir(), "Downloads");

  if (opts["install-skill"] && opts["uninstall-skill"]) {
    fail("Choose either --install-skill or --uninstall-skill.");
  }
  if (opts["uninstall-skill"]) {
    const { dest, removed } = uninstallSkill(claudeDir);
    console.log(removed ? `Removed /wrapped skill (${dest}).` : `No /wrapped skill was installed at ${dest}.`);
    return;
  }
  if (opts["install-skill"]) {
    const dest = installSkill(claudeDir, pub);
    console.log(`Installed /wrapped skill to ${dest}\nType /wrapped inside any Claude Code session to open your story.`);
    if (opts["keep-year"]) {
      const r = keepFullYear(claudeDir);
      if (r.changed) console.log(`Set "cleanupPeriodDays": 365 in ${r.dest}.`);
    }
    return;
  }
  if (opts["keep-year"]) {
    const r = keepFullYear(claudeDir);
    if (r.changed) console.log(`Set "cleanupPeriodDays": 365 in ${r.dest} so Claude Code keeps a full year of transcripts.`);
    else console.log(`${r.dest} already keeps ${r.prev} days of transcripts.`);
    return;
  }

  // Explicit CLI modes (--dry-run, --phone, --no-open) override implicit CLAUDECODE=1 agent detection unless --agent was explicitly asked for.
  const explicitNonAgent = opts["dry-run"] || opts.phone || opts["no-open"];
  if (opts.agent && (!explicitNonAgent || opts.agentExplicit)) {
    if (explicitNonAgent) fail("Agent mode only opens the local browser; use an ordinary terminal for other modes.");
    if (!ORIGIN_RE.test(pub)) fail("Invalid Wrapped origin.");
    const res = await scanMod.openStory({ claudeDir, appDir }, pub);
    if (!res.ok) fail(res.text);
    console.log("Check your browser for Wrapped for Claude.");
    return;
  }

  // If a single-file claude.ai export ZIP is waiting in ~/Downloads (and this isn't --dry-run), use the local server so the browser gets it automatically.
  if (!opts["dry-run"] && hasSingleChatExportZip(downloads)) {
    await runBinary(pub, rawArgs);
    return;
  }

  const agg = await scanMod.scanClaude(claudeDir, appDir);
  agg.coverage.push({ id: "chats", n: 0, status: "missing" });
  printCoverage(agg.coverage);
  if (opts["dry-run"]) {
    console.log(JSON.stringify(agg, null, 2));
    return;
  }

  const raw = scanMod.compactSummary(agg);
  const noData = !agg.sessions.length && !agg.daily;
  const link = noData ? `${pub}/#chats` : scanMod.fragmentLink(pub, raw);
  if (link.length > MAX_LINK) {
    await runBinary(pub, rawArgs);
    return;
  }

  const [remote, remoteWhy] = noLocalBrowser();
  const canOpen = !opts["no-open"] && !remote;
  const interactive = !opts["no-open"] && !!process.stdin.isTTY;
  const u = makeUI();
  const tz = makeTeaser(agg);

  console.log();
  if (tz) {
    console.log(`  ${u.brand("✻")} ${u.bold(`Your ${tz.year} with Claude Code`)}`);
    for (const l of tz.lines) console.log(`    ${l}`);
    console.log(`    ${u.dim("Your class, level and badges are waiting in the story.")}`);
    console.log();
  } else if (noData) {
    console.log("  No Claude Code history on this computer. Your claude.ai chats can still make a Wrapped:");
    console.log("  request the export, then add the conversation ZIP or manifest JSON on the page.");
    console.log();
  }

  const howToGetLink = () => {
    if (link.length <= 2000) return `:\n\n    ${link}\n`;
    return interactive ? ": press l to print it, or p for a short one." : ": run this again with --phone for a short one.";
  };

  if (canOpen) {
    console.log("  Opening your Wrapped in the browser…");
    const ok = await openLinkSafely(link);
    if (!ok) console.log(`\nCouldn't open your browser. Open the link yourself${howToGetLink()}`);
    else if (!interactive && link.length <= 2000) console.log(`  If it didn't open, use this link:\n\n    ${link}`);
  } else if (remote) {
    console.log(`  ${remoteWhy}`);
    if (link.length <= 2000) console.log(`  Open this link on your own computer:\n\n    ${link}`);
    else if (interactive) console.log("  Press p for a short link to open it on your own computer or phone.");
    else console.log("  Run this again with --phone for a short link to open on your own computer or phone.");
  } else {
    console.log(`  Open your Wrapped${howToGetLink()}`);
  }

  if (!noData) {
    console.log();
    console.log(`  ${u.dim("Your claude.ai chats add a chapter: request the export at the end of the story. When the")}`);
    console.log(`  ${u.dim("email arrives, add the conversation ZIP or manifest JSON on the same page.")}`);
  }
  console.log();

  const printPhone = async () => {
    console.log(u.dim("Uploading an encrypted copy (the key stays in the link; the copy is deleted after 24 hours)…"));
    try {
      const short = await createPhoneLink(pub, raw);
      console.log("\n    Open this link on your phone or any other device:\n");
      console.log(`    ${u.bold(short)}\n`);
    } catch (err) {
      console.log("Couldn't make a short link:", String(err.message || err));
    }
  };

  if (opts.phone && !noData) await printPhone();
  if (!interactive) return;

  const showMenu = () => {
    const keys = [];
    if (canOpen) keys.push(`${u.bold("Enter")} open again`);
    keys.push(`${u.bold("p")} phone or other device`, `${u.bold("l")} print the link`, `${u.bold("q")} quit`);
    console.log("  " + keys.join(u.dim("  ·  ")));
  };

  showMenu();
  if (typeof process.stdin.setRawMode === "function") process.stdin.setRawMode(true);
  process.stdin.resume();
  process.stdin.setEncoding("utf8");
  const stop = (code = 0) => {
    try { if (typeof process.stdin.setRawMode === "function") process.stdin.setRawMode(false); } catch {}
    process.stdin.pause();
    process.exit(code);
  };
  let busy = false;
  process.stdin.on("data", async chunk => {
    if (busy) return;
    if (chunk === "\u0003" || chunk === "\u0004") stop(130);
    const ch = chunk.trim().toLowerCase();
    busy = true;
    try {
      if (chunk === "\r" || chunk === "\n") {
        if (canOpen) {
          console.log("Opening it again.");
          await openLinkSafely(link);
        }
        showMenu();
      } else if (ch === "p") {
        if (noData) console.log("There is no Claude Code history to send. Open the site on your phone and add your chat export there.");
        else await printPhone();
        showMenu();
      } else if (ch === "l") {
        console.log(`\n${link}\n`);
        showMenu();
      } else if (ch === "q") {
        stop(0);
      }
    } finally {
      busy = false;
    }
  });
}

main().catch(err => fail(String(err.message || err)));
