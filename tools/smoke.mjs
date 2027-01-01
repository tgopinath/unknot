// Headless Chrome smoke test: puzzle packs (plain, swivel and shift-tile levels played
// with real taps), the magic wand and zoom boosters, phone layout and offline play.
// Usage: python3 -m http.server 5178 &  node tools/smoke.mjs [url]
// (needs playwright-core and Google Chrome)
import { createRequire } from 'node:module';
import path from 'node:path';
const require = createRequire(import.meta.url);
let pw;
try { pw = require(process.env.PW_CORE || 'playwright-core'); }
catch { pw = require(path.join(process.env.HOME, 'Documents/ClockScreenSaver/node_modules/playwright-core')); }
const URL = process.argv[2] || 'http://localhost:5178/';
const wait = ms => new Promise(r => setTimeout(r, ms));
let fails = 0;
const ok = (c, msg) => { console.log((c ? 'PASS ' : 'FAIL ') + msg); if (!c) fails++; };

const browser = await pw.chromium.launch({ channel: 'chrome', headless: true });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const p = await ctx.newPage();
const errs = [];
p.on('pageerror', e => errs.push(e.message));
p.on('console', m => m.type() === 'error' && !/firebase|gstatic|baniantree|ERR_INTERNET|Failed to load resource/i.test(m.text()) && errs.push(m.text()));
await p.goto(URL, { waitUntil: 'load' });
await p.evaluate(() => localStorage.setItem('unknot.v1', JSON.stringify({ timed: false })));
await p.reload({ waitUntil: 'load' });
await wait(500);

ok(await p.locator('#packChips .chip').count() === 7, 'seven pack chips on the home screen');

// tap the cell under item `id` of the current game with a real mouse click on the canvas
async function tapItem(id) {
  const pt = await p.evaluate(id => {
    const g = [...window.__unknot.games][0], a = g.arrows[id], c = a.cells[a.cells.length - 1];
    const r = g.p.canvas.getBoundingClientRect();
    return [r.left + g.ox + (c[0] + .5) * g.cs, r.top + g.oy + (c[1] + .5) * g.cs];
  }, id);
  await p.mouse.click(pt[0], pt[1]);
}
async function solveByTapping() {
  for (let guard = 0; guard < 400; guard++) {
    const next = await p.evaluate(() => { const g = [...window.__unknot.games][0]; if (!g || g.state !== 'play') return -2; const m = g.plan(); return m && m.length ? m[0] : -1; });
    if (next < 0) return next;
    await tapItem(next);
    await wait(60);
  }
  return -3;
}
async function openPack(id, level) {
  await p.evaluate(() => { window.__unknot.games.forEach(g => g.destroy()); });
  await p.goto(URL, { waitUntil: 'load' }); await wait(300);
  await p.click(`#packChips [data-p=${id}]`);
  if (level) await p.click(`#packGrid [data-pl="${level}"]`); else await p.click('#packPlay');
  await wait(500);
}

for (const id of ['starter', 'twist', 'shift']) {
  await openPack(id);
  const info = await p.evaluate(() => { const g = [...window.__unknot.games][0]; return { n: g.total, mech: g.mech, kinds: [...new Set(g.arrows.map(a => a.kind || 'arrow'))] }; });
  ok(info.n > 0, `${id} level 1 loads (${info.n} arrows, ${info.kinds.join('/')})`);
  if (id !== 'starter') ok(info.mech, `${id} level 1 has its mechanic`);
  await solveByTapping();
  await wait(900);
  const won = await p.evaluate(() => document.querySelector('#overlay.show h2')?.textContent || '');
  ok(/cleared|complete/i.test(won), `${id} level 1 cleared with real taps ("${won}")`);
  const saved = await p.evaluate(id => JSON.parse(localStorage.getItem('unknot.v1')).progress['pack:' + id]?.unlocked, id);
  ok(saved === 2, `${id} progress saved (level 2 unlocked)`);
}

