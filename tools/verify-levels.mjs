// Checks every level in levels/*.json: it decodes, has no duplicates, and the
// solver's answer replays to an empty board in a separate, simple simulator that
// follows the game's rules (also for the landscape (quarter-turned) copy).
// Usage: node tools/verify-levels.mjs
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
const require = createRequire(import.meta.url);
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const { decodeBoard, solve } = require(path.join(ROOT, 'core.js'));
const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]];

function replay(b, moves) {
  const { W, H } = b, A = b.arrows.map(a => ({ ...a, cells: a.cells.map(c => [...c]) }));
  const occ = new Int16Array(W * H).fill(-1);
  A.forEach(a => a.cells.forEach(([x, y]) => occ[y * W + x] = a.id));
  let tiles = 0;
  for (const m of moves) {
    const a = A[m];
    if (a.removed) return 'tapped a removed arrow';
    if (a.kind === 'tile') {
      const [dx, dy] = DIRS[a.dir]; let [x, y] = a.cells[0];
      occ[y * W + x] = -1;
      while (true) { const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H || occ[ny * W + nx] >= 0) break; x = nx; y = ny; }
      a.cells = [[x, y]]; occ[y * W + x] = a.id; a.dir ^= 2; tiles++;
      continue;
    }
    const [dx, dy] = DIRS[a.dir]; let [x, y] = a.cells[a.cells.length - 1];
    for (;;) { x += dx; y += dy; if (x < 0 || y < 0 || x >= W || y >= H) break; const o = occ[y * W + x]; if (o >= 0 && o !== a.id) return `arrow ${m} blocked`; }
    a.removed = true; a.cells.forEach(([x, y]) => occ[y * W + x] = -1);
    for (const s of A) if (s.kind === 'swivel' && !s.removed) s.dir = (s.dir + 1) & 3;
  }
  return A.every(a => a.removed || a.kind === 'tile') ? null : 'arrows left over';
}

let total = 0, bad = 0;
const all = new Set();
for (const f of fs.readdirSync(path.join(ROOT, 'levels')).filter(f => f.endsWith('.json')).sort()) {
  const { id, levels } = JSON.parse(fs.readFileSync(path.join(ROOT, 'levels', f), 'utf8'));
  let mech = 0;
  levels.forEach((s, i) => {
    total++;
    if (all.has(s)) { bad++; console.log(`${id} #${i + 1}: duplicate`); }
    all.add(s);
    for (const tr of [false, true]) {
      const b = decodeBoard(s, tr);
      const moves = solve({ W: b.W, H: b.H, items: b.arrows }, { maxNodes: 200000 });
      const err = moves ? replay(b, moves) : 'no solution found';
      if (err) { bad++; console.log(`${id} #${i + 1}${tr ? ' (turned)' : ''}: ${err}`); }
      if (!tr && b.arrows.some(a => a.kind !== 'arrow')) mech++;
    }
  });
  console.log(`${id}: ${levels.length} levels checked${mech ? `, ${mech} with swivels or shift tiles` : ''}`);
}
console.log(bad ? `FAILED: ${bad} problems in ${total} levels` : `OK: all ${total} levels decode, are unique and replay to a cleared board`);
process.exit(bad ? 1 : 0);
