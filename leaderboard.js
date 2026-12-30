// Unknot Ranks tab: the shared Baniantree global leaderboards (games.baniantreee.com).
// Boards: "unknot-endless" (longest Endless run: today, this week, all time) and
// "unknot-daily" (fastest solve of today's daily puzzle). Scores go through the
// Baniantree SDK: inside the games site they post to the player's Baniantree account;
// on Unknot's own site the SDK signs in a guest for this browser. If the SDK can't load
// or there is no connection, the tab shows this device's bests and a friendly note.
// The game never waits on this file.

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad2 = n => String(n).padStart(2, '0');
const todayKey = () => { const d = new Date(); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; };

const BOARDS = {
  'unknot-endless': { label: 'Endless', sub: 'Longest run. It gets harder every board.', periods: ['day', 'week', 'all'] },
  'unknot-daily': { label: 'Daily puzzle', sub: "Fastest solve of today's board. Same board for everyone.", periods: ['day'], dated: true },
};
const PERIOD = { day: 'Today', week: 'This week', all: 'All time' };

const view = { board: 'unknot-endless', period: 'all' };
let status = 'loading'; // loading | ready | offline
let res = null;         // last topScores() result
let account = null;     // Baniantree.ready() result
let seq = 0;

const sdk = () => window.Baniantree || null;
/** The SDK script is async; resolves with it, or null if it didn't load (offline, blocked). */
const sdkReady = new Promise(resolve => {
  if (sdk()) return resolve(sdk());
  const tag = document.getElementById('btsdk');
  if (!tag) return resolve(null);
  tag.addEventListener('load', () => resolve(sdk()));
  tag.addEventListener('error', () => resolve(null));
  setTimeout(() => resolve(sdk()), 8000);
});

const fmtMs = ms => { const t = ms / 1000, m = Math.floor(t / 60), s = t - m * 60; return m ? `${m}:${s < 10 ? '0' : ''}${s.toFixed(1)}` : `${s.toFixed(1)} s`; };
const fmtValue = (board, v) => board === 'unknot-daily' ? fmtMs(v) : `${v.toLocaleString()}<small>board${v === 1 ? '' : 's'}</small>`;

/** Bests this device knows about (the game's own stats), used when offline. */
function deviceBest(board, period) {
  const S = window.__unknot?.S;
  const fromSdk = sdk()?.localBest?.(board, { period, date: board === 'unknot-daily' ? todayKey() : undefined });
  if (typeof fromSdk === 'number') return fromSdk;
  if (!S) return null;
  if (board === 'unknot-daily') { const d = S.daily?.[todayKey()]; return d ? Math.round(d.t) : null; }
  return period === 'all' && S.stats.endlessBest > 0 ? S.stats.endlessBest : null;
}

async function load() {
  const my = ++seq;
  status = 'loading'; render();
  const bt = await sdkReady;
  if (my !== seq) return;
  if (!bt || !bt.topScores) { status = 'offline'; res = null; render(); return; }
  try {
    account = account || await bt.ready();
    const r = await bt.topScores(view.board, { period: view.period, limit: 50, date: BOARDS[view.board].dated ? todayKey() : undefined });
    if (my !== seq) return;
    res = r; status = r.online ? 'ready' : 'offline';
  } catch (e) { if (my === seq) { status = 'offline'; res = null; } }
  render();
}

/** Post a score. opts as Baniantree.submitScore (date, periods). Never throws. */
async function submit(board, value, opts) {
  try {
    const bt = await sdkReady;
    if (!bt || !bt.submitScore || !(value > 0)) return null;
    const r = await bt.submitScore(board, value, opts);
    if ($('#tab-ranks')?.classList.contains('active') && view.board === board) load();
    return r;
  } catch (e) { return null; }
}

/** Once per visit: post bests set before leaderboards existed (all-time only), and today's daily. */
async function backfill() {
  const S = window.__unknot?.S; if (!S) return;
  if (S.stats.endlessBest > 0) await submit('unknot-endless', S.stats.endlessBest, { periods: ['all'] });
  const d = S.daily?.[todayKey()];
  if (d) await submit('unknot-daily', Math.round(d.t), { date: todayKey() });
}

