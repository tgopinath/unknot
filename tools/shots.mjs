// Portfolio screenshots of the live Unknot site: 600-wide phone JPEGs in prototype/shots/
// and a 1440x900 desktop shot at prototype/web.jpg.
// Usage: node tools/shots.mjs [url]   (needs playwright-core and Google Chrome)
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const require = createRequire(import.meta.url);
let pw;
try { pw = require('playwright-core'); }
catch { pw = require(path.join(process.env.HOME, 'Documents/ClockScreenSaver/node_modules/playwright-core')); }
const URL = process.argv[2] || 'https://unknot-sandy.vercel.app/';
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'prototype');
const wait = ms => new Promise(r => setTimeout(r, ms));

const browser = await pw.chromium.launch({ channel: 'chrome', headless: true });

async function phone(name, steps) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 600 / 390, isMobile: true, hasTouch: true });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  p.on('console', m => m.type() === 'error' && errs.push(m.text()));
  await p.goto(URL, { waitUntil: 'networkidle' });
  await wait(600);
  await steps(p);
  await p.screenshot({ path: path.join(OUT, 'shots', name + '.jpg'), type: 'jpeg', quality: 86 });
  if (errs.length) console.log(name, 'console errors:', errs);
  await ctx.close();
}

// Taps arrows until a few have slid off (skips ones that bump), so the board looks mid-game.
async function playSome(p, n) {
  for (let i = 0; i < 40 && n > 0; i++) {
    const box = await p.locator('#boards canvas').first().boundingBox();
    if (!box) return;
    const x = box.x + box.width * (0.1 + Math.random() * 0.8), y = box.y + box.height * (0.1 + Math.random() * 0.8);
    await p.mouse.click(x, y); await wait(450);
    n--;
  }
}

await phone('home', async () => {});
await phone('board', async p => { await p.click('#playBtn'); await wait(3500); });
await phone('versus', async p => { await p.click('#tabbar [data-tab=versus]'); await wait(400); });
await phone('faceoff', async p => { await p.click('#tabbar [data-tab=versus]'); await wait(300); await p.click('#startDuo'); await wait(4500); });
await phone('settings', async p => { await p.click('#tabbar [data-tab=settings]'); await wait(400); });

const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const d = await ctx.newPage();
await d.goto(URL, { waitUntil: 'networkidle' });
await wait(600);
await d.click('#tabbar [data-tab=versus]'); await wait(300); await d.click('#startDuo'); await wait(4500);
await d.screenshot({ path: path.join(OUT, 'web.jpg'), type: 'jpeg', quality: 86 });
await d.goto(URL, { waitUntil: 'networkidle' }); await wait(600);
await d.screenshot({ path: path.join(OUT, 'web-home.jpg'), type: 'jpeg', quality: 86 });
await browser.close();
console.log('shots written to', OUT);
