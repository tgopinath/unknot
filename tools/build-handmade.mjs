// Builds levels/handmade.json from the hand-drawn boards in tools/handmade.txt.
// Each board there is drawn cell by cell in the stored-level alphabet (see core.js):
//   .  empty    n e s w  arrow body (next cell is up/right/down/left)
//   N E S W     arrow head    0-3 swivel    A-D shift tile
// This script only checks and packs them; it never changes a board. It fails if a
// board has a stray body cell, a head that points against its last step, an arrow
// shorter than two cells, or if the solver can't clear it (also turned a quarter,
// which is how landscape screens show it).
// Usage: node tools/build-handmade.mjs [--show]
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
const require = createRequire(import.meta.url);
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const { decodeBoard, solve } = require(path.join(ROOT, 'core.js'));
const show = process.argv.includes('--show');

const src = fs.readFileSync(path.join(ROOT, 'tools', 'handmade.txt'), 'utf8');
const boards = [];
let cur = null;
for (const raw of src.split('\n')) {
  const line = raw.trimEnd();
  if (line.startsWith('#')) { cur = { name: line.slice(1).trim(), rows: [] }; boards.push(cur); continue; }
  if (!line.trim() || line.startsWith(';')) continue;
  if (!cur) throw new Error('board rows before the first "# Name" line');
  cur.rows.push(line.trim());
}

let bad = 0;
const out = [], names = [], seen = new Set();
boards.forEach((b, i) => {
  const tag = `#${i + 1} ${b.name}`;
  const H = b.rows.length, W = b.rows[0].length;
  const fail = m => { bad++; console.log(`${tag}: ${m}`); };
  if (b.rows.some(r => r.length !== W)) return fail('rows have different lengths');
  const str = `${W}x${H}:${b.rows.join('')}`;
  if (/[^.neswNESW0123ABCD]/.test(b.rows.join(''))) return fail('unknown character');
  if (seen.has(str)) return fail('duplicate board');
  seen.add(str);
  const g = decodeBoard(str);
  // every drawn cell must belong to exactly one traced piece
  const cover = new Int16Array(W * H).fill(0);
  g.arrows.forEach(a => a.cells.forEach(([x, y]) => cover[y * W + x]++));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const ch = b.rows[y][x];
    if (ch !== '.' && cover[y * W + x] !== 1) fail(`cell ${x},${y} '${ch}' ${cover[y * W + x] ? 'is in two arrows' : 'leads to no head'}`);
  }
  for (const a of g.arrows) {
    if (a.kind !== 'arrow') continue;
    const c = a.cells;
    if (c.length < 2) { fail(`arrow at ${c[0]} has one cell`); continue; }
    const p = c[c.length - 2], h = c[c.length - 1];
    const d = [[0, -1], [1, 0], [0, 1], [-1, 0]].findIndex(([dx, dy]) => dx === h[0] - p[0] && dy === h[1] - p[1]);
    if (d !== a.dir) fail(`head at ${h} points against its last step`);
  }
  for (const turn of [false, true]) {
    const t = decodeBoard(str, turn);
    const m = solve({ W: t.W, H: t.H, items: t.arrows }, { maxNodes: 400000 });
    if (!m) { fail(turn ? 'turned copy has no solution' : (m === null ? 'no solution' : 'solver gave up')); return; }
  }
  // stats: pieces, how many can go at the start, rounds of the greedy clear
  const items = g.arrows.filter(a => a.kind !== 'tile');
  const occ = new Int16Array(W * H).fill(-1);
  g.arrows.forEach(a => a.cells.forEach(([x, y]) => occ[y * W + x] = a.id));
  const isFree = a => { const D = [[0, -1], [1, 0], [0, 1], [-1, 0]][a.dir]; let [x, y] = a.cells[a.cells.length - 1]; for (;;) { x += D[0]; y += D[1]; if (x < 0 || y < 0 || x >= W || y >= H) return true; const o = occ[y * W + x]; if (o >= 0 && o !== a.id) return false; } };
  const free0 = items.filter(a => a.kind === 'arrow' && isFree(a)).length;
  let rounds = 0;
  if (g.arrows.every(a => a.kind === 'arrow')) {
    let left = g.arrows.slice();
    while (left.length) { const f = left.filter(isFree); if (!f.length) break; f.forEach(a => a.cells.forEach(([x, y]) => occ[y * W + x] = -1)); left = left.filter(a => !f.includes(a)); rounds++; }
  }
  const mech = g.arrows.some(a => a.kind === 'swivel') ? ' swivels' : g.arrows.some(a => a.kind === 'tile') ? ' tiles' : '';
  console.log(`${tag}: ${W}x${H}, ${items.length} arrows, ${free0} free at start${rounds ? `, ${rounds} rounds` : ''}${mech}`);
  if (show) console.log(b.rows.map(r => '   ' + r).join('\n'));
  out.push(str); names.push(b.name);
});
if (bad) { console.log(`FAILED: ${bad} problems`); process.exit(1); }
fs.writeFileSync(path.join(ROOT, 'levels', 'handmade.json'), JSON.stringify({ id: 'handmade', names, levels: out }));
console.log(`OK: ${out.length} hand-drawn boards written to levels/handmade.json`);
