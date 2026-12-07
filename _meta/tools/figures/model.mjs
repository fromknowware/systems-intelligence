// Polished causal-figure model: layout, label fitting, edge geometry. Needs opentype.js only to measure and outline text;
// the model it returns is plain data (every shape is a precomputed path string), so rendering needs no font and no maths.
import ot from 'opentype.js';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const buf = readFileSync(join(here, 'font/BarlowCondensed-Bold.ttf'));
const font = ot.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
const UPM = font.unitsPerEm, CAP = font.tables.os2.sCapHeight / UPM;
const r2 = (n) => Math.round(n * 100) / 100;
const fmt = (n) => String(r2(n));

export const DESIGN_W = 520;            // the site's figure column: 1 unit = 1 CSS px at display size
const TRACK = 0.07;                     // letter-spacing, em
const PAD = 22;

// ---- text: measure and outline (Barlow Condensed Bold, OFL), centred on cx with the cap-height centred on cy
export function textWidth(s, fs, track = TRACK) {
  const gl = font.stringToGlyphs(s); let w = 0;
  gl.forEach((g, i) => { w += g.advanceWidth * fs / UPM; if (i < gl.length - 1) w += (font.getKerningValue(g, gl[i + 1]) * fs) / UPM + track * fs; });
  return w;
}

// Own serializer for glyph outlines (absolute commands, closed contours), so the data does not depend on the library's formatter.
function pathD(p) {
  let d = '';
  for (const c of p.commands) {
    if (c.type === 'M') d += `M${fmt(c.x)} ${fmt(c.y)}`;
    else if (c.type === 'L') d += `L${fmt(c.x)} ${fmt(c.y)}`;
    else if (c.type === 'Q') d += `Q${fmt(c.x1)} ${fmt(c.y1)} ${fmt(c.x)} ${fmt(c.y)}`;
    else if (c.type === 'C') d += `C${fmt(c.x1)} ${fmt(c.y1)} ${fmt(c.x2)} ${fmt(c.y2)} ${fmt(c.x)} ${fmt(c.y)}`;
    else if (c.type === 'Z') d += 'Z';
  }
  return d;
}
export function textPath(s, fs, cx, cy, track = TRACK) {
  const gl = font.stringToGlyphs(s), w = textWidth(s, fs, track); let x = cx - w / 2, d = '';
  const base = cy + (CAP * fs) / 2;
  gl.forEach((g, i) => { d += pathD(g.getPath(x, base, fs)); x += g.advanceWidth * fs / UPM + (i < gl.length - 1 ? (font.getKerningValue(g, gl[i + 1]) * fs) / UPM + track * fs : 0); });
  return { d, w };
}

// ---- label fitting: best wrap into <= 3 lines, then the circle radius that contains it
function wraps(words) {
  const out = [];
  const rec = (i, cur) => { if (i === words.length) { out.push(cur); return; } for (let j = i + 1; j <= words.length; j++) rec(j, cur.concat([words.slice(i, j).join(' ')])); };
  rec(0, []); return out.filter((w) => w.length <= 3);
}
function fitLabel(label, fs) {
  const words = label.toUpperCase().split(' '), lh = fs * 1.12, capH = CAP * fs;
  let best = null;
  for (const lines of wraps(words)) {
    const ws = lines.map((l) => textWidth(l, fs));
    let need = 0;
    lines.forEach((_, i) => { const y = (i - (lines.length - 1) / 2) * lh; need = Math.max(need, Math.hypot(ws[i] / 2, Math.abs(y) + capH / 2)); });
    const score = need + (lines.length === 1 && words.length > 1 ? 1.5 : 0);   // prefer stacked words over one long line
    if (!best || score < best.score - 1e-6) best = { lines, ws, need, score, lh };
  }
  return best;
}