// every hand-drawn board clears with real taps (unlock them all first)
await p.evaluate(() => { const d = JSON.parse(localStorage.getItem('unknot.v1')); d.progress['pack:handmade'] = { unlocked: 31, stars: {}, best: {} }; localStorage.setItem('unknot.v1', JSON.stringify(d)); });
let hmOk = 0;
for (let n = 1; n <= 30; n++) {
  await openPack('handmade', n);
  await solveByTapping(); await wait(900);
  const won = await p.evaluate(() => document.querySelector('#overlay.show h2')?.textContent || '');
  if (/cleared|complete/i.test(won)) hmOk++; else console.log(`  handmade ${n}: "${won}"`);
}
ok(hmOk === 30, `all 30 Handmade boards cleared with real taps (${hmOk}/30)`);

// boosters on a big board
await openPack('master', 1);
const before = await p.evaluate(() => [...window.__unknot.games][0].left);
await p.click('.pwand'); await wait(1500);
const after = await p.evaluate(() => [...window.__unknot.games][0].left);
ok(before - after === 5, `magic wand clears five arrows (${before} -> ${after})`);
ok(await p.evaluate(() => document.querySelector('.pwand').disabled), 'wand used up after one go');
await p.click('.zin'); await wait(100);
const z = await p.evaluate(() => { const g = [...window.__unknot.games][0]; return { zoom: g.zoom, cs: g.cs, base: g.baseCs }; });
ok(z.zoom === 1.5 && Math.abs(z.cs - z.base * 1.5) < 1e-6, `zoom button zooms to 1.5x`);
// a tap while zoomed still hits the right arrow
// centre a free arrow's head on screen, then tap it while zoomed
const zt = await p.evaluate(() => { const g = [...window.__unknot.games][0], a = g.freeArrows()[0], c = a.cells.at(-1);
  g.panX += g.cw / 2 - (g.ox + (c[0] + .5) * g.cs); g.panY += g.ch / 2 - (g.oy + (c[1] + .5) * g.cs); g.view(); return a.id; });
const l0 = await p.evaluate(() => [...window.__unknot.games][0].left);
await tapItem(zt); await wait(100);
ok(await p.evaluate(() => [...window.__unknot.games][0].left) === l0 - 1, 'tap while zoomed clears the arrow under the finger');
// pan by dragging
const ox0 = await p.evaluate(() => [...window.__unknot.games][0].ox);
const box = await p.locator('.bwrap canvas').boundingBox();
await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await p.mouse.down();
await p.mouse.move(box.x + box.width / 2 + 60, box.y + box.height / 2, { steps: 6 }); await p.mouse.up();
ok(await p.evaluate(() => [...window.__unknot.games][0].ox) !== ox0, 'drag pans the zoomed board');
// stat bar fits a 360px phone
await p.setViewportSize({ width: 360, height: 740 }); await wait(200);
ok(await p.evaluate(() => { const s = document.querySelector('.pstat'); return s.scrollWidth <= s.clientWidth + 1; }), 'stat bar with three boosters fits a 360px screen');
await p.screenshot({ path: process.env.SHOT || '/dev/null' }).catch(() => {});
await p.setViewportSize({ width: 390, height: 844 });

// offline: the service worker must serve the app and every pack
await p.goto(URL, { waitUntil: 'load' });
await p.evaluate(() => navigator.serviceWorker.ready);
await p.reload({ waitUntil: 'load' }); await wait(500);
ok(await p.evaluate(() => !!navigator.serviceWorker.controller), 'service worker controls the page');
await ctx.setOffline(true);
await p.reload({ waitUntil: 'load' }); await wait(600);
ok(await p.locator('#packChips .chip').count() === 7, 'home screen loads offline');
for (const id of ['tricky', 'twist']) {
  await p.click(`#packChips [data-p=${id}]`); await p.click('#packPlay'); await wait(500);
  ok(await p.evaluate(() => [...window.__unknot.games][0]?.total > 0), `${id} pack plays offline`);
  await p.evaluate(() => { window.__unknot.games.forEach(g => g.destroy()); });
  await p.reload({ waitUntil: 'load' }); await wait(400);
}
await p.click('#endlessBtn'); await wait(300);
ok(await p.evaluate(() => [...window.__unknot.games][0]?.total > 0), 'Endless plays offline');
await ctx.setOffline(false);

ok(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
await browser.close();
console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