/* ---------- ui ---------- */
function avatar(name, photo, mine) {
  if (photo) return `<img class="lb-av" src="${esc(photo)}" alt="" referrerpolicy="no-referrer" width="36" height="36" style="object-fit:cover">`;
  const ch = (String(name || '?').replace(/^Player /, '').trim()[0] || '?').toUpperCase();
  let hsh = 0; for (const c of String(name)) hsh = (hsh * 31 + c.charCodeAt(0)) >>> 0;
  return `<span class="lb-av" style="background:${mine ? 'var(--accent)' : `hsl(${hsh % 360} 55% 45%)`};color:${mine ? 'var(--accent-ink)' : '#fff'}">${esc(ch)}</span>`;
}
const row = (r, board) => `<div class="lb-row ${r.mine ? 'mine' : ''} ${r.rank <= 3 ? 'top' + r.rank : ''}"><span class="lb-pos">${r.rank}</span>${avatar(r.name, r.photo, r.mine)}<span class="lb-n">${esc(r.name)}${r.mine ? ' (you)' : ''}</span><span class="lb-v">${fmtValue(board, r.value)}</span></div>`;

function render() {
  const root = $('#lbRoot'); if (!root) return;
  const b = BOARDS[view.board];
  if (!b.periods.includes(view.period)) view.period = b.periods[b.periods.length - 1];
  const who = account?.embedded
    ? `<p>${account.player?.name ? `Playing as <b>${esc(account.player.name)}</b>. ` : ''}Your bests post to your Baniantree account and show on <a href="https://games.baniantreee.com/leaderboards" target="_blank" rel="noopener">games.baniantreee.com</a>.${account.player?.guest !== false ? ' Sign in there with Google to show your name.' : ''}</p>`
    : `<p>Your bests post to the global board as a guest from this browser. Play on <a href="https://games.baniantreee.com/games/unknot" target="_blank" rel="noopener">games.baniantreee.com</a> and sign in to show your name and keep your progress on every device.</p>`;
  const head = `<div class="card lb-sign"><h2>Global ranks</h2>${who}</div>`;
  const chips = `<div class="chips" style="margin:12px 0 4px">${Object.entries(BOARDS).map(([k, v]) => `<button class="chip ${k === view.board ? 'on' : ''}" data-board="${k}">${v.label}</button>`).join('')}</div>`;
  const seg = b.periods.length > 1
    ? `<div class="lb-seg" style="grid-template-columns:repeat(${b.periods.length},1fr)">${b.periods.map(p => `<button data-period="${p}" class="${view.period === p ? 'on' : ''}">${PERIOD[p]}</button>`).join('')}</div>`
    : '';
  const sub = `<p class="lb-empty" style="margin:10px 0 4px;text-align:left">${esc(b.sub)}${view.period === 'day' ? ' Resets at midnight your time.' : ''}</p>`;
  let list = '';
  if (status === 'loading') list = `<p class="lb-empty">Loading…</p>`;
  else if (status === 'offline') {
    const best = deviceBest(view.board, view.period);
    list = `<div class="card" style="margin-top:8px;text-align:center"><h2>You're offline</h2><p>${best != null ? `Your best on this device${view.period === 'all' ? '' : ' ' + PERIOD[view.period].toLowerCase()}: <b>${fmtValue(view.board, best).replace(/<small>/, ' ').replace('</small>', '')}</b>. ` : ''}Your scores are kept here and post to the global board when you're back online.</p><button class="chip" data-act="retry" style="margin-top:10px">Try again</button></div>`;
  } else if (!res.entries.length) list = `<p class="lb-empty">No scores ${view.period === 'all' ? 'yet' : PERIOD[view.period].toLowerCase()}. Be the first!</p>`;
  else {
    const mine = res.entries.some(e => e.mine);
    list = `<div class="lb-list">${res.entries.map(r => row(r, view.board)).join('')}${!mine && res.me ? `<p class="lb-empty" style="margin:2px 0">⋯</p>${row({ rank: res.me.rank, name: account?.player?.name || 'You', photo: null, value: res.me.value, mine: true }, view.board)}` : ''}</div>`;
  }
  root.innerHTML = head + chips + seg + sub + list;
}

document.addEventListener('click', e => {
  const root = $('#lbRoot'); if (!root || !root.contains(e.target)) return;
  const btn = e.target.closest('button'); if (!btn) return;
  if (btn.dataset.board) { view.board = btn.dataset.board; view.period = BOARDS[view.board].periods.includes(view.period) ? view.period : BOARDS[view.board].periods[0]; load(); }
  else if (btn.dataset.period) { view.period = btn.dataset.period; load(); }
  else if (btn.dataset.act === 'retry') load();
});
window.addEventListener('online', () => { if ($('#tab-ranks')?.classList.contains('active')) load(); });

window.LB = {
  /** Endless run over (not Relaxed): boards cleared. */
  endless: n => submit('unknot-endless', n),
  /** Today's daily solved: time in ms, puzzle date key YYYY-MM-DD. */
  daily: (ms, key) => key === todayKey() ? submit('unknot-daily', Math.round(ms), { date: key }) : null,
  refresh: () => load(),
};
render();
sdkReady.then(() => backfill());
