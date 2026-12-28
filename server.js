// Family videoke server (no install step needed).
//   node server.js            home version: one house, on this PC's Wi-Fi
//   node server.js --online   online version: a separate room for each house
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const dgram = require('dgram');
const crypto = require('crypto');
const { spawn } = require('child_process');
const qr = require('./qr');
const { Room, text, fail } = require('./room');
const youtube = require('./search');

const ONLINE = process.argv.includes('--online');
const PORT = Number(process.env.PORT) || 7464; // S-I-N-G on a phone keypad
const PUBLIC = path.join(__dirname, 'public');
const DATA = process.env.DATA_DIR || path.join(__dirname, 'data');
const PAGE_TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8' };
const VIDEO_TYPES = { '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/mp4', '.mkv': 'video/x-matroska' };

// Online settings
const FAMILY_CODE = process.env.FAMILY_CODE || '';               // needed to add a house, if set
const PUBLIC_URL = (process.env.PUBLIC_URL || '').replace(/\/+$/, ''); // e.g. https://my-videoke.example.com
const MAX_HOUSES = Number(process.env.MAX_HOUSES) || 100;
const HOUSE_SEARCHES = Number(process.env.HOUSE_SEARCHES) || 40; // new searches per house per day

fs.mkdirSync(DATA, { recursive: true });

// ---------- home version ----------
const SONGS = process.env.SONGS_DIR || path.join(__dirname, 'songs');
let home = null, lan = null;
const homeAddress = () => `http://${lan || 'localhost'}:${PORT}`;

function newYear() { // the closest January 1, so it stays put just after midnight
  const d = new Date();
  return new Date(d.getFullYear() + (d.getMonth() === 0 ? 0 : 1), 0, 1).getTime();
}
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
  return found;
}
function findLan() {
  const s = dgram.createSocket('udp4');
  const done = ip => {
    try { s.close(); } catch (e) {}
    if (!ip || ip === '0.0.0.0') {
      const all = Object.values(os.networkInterfaces()).flat().filter(n => n.family === 'IPv4' && !n.internal && !n.address.startsWith('169.254.'));
      ip = (all.find(n => n.address.startsWith('192.168.')) || all[0] || { address: 'localhost' }).address;
    }
    if (ip !== lan) { lan = ip; console.log('Phones and smart TVs: ' + homeAddress()); home.broadcast(); }
  };
  s.on('error', () => done(null));
  s.connect(53, '8.8.8.8', err => done(err ? null : s.address().address)); // picks the route, sends nothing
}
if (!ONLINE) {
  fs.mkdirSync(SONGS, { recursive: true });
  home = new Room({
    file: path.join(DATA, 'videoke.json'),
    files: { scan: scanSongs },
    extra: () => ({ url: homeAddress(), newYear: newYear(), year: new Date(newYear()).getFullYear() }),
  });
}

// ---------- online version: houses ----------
const ROOMS = path.join(DATA, 'rooms');
const houses = new Map();
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no I, O, 0 or 1, which are easy to mix up
const CODE = /^[A-HJ-NP-Z2-9]{6}$/;
const openHouse = (code, name) => {
  const room = new Room({ file: path.join(ROOMS, code + '.json'), code, name });
  houses.set(code, room);
  return room;
};
if (ONLINE) {
  fs.mkdirSync(ROOMS, { recursive: true });
  for (const f of fs.readdirSync(ROOMS)) {
    const code = path.basename(f, '.json');
    if (f.endsWith('.json') && CODE.test(code)) openHouse(code, '');
  }
}
function addHouse(name) {
  if (houses.size >= MAX_HOUSES) fail('This videoke has no space for more houses.');
  let code;
  do code = Array.from({ length: 6 }, () => LETTERS[crypto.randomInt(LETTERS.length)]).join(''); while (houses.has(code));
  const room = openHouse(code, text(name, 30));
  room.save();
  return code;
}

// ---------- limits ----------
const counts = new Map();
function allow(key, max, ms) {
  const now = Date.now();
  let c = counts.get(key);
  if (!c || c.until < now) counts.set(key, c = { n: 0, until: now + ms });
  return ++c.n <= max;
}
setInterval(() => { const now = Date.now(); for (const [k, c] of counts) if (c.until < now) counts.delete(k); }, 60000);
const MINUTE = 60000, HOUR = 60 * MINUTE, DAY = 24 * HOUR;

function visitor(req) { // online hosts pass visitors through their own private address
  const direct = (req.socket.remoteAddress || '').replace(/^::ffff:/, '');
  if (!/^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|::1$|f[cd])/i.test(direct)) return direct;
  return String(req.headers['x-forwarded-for'] || '').split(',').pop().trim().slice(0, 60) || direct;
}
function onlineAddress(req) {
  if (PUBLIC_URL) return PUBLIC_URL;
  const host = /^[\w.:-]{1,100}$/.test(req.headers.host || '') ? req.headers.host : 'localhost:' + PORT;
  return (String(req.headers['x-forwarded-proto']).split(',')[0] === 'https' ? 'https://' : 'http://') + host;
}

