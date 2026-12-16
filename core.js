/* Unknot core: board generator, level-pack decoding and the solver.
   Loaded by index.html (window.UnknotCore) and by tools/build-levels.mjs (CommonJS). */
(function (root) {
'use strict';
function mulberry32(a){return function(){a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}

/* ---------- board generation ----------
   1. Fill the grid densely with winding paths.
   2. Pick which end of each path is the head. `open` (0..1) is the chance an arrow
      gets the end with the clearer exit, so a lower value means fewer free arrows.
   3. Repair: remove free arrows greedily (removing never blocks anything, so greedy
      is exact). When stuck, flip an arrow whose other end can exit, or drop one.
      Every board this returns can be fully cleared. */
const DIRS = [[0,-1],[1,0],[0,1],[-1,0]];
function generate(cfg){
  const W = cfg.cols, H = cfg.rows, rnd = mulberry32(cfg.seed);
  const inb = (x,y) => x>=0 && y>=0 && x<W && y<H;
  const shuffle = a => { for (let i=a.length-1;i>0;i--){const j=Math.floor(rnd()*(i+1));[a[i],a[j]]=[a[j],a[i]]} return a; };
  const open = cfg.open ?? .55;
  let occ = new Int16Array(W*H).fill(-1);
  let paths = [];
  // 1. dense fill
  const cellsList = shuffle([...Array(W*H).keys()]);
  for (const i of cellsList){
    if (occ[i] >= 0) continue;
    const sx = i % W, sy = (i / W) | 0, id = paths.length;
    const path = [[sx,sy]]; occ[i] = id;
    const target = cfg.minLen + Math.floor(rnd() * (cfg.maxLen - cfg.minLen + 1));
    let cur = Math.floor(rnd()*4);
    while (path.length < target){
      const [cx,cy] = path[path.length-1];
      const ok = d => { const nx = cx+DIRS[d][0], ny = cy+DIRS[d][1]; return inb(nx,ny) && occ[ny*W+nx] < 0; };
      const turns = [(cur+1)%4, (cur+3)%4].filter(ok);
      let nd = -1;
      if (ok(cur) && (rnd() > cfg.turn || !turns.length)) nd = cur;
      else if (turns.length) nd = turns[Math.floor(rnd()*turns.length)];
      if (nd < 0) break;
      const nx = cx+DIRS[nd][0], ny = cy+DIRS[nd][1];
      path.push([nx,ny]); occ[ny*W+nx] = id; cur = nd;
    }
    paths.push(path);
  }
  // merge single cells into a neighbouring path end, or join two singles
  for (let pass = 0; pass < 3; pass++){
    for (let id = 0; id < paths.length; id++){
      const p = paths[id]; if (p.length !== 1) continue;
      const [x,y] = p[0];
      for (const [dx,dy] of shuffle(DIRS.slice())){
        const nx = x+dx, ny = y+dy; if (!inb(nx,ny)) continue;
        const o = occ[ny*W+nx]; if (o < 0 || o === id) continue;
        const q = paths[o]; if (q.length > cfg.maxLen + 1) continue;
        const end = q[q.length-1], st = q[0];
        if (end[0] === nx && end[1] === ny){ q.push([x,y]); }
        else if (st[0] === nx && st[1] === ny){ q.unshift([x,y]); }
        else continue;
        occ[y*W+x] = o; paths[id] = []; break;
      }
    }
  }
  paths = paths.filter(p => p.length >= 2);
  occ.fill(-1); paths.forEach((p, id) => p.forEach(([x,y]) => occ[y*W+x] = id));
  const dirOf = p => { const a = p[p.length-2], b = p[p.length-1]; return DIRS.findIndex(([dx,dy]) => dx === b[0]-a[0] && dy === b[1]-a[1]); };
  // cells in front of the head: {self: hits own body, block: other-arrow cells}
  const scan = (p, id) => {
    const [dx,dy] = DIRS[dirOf(p)]; let [x,y] = p[p.length-1]; let block = 0, self = false;
    for (;;){ x += dx; y += dy; if (!inb(x,y)) break; const o = occ[y*W+x]; if (o === id) self = true; else if (o >= 0) block++; }
    return {self, block};
  };
  // 2. choose heads
  paths.forEach((p, id) => {
    const a = scan(p, id), r = p.slice().reverse(), b = scan(r, id);
    const score = s => s.self ? 1e9 : s.block;
    let useRev;
    if (a.self !== b.self) useRev = a.self;
    else if (rnd() < open) useRev = score(b) < score(a);
    else useRev = rnd() < .5;
    if (useRev) paths[id] = r;
  });
  // 3. repair until solvable
  const removed = new Set(), live = new Set(paths.map((_, i) => i));
  const isFree = id => { const s = scan(paths[id], id); return !s.self && s.block === 0; };
  let guard = 0;
  while (live.size && guard++ < 5000){
    let progressed = false;
    for (const id of [...live]) if (isFree(id)){ live.delete(id); removed.add(id); paths[id].forEach(([x,y]) => occ[y*W+x] = -1); progressed = true; }
    if (progressed) continue;
    const ids = shuffle([...live]);
    const flip = ids.find(id => { const r = paths[id].slice().reverse(); const s = scan(r, id); return !s.self && s.block === 0; });
    if (flip !== undefined){ paths[flip] = paths[flip].slice().reverse(); continue; }
    const drop = ids[0]; live.delete(drop); paths[drop].forEach(([x,y]) => occ[y*W+x] = -1); paths[drop] = null;
  }
  const arrows = paths.filter(Boolean).map((cells, id) => ({id, cells, dir:dirOf(cells), color:Math.floor(rnd()*97)}));
  occ = new Int16Array(W*H).fill(-1);
  arrows.forEach(a => a.cells.forEach(([x,y]) => occ[y*W+x] = a.id));
  // 4. fill leftover gaps: a new arrow whose exit is clear over everything already
  //    placed can always be cleared first, so the board stays solvable.
  const build = (hx, hy, d) => {
    const [dx,dy] = DIRS[d], ray = new Set();
    for (let x=hx+dx, y=hy+dy; inb(x,y); x+=dx, y+=dy){ if (occ[y*W+x] >= 0) return false; ray.add(y*W+x); }
    const bx = hx-dx, by = hy-dy;
    if (!inb(bx,by) || occ[by*W+bx] >= 0) return false;
    const path = [[hx,hy],[bx,by]], used = new Set([hy*W+hx, by*W+bx]);
    const target = cfg.minLen + Math.floor(rnd() * (cfg.maxLen - cfg.minLen + 1));
    let cur = d;
    const ok = (x,y) => inb(x,y) && occ[y*W+x] < 0 && !used.has(y*W+x) && !ray.has(y*W+x);
    while (path.length < target){
      const [cx,cy] = path[path.length-1];
      const opts = [cur, (cur+1)%4, (cur+3)%4].filter(nd => ok(cx-DIRS[nd][0], cy-DIRS[nd][1]));
      if (!opts.length) break;
      let nd = opts[0] === cur && (rnd() > cfg.turn || opts.length === 1) ? cur : (opts.filter(o => o !== cur)[0] ?? cur);
      if (nd !== cur){ const t = opts.filter(o => o !== cur); nd = t[Math.floor(rnd()*t.length)]; }
      const nx = cx-DIRS[nd][0], ny = cy-DIRS[nd][1];
      path.push([nx,ny]); used.add(ny*W+nx); cur = nd;
    }
    const id = arrows.length, cells = path.reverse();
    cells.forEach(([x,y]) => occ[y*W+x] = id);
    arrows.push({id, cells, dir:d, color:Math.floor(rnd()*97)});
    return true;
  };
  for (const i of shuffle([...Array(W*H).keys()])){
    if (occ[i] >= 0) continue;
    for (const d of shuffle([0,1,2,3])) if (build(i % W, (i / W) | 0, d)) break;
  }
  return {arrows, occ};
}


/* ---------- level packs ----------
   A stored level is "WxH:" followed by one character per cell, row by row:
     .        empty
     n e s w  arrow body; the next cell of the same arrow is up / right / down / left
     N E S W  arrow head pointing up / right / down / left
     0 1 2 3  swivel: a one-cell arrow whose head turns a quarter clockwise each time
              any arrow leaves the board (0 = up, 1 = right, 2 = down, 3 = left)
     A B C D  shift tile pointing up / right / down / left: tap it and it slides that
              way until it hits something, then turns around. It never leaves. */
const BODY = 'nesw', HEAD = 'NESW', TILE = 'ABCD';
function encodeBoard(W, H, items){
  const g = Array(W*H).fill('.');
  for (const it of items){
    if (it.removed) continue;
    if (it.kind === 'tile'){ const [x,y] = it.cells[0]; g[y*W+x] = TILE[it.dir]; continue; }
    if (it.kind === 'swivel'){ const [x,y] = it.cells[0]; g[y*W+x] = String(it.dir); continue; }
    const c = it.cells;
    for (let i = 0; i < c.length - 1; i++){
      const dx = c[i+1][0] - c[i][0], dy = c[i+1][1] - c[i][1];
      g[c[i][1]*W+c[i][0]] = BODY[DIRS.findIndex(d => d[0] === dx && d[1] === dy)];
    }
    const [hx,hy] = c[c.length-1]; g[hy*W+hx] = HEAD[it.dir];
  }
  return W + 'x' + H + ':' + g.join('');
}
/* Returns {W, H, arrows, occ} in the same shape generate() returns. turn=true
   rotates the board a quarter turn clockwise (used for landscape screens); a turned
   board has exactly the same solutions (a mirror would not: swivels would spin
   the other way). */
function decodeBoard(str, turn = false, seed = 1){
  const [dim, cells] = str.split(':');
  let [W, H] = dim.split('x').map(Number);
  const at = (x,y) => (x<0||y<0||x>=W||y>=H) ? '' : cells[y*W+x];
  const raw = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++){
    const ch = cells[y*W+x];
    if (TILE.includes(ch)) raw.push({kind:'tile', cells:[[x,y]], dir:TILE.indexOf(ch)});
    else if ('0123'.includes(ch)) raw.push({kind:'swivel', cells:[[x,y]], dir:+ch});
    else if (HEAD.includes(ch)){
      const path = [[x,y]];
      let cx = x, cy = y;
      for (let guard = 0; guard < W*H; guard++){
        let found = false;
        for (let d = 0; d < 4; d++){
          const px = cx - DIRS[d][0], py = cy - DIRS[d][1];
          if (at(px,py) === BODY[d]){ path.push([px,py]); cx = px; cy = py; found = true; break; }
        }
        if (!found) break;
      }
      raw.push({kind:'arrow', cells:path.reverse(), dir:HEAD.indexOf(ch)});
    }
  }
  if (turn){
    for (const it of raw){ it.cells = it.cells.map(([x,y]) => [H-1-y, x]); it.dir = (it.dir + 1) & 3; }
    [W, H] = [H, W];
  }
  const rnd = mulberry32(seed);
  const arrows = raw.map((it, id) => Object.assign(it, {id, color:Math.floor(rnd()*97)}));
  const occ = new Int16Array(W*H).fill(-1);
  arrows.forEach(a => a.cells.forEach(([x,y]) => occ[y*W+x] = a.id));
  return {W, H, arrows, occ};
}

/* ---------- solver ----------
   snap = {W, H, items:[{kind, cells, dir, removed}]} (kind defaults to 'arrow').
   An arrow (or swivel) can leave when nothing but empty cells or its own body lies
   between its head and the edge. Every arrow that leaves turns every swivel a quarter
   clockwise. Tiles slide as described above.
   Returns the list of item indices to tap, null if the board is proven unsolvable,
   or undefined if the search gave up after maxNodes states.
   Boards with only plain arrows are solved greedily: removing an arrow never blocks
   another one, so taking any free arrow is always safe (exact, linear time). */
const CAP = {};
function solve(snap, opt = {}){
  const {W, H} = snap, items = snap.items, n = items.length;
  const maxNodes = opt.maxNodes || 200000, noTiles = !!opt.noTiles;
  const kind = i => items[i].kind || 'arrow';
  const occ = new Int16Array(W*H).fill(-1), removed = new Uint8Array(n), tpos = new Int32Array(n), tdir = new Int8Array(n);
  let left = 0, k = 0;
  items.forEach((it, i) => {
    removed[i] = it.removed ? 1 : 0;
    if (it.removed) return;
    it.cells.forEach(([x,y]) => occ[y*W+x] = i);
    if (kind(i) === 'tile'){ tpos[i] = it.cells[0][1]*W + it.cells[0][0]; tdir[i] = it.dir; }
    else left++;
  });
  const dirOf = i => kind(i) === 'swivel' ? (items[i].dir + k) & 3 : kind(i) === 'tile' ? tdir[i] : items[i].dir;
  const headOf = i => { if (kind(i) === 'tile') return tpos[i]; const c = items[i].cells, h = c[c.length-1]; return h[1]*W + h[0]; };
  const free = i => {
    const [dx,dy] = DIRS[dirOf(i)], p = headOf(i); let x = p % W, y = (p / W) | 0;
    for (;;){ x += dx; y += dy; if (x<0||y<0||x>=W||y>=H) return true; const o = occ[y*W+x]; if (o >= 0 && o !== i) return false; }
  };
  const take = i => { removed[i] = 1; for (const [x,y] of items[i].cells) occ[y*W+x] = -1; k++; left--; };
  const untake = i => { removed[i] = 0; for (const [x,y] of items[i].cells) occ[y*W+x] = i; k--; left++; };
  const simple = items.every((it, i) => it.removed || kind(i) === 'arrow');
  const moves = [];
  if (simple){
    let progressed = true;
    while (left && progressed){
      progressed = false;
      for (let i = 0; i < n; i++) if (!removed[i] && free(i)){ take(i); moves.push(i); progressed = true; }
    }
    return left ? null : moves;
  }
  const tiles = [], movers = [];
  for (let i = 0; i < n; i++) if (!removed[i]) (kind(i) === 'tile' ? tiles : movers).push(i);
  // a tile tap: slide until blocked, then turn around (a blocked tile only turns)
  const slide = i => {
    const [dx,dy] = DIRS[tdir[i]]; let x = tpos[i] % W, y = (tpos[i] / W) | 0, s = 0;
    for (;;){ const nx = x+dx, ny = y+dy; if (nx<0||ny<0||nx>=W||ny>=H || occ[ny*W+nx] >= 0) break; x = nx; y = ny; s++; }
    return y*W + x;
  };
  const seen = new Set(); let nodes = 0;
  const key = () => { let s = ''; for (const i of movers) s += removed[i]; for (const i of tiles) s += ',' + tpos[i] + tdir[i]; return s; };
  const dfs = () => {
    if (!left) return true;
    if (++nodes > maxNodes) throw CAP;
    const kk = key(); if (seen.has(kk)) return false; seen.add(kk);
    for (const i of movers){
      if (removed[i] || !free(i)) continue;
      take(i); moves.push(i);
      if (dfs()) return true;
      moves.pop(); untake(i);
    }
    if (!noTiles) for (const i of tiles){
      const from = tpos[i], fd = tdir[i], to = slide(i);
      occ[from] = -1; occ[to] = i; tpos[i] = to; tdir[i] = fd ^ 2; moves.push(i);
      if (dfs()) return true;
      moves.pop(); occ[to] = -1; occ[from] = i; tpos[i] = from; tdir[i] = fd;
    }
    return false;
  };
  try { return dfs() ? moves : null; } catch (e) { if (e === CAP) return undefined; throw e; }
}
/* where a tile ends up when tapped (shared by the game so it matches the solver) */
function tileTarget(W, H, occ, x, y, dir){
  const [dx,dy] = DIRS[dir];
  for (;;){ const nx = x+dx, ny = y+dy; if (nx<0||ny<0||nx>=W||ny>=H || occ[ny*W+nx] >= 0) return [x,y]; x = nx; y = ny; }
}

const api = {DIRS, mulberry32, generate, encodeBoard, decodeBoard, solve, tileTarget};
if (typeof module === 'object' && module.exports) module.exports = api; else root.UnknotCore = api;
})(typeof self !== 'undefined' ? self : this);
