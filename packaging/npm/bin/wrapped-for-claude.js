#!/usr/bin/env node
// npx wrapped-for-claude: the same steps as install.sh, for people who have Node. Downloads the "wrapped"
// program for this computer into a temporary folder, checks it against the published SHA256SUMS, runs
// "wrapped local" with any flags you pass, and removes the folder when it stops. No dependencies.
"use strict";
const { createHash } = require("node:crypto");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const ORIGIN = (process.env.WRAPPED_ORIGIN || "https://wrapped.kurnaz.dev").replace(/\/+$/, "");
const OS = { darwin: "darwin", linux: "linux", win32: "windows" }[process.platform];
const ARCH = { x64: "amd64", arm64: "arm64" }[process.arch];

function fail(msg) {
  console.error(msg);
  process.exit(1);
}

async function get(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status} ${r.statusText}`);
  return Buffer.from(await r.arrayBuffer());
}

async function main() {
  if (!OS || !ARCH || (OS === "windows" && ARCH !== "amd64")) fail(`No build for ${process.platform}/${process.arch}. Open ${ORIGIN} in your browser instead.`);
  const name = `wrapped-${OS}-${ARCH}${OS === "windows" ? ".exe" : ""}`;
  console.log(`Downloading ${name} from ${ORIGIN} ...`);
  const sums = await get(`${ORIGIN}/dl/SHA256SUMS`);
  const want = sums.toString("ascii").split("\n").map(l => l.trim().split(/\s+/)).find(f => f.length === 2 && f[1] === name);
  if (!want) fail(`No checksum for ${name} on ${ORIGIN}, so nothing was downloaded.`);
  // The checksum in the address names this exact build, so caches on the way can keep it.
  const bin = await get(`${ORIGIN}/dl/${want[0].toLowerCase()}/${name}`);
  const got = createHash("sha256").update(bin).digest("hex");
  if (want[0].toLowerCase() !== got) fail("The download does not match its checksum, so it was not run.");

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "wrapped-"));
  const exe = path.join(dir, OS === "windows" ? "wrapped.exe" : "wrapped");
  const cleanup = () => fs.rmSync(dir, { recursive: true, force: true });
  fs.writeFileSync(exe, bin, { mode: 0o700 });
  const child = spawn(exe, ["local", "--public", ORIGIN, ...process.argv.slice(2)], { stdio: "inherit" });
  for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => child.kill(sig)); // the program says goodbye itself
  child.on("exit", (code, signal) => { cleanup(); process.exit(signal ? 130 : code ?? 0); });
  child.on("error", err => { cleanup(); fail(String(err.message || err)); });
}

main().catch(err => fail(String(err.message || err)));