// ---- geometry helpers: quadratic Béziers
const bez = (p0, p1, p2, t) => { const u = 1 - t; return [u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0], u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1]]; };
const dbez = (p0, p1, p2, t) => { const u = 1 - t; return [2 * u * (p1[0] - p0[0]) + 2 * t * (p2[0] - p1[0]), 2 * u * (p1[1] - p0[1]) + 2 * t * (p2[1] - p1[1])]; };
const norm = (v) => { const l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l]; };
function sub(p0, p1, p2, a, b) { // sub-curve between parameters a..b
  const lerp = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
  const split = (P0, P1, P2, t) => { const a_ = lerp(P0, P1, t), b_ = lerp(P1, P2, t), m = lerp(a_, b_, t); return [[P0, a_, m], [m, b_, P2]]; };
  let [, right] = split(p0, p1, p2, a); const tt = (b - a) / (1 - a); const [left] = split(right[0], right[1], right[2], tt); return left;
}
const qd = (c) => `M${fmt(c[0][0])} ${fmt(c[0][1])}Q${fmt(c[1][0])} ${fmt(c[1][1])} ${fmt(c[2][0])} ${fmt(c[2][1])}`;
function tAtDist(p0, p1, p2, centre, dist, fromStart) { // parameter where the curve is `dist` from `centre`, scanning from one end
  let lo = fromStart ? 0 : 1, hi = fromStart ? 0.5 : 0.5, found = fromStart ? 0 : 1;
  for (let i = 0; i <= 400; i++) { const t = fromStart ? i / 800 : 1 - i / 800, p = bez(p0, p1, p2, t); if (Math.hypot(p[0] - centre[0], p[1] - centre[1]) >= dist) return t; found = t; }
  return found;
}
function arcTable(c) { const pts = []; let L = 0, prev = null; for (let i = 0; i <= 80; i++) { const t = i / 80, p = bez(c[0], c[1], c[2], t); if (prev) L += Math.hypot(p[0] - prev[0], p[1] - prev[1]); pts.push([t, L]); prev = p; } return pts; }
const tAtLen = (tab, s) => { for (let i = 1; i < tab.length; i++) if (tab[i][1] >= s) { const [t0, l0] = tab[i - 1], [t1, l1] = tab[i]; return t0 + ((s - l0) / (l1 - l0 || 1)) * (t1 - t0); } return 1; };

// ---- order the nodes around the circle so links cross as little as possible (ties keep the author's order)
function orderNodes(vis, edges, pos) {
  const idx = Object.fromEntries(vis.map((n, i) => [n.id, i])), E = edges.filter((e) => !e.is_confounding && idx[e.from] !== undefined && idx[e.to] !== undefined);
  const n = vis.length; if (n <= 3) return vis.map((x) => x.id);
  const segX = (a, b, c, d) => { const o = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]); return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0; };
  const distSeg = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy); };
  const ids = vis.map((v) => v.id); let best = null;
  const perm = (arr, k = 0) => { if (k === arr.length - 1) { try_(arr.slice()); return; } for (let i = k; i < arr.length; i++) { [arr[k], arr[i]] = [arr[i], arr[k]]; perm(arr, k + 1); [arr[k], arr[i]] = [arr[i], arr[k]]; } };
  const try_ = (o) => {
    const P = Object.fromEntries(o.map((id, i) => { const a = -Math.PI / 2 + (2 * Math.PI * i) / n; return [id, [Math.cos(a), Math.sin(a)]]; }));
    let c = 0;
    for (let i = 0; i < E.length; i++) { for (let j = i + 1; j < E.length; j++) { if (new Set([E[i].from, E[i].to, E[j].from, E[j].to]).size < 4) continue; if (segX(P[E[i].from], P[E[i].to], P[E[j].from], P[E[j].to])) c += 100; }
      for (const id of o) if (id !== E[i].from && id !== E[i].to && distSeg(P[id], P[E[i].from], P[E[i].to]) < 0.34) c += 40; c += Math.hypot(P[E[i].from][0] - P[E[i].to][0], P[E[i].from][1] - P[E[i].to][1]) * 2; }
    o.forEach((id, i) => { c += Math.abs(i - idx[id]) * 0.05; });                       // stay near the author's order
    if (!best || c < best.c - 1e-9) best = { c, o: o.slice() };
  };
  perm(ids.slice(1).length ? [ids[0], ...ids.slice(1)] : ids, 1);                       // first node stays at the top
  return best.o;
}

