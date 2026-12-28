// Family videoke server. Run with: node server.js   (no install step needed)
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const dgram = require('dgram');
const { spawn } = require('child_process');
const qr = require('./qr');

const PORT = Number(process.env.PORT) || 7464; // S-I-N-G on a phone keypad
const PUBLIC = path.join(__dirname, 'public');
const SONGS = process.env.SONGS_DIR || path.join(__dirname, 'songs');
const DATA = process.env.DATA_DIR || path.join(__dirname, 'data');
const STORE = path.join(DATA, 'videoke.json');
const SCORE_MS = 10000;
const MAX_QUEUE = 200;
const VIDEO_TYPES = { '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/mp4', '.mkv': 'video/x-matroska' };
const PAGE_TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8' };

fs.mkdirSync(SONGS, { recursive: true });
fs.mkdirSync(DATA, { recursive: true });

// ---------- saved data ----------
let store = { nextCode: 1001, nextQid: 1, songs: [], queue: [] };
try {
  store = Object.assign(store, JSON.parse(fs.readFileSync(STORE, 'utf8')));
} catch (e) {
  if (e.code !== 'ENOENT') {
    const bad = STORE + '.damaged-' + Date.now();
    fs.renameSync(STORE, bad);
    console.log('Saved data could not be read, so it was set aside as ' + bad);
  }
}
function save() {
  fs.writeFileSync(STORE + '.tmp', JSON.stringify(store, null, 1));
  fs.renameSync(STORE + '.tmp', STORE);
}

// ---------- song library ----------
let available = new Set();
function scanSongs() {
  const found = [];
  const walk = (dir, rel) => {
    for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
      const r = rel ? rel + '/' + f.name : f.name;
      if (f.isDirectory()) walk(path.join(dir, f.name), r);
      else if (VIDEO_TYPES[path.extname(f.name).toLowerCase()]) found.push(r);
    }
  };
  try { walk(SONGS, ''); } catch (e) { console.log('Could not read the songs folder: ' + e.message); }
  const known = new Set(store.songs.filter(s => s.type === 'file').map(s => s.file));
  let changed = false;
  for (const file of found.sort()) {
    if (known.has(file)) continue;
    const title = path.basename(file, path.extname(file)).replace(/_/g, ' ');
    store.songs.push({ code: store.nextCode++, type: 'file', file, title });
    changed = true;
  }
  available = new Set(found);
  if (changed) save();
}
function library() {
  scanSongs();
  return store.songs.filter(s => s.type === 'yt' || available.has(s.file))
    .map(({ code, type, title, id }) => ({ code, type, title, id }));
}

// ---------- party state ----------
const state = { current: null, phase: 'idle', paused: false, restarts: 0, score: null, notice: null, preview: null };
let timer = null;

function next() {
  clearTimeout(timer);
  state.current = store.queue.shift() || null;
  state.phase = state.current ? 'playing' : 'idle';
  state.paused = false; state.score = null; state.notice = null;
  save();
}
function rollScore() { // for fun only: mostly 80s and 90s, sometimes a perfect 100
  if (Math.random() < 0.08) return 100;
  return 75 + Math.floor(Math.sqrt(Math.random()) * 25);
}
const text = (v, max) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);
const fail = msg => { throw Object.assign(new Error(msg), { user: true }); };

const actions = {
  add(a) {
    if (store.queue.length >= MAX_QUEUE) fail('The queue is full.');
    let song;
    if (a.code) {
      scanSongs();
      song = store.songs.find(s => s.code === Number(a.code) && (s.type === 'yt' || available.has(s.file)));
      if (!song) fail('No song has number ' + text(a.code, 8) + '.');
    } else {
      if (!/^[\w-]{11}$/.test(a.id || '')) fail('That is not a YouTube video.');
      song = { type: 'yt', id: a.id, title: text(a.title, 160) || 'YouTube song' };
    }
    const { type, id, title, code } = song;
    store.queue.push({ qid: store.nextQid++, type, id, title, code, singer: text(a.singer, 24) });
    if (state.phase === 'idle') next(); else save();
    return { title };
  },
  remove(a) { store.queue = store.queue.filter(q => q.qid !== a.qid); save(); },
  top(a) {
    const i = store.queue.findIndex(q => q.qid === a.qid);
    if (i > 0) { store.queue.unshift(store.queue.splice(i, 1)[0]); save(); }
  },
  skip(a) { if (state.current && (!a.qid || a.qid === state.current.qid)) next(); },
  pause() { if (state.phase === 'playing') state.paused = !state.paused; },
  restart() { if (state.phase === 'playing') { state.restarts++; state.paused = false; } },
  ended(a) { // sent by the big screen; the qid check stops two screens skipping twice
    if (state.phase !== 'playing' || state.current.qid !== a.qid) return;
    state.phase = 'score'; state.score = rollScore();
    timer = setTimeout(() => { next(); broadcast(); }, SCORE_MS);
  },
  error(a) {
    if (state.phase !== 'playing' || state.current.qid !== a.qid || state.notice) return;
    state.notice = 'This video can’t be played here. Moving to the next song.';
    timer = setTimeout(() => { next(); broadcast(); }, 5000);
  },
  save(a) {
    if (!/^[\w-]{11}$/.test(a.id || '')) fail('That is not a YouTube video.');
    let s = store.songs.find(x => x.id === a.id);
    if (!s) {
      s = { code: store.nextCode++, type: 'yt', id: a.id, title: text(a.title, 160) || 'YouTube song' };
      store.songs.push(s); save();
    }
    return { code: s.code };
  },
  unsave(a) { store.songs = store.songs.filter(s => !(s.type === 'yt' && s.code === a.code)); save(); },
  preview() { state.preview = Date.now() + 15000; setTimeout(() => { state.preview = null; broadcast(); }, 40000); },
};

