"use strict";
// Wrapped core: story player, visual effects and a small generative soundtrack. No dependencies.
(() => {
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const still = () => matchMedia("(prefers-reduced-motion:reduce)").matches;
let uid = 0;

// ---------- Soundtrack: four chords, an arpeggio and a light beat, synthesised in the browser ----------
const Sound = (() => {
  const BPM = 92, STEP = 60 / BPM / 4, LEVEL = 1.5;
  const CHORDS = [[57, 60, 64, 67], [53, 57, 60, 64], [48, 52, 55, 59], [55, 59, 62, 64]]; // Am7, Fmaj7, Cmaj7, G6
  const ARP = [0, 2, 1, 3, 2, 1, 3, 2];
  const hz = m => 440 * Math.pow(2, (m - 69) / 12);
  let ctx = null, rig = null, timer = null, step = 0, next = 0, mood = 1, muted = false, onHold = false;

  function build(c) {
    const master = c.createGain(), comp = c.createDynamicsCompressor();
    comp.threshold.value = -16; comp.ratio.value = 4; comp.attack.value = 0.005; comp.release.value = 0.2;
    master.connect(comp); comp.connect(c.destination);
    const delay = c.createDelay(1), fb = c.createGain(), wet = c.createGain();
    delay.delayTime.value = STEP * 3; fb.gain.value = 0.34; wet.gain.value = 0.32;
    delay.connect(fb); fb.connect(delay); delay.connect(wet); wet.connect(master);
    const noise = c.createBuffer(1, c.sampleRate, c.sampleRate), d = noise.getChannelData(0);
    let seed = 1;
    for (let i = 0; i < d.length; i++) { seed = (seed * 16807) % 2147483647; d[i] = seed / 1073741823.5 - 1; }
    return { c, master, delay, noise, n: 0 };
  }
  // One enveloped oscillator note. o: type, gain, a (attack s), hold, d (decay s), cut, send, detune, drop/dropIn.
  function tone(r, t, freq, o) {
    const osc = r.c.createOscillator(), g = r.c.createGain(), f = r.c.createBiquadFilter(), end = t + o.a + (o.hold || 0) + o.d;
    osc.type = o.type; osc.frequency.setValueAtTime(freq, t);
    if (o.detune) osc.detune.value = o.detune;
    if (o.drop) osc.frequency.exponentialRampToValueAtTime(o.drop, t + o.dropIn);
    f.type = "lowpass"; f.frequency.value = o.cut || 9000; f.Q.value = 0.4;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(o.gain, t + o.a);
    if (o.hold) g.gain.setValueAtTime(o.gain, t + o.a + o.hold);
    g.gain.exponentialRampToValueAtTime(0.0001, end);
    osc.connect(f); f.connect(g); g.connect(r.master);
    if (o.send) g.connect(r.delay);
    osc.start(t); osc.stop(end + 0.05);
  }
  // One filtered noise burst. o: type, freq, to, q, gain, a, d.
  function hit(r, t, o) {
    const src = r.c.createBufferSource(), f = r.c.createBiquadFilter(), g = r.c.createGain(), a = o.a || 0.002;
    src.buffer = r.noise; f.type = o.type; f.Q.value = o.q || 0.7; f.frequency.setValueAtTime(o.freq, t);
    if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, t + a + o.d);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(o.gain, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + o.d);
    src.connect(f); f.connect(g); g.connect(r.master);
    src.start(t, (r.n++ * 0.137) % 0.5); src.stop(t + a + o.d + 0.05);
  }
  // Schedule sixteenth-note i at time t. m is the mood: 0 pad only, 1 + bass and hats, 2 + drums, 3 everything.
  function schedule(r, i, t, m) {
    const bar = (i >> 4) % 4, s = i & 15, ch = CHORDS[bar];
    if (s === 0) for (const n of ch) {
      tone(r, t, hz(n), { type: "sawtooth", gain: 0.024, a: 0.35, hold: STEP * 12, d: 1.2, cut: 1900, detune: -6 });
      tone(r, t, hz(n + 12), { type: "triangle", gain: 0.03, a: 0.5, hold: STEP * 11, d: 1.0, cut: 3200, detune: 7 });
    }
    if (m >= 1 && (s === 0 || s === 10)) {
      tone(r, t, hz(ch[0] - 12), { type: "sine", gain: 0.2, a: 0.01, d: 0.5 });
      tone(r, t, hz(ch[0]), { type: "sawtooth", gain: 0.06, a: 0.01, d: 0.32, cut: 900 });
    }
    const arp = m === 0 ? s % 8 === 0 : m === 1 ? s % 4 === 0 || s === 6 || s === 14 : s % 2 === 0;
    if (arp) tone(r, t, hz(ch[ARP[(s >> 1) % 8]] + 12 + (m >= 3 && (s & 7) === 6 ? 12 : 0)), { type: "sawtooth", gain: 0.09, a: 0.005, d: 0.36, cut: 4200, send: true });
    if (m >= 1 && s % 4 === 2) hit(r, t, { type: "highpass", freq: 7000, gain: 0.13, d: 0.045 });
    if (m >= 3 && s % 4 === 0) hit(r, t, { type: "highpass", freq: 9000, gain: 0.06, d: 0.03 });
    if (m >= 2 && (s === 0 || s === 8 || (bar === 3 && s === 11))) tone(r, t, 140, { type: "sine", gain: 0.4, a: 0.003, d: 0.24, drop: 50, dropIn: 0.1 });
    if (m >= 2 && (s === 4 || s === 12)) hit(r, t, { type: "bandpass", freq: 1900, q: 0.8, gain: 0.3, d: 0.13 });
  }
  function pump() {
    if (!ctx || ctx.state !== "running") return;
    if (next < ctx.currentTime) next = ctx.currentTime + 0.05;
    while (next < ctx.currentTime + 0.15) { schedule(rig, step++, next, mood); next += STEP; }
  }
  // Must be called from a user gesture. Returns false when audio is unavailable.
  function start() {
    if (ctx) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    try { ctx = new AC(); } catch { ctx = null; return false; }
    rig = build(ctx); step = 0; next = ctx.currentTime + 0.08; onHold = false;
    rig.master.gain.setValueAtTime(0.0001, ctx.currentTime);
    rig.master.gain.exponentialRampToValueAtTime(muted ? 0.0001 : LEVEL, ctx.currentTime + 1.2);
    timer = setInterval(pump, 30);
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    return true;
  }
  function stop() {
    clearInterval(timer); timer = null;
    if (ctx) { const c = ctx; ctx = null; rig = null; c.close().catch(() => {}); }
  }
  function setMuted(v) {
    muted = !!v;
    if (!rig) return;
    const g = rig.master.gain, t = ctx.currentTime;
    g.cancelScheduledValues(t); g.setTargetAtTime(muted ? 0.0001 : LEVEL, t, 0.08);
  }
  function hold(v) { onHold = !!v; if (ctx) (v ? ctx.suspend() : ctx.resume()).catch(() => {}); }
  // Browsers start audio suspended when no tap came first (a story opened from a link). Call this from a tap.
  function kick() { if (ctx && !onHold && ctx.state === "suspended") ctx.resume().catch(() => {}); }
  function fx(name) {
    if (!rig || muted || ctx.state !== "running") return;
    const t = ctx.currentTime + 0.01;
    if (name === "whoosh") hit(rig, t, { type: "bandpass", freq: 500, to: 3600, q: 1.2, gain: 0.07, a: 0.09, d: 0.28 });
    if (name === "ding") { tone(rig, t, hz(88), { type: "sine", gain: 0.11, a: 0.004, d: 0.5, send: true }); tone(rig, t + 0.09, hz(93), { type: "sine", gain: 0.1, a: 0.004, d: 0.7, send: true }); }
    if (name === "pop") tone(rig, t, 520, { type: "triangle", gain: 0.09, a: 0.003, d: 0.12, drop: 900, dropIn: 0.06 });
    if (name === "tada") [72, 76, 79, 83, 86].forEach((n, i) => tone(rig, t + i * 0.035, hz(n), { type: "triangle", gain: 0.085, a: 0.005, d: 0.9, cut: 4200, send: true }));
  }
  // Renders the loop offline; used by tests to check levels without a speaker.
  async function render(seconds, m) {
    const c = new OfflineAudioContext(2, Math.floor(44100 * seconds), 44100), r = build(c);
    r.master.gain.value = LEVEL;
    for (let i = 0, t = 0.05; t < seconds; i++, t += STEP) schedule(r, i, t, m);
    return c.startRendering();
  }
  return { start, stop, hold, kick, fx, render, setMuted, setMood: m => { mood = m; }, get on() { return !!ctx; }, get muted() { return muted; }, get running() { return !!ctx && ctx.state === "running"; } };
})();

// ---------- Visual pieces ----------
const FX = {
  rings: () => `<svg class="fx-rings" viewBox="-100 -100 200 200"><circle r="28"/><circle r="46"/><circle r="64"/><circle r="82"/><circle r="98"/></svg>`,
  rays: () => `<i class="fx-rays"></i>`,
  stripes: () => `<i class="fx-stripes"><b></b></i>`,
  dots: () => `<i class="fx-dots"></i>`,
  blobs: () => `<i class="fx-blob a"></i><i class="fx-blob b"></i>`,
  orbit: () => `<i class="fx-orbit o1"></i><i class="fx-orbit o2"></i><i class="fx-orbit o3"></i>`,
  waves: () => { const p = `<path d="M0 60 Q150 0 300 60 T600 60 T900 60 T1200 60 T1500 60 T1800 60 T2100 60 T2400 60 V200 H0Z"/>`; return `<svg class="fx-waves" viewBox="0 0 1200 200" preserveAspectRatio="none">${p}${p}${p}</svg>`; },
  marq: txt => { const s = `<span>${(esc(txt) + "\u2003").repeat(5)}</span>`; return `<div class="fx-marq"><div>${s}${s}</div></div>`; }
};
// slide.fx is a name, or a list of names; a name may carry an argument as "marq:TEXT".
function fxHTML(spec) {
  return [].concat(spec || []).map(x => { const i = String(x).indexOf(":"), name = i < 0 ? x : x.slice(0, i); return FX[name] ? FX[name](i < 0 ? "" : x.slice(i + 1)) : ""; }).join("");
}
// A round sticker with text running around its edge.
function seal(text, mid) {
  const id = "seal" + (++uid);
  let ring = String(text).trim() + " · ";
  while (ring.length < 40) ring += ring;
  return `<svg class="seal" viewBox="0 0 200 200" aria-hidden="true"><defs><path id="${id}" d="M100,100 m-76,0 a76,76 0 1,1 152,0 a76,76 0 1,1 -152,0"/></defs><circle class="bg" cx="100" cy="100" r="99"/><g class="spin"><text><textPath href="#${id}" textLength="470" lengthAdjust="spacing">${esc(ring)}</textPath></text></g><text class="mid" x="100" y="100" text-anchor="middle" dominant-baseline="central">${esc(mid || "")}</text></svg>`;
}
function kinetic(node) {
  const words = node.textContent.trim().split(/\s+/);
  node.textContent = "";
  words.forEach((w, i) => {
    const outer = document.createElement("span"), inner = document.createElement("span");
    outer.className = "w"; inner.textContent = w; inner.style.setProperty("--i", i);
    outer.append(inner); node.append(outer, " ");
  });
}

// ---------- Player ----------
const DUR = 8000;
let el = null, host, ticks, who, counter, pauseBtn, muteBtn, fxc;
let slides = [], idx = -1, opts = {}, timer = null, startedAt = 0, remain = 0, paused = false, held = false, holdTimer = null, skipClick = false, raf = 0, wipeTimer = null, iris, pending = null;
const WIPE = 380; // ms the colour takes to cover the screen; keep in step with .iris.go in core.css

function ensure() {
  if (el) return;
  el = document.createElement("div"); el.className = "wst"; el.hidden = true; el.tabIndex = -1;
  el.innerHTML = `<canvas class="wfx"></canvas><div class="ticks" aria-hidden="true"></div>
    <div class="top"><div class="story-meta"><span class="who"></span><span class="story-counter"></span></div><span><button type="button" class="mute">♪</button><button type="button" class="pause">❚❚</button><button type="button" class="close">✕</button></span></div>
    <div class="slides"></div><i class="iris"></i><button type="button" class="nav l"></button><button type="button" class="nav r"></button>`;
  document.body.append(el);
  const q = s => el.querySelector(s);
  host = q(".slides"); iris = q(".iris"); ticks = q(".ticks"); who = q(".who"); counter = q(".story-counter"); pauseBtn = q(".pause"); muteBtn = q(".mute"); fxc = q(".wfx");
  for (const [sel, dir] of [[".nav.l", -1], [".nav.r", 1]]) {
    const b = q(sel);
    b.addEventListener("click", e => { if (skipClick) return; Sound.kick(); setTimeout(syncMute, 250); go(idx + dir, e.clientX || e.clientY ? { x: e.clientX, y: e.clientY } : null); });
    b.addEventListener("pointerdown", () => { clearTimeout(holdTimer); holdTimer = setTimeout(() => { held = true; if (!paused) freeze(); }, 240); });
    for (const n of ["pointerup", "pointercancel", "pointerleave"]) b.addEventListener(n, () => {
      clearTimeout(holdTimer);
      if (!held) return;
      held = false; skipClick = true; setTimeout(() => { skipClick = false; }, 60);
      if (!paused) thaw();
    });
    b.addEventListener("contextmenu", e => e.preventDefault());
  }
  // U+FE0E after the triangle keeps phones from drawing it as an emoji.
  pauseBtn.addEventListener("click", () => { paused = !paused; pauseBtn.textContent = paused ? "▶\uFE0E" : "❚❚"; pauseBtn.setAttribute("aria-label", paused ? opts.labels?.resume || "Resume story" : opts.labels?.pause || "Pause story"); if (paused) { freeze(); Sound.hold(true); } else { thaw(); Sound.hold(false); } });
  muteBtn.addEventListener("click", () => {
    if (!Sound.on) { Sound.setMuted(false); Sound.start(); }
    else if (!Sound.running && !paused) { Sound.setMuted(false); Sound.kick(); } // started without a tap: this tap turns it on
    else Sound.setMuted(!Sound.muted);
    setTimeout(syncMute, 250);
  });
  q(".close").addEventListener("click", close);
  addEventListener("keydown", e => {
    if (el.hidden || /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return;
    if (e.key === "ArrowRight" || (e.key === " " && !e.target.closest("button,a,summary,select"))) { e.preventDefault(); Sound.kick(); go(idx + 1); }
    if (e.key === "ArrowLeft") { Sound.kick(); go(idx - 1); }
    if (e.key === "Escape") close();
  });
  document.addEventListener("visibilitychange", () => {
    if (el.hidden || paused) return;
    if (document.hidden) { freeze(); Sound.hold(true); } else { thaw(); Sound.hold(false); }
  });
}
const syncMute = () => { const off = !Sound.on || Sound.muted || (!Sound.running && !paused); muteBtn.classList.toggle("off", off); muteBtn.setAttribute("aria-pressed", String(!off)); };
function freeze() {
  if (timer) { clearTimeout(timer); timer = null; remain -= performance.now() - startedAt; }
  el.classList.add("paused");
}
// advance moves on when a slide's time is up; a looping story wraps around at the end.
const advance = () => go(opts.loop && idx === slides.length - 1 ? 0 : idx + 1);
function thaw() {
  el.classList.remove("paused");
  if (remain > 0 && slides[idx] && !slides[idx].last) { startedAt = performance.now(); timer = setTimeout(advance, remain); }
}
function countUp(node) {
  const to = +node.dataset.count, t0 = performance.now(), fmt = opts.fmt || (n => String(n)), big = node.closest(".huge");
  if (big) big.classList.remove("done");
  const tick = now => {
    if (el.hidden) return;
    const p = still() ? 1 : Math.min(1, (now - t0) / 1500);
    node.textContent = fmt(Math.round(to * (1 - Math.pow(1 - p, 3))));
    if (p < 1) requestAnimationFrame(tick); else if (big) { big.classList.add("done"); Sound.fx("ding"); }
  };
  requestAnimationFrame(tick);
}
function grow(node, prop, value) {
  node.style[prop] = "0";
  requestAnimationFrame(() => requestAnimationFrame(() => { node.style[prop] = value + "%"; }));
}
function confetti() {
  if (still() || !el || el.hidden) return;
  const r = el.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1), x = fxc.getContext("2d"), cols = ["#d4ff3a", "#ff8fc8", "#ff5a36", "#2449ff", "#ffffff", "#121212"];
  fxc.width = r.width * dpr; fxc.height = r.height * dpr;
  const P = Array.from({ length: 140 }, (_, i) => ({
    x: (i % 2 ? -0.02 : 1.02) * fxc.width, y: fxc.height * (0.5 + Math.random() * 0.2), vx: (i % 2 ? 1 : -1) * (3 + Math.random() * 11) * dpr, vy: -(9 + Math.random() * 15) * dpr,
    w: (6 + Math.random() * 8) * dpr, h: (4 + Math.random() * 6) * dpr, a: Math.random() * 6.3, va: (Math.random() - 0.5) * 0.4, c: cols[i % cols.length]
  }));
  const t0 = performance.now();
  cancelAnimationFrame(raf);
  const tick = now => {
    const t = now - t0;
    x.clearRect(0, 0, fxc.width, fxc.height);
    if (t >= 2800 || el.hidden) return;
    x.globalAlpha = Math.max(0, Math.min(1, (2800 - t) / 700));
    for (const p of P) {
      p.vy += 0.45 * dpr; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.a += p.va;
      x.save(); x.translate(p.x, p.y); x.rotate(p.a); x.fillStyle = p.c; x.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); x.restore();
    }
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
}
// Moving between slides: a circle in the next slide's colour grows from the tap point over the current slide, which
// stays complete underneath. Only once it covers the screen do the slides swap, so nothing is ever half shown.
// The circle is a plain element scaled with a transform, the cheapest thing a phone can animate.
function settle() { if (pending) { const swap = pending; pending = null; swap(); } }
function show(cur, s) {
  host.querySelectorAll(".slide.on").forEach(x => { if (x !== cur) { x.classList.remove("on"); x.setAttribute("aria-hidden", "true"); } });
  cur.classList.add("on"); cur.setAttribute("aria-hidden", "false"); cur.querySelector(".scroll").scrollTop = 0;
  cur.querySelectorAll("[data-count]").forEach(countUp);
  cur.querySelectorAll("[data-h]").forEach(b => grow(b, "height", b.dataset.h));
  cur.querySelectorAll("[data-w]").forEach(b => grow(b, "width", b.dataset.w));
  if (s.burst) setTimeout(() => { if (slides[idx] === s && !el.hidden) { confetti(); Sound.fx("tada"); } }, 500);
  // lift the cover two frames later, after the new slide has been painted under it
  requestAnimationFrame(() => requestAnimationFrame(() => { if (!pending) iris.classList.remove("go"); }));
}
function go(i, pt) {
  const n = Math.max(0, Math.min(slides.length - 1, i));
  if (n === idx || !slides.length) return;
  clearTimeout(wipeTimer);
  settle(); // a tap during a wipe: finish that swap first
  const cur = host.children[n], s = slides[n], r = el.getBoundingClientRect(), first = idx < 0;
  const cx = pt ? pt.x - r.left : r.width * (n > idx ? 0.85 : 0.15), cy = pt ? pt.y - r.top : r.height * 0.5;
  el.style.setProperty("--cx", cx + "px");
  el.style.setProperty("--cy", cy + "px");
  // grow the circle exactly as far as the farthest corner, so the swap follows the moment the screen is covered
  el.style.setProperty("--k", (2.08 * Math.hypot(Math.max(cx, r.width - cx), Math.max(cy, r.height - cy)) / Math.max(1, iris.offsetWidth)).toFixed(3));
  idx = n;
  counter.textContent = opts.labels?.position?.(idx + 1, slides.length) || (idx + 1) + " / " + slides.length;
  el.className = "wst " + s.cls + (s.last ? " at-last" : "") + (paused ? " paused" : "") + (opts.bare ? " bare" : "");
  [...ticks.children].forEach((x, j) => { x.className = j < n ? "done" : ""; });
  const now = ticks.children[n], ms = s.last ? 0 : s.dur || DUR;
  if (now && ms) { void now.offsetWidth; now.style.setProperty("--dur", ms + "ms"); now.className = "now"; }
  Sound.setMood(s.mood ?? 1);
  if (first || still()) { iris.classList.remove("go"); show(cur, s); } else {
    Sound.fx("whoosh");
    iris.style.background = getComputedStyle(cur).backgroundColor;
    iris.classList.remove("go"); void iris.offsetWidth; iris.classList.add("go");
    pending = () => show(cur, s);
    wipeTimer = setTimeout(settle, WIPE);
  }
  clearTimeout(timer); timer = null; remain = ms;
  if (ms && !paused && !held) { startedAt = performance.now(); timer = setTimeout(advance, ms); }
  if (opts.onSlide) opts.onSlide(s, cur);
}
// slides: [{cls, html, fx, mood, burst, last, dur}].
// o: {title, sound, fmt, onClose, onSlide, canClose, loop (restart after the last slide), bare (no controls)}.
function play(list, o = {}) {
  ensure();
  opts = o; slides = list; idx = -1; paused = false; held = false; pending = null;
  clearTimeout(timer); clearTimeout(wipeTimer); cancelAnimationFrame(raf); iris.classList.remove("go");
  host.innerHTML = list.map((s, i) => `<section class="slide ${esc(s.cls)}" data-i="${i}" aria-hidden="true"><div class="fx" aria-hidden="true">${fxHTML(s.fx)}</div><div class="scroll"><div class="sl">${s.html}</div></div></section>`).join("");
  host.querySelectorAll(".kin").forEach(kinetic);
  ticks.innerHTML = list.map(() => "<i><b></b></i>").join("");
  who.textContent = o.title || ""; pauseBtn.textContent = "❚❚";
  pauseBtn.setAttribute("aria-label", o.labels?.pause || "Pause story");
  muteBtn.setAttribute("aria-label", o.labels?.sound || "Story sound");
  el.querySelector(".close").setAttribute("aria-label", o.labels?.close || "Close");
  el.querySelector(".nav.l").setAttribute("aria-label", o.labels?.previous || "Previous slide");
  el.querySelector(".nav.r").setAttribute("aria-label", o.labels?.next || "Next slide");
  el.querySelector(".close").hidden = o.canClose === false;
  el.hidden = false;
  if (o.sound) { Sound.setMuted(false); Sound.start(); } else if (Sound.on) Sound.setMuted(true);
  syncMute(); setTimeout(syncMute, 400);
  go(0);
  if (!o.bare) el.focus({ preventScroll: true });
}
function close() {
  if (!el || el.hidden) return;
  clearTimeout(timer); clearTimeout(wipeTimer); clearTimeout(holdTimer); cancelAnimationFrame(raf); pending = null; iris.classList.remove("go");
  Sound.stop(); el.hidden = true; host.innerHTML = ""; slides = []; idx = -1;
  if (opts.onClose) opts.onClose();
}
window.Wrapped = { play, close, go: i => go(i), confetti, seal, esc, sound: Sound, get index() { return idx; }, get root() { return el; } };
})();
