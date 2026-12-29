// Online, each house lives under /r/CODE. At home this is empty.
const BASE = (/^\/r\/[^/]+/.exec(location.pathname) || [''])[0];
const AWAY = BASE ? 'Can’t reach the videoke. Check your internet connection.' : 'Can’t reach the videoke. Check that you’re on the home Wi-Fi.';
const $ = id => document.getElementById(id);
let s = null, songs = [], toastTimer;

function el(tag, props, ...kids) {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids.filter(k => k != null));
  return n;
}
function toast(t) { $('toast').textContent = t; clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('toast').textContent = ''; }, 3500); }
async function send(action) {
  try {
    const r = await fetch(BASE + '/api/action', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(action) });
    const out = await r.json();
    if (!r.ok) { toast(out.error); return null; }
    return out;
  } catch (e) { toast(AWAY); return null; }
}

const store = { get() { try { return localStorage.getItem('singer') || ''; } catch (e) { return ''; } }, set(v) { try { localStorage.setItem('singer', v); } catch (e) {} } };
$('name').value = store.get();
$('name').oninput = () => store.set($('name').value.trim());

async function add(song, btn) {
  btn.disabled = true;
  const r = await send({ type: 'add', singer: $('name').value, ...song });
  btn.disabled = false;
  if (r) toast('Added: ' + r.title);
}
// Two taps for anything that would spoil someone's turn.
function twoTap(btn, label, run) {
  let t;
  btn.onclick = () => {
    if (btn.classList.contains('sure')) { clearTimeout(t); btn.classList.remove('sure'); btn.textContent = label; run(); return; }
    btn.classList.add('sure'); btn.textContent = 'Sure?';
    t = setTimeout(() => { btn.classList.remove('sure'); btn.textContent = label; }, 2500);
  };
}

function tab(name) {
  for (const b of document.querySelectorAll('nav button')) b.setAttribute('aria-selected', b.dataset.tab === name);
  for (const id of ['find', 'book', 'line']) $(id).hidden = id !== name;
  $('who').hidden = name === 'line';
  if (BASE) offerInstall($('install'), name === 'find');
  if (name === 'book') loadSongs();
}
for (const b of document.querySelectorAll('nav button')) b.onclick = () => tab(b.dataset.tab);

// ---------- search ----------
const POPULAR = [
  ['Anak', 'Freddie Aguilar'], ['Ako’y Sa’yo at Ika’y Akin Lamang', 'First Circle'], ['Buwan', 'Juan Karlos'], ['Tadhana', 'Up Dharma Down'],
  ['Hawak Kamay', 'Yeng Constantino'], ['Harana', 'Parokya ni Edgar'], ['Ang Huling El Bimbo', 'Eraserheads'], ['Tatsulok', 'Bamboo'],
  ['Kahit Maputi Na ang Buhok Ko', 'Rey Valera'], ['Dancing Queen', 'ABBA'], ['I Will Survive', 'Gloria Gaynor'], ['Total Eclipse of the Heart', 'Bonnie Tyler'],
  ['Sweet Caroline', 'Neil Diamond'], ['Bohemian Rhapsody', 'Queen'], ['Dance with My Father', 'Luther Vandross'], ['Christmas in Our Hearts', 'Jose Mari Chan'],
];
$('popular').lastElementChild.append(...POPULAR.map(([title, artist]) => {
  const b = el('button', { type: 'button' }, title, el('small', { textContent: artist }));
  b.onclick = () => { $('q').value = title + ' ' + artist; search(); };
  return b;
}));

let searchNo = 0;
async function search(more) {
  const q = $('q').value.trim(), list = $('results'), mine = ++searchNo;
  $('popular').hidden = !!q || !!(s && s.noSearch); $('more').hidden = true;
  if (!q) return list.replaceChildren();
  $('q').blur();
  list.replaceChildren(el('li', { className: 'info', textContent: 'Searching…' }));
  let out = {};
  try {
    const r = await fetch(BASE + '/api/search?q=' + encodeURIComponent(q) + (more ? '&more' : ''));
    out = await r.json();
  } catch (x) { out = { error: AWAY }; }
  if (mine !== searchNo) return;
  const rows = out.songs || [];
  $('more').hidden = !out.more;
  if (out.resetsAt) out.error += ' New searches start again at ' + new Date(out.resetsAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) + '.';
  if (out.error || !rows.length) return list.replaceChildren(el('li', { className: 'info', textContent: out.error || 'No karaoke videos found. Try the song title and the artist.' }));
  list.replaceChildren(...rows.map(v => {
    const go = el('button', { className: 'go', textContent: 'Add' });
    go.onclick = () => add({ id: v.id, title: v.title }, go);
    const keep = el('button', { textContent: 'Save' });
    keep.onclick = async () => {
      const r = await send({ type: 'save', id: v.id, title: v.title });
      if (r) { keep.textContent = r.code; keep.disabled = true; toast('Saved to the songbook as number ' + r.code); }
    };
    return el('li', {}, el('img', { src: `https://i.ytimg.com/vi/${v.id}/mqdefault.jpg`, alt: '', loading: 'lazy' }),
      el('div', { className: 't' }, v.title, el('small', { textContent: [v.length, v.channel].filter(Boolean).join(', ') })), el('div', { className: 'btns' }, go, keep));
  }));
}
$('search').onsubmit = e => { e.preventDefault(); search(); };
$('q').oninput = () => { if (!$('q').value.trim()) search(); }; // cleared: show the popular songs again
$('more').onclick = () => search(true);