// ---------- live updates ----------
const clients = new Set();
function newYear() { // the closest January 1, so it stays put just after midnight
  const d = new Date();
  return new Date(d.getFullYear() + (d.getMonth() === 0 ? 0 : 1), 0, 1).getTime();
}
const snapshot = () => JSON.stringify({ ...state, queue: store.queue, now: Date.now(), url: address(),
  newYear: newYear(), year: new Date(newYear()).getFullYear() });
function broadcast() { const s = 'data: ' + snapshot() + '\n\n'; for (const c of clients) c.write(s); }
setInterval(() => { for (const c of clients) c.write(': hi\n\n'); }, 20000);

// ---------- home network address ----------
let lan = null;
function findLan() {
  const s = dgram.createSocket('udp4');
  const done = ip => {
    try { s.close(); } catch (e) {}
    if (!ip || ip === '0.0.0.0') {
      const all = Object.values(os.networkInterfaces()).flat().filter(n => n.family === 'IPv4' && !n.internal && !n.address.startsWith('169.254.'));
      ip = (all.find(n => n.address.startsWith('192.168.')) || all[0] || { address: 'localhost' }).address;
    }
    if (ip !== lan) { lan = ip; console.log('Phones and smart TVs: ' + address()); broadcast(); }
  };
  s.on('error', () => done(null));
  s.connect(53, '8.8.8.8', err => done(err ? null : s.address().address)); // picks the route, sends nothing
}
const address = () => `http://${lan || 'localhost'}:${PORT}`;

// ---------- YouTube search ----------
const cache = new Map();
async function search(q) {
  const key = q.toLowerCase();
  if (cache.has(key)) return cache.get(key);
  const query = /karaoke|videoke|instrumental|minus one/i.test(q) ? q : q + ' karaoke';
  const res = await fetch('https://www.youtube.com/results?sp=EgIQAQ%3D%3D&search_query=' + encodeURIComponent(query), {
    headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36', 'Accept-Language': 'en' },
    signal: AbortSignal.timeout(12000),
  });
  const html = await res.text();
  const m = html.match(/var ytInitialData = (\{.*?\});<\/script>/s);
  if (!m) throw new Error('unexpected YouTube page');
  const found = [];
  (function walk(o) {
    if (!o || typeof o !== 'object') return;
    const v = o.videoRenderer;
    if (v && v.videoId && v.lengthText) found.push({
      id: v.videoId,
      title: (v.title.runs || []).map(r => r.text).join(''),
      channel: ((v.ownerText || {}).runs || [{ text: '' }])[0].text,
      length: v.lengthText.simpleText,
    });
    Object.values(o).forEach(walk);
  })(JSON.parse(m[1]));
  // Drop videos whose owners don't allow playing outside YouTube.
  const checked = await Promise.all(found.slice(0, 20).map(async v => {
    try {
      const r = await fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + v.id), { signal: AbortSignal.timeout(4000) });
      return r.status === 401 || r.status === 403 ? null : v;
    } catch (e) { return v; }
  }));
  const results = checked.filter(Boolean);
  if (cache.size > 300) cache.delete(cache.keys().next().value);
  if (results.length) cache.set(key, results);
  return results;
}

// ---------- web server ----------
const json = (res, status, body) => {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
};

