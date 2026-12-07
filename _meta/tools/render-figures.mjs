// Draws every causal diagram in the book from its graph JSON (arc_engine data shape).
//   node _meta/tools/render-figures.mjs                 render all graphs  (svg, svg-key, model, png)
//   node _meta/tools/render-figures.mjs <graph.json>    render one
//   node _meta/tools/render-figures.mjs --check         fail if any committed svg / svg-key / model differs from a fresh render
//   --no-png                                            skip the PNGs (they need headless Chrome; CHROME=/path to override)
// Setup once:  (cd _meta/tools/figures && npm install)
//
// For each chapters/<part>/diagrams/graph/<slug>.json this writes, next to it:
//   svg/<name>.svg      the book figure: greyscale, white ground, 520 x H design units. Category is shape and fill, polarity is the
//                       badge (open + / solid -), loop type is the pill (open R / solid B), so nothing depends on colour.
//   svg-key/<name>.svg  the same figure with a key strip of exactly the symbols it uses, for places that cannot assume the Reading Legend
//   png/<name>.png      the svg at 3x (about 350 dpi at 4.5 in), for layout programs that want a raster
//   model/<slug>.json   the precomputed geometry (positions, edge paths, text outlines) that the website draws its colour and
//                       interactive versions from; see figures/assemble.mjs. <name> is the existing svg file name when there is one.
// Design rules: _meta/diagram-conventions.md. Text is outlined (Barlow Condensed Bold, SIL OFL, figures/font/) so it renders alike everywhere.
import { readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, basename, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildModel } from './figures/model.mjs';
import { svg } from './figures/assemble.mjs';
import { buildKey } from './figures/key.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2), check = args.includes('--check'), png = !args.includes('--no-png') && !check;
const only = args.find((a) => a.endsWith('.json'));

const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (e.name === '_cut' || e.name === 'node_modules' ? [] : walk(join(d, e.name))) : [join(d, e.name)]));
const graphs = (only ? [resolve(only)] : walk(join(ROOT, 'chapters')).filter((f) => /\/diagrams\/graph\/[^/]+\.json$/.test(f))).sort();

const chrome = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
function toPng(svgText, w, h, out) {
  const dir = mkdtempSync(join(tmpdir(), 'kw-fig-')), page = join(dir, 'p.html');
  writeFileSync(page, `<!doctype html><meta charset="utf-8"><style>html,body{margin:0;background:#fff}svg{display:block}</style>${svgText}`);
  execFileSync(chrome, ['--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars', '--force-device-scale-factor=3', `--window-size=${w},${h}`, `--screenshot=${out}`, `file://${page}`], { stdio: 'ignore' });
}

if (png && !existsSync(chrome)) { console.error(`headless Chrome not found at ${chrome} (set CHROME=, or pass --no-png)`); process.exit(2); }
let bad = 0, n = 0;
for (const gf of graphs) {
  const dd = dirname(dirname(gf)), slug = basename(gf, '.json'), g = JSON.parse(readFileSync(gf, 'utf8'));
  const svgDir = join(dd, 'svg'), existing = existsSync(svgDir) ? readdirSync(svgDir).find((f) => f.endsWith(`${slug}.svg`)) : null;
  const name = existing ? existing.replace(/\.svg$/, '') : slug;
  const m = buildModel(g), title = g.title || slug;
  const outs = [
    [join(dd, 'svg', `${name}.svg`), svg(m, { theme: 'mono', title }) + '\n'],
    [join(dd, 'svg-key', `${name}.svg`), svg(m, { theme: 'mono', title, key: buildKey(m, { mono: true }) }) + '\n'],
    [join(dd, 'model', `${slug}.json`), JSON.stringify(m) + '\n'],
  ];
  for (const [f, text] of outs) {
    if (check) { if (!existsSync(f) || readFileSync(f, 'utf8') !== text) { console.log('STALE  ', f.replace(ROOT + '/', '')); bad++; } continue; }
    mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, text);
  }
  if (png) { mkdirSync(join(dd, 'png'), { recursive: true }); toPng(outs[0][1], m.w, m.h, join(dd, 'png', `${name}.png`)); }
  if (!m.scaleOk) console.log('WIDE   ', slug, '(drawing is wider than the column)');
  n++;
}
if (check) { console.log(bad ? `${bad} stale file(s) in ${n} graphs. Run: node _meta/tools/render-figures.mjs` : `${n} graphs up to date`); process.exit(bad ? 1 : 0); }
console.log(`rendered ${n} graph(s)`);
