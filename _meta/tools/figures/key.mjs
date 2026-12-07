// A strip of the symbols one figure uses, for printing under it when a reader needs the key (the Reading Legend in the
// preface explains them all once). Uses the model's own classes, so every theme styles it. Needs opentype.js via model.mjs.
import { textWidth, textPath } from './model.mjs';
import { sign, isReinforcing, ma } from './assemble.mjs';

const CAT_LABEL = { driver: 'Driver', mediator: 'Mediator', outcome: 'Outcome', feedback: 'Feedback' };
const FS = 10, TRACK = 0.06, GAP = 7, PADX = 14, ROW = 26, W = 520;

export function buildKey(m, { mono = false } = {}) {
  const sty = (k) => (mono ? '' : ` style="${k}"`);
  const items = [];
  const cats = [...new Set(m.nodes.filter((n) => !n.latent).map((n) => n.category))];
  for (const c of ['driver', 'mediator', 'outcome', 'feedback']) if (cats.includes(c)) items.push({ w: 22, label: CAT_LABEL[c], icon: (x, y) => `<g class="cf-node" data-cat="${c}"${sty(`--c:var(--cf-${c})`)}><circle class="cf-n" cx="${x + 11}" cy="${y}" r="9"${ma(mono, 'node', c)}/>${c === 'mediator' ? `<circle class="cf-in" cx="${x + 11}" cy="${y}" r="4.5"${ma(mono, 'inner')}/>` : ''}</g>` });
  if (m.nodes.some((n) => n.latent)) items.push({ w: 28, label: 'Missing layer', icon: (x, y) => `<g class="cf-node" data-cat="latent"${sty('--c:var(--cf-latent)')}><ellipse class="cf-n cf-lat" cx="${x + 14}" cy="${y}" rx="13" ry="8.5"${ma(mono, 'lat')}/></g>` });
  if (m.edges.some((e) => e.kind === 'pos')) items.push({ w: 18, label: 'Same direction', icon: (x, y) => `<g${sty('--k:var(--cf-pos)')}><circle class="cf-b" cx="${x + 9}" cy="${y}" r="8.5"${ma(mono, 'badge', false)}/><path class="cf-bs" d="${sign(x + 9, y, true)}"${ma(mono, 'sign', false)}/></g>` });
  if (m.edges.some((e) => e.kind === 'neg')) items.push({ w: 18, label: 'Opposite direction', icon: (x, y) => `<g${sty('--k:var(--cf-neg)')}><circle class="cf-b cf-bneg" cx="${x + 9}" cy="${y}" r="8.5"${ma(mono, 'badge', true)}/><path class="cf-bs" d="${sign(x + 9, y, false)}"${ma(mono, 'sign', true)}/></g>` });
  if (m.edges.some((e) => e.delay)) items.push({ w: 22, label: 'Delay', icon: (x, y) => `<g${sty('--k:var(--cf-pos)')}><path class="cf-e" d="M${x} ${y}H${x + 22}"${ma(mono, 'edge', false)}/><path class="cf-tick" d="M${x + 8.9} ${y - 5.5}V${y + 5.5}M${x + 13.1} ${y - 5.5}V${y + 5.5}"${ma(mono, 'tick')}/></g>` });
  if (m.edges.some((e) => e.kind === 'conf')) items.push({ w: 26, label: 'Hidden influence', icon: (x, y) => `<g${sty('--k:var(--cf-conf)')}><path class="cf-e cf-conf" d="M${x} ${y}H${x + 19}"${ma(mono, 'edge', true)}/><path class="cf-h" d="M${x + 26} ${y}L${x + 17} ${y - 4.4}L${x + 17} ${y + 4.4}Z"${ma(mono, 'head', true)}/></g>` });
  const rb = new Set(m.loops.map((l) => (isReinforcing(l) ? 'R' : 'B')));
  for (const t of ['R', 'B']) if (rb.has(t)) items.push({ w: 30, label: t === 'R' ? 'Reinforcing loop' : 'Balancing loop', icon: (x, y) => `<g class="cf-loop cf-${t}"${sty(`--k:var(--cf-loop${t})`)}><rect class="cf-lp" x="${x}" y="${y - 10}" width="30" height="20" rx="10"${ma(mono, 'pill', t === 'R')}/><path class="cf-lt" d="${textPath(t + '1', 10.5, x + 15, y, 0.04).d}"${ma(mono, 'pillText', t === 'R')}/></g>` });
  items.forEach((it) => { it.tw = textWidth(it.label.toUpperCase(), FS, TRACK); it.full = it.w + GAP + it.tw; });
  // flow into rows no wider than the column
  const rows = [[]]; let used = 0;
  for (const it of items) { const need = it.full + (rows.at(-1).length ? 22 : 0); if (used + need > W - 2 * PADX && rows.at(-1).length) { rows.push([]); used = 0; } rows.at(-1).push(it); used += it.full + (rows.at(-1).length > 1 ? 22 : 0); }
  let markup = `<path d="M${PADX} 6H${W - PADX}"${mono ? ma(true, 'rule') : ' stroke="var(--cf-conf)" stroke-opacity=".45" stroke-width="1" fill="none"'}/>`;
  rows.forEach((row, r) => {
    const total = row.reduce((s, it) => s + it.full, 0) + (row.length - 1) * 22; let x = Math.round((W - total) / 2); const y = 6 + 17 + r * ROW;
    row.forEach((it) => { markup += it.icon(x, y) + `<path class="cf-tag" d="${textPath(it.label.toUpperCase(), FS, 0, y, TRACK).d}"${ma(mono, 'tag')} transform="translate(${r2(x + it.w + GAP + it.tw / 2)} 0)"/>`; x += it.full + 22; });
  });
  return { h: 6 + 17 + rows.length * ROW - 5 + 10, markup };
}
const r2 = (n) => Math.round(n * 10) / 10;