function sendVideo(req, res, code) {
  const song = store.songs.find(s => s.type === 'file' && s.code === code);
  const file = song && path.join(SONGS, song.file);
  let size;
  try { size = fs.statSync(file).size; } catch (e) { return json(res, 404, { error: 'Song file not found' }); }
  const head = { 'Content-Type': VIDEO_TYPES[path.extname(file).toLowerCase()], 'Accept-Ranges': 'bytes' };
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  let start = 0, end = size - 1, status = 200;
  if (m && (m[1] || m[2])) {
    if (m[1]) { start = +m[1]; if (m[2]) end = Math.min(+m[2], end); }
    else start = Math.max(0, size - +m[2]);
    if (start > end) { res.writeHead(416, { 'Content-Range': `bytes */${size}` }); return res.end(); }
    status = 206; head['Content-Range'] = `bytes ${start}-${end}/${size}`;
  }
  head['Content-Length'] = Math.max(0, end - start + 1);
  res.writeHead(status, head);
  if (req.method === 'HEAD' || !size) return res.end();
  const stream = fs.createReadStream(file, { start, end });
  stream.on('error', () => res.destroy());
  res.on('close', () => stream.destroy());
  stream.pipe(res);
}

const pages = { '/': 'remote.html', '/tv': 'tv.html', '/songbook': 'songbook.html' };

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    const p = url.pathname;
    if (req.method === 'POST' && p === '/api/action') {
      if (!/^application\/json/.test(req.headers['content-type'] || '')) return json(res, 415, { error: 'JSON only' });
      let body = '';
      for await (const chunk of req) { body += chunk; if (body.length > 5000) return json(res, 413, { error: 'Too long' }); }
      let a;
      try { a = JSON.parse(body); } catch (e) { return json(res, 400, { error: 'Bad request' }); }
      if (!a || !Object.hasOwn(actions, a.type)) return json(res, 400, { error: 'Unknown action' });
      const out = actions[a.type](a) || {};
      broadcast();
      return json(res, 200, out);
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, { error: 'Not allowed' });
    if (p === '/api/events') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' });
      res.write('retry: 1500\ndata: ' + snapshot() + '\n\n');
      clients.add(res);
      return res.on('close', () => clients.delete(res));
    }
    if (p === '/api/library') return json(res, 200, library());
    if (p === '/api/search') {
      const q = text(url.searchParams.get('q'), 100);
      if (!q) return json(res, 200, []);
      try { return json(res, 200, await search(q)); }
      catch (e) { console.log('Search problem: ' + e.message); return json(res, 502, { error: 'YouTube search isn’t answering. Check the internet, or pick from the Songbook.' }); }
    }
    if (p === '/qr.svg') {
      res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'no-store' });
      return res.end(qr.svg(address()));
    }
    const media = /^\/media\/(\d+)$/.exec(p);
    if (media) return sendVideo(req, res, +media[1]);
    const name = pages[p] || (/^\/[\w-]+\.(css|js)$/.test(p) ? p.slice(1) : null);
    const file = name && path.join(PUBLIC, name);
    if (!file || !fs.existsSync(file)) return json(res, 404, { error: 'Not found' });
    res.writeHead(200, { 'Content-Type': PAGE_TYPES[path.extname(file)], 'Cache-Control': 'no-cache', 'Referrer-Policy': 'strict-origin-when-cross-origin' });
    res.end(fs.readFileSync(file));
  } catch (e) {
    if (!e.user) console.error(e);
    if (!res.headersSent) json(res, e.user ? 400 : 500, { error: e.user ? e.message : 'Something went wrong.' });
  }
});

// The launcher asks for the big screen to open in the default browser once the server is ready.
function openScreen() {
  if (process.env.OPEN_SCREEN !== '1') return;
  const cmd = process.env.ComSpec || 'cmd.exe';
  spawn(cmd, ['/c', 'start', '', `http://localhost:${PORT}/tv`], { stdio: 'ignore' }).on('error', () => {});
}

server.on('error', e => {
  console.log(e.code === 'EADDRINUSE' ? `\nThe videoke is already running. Open http://localhost:${PORT}/tv\n` : e.message);
  if (e.code === 'EADDRINUSE') openScreen();
  process.exitCode = 1;
  setTimeout(() => process.exit(), 1500);
});
server.listen(PORT, () => {
  scanSongs();
  if (store.queue.length) next();
  console.log(`\nVIDEOKE IS ON\nBig screen on this PC:  http://localhost:${PORT}/tv\nSongs folder:           ${SONGS}\nKeep this window open. Close it to stop.\n`);
  openScreen();
  findLan();
  setInterval(findLan, 15000);
});
