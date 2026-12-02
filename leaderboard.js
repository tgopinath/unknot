// Unknot leaderboard: Google sign-in + Firestore. Renders the Ranks tab into #lbRoot.
// The game itself never depends on this file; if Firebase is not configured or offline,
// the tab just says so.
import { firebaseConfig } from './firebase-config.js';

const V = '10.12.2';
const BASE = `https://www.gstatic.com/firebasejs/${V}/`;
const METRICS = {
  endlessBest: { label: 'Endless', unit: 'boards' },
  cleared: { label: 'Levels', unit: 'levels' },
  stars: { label: 'Stars', unit: 'stars' },
};
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let fb = null;          // firebase handles once loaded
let user = null;        // firebase auth user
let me = null;          // my players/{uid} doc data
let rows = [];          // current list
let myRank = null;      // my global rank when I'm outside the top list
let status = 'idle';    // idle | loading | ready | error | off
let errMsg = '';
const view = { scope: 'global', metric: 'endlessBest' };
const configured = !!(firebaseConfig && firebaseConfig.apiKey && firebaseConfig.projectId);

const toast = m => window.__unknot?.toast?.(m);
const localScores = () => {
  const S = window.__unknot?.S; if (!S) return { endlessBest: 0, cleared: 0, stars: 0 };
  const stars = Object.values(S.progress || {}).reduce((t, p) => t + Object.values(p.stars || {}).reduce((a, b) => a + b, 0), 0);
  return { endlessBest: S.stats.endlessBest | 0, cleared: S.stats.cleared | 0, stars: stars | 0 };
};

async function init() {
  if (!configured) { status = 'off'; render(); return; }
  try {
    const [app, auth, fs] = await Promise.all([
      import(BASE + 'firebase-app.js'), import(BASE + 'firebase-auth.js'), import(BASE + 'firebase-firestore.js'),
    ]);
    const a = app.initializeApp(firebaseConfig);
    fb = { auth: auth.getAuth(a), A: auth, db: fs.getFirestore(a), F: fs };
    auth.getRedirectResult(fb.auth).catch(() => {});
    auth.onAuthStateChanged(fb.auth, async u => {
      user = u;
      if (u) { try { await ensureMe(); await handleAddLink(); await submit(); } catch (e) { console.warn(e); } }
      else { me = null; if (view.scope === 'friends') view.scope = 'global'; }
      load();
    });
  } catch (e) {
    status = 'error'; errMsg = 'Couldn’t reach the leaderboard. Check your connection.'; render();
  }
}