export function buildModel(g) {
  const vis = g.nodes.filter((n) => !n.is_latent), lat = g.nodes.filter((n) => n.is_latent);
  // type size and radius: start at 11.5px, shrink to 10.5 only if a label forces the circle past R=42
  let fs = 11.5, fits, R;
  for (; fs >= 10.5; fs -= 0.5) { fits = Object.fromEntries(vis.map((n) => [n.id, fitLabel(n.label, fs)])); R = Math.ceil(Math.max(...Object.values(fits).map((f) => f.need)) + 8); if (R <= 42) break; }
  R = Math.max(30, Math.min(46, R));
  const n = vis.length, gap = 66;
  let rho = n === 1 ? 0 : n === 2 ? R + gap / 2 + 24 : Math.max(112, Math.ceil((2 * R + gap) / (2 * Math.sin(Math.PI / n))));
  const order = orderNodes(vis, g.edges);
  const P = {}; order.forEach((id, i) => { const a = -Math.PI / 2 + (2 * Math.PI * i) / n; P[id] = [rho * Math.cos(a), rho * Math.sin(a)]; });
  // missing layers: a dashed ellipse sized to its label, parked in the clearest gap near the nodes it touches
  const latFit = {}; lat.forEach((l) => {
    const words = l.label.toUpperCase().split(' '), two = l.label.length > 14 && words.length > 1, fl = 10.5;
    const lines = two ? [words.slice(0, Math.ceil(words.length / 2)).join(' '), words.slice(Math.ceil(words.length / 2)).join(' ')] : [words.join(' ')];
    const w = Math.max(...lines.map((s) => textWidth(s, fl))); latFit[l.id] = { lines, fs: fl, rx: Math.ceil(w / 2 + 16), ry: two ? 27 : 22 };
  });
  const placed = [];
  lat.forEach((l) => {
    const F = latFit[l.id], links = g.edges.filter((e) => e.from === l.id || e.to === l.id).map((e) => (e.from === l.id ? e.to : e.from)).filter((id) => P[id]);
    const reg = g.edges.some((e) => !e.is_confounding && (e.from === l.id || e.to === l.id));
    let best = null;
    for (let deg = 0; deg < 360; deg += 6) for (const mult of [1.0, 1.2, 1.4]) {
      const a = (deg * Math.PI) / 180, dist = (rho + R + 62) * mult + F.rx * 0.25, c = [Math.cos(a) * dist, Math.sin(a) * dist];
      if (vis.some((v) => Math.hypot(P[v.id][0] - c[0], P[v.id][1] - c[1]) < R + F.rx * 0.75 + (reg ? 74 : 44))) continue;
      if (placed.some((p) => Math.hypot(p[0] - c[0], p[1] - c[1]) < F.rx * 2 + 30)) continue;
      let cost = links.reduce((s, id) => s + Math.hypot(P[id][0] - c[0], P[id][1] - c[1]), 0) + dist * 0.15;
      for (const id of links) for (const v of vis) { if (v.id === id) continue; const A = P[id], dx = c[0] - A[0], dy = c[1] - A[1], t = Math.max(0, Math.min(1, ((P[v.id][0] - A[0]) * dx + (P[v.id][1] - A[1]) * dy) / (dx * dx + dy * dy || 1))); if (Math.hypot(P[v.id][0] - A[0] - t * dx, P[v.id][1] - A[1] - t * dy) < R + 34) cost += 400; }   // a link must not run behind a node
      if (best === null || cost < best.cost) best = { cost, c };
    }
    P[l.id] = best ? best.c : [rho + R + 90, 0]; placed.push(P[l.id]);
  });
  // bounds and snap to whole pixels in a fixed-width column
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  vis.forEach((v) => { const [x, y] = P[v.id]; x0 = Math.min(x0, x - R); x1 = Math.max(x1, x + R); y0 = Math.min(y0, y - R); y1 = Math.max(y1, y + R); });
  lat.forEach((l) => { const [x, y] = P[l.id], F = latFit[l.id]; x0 = Math.min(x0, x - F.rx); x1 = Math.max(x1, x + F.rx); y0 = Math.min(y0, y - F.ry); y1 = Math.max(y1, y + F.ry); });
  const bw = x1 - x0, W = Math.max(DESIGN_W, 2 * Math.ceil((bw + 44) / 2)), ox = Math.round(W / 2 - (x0 + x1) / 2), oy = Math.round(PAD + 18 - y0);
  const H = Math.round(y1 - y0 + 2 * (PAD + 18)) + ((Math.round(y1 - y0) + 2 * (PAD + 18)) % 2);
  Object.keys(P).forEach((id) => { P[id] = [Math.round(P[id][0] + ox), Math.round(P[id][1] + oy)]; });
  const model = { w: W, h: H, R, fs, scaleOk: W === DESIGN_W, nodes: [], edges: [], loops: [] };
  vis.forEach((v) => {
    const f = fits[v.id], [cx, cy] = P[v.id]; let d = '';
    f.lines.forEach((l, i) => { d += textPath(l, fs, cx, cy + (i - (f.lines.length - 1) / 2) * f.lh).d; });
    model.nodes.push({ id: v.id, label: v.label, description: v.description, category: v.category, latent: false, x: cx, y: cy, r: R, text: d });
  });
  lat.forEach((l) => {
    const F = latFit[l.id], [cx, cy] = P[l.id]; let d = '';
    F.lines.forEach((s, i) => { d += textPath(s, F.fs, cx, cy - 3 + (i - (F.lines.length - 1) / 2) * F.fs * 1.12).d; });
    const tag = textPath('LATENT', 7.5, cx, cy + F.ry - 9.5, 0.14).d;
    model.nodes.push({ id: l.id, label: l.label, description: l.description, category: 'latent', latent: true, x: cx, y: cy, rx: F.rx, ry: F.ry, text: d, tag });
  });
  // edges: each link takes the first bend (either side, then deeper) that keeps it clear of every node it does not join
  const pair = new Set(g.edges.filter((e) => !e.is_confounding).map((e) => e.from + '>' + e.to));
  const dist = (p, node, pad) => (node.latent ? Math.hypot((p[0] - node.x) / (node.rx + pad), (p[1] - node.y) / (node.ry + pad)) : Math.hypot(p[0] - node.x, p[1] - node.y) / (node.r + pad));
  const headLen = 9.5, headHalf = 4.4, geoms = [], placedB = [];
  const doEdge = (e, i) => {
    const a = P[e.from], b = P[e.to], conf = !!e.is_confounding, L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const rev = !conf && pair.has(e.to + '>' + e.from);
    const off0 = (conf ? Math.min(64, 0.2 * L) : rev ? Math.max(24, Math.min(46, 0.22 * L)) : Math.max(12, Math.min(34, 0.1 * L)));
    const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], nrm = [-(b[1] - a[1]) / L, (b[0] - a[0]) / L];
    const na = byId(model, e.from), nb = byId(model, e.to);
    const build = (off) => {
      const ctl = [mid[0] + nrm[0] * off, mid[1] + nrm[1] * off];
      const scan = (node, fromStart) => { for (let k = 0; k <= 600; k++) { const t = fromStart ? k / 1200 : 1 - k / 1200; if (dist(bez(a, ctl, b, t), node, 3) >= 1) return t; } return fromStart ? 0 : 1; };
      const t0 = scan(na, true), tipT = scan(nb, false);
      const tip = bez(a, ctl, b, tipT), u = norm(dbez(a, ctl, b, tipT)), nn = [-u[1], u[0]], baseP = [tip[0] - u[0] * headLen, tip[1] - u[1] * headLen];
      let t1 = tipT; for (let k = 0; k <= 400; k++) { const t = tipT - k / 800, p = bez(a, ctl, b, t); if (Math.hypot(p[0] - tip[0], p[1] - tip[1]) >= headLen - 0.6) { t1 = t; break; } }
      const full = sub(a, ctl, b, t0, t1), tab = arcTable(full);
      let hits = 0; for (const nd of model.nodes) { if (nd === na || nd === nb) continue; if (Array.from({ length: 33 }, (_, k) => bez(a, ctl, b, k / 32)).some((p) => dist(p, nd, 9) < 1)) hits++; }
      if (conf) for (const q of placedB) if (Array.from({ length: 33 }, (_, k) => bez(a, ctl, b, k / 32)).some((p) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 15)) hits++;
      const head = `M${fmt(tip[0])} ${fmt(tip[1])}L${fmt(baseP[0] + nn[0] * headHalf)} ${fmt(baseP[1] + nn[1] * headHalf)}L${fmt(baseP[0] - nn[0] * headHalf)} ${fmt(baseP[1] - nn[1] * headHalf)}Z`;
      return { full, tab, Ltot: tab[tab.length - 1][1], head, hits };
    };
    const tries = rev ? [off0, off0 * 1.5] : [off0, -off0, off0 * 1.7, -off0 * 1.7, off0 * 2.4, -off0 * 2.4];
    let best = null; for (const o of tries) { const gm = build(o); if (!best || gm.hits < best.hits) best = gm; if (gm.hits === 0) break; }
    const ed = { i, from: e.from, to: e.to, kind: conf ? 'conf' : e.polarity === 'positive' ? 'pos' : 'neg', delay: !!e.has_delay && !conf, description: e.description, pulse: qd(best.full), head: best.head };
    if (conf) ed.segA = qd(best.full);
    geoms.push({ ed, ...best, conf, has_delay: e.has_delay });
    model.edges[i] = ed;
  };
  g.edges.forEach((e, i) => { if (!e.is_confounding) doEdge(e, i); });
  // link badges sit mid-link; where two would touch, one slides along its link
  geoms.filter((x) => !x.conf).forEach((x) => {
    const { full, tab, Ltot, ed } = x, free = (p) => placedB.every((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) >= 23) && model.nodes.every((nd) => dist(p, nd, 13) >= 1);
    let at = 0.5, pt = null;
    for (const f of [0.5, 0.42, 0.58, 0.34, 0.66, 0.28, 0.72]) { const s = Ltot * f; if (s - 11.5 < 6 || s + 11.5 > Ltot - 6) continue; const p = bez(full[0], full[1], full[2], tAtLen(tab, s)); if (free(p)) { at = f; pt = p; break; } }
    const sMid = Ltot * at, gapHalf = 11.5, tM = tAtLen(tab, sMid), tA = tAtLen(tab, Math.max(0, sMid - gapHalf)), tB = tAtLen(tab, Math.min(Ltot, sMid + gapHalf));
    const c1 = sub(full[0], full[1], full[2], 0, tA), c2 = sub(full[0], full[1], full[2], tB, 1), m = bez(full[0], full[1], full[2], tM);
    ed.segA = qd(c1); ed.segB = qd(c2); ed.badge = [r2(m[0]), r2(m[1])]; placedB.push(m);
    if (x.has_delay && Ltot > 80) { const tD = tAtLen(tab, Ltot * (at > 0.5 ? 0.18 : 0.25)), p = bez(full[0], full[1], full[2], tD), v = norm(dbez(full[0], full[1], full[2], tD)), nv = [-v[1], v[0]]; ed.ticks = [-2.1, 2.1].map((o) => `M${fmt(p[0] + v[0] * o + nv[0] * 5.5)} ${fmt(p[1] + v[1] * o + nv[1] * 5.5)}L${fmt(p[0] + v[0] * o - nv[0] * 5.5)} ${fmt(p[1] + v[1] * o - nv[1] * 5.5)}`).join(''); }
  });
  g.edges.forEach((e, i) => { if (e.is_confounding) doEdge(e, i); });   // hidden influences last, so they can steer clear of the link badges
  // loop badges: start at the loop centroid, then take the nearest clear spot (clear of nodes, link badges and other loop badges)
  const byIdN = Object.fromEntries(model.nodes.map((nd) => [nd.id, nd])), taken = model.edges.filter((e) => e.badge).map((e) => ({ p: e.badge, r: 20 }));
  model.nodes.forEach((nd) => taken.push({ p: [nd.x, nd.y], r: (nd.latent ? Math.max(nd.rx, nd.ry) : nd.r) + 16 }));
  const gx = model.nodes.reduce((s, c) => s + c.x, 0) / model.nodes.length, gy = model.nodes.reduce((s, c) => s + c.y, 0) / model.nodes.length;
  (g.loops || []).forEach((l) => {
    const cs = l.nodes.map((id) => byIdN[id]).filter(Boolean), tag = l.label.split(' — ')[0].trim(), hw = 15 + tag.length * 2.5 + 6;
    let cx = cs.reduce((s, c) => s + c.x, 0) / cs.length, cy = cs.reduce((s, c) => s + c.y, 0) / cs.length;
    if (cs.length <= 2) { const dx = gx - cx, dy = gy - cy, d = Math.hypot(dx, dy) || 1; cx += (dx / d) * 36; cy += (dy / d) * 36; }   // a two-node loop has no inside: sit just toward the middle
    const clear = (x, y) => taken.every((t) => Math.hypot(t.p[0] - x, t.p[1] - y) >= t.r + (t.r > 18 ? 0 : 0) + hw * 0.6);
    let best = [cx, cy];
    if (!clear(cx, cy)) { let bd = 1e9; for (let rr = 6; rr <= 90; rr += 6) for (let a = 0; a < 360; a += 15) { const x = cx + rr * Math.cos((a * Math.PI) / 180), y = cy + rr * Math.sin((a * Math.PI) / 180); if (clear(x, y) && rr < bd) { bd = rr; best = [x, y]; } } }
    cx = Math.round(best[0]); cy = Math.round(best[1]); taken.push({ p: [cx, cy], r: hw });
    model.loops.push({ label: l.label, type: l.type, nodes: l.nodes, minus: l.minus_count, x: cx, y: cy, tag, text: textPath(tag, 10.5, cx, cy, 0.04).d });
  });
  return model;
}
function byId(model, id) { return model.nodes.find((n) => n.id === id); }