// ---------- songbook ----------
async function loadSongs() {
  try { songs = await (await fetch(BASE + '/api/library')).json(); } catch (e) { toast('Can’t load the songbook right now.'); }
  songs.sort((a, b) => a.title.localeCompare(b.title));
  drawSongs();
}
function drawSongs() {
  const f = $('filter').value.trim().toLowerCase();
  const rows = songs.filter(x => !f || String(x.code).startsWith(f) || x.title.toLowerCase().includes(f)).slice(0, 200);
  if (!rows.length) return $('songs').replaceChildren(el('li', { className: 'info', textContent: songs.length ? 'No song matches that.' : 'The songbook is empty. Tap Save on a search result' + (BASE ? '.' : ', or put video files in the songs folder on the PC.') }));
  $('songs').replaceChildren(...rows.map(x => {
    const go = el('button', { className: 'go', textContent: 'Add' });
    go.onclick = () => add({ code: x.code }, go);
    let del = null;
    if (x.type === 'yt') { del = el('button', { textContent: 'Remove' }); twoTap(del, 'Remove', async () => { await send({ type: 'unsave', code: x.code }); loadSongs(); }); }
    return el('li', {}, el('span', { className: 'code', textContent: x.code }), el('div', { className: 't', textContent: x.title }), el('div', { className: 'btns' }, go, del));
  }));
}
$('filter').oninput = drawSongs;

// ---------- queue and controls ----------
let queueKey = '';
function draw() {
  const c = s.current;
  $('house').textContent = s.code ? [s.house, 'House code ' + s.code].filter(Boolean).join(', ') : '';
  $('label').textContent = s.phase === 'score' ? `Score: ${s.score}` : s.paused ? 'Paused' : c ? (c.singer ? 'Now singing: ' + c.singer : 'Now singing') : 'Nobody is singing';
  $('title').textContent = c ? c.title : 'Add a song to start';
  $('controls').hidden = !c;
  if (s.noSearch) $('popular').hidden = true;
  $('noScreen').hidden = s.bigScreens > 0;
  $('preview').textContent = s.preview ? 'Stop the countdown preview' : 'Preview the New Year countdown';
  $('pause').textContent = s.paused ? 'Play' : 'Pause';
  $('pause').disabled = $('restart').disabled = s.phase !== 'playing';
  document.querySelector('[data-tab=line]').textContent = s.queue.length ? `Queue (${s.queue.length})` : 'Queue';
  const key = JSON.stringify(s.queue);
  if (key === queueKey) return;
  queueKey = key;
  if (!s.queue.length) return $('queue').replaceChildren(el('li', { className: 'info', textContent: 'No songs waiting.' }));
  $('queue').replaceChildren(...s.queue.map((q, i) => {
    const up = i ? el('button', { textContent: 'Sing next' }) : null;
    if (up) up.onclick = () => send({ type: 'top', qid: q.qid });
    const del = el('button', { textContent: 'Remove' });
    twoTap(del, 'Remove', () => send({ type: 'remove', qid: q.qid }));
    return el('li', {}, el('span', { className: 'code', textContent: i + 1 }), el('div', { className: 't' }, q.title, q.singer ? el('small', { textContent: q.singer }) : null), el('div', { className: 'btns' }, up, del));
  }));
}
$('pause').onclick = () => send({ type: 'pause' });
$('restart').onclick = () => send({ type: 'restart' });
twoTap($('skip'), 'Skip', () => s.current && send({ type: 'skip', qid: s.current.qid }));
$('preview').onclick = async () => {
  const stop = !!s.preview;
  if (await send({ type: 'preview', stop })) toast(stop ? 'Countdown stopped.' : 'Look at the big screen!');
};

const es = new EventSource(BASE + '/api/events');
es.onmessage = e => { s = JSON.parse(e.data); if (BASE) rememberHouse(s.code, s.house); draw(); };
es.onerror = () => { $('label').textContent = es.readyState === 2 ? 'Connection lost. Reload the page.' : 'Reconnecting…'; };
if (BASE) {
  document.querySelector('#book a').href = BASE + '/songbook';
  const back = document.querySelector('header .back');
  back.hidden = false; backTo(back, '/');
  const gate = on => { $('agree').hidden = !on; document.querySelector('nav').hidden = document.querySelector('main').hidden = on; };
  gate(!agreed());
  $('agree').querySelector('button').onclick = () => { agreed(true); gate(false); };
}
const wide = matchMedia('(min-width:900px)'); // there the queue is always in view, so it has no tab
wide.onchange = () => { if (wide.matches && !$('line').hidden) tab('find'); };
tab('find');
