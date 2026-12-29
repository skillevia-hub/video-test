// Simulated viewers: each one loads the HLS playlists and downloads segments at real-time pace (like a player with a ~12 s buffer).
// Nothing is printed except aggregate numbers. Links are read from the page's config.js.
import fs from 'node:fs';
import { Agent, setGlobalDispatcher } from 'undici';
setGlobalDispatcher(new Agent({ connections: 300, pipelining: 1, connectTimeout: 15000 }));
const cfg = JSON.parse(fs.readFileSync(new URL('../config.js', import.meta.url), 'utf8').replace(/^window\.VT_CONFIG=/, '').replace(/;\s*$/, ''));
const STAGES = (process.env.STAGES || '50,100,200').split(',').map(Number);
const SECONDS = Number(process.env.SECONDS || 120);
const REFERER = 'https://skillevia-hub.github.io/';
const BUFFER = 12;

async function get(url, buf) {
  const c = new AbortController(); const t = setTimeout(() => c.abort(), 20000);
  try {
    const r = await fetch(url, { headers: { Referer: REFERER }, signal: c.signal });
    if (!r.ok) { await r.arrayBuffer().catch(() => {}); return { ok: false, status: r.status }; }
    const b = await r.arrayBuffer(); return { ok: true, bytes: b.byteLength, text: buf ? null : new TextDecoder().decode(b) };
  } catch { return { ok: false, status: 0 }; } finally { clearTimeout(t); }
}
const rel = (base, u) => new URL(u, base).toString();

async function viewer(link) {
  const m = { startMs: null, errors: 0, freezes: 0, freezeMs: 0, bytes: 0, segs: 0 };
  const t0 = performance.now();
  const master = await get(link); if (!master.ok) { m.errors++; return m; } m.bytes += master.text.length;
  const lines = master.text.split('\n'); let best = null, bw = 0;
  lines.forEach((l, i) => { const b = /BANDWIDTH=(\d+)/.exec(l); if (b && Number(b[1]) > bw && lines[i + 1] && !lines[i + 1].startsWith('#')) { bw = Number(b[1]); best = lines[i + 1].trim(); } });
  if (!best) { m.errors++; return m; }
  const murl = rel(link, best); const pl = await get(murl); if (!pl.ok) { m.errors++; return m; } m.bytes += pl.text.length;
  const segs = []; let dur = 0; for (const l of pl.text.split('\n')) { const e = /^#EXTINF:([\d.]+)/.exec(l); if (e) dur = Number(e[1]); else if (l && !l.startsWith('#')) { segs.push({ url: rel(murl, l.trim()), dur }); } }
  if (!segs.length) { m.errors++; return m; }
  // virtual playback clock
  let media = 0 /* seconds of media downloaded */, playing = false, tPlay = 0, i = 0;
  const end = t0 + SECONDS * 1000 + 20000;
  const clock = () => (playing ? (performance.now() - tPlay) / 1000 : 0);
  let stalled = null;
  while (performance.now() - t0 < SECONDS * 1000) {
    const ahead = media - clock();
    if (playing && ahead > BUFFER) { await new Promise((r) => setTimeout(r, 250)); }
    else {
      const s = segs[i % segs.length]; i++;
      const r = await get(s.url, true);
      if (!r.ok) { m.errors++; await new Promise((r) => setTimeout(r, 500)); continue; }
      m.bytes += r.bytes; m.segs++; media += s.dur;
      if (!playing) { m.startMs = performance.now() - t0; playing = true; tPlay = performance.now(); }
    }
    if (playing) {
      const now = performance.now();
      if (clock() >= media - 0.05) { if (stalled === null) stalled = now; } // buffer ran dry
      else if (stalled !== null) { const d = now - stalled; if (d >= 250) { m.freezes++; m.freezeMs += d; } tPlay += d; stalled = null; }
    }
  }
  if (stalled !== null) { const d = performance.now() - stalled; if (d >= 250) { m.freezes++; m.freezeMs += d; } }
  return m;
}
const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? Math.round(s[Math.min(s.length - 1, Math.floor(s.length * p))]) : null; };

const out = [];
for (const n of STAGES) {
  for (const provider of (n % 100 === 0 ? ['cloudflare', 'bunny'] : ['bunny', 'cloudflare'])) {
    const started = Date.now();
    const res = await Promise.all(Array.from({ length: n }, (_, k) => new Promise((r) => setTimeout(r, (k / n) * 5000)).then(() => viewer(cfg.links[provider]))));
    const ok = res.filter((x) => x.startMs !== null), starts = ok.map((x) => x.startMs);
    const row = { provider, viewers: n, started_ok: ok.length, failed_to_start: n - ok.length, errors: res.reduce((a, x) => a + x.errors, 0), start_ms_p50: pct(starts, 0.5), start_ms_p95: pct(starts, 0.95), start_ms_max: starts.length ? Math.round(Math.max(...starts)) : null,
      viewers_with_freeze: res.filter((x) => x.freezes > 0).length, freezes: res.reduce((a, x) => a + x.freezes, 0), freeze_s_total: Math.round(res.reduce((a, x) => a + x.freezeMs, 0) / 1000), mb_total: Math.round(res.reduce((a, x) => a + x.bytes, 0) / 1e6), segments: res.reduce((a, x) => a + x.segs, 0), seconds: Math.round((Date.now() - started) / 1000) };
    console.log(JSON.stringify(row)); out.push(row);
    await new Promise((r) => setTimeout(r, 5000));
  }
}
fs.writeFileSync('loadtest-results.json', JSON.stringify(out, null, 1));