/* ---------- me ---------- */
async function ensureMe() {
  const { F, db } = fb;
  const ref = F.doc(db, 'players', user.uid);
  const snap = await F.getDoc(ref);
  if (snap.exists()) { me = snap.data(); return; }
  // new player: claim a friend code, then create the public row (first name only, never the email)
  let code = '';
  for (let i = 0; i < 8; i++) {
    code = Array.from({ length: 6 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('');
    try {
      const cref = F.doc(db, 'codes', code);
      if ((await F.getDoc(cref)).exists()) continue;
      await F.setDoc(cref, { uid: user.uid });
      break;
    } catch (e) { code = ''; }
  }
  if (!code) throw new Error('no code');
  const first = (user.displayName || 'Player').trim().split(/\s+/)[0].slice(0, 20) || 'Player';
  me = { name: first, code, friends: [], ...localScores(), updatedAt: F.serverTimestamp() };
  await F.setDoc(ref, me);
}

/** Push my best local scores (only ever raises them). Called by the game after wins/runs. */
async function submit() {
  if (!fb || !user || !me) return;
  const l = localScores();
  const next = {
    endlessBest: Math.max(me.endlessBest | 0, l.endlessBest),
    cleared: Math.max(me.cleared | 0, l.cleared),
    stars: Math.max(me.stars | 0, l.stars),
  };
  if (next.endlessBest === me.endlessBest && next.cleared === me.cleared && next.stars === me.stars) return;
  Object.assign(me, next);
  try { await fb.F.updateDoc(fb.F.doc(fb.db, 'players', user.uid), { ...next, updatedAt: fb.F.serverTimestamp() }); } catch (e) { console.warn(e); }
}

/* ---------- friends ---------- */
async function addFriend(raw) {
  const code = String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^UNK/, '');
  if (code.length !== 6) { toast('Friend codes have 6 letters and numbers'); return; }
  if (code === me.code) { toast('That’s your own code'); return; }
  const { F, db } = fb;
  const snap = await F.getDoc(F.doc(db, 'codes', code));
  if (!snap.exists()) { toast('No player with that code'); return; }
  const uid = snap.data().uid;
  if ((me.friends || []).includes(uid)) { toast('Already your friend'); return; }
  await F.updateDoc(F.doc(db, 'players', user.uid), { friends: F.arrayUnion(uid), updatedAt: F.serverTimestamp() });
  me.friends = [...(me.friends || []), uid];
  toast('Friend added');
  view.scope = 'friends'; load();
}
async function removeFriend(uid) {
  const { F, db } = fb;
  await F.updateDoc(F.doc(db, 'players', user.uid), { friends: F.arrayRemove(uid), updatedAt: F.serverTimestamp() });
  me.friends = (me.friends || []).filter(f => f !== uid);
  load();
}
async function handleAddLink() {
  const p = new URLSearchParams(location.search), code = p.get('add');
  if (!code) return;
  p.delete('add');
  history.replaceState(history.state, '', location.pathname + (p.toString() ? '?' + p : '') + location.hash);
  await addFriend(code);
}
async function share() {
  const url = `${location.origin}${location.pathname}?add=${me.code}`;
  const text = `Race me on Unknot! My friend code is ${me.code}`;
  try {
    if (navigator.share) await navigator.share({ title: 'Unknot', text, url });
    else { await navigator.clipboard.writeText(`${text} ${url}`); toast('Invite link copied'); }
  } catch (e) {}
}
async function rename() {
  const n = prompt('Your name on the leaderboard (max 20 characters)', me.name);
  if (n == null) return;
  const name = n.trim().slice(0, 20);
  if (!name) return;
  me.name = name;
  await fb.F.updateDoc(fb.F.doc(fb.db, 'players', user.uid), { name, updatedAt: fb.F.serverTimestamp() });
  load();
}

/* ---------- loading ---------- */
async function load() {
  if (!fb) { render(); return; }
  status = 'loading'; render();
  const { F, db } = fb, m = view.metric, col = F.collection(db, 'players');
  try {
    myRank = null;
    if (view.scope === 'friends') {
      const ids = [user.uid, ...(me?.friends || [])].slice(0, 30);
      const snap = await F.getDocs(F.query(col, F.where(F.documentId(), 'in', ids)));
      rows = snap.docs.map(d => ({ uid: d.id, ...d.data() }));
    } else {
      const snap = await F.getDocs(F.query(col, F.orderBy(m, 'desc'), F.limit(50)));
      rows = snap.docs.map(d => ({ uid: d.id, ...d.data() }));
      if (user && me && !rows.some(r => r.uid === user.uid)) {
        const c = await F.getCountFromServer(F.query(col, F.where(m, '>', me[m] | 0)));
        myRank = c.data().count + 1;
      }
    }
    rows.sort((a, b) => (b[m] | 0) - (a[m] | 0) || String(a.name).localeCompare(b.name));
    status = 'ready';
  } catch (e) {
    console.warn(e); status = 'error'; errMsg = 'Couldn’t load the leaderboard. Pull to retry.';
  }
  render();
}

/* ---------- ui ---------- */
const G_ICON = '<svg width="18" height="18" viewBox="0 0 48 48"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>';
function avatar(name, mine) {
  const ch = (String(name || '?').trim()[0] || '?').toUpperCase();
  let hsh = 0; for (const c of String(name)) hsh = (hsh * 31 + c.charCodeAt(0)) >>> 0;
  return `<span class="lb-av" style="background:${mine ? 'var(--accent)' : `hsl(${hsh % 360} 55% 45%)`};color:${mine ? 'var(--accent-ink)' : '#fff'}">${esc(ch)}</span>`;
}
function render() {
  const root = $('#lbRoot'); if (!root) return;
  if (status === 'off') {
    root.innerHTML = `<div class="card"><h2>Leaderboard isn't connected yet</h2><p>Once it's connected to Firebase, you can sign in with Google, add friends with a code and see global ranks.</p></div>`;
    return;
  }
  const m = view.metric;
  const seg = `<div class="lb-seg">${[['friends', 'Friends'], ['global', 'Global']].map(([k, l]) => `<button data-scope="${k}" class="${view.scope === k ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  const chips = `<div class="chips" style="margin:10px 0 4px">${Object.entries(METRICS).map(([k, v]) => `<button class="chip ${k === m ? 'on' : ''}" data-metric="${k}">${v.label}</button>`).join('')}</div>`;
  let meCard = '';
  if (!user) {
    meCard = `<div class="card lb-sign"><h2>Join the leaderboard</h2><p>Sign in with Google to post your scores and race friends. Only your first name is shown, and you can change it.</p><button class="btn lb-gbtn" data-act="signin">${G_ICON}Sign in with Google</button></div>`;
  } else if (me) {
    meCard = `<div class="card lb-me">
      <div class="row">${avatar(me.name, true)}<div style="flex:1;min-width:0"><b class="lb-name">${esc(me.name)}</b><span class="lb-code">Friend code <b>${esc(me.code)}</b></span></div>
      <button class="icon-btn" data-act="rename" aria-label="Edit name"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg></button></div>
      <div class="row" style="margin-top:12px"><button class="btn sm primary" data-act="share" style="flex:1">Invite friends</button><button class="btn sm" data-act="signout">Sign out</button></div>
      <form class="row lb-add" style="margin-top:10px"><input name="code" placeholder="Friend's code, e.g. 4F7QK2" maxlength="10" autocapitalize="characters" autocomplete="off"><button class="btn sm" type="submit">Add</button></form>
    </div>`;
  }
  let list = '';
  if (view.scope === 'friends' && !user) list = `<p class="lb-empty">Sign in to see your friends' scores.</p>`;
  else if (status === 'loading' && !rows.length) list = `<p class="lb-empty">Loading…</p>`;
  else if (status === 'error') list = `<p class="lb-empty">${esc(errMsg)} <button class="chip" data-act="retry">Retry</button></p>`;
  else if (!rows.length) list = `<p class="lb-empty">No scores yet. Be the first!</p>`;
  else {
    list = `<div class="lb-list">${rows.map((r, i) => {
      const mine = user && r.uid === user.uid;
      return `<div class="lb-row ${mine ? 'mine' : ''} ${i < 3 ? 'top' + (i + 1) : ''}"><span class="lb-pos">${i + 1}</span>${avatar(r.name, mine)}<span class="lb-n">${esc(r.name)}${mine ? ' (you)' : ''}</span><span class="lb-v">${(r[m] | 0).toLocaleString()}<small>${METRICS[m].unit}</small></span>${view.scope === 'friends' && !mine ? `<button class="lb-x" data-rm="${esc(r.uid)}" aria-label="Remove friend">×</button>` : ''}</div>`;
    }).join('')}${myRank ? `<div class="lb-row mine"><span class="lb-pos">${myRank}</span>${avatar(me.name, true)}<span class="lb-n">${esc(me.name)} (you)</span><span class="lb-v">${(me[m] | 0).toLocaleString()}<small>${METRICS[m].unit}</small></span></div>` : ''}</div>`;
    if (view.scope === 'friends' && rows.length === 1) list += `<p class="lb-empty">Invite friends with your code to fill this board.</p>`;
  }
  root.innerHTML = meCard + seg + chips + list;
}

document.addEventListener('click', async e => {
  const root = $('#lbRoot'); if (!root || !root.contains(e.target)) return;
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.scope) { if (b.dataset.scope === 'friends' && !user) { toast('Sign in to see friends'); } view.scope = b.dataset.scope; load(); }
  else if (b.dataset.metric) { view.metric = b.dataset.metric; load(); }
  else if (b.dataset.rm) { if (confirm('Remove this friend?')) removeFriend(b.dataset.rm); }
  else if (b.dataset.act === 'signin') {
    const p = new fb.A.GoogleAuthProvider();
    try { await fb.A.signInWithPopup(fb.auth, p); }
    catch (err) {
      if (err && (err.code === 'auth/popup-blocked' || err.code === 'auth/operation-not-supported-in-this-environment')) fb.A.signInWithRedirect(fb.auth, p);
      else if (err && err.code !== 'auth/popup-closed-by-user' && err.code !== 'auth/cancelled-popup-request') toast('Sign-in failed. Try again.');
    }
  }
  else if (b.dataset.act === 'signout') fb.A.signOut(fb.auth);
  else if (b.dataset.act === 'share') share();
  else if (b.dataset.act === 'rename') rename();
  else if (b.dataset.act === 'retry') load();
});
document.addEventListener('submit', e => {
  if (!e.target.classList.contains('lb-add')) return;
  e.preventDefault();
  const v = e.target.code.value; e.target.code.value = '';
  addFriend(v).catch(() => toast('Couldn’t add friend'));
});

window.LB = { submit: () => submit(), refresh: () => { if (fb) load(); else render(); } };
render();
init();