// ---------- web server ----------
const json = (res, status, body) => {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
};
async function readJson(req) {
  if (!/^application\/json/.test(req.headers['content-type'] || '')) fail('JSON only');
  let body = '';
  for await (const chunk of req) { body += chunk; if (body.length > 5000) fail('Too long'); }
  try { return JSON.parse(body) || {}; } catch (e) { return fail('Bad request'); }
}
function sendPage(res, name, status = 200) {
  const file = path.join(PUBLIC, name);
  if (!fs.existsSync(file)) return json(res, 404, { error: 'Not found' });
  res.writeHead(status, {
    'Content-Type': PAGE_TYPES[path.extname(file)], 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin', // YouTube's player needs to see the site name
    ...(ONLINE ? { 'X-Robots-Tag': 'noindex' } : {}),
  });
  res.end(fs.readFileSync(file));
}
function sendVideo(req, res, code) {
  const song = home.store.songs.find(s => s.type === 'file' && s.code === code);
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

// Everything that belongs to one house. In the online version, p has the /r/CODE part removed.
async function roomRequest(req, res, room, p, url) {
  if (req.method === 'POST' && p === '/api/action') {
    if (ONLINE && !allow('act ' + room.code, 300, MINUTE)) return json(res, 429, { error: 'Too many taps at once. Wait a moment.' });
    return json(res, 200, room.act(await readJson(req)));
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, { error: 'Not allowed' });
  if (p === '/api/events') return room.connect(res, url.searchParams.has('screen')) || json(res, 503, { error: 'Too many screens are connected.' });
  if (p === '/api/library') return json(res, 200, room.library());
  if (p === '/api/house') return json(res, 200, { name: room.store.name, bigScreens: room.bigScreens.size });
  if (p === '/api/search') {
    const q = text(url.searchParams.get('q'), 100);
    if (!q) return json(res, 200, []);
    try { return json(res, 200, await youtube.search(q, () => !ONLINE || allow('search ' + room.code, HOUSE_SEARCHES, DAY))); }
    catch (e) {
      if (e.user) throw e;
      console.log('Search problem: ' + e.message);
      return json(res, 502, { error: 'YouTube search isn’t answering. Check the internet, or pick from the Songbook.' });
    }
  }
  if (p === '/qr.svg') {
    const svg = qr.svg(ONLINE ? `${onlineAddress(req)}/r/${room.code}` : homeAddress());
    res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'no-store' });
    return res.end(svg);
  }
  const media = home && /^\/media\/(\d+)$/.exec(p);
  if (media) return sendVideo(req, res, +media[1]);
  if (Object.hasOwn(pages, p)) return sendPage(res, pages[p]);
  return json(res, 404, { error: 'Not found' });
}

async function onlineRequest(req, res, p, url) {
  if (p === '/healthz') return json(res, 200, { ok: true });
  if (p === '/' && req.method !== 'POST') return sendPage(res, 'house.html');
  if (p === '/api/online') return json(res, 200, { needsFamilyCode: !!FAMILY_CODE });
  if (p === '/api/house' && req.method === 'POST') {
    const a = await readJson(req);
    if (!allow('new ' + visitor(req), 20, HOUR)) return json(res, 429, { error: 'Too many tries. Wait an hour, then try again.' });
    const given = crypto.createHash('sha256').update(text(a.familyCode, 100).toLowerCase()).digest();
    const wanted = crypto.createHash('sha256').update(text(FAMILY_CODE, 100).toLowerCase()).digest();
    if (FAMILY_CODE && !crypto.timingSafeEqual(given, wanted)) fail('That family code isn’t right. Ask whoever set up the videoke.');
    return json(res, 200, { code: addHouse(a.name) });
  }
  const m = /^\/r\/([^/]+)(\/.*)?$/.exec(p);
  if (!m) return json(res, 404, { error: 'Not found' });
  const code = m[1].toUpperCase();
  const room = houses.get(code), rest = m[2] || '/';
  if (!room) { // slow down anyone guessing codes
    const ok = allow('miss ' + visitor(req), 100, 10 * MINUTE);
    if (rest.startsWith('/api/')) return json(res, ok ? 404 : 429, { error: ok ? 'No house has that code.' : 'Too many tries. Wait 10 minutes.' });
    return sendPage(res, 'house.html', ok ? 404 : 429);
  }
  return roomRequest(req, res, room, rest, url);
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    const p = url.pathname;
    if (req.method !== 'POST' && /^\/[\w-]+\.(css|js)$/.test(p)) return sendPage(res, p.slice(1));
    if (ONLINE) await onlineRequest(req, res, p, url); else await roomRequest(req, res, home, p, url);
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
  setInterval(() => { if (home) home.ping(); for (const r of houses.values()) r.ping(); }, 20000);
  if (ONLINE) {
    console.log(`\nONLINE VIDEOKE IS ON (port ${PORT})\nHouses: ${houses.size}\nYouTube search: ${youtube.official ? 'official key' : 'results page (no YOUTUBE_API_KEY set)'}`);
    if (!FAMILY_CODE) console.log('Warning: FAMILY_CODE is not set, so anyone with the link can add a house.');
    return;
  }
  console.log(`\nVIDEOKE IS ON\nBig screen on this PC:  http://localhost:${PORT}/tv\nSongs folder:           ${SONGS}\nKeep this window open. Close it to stop.\n`);
  openScreen();
  findLan();
  setInterval(findLan, 15000);
});
