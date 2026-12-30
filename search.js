// Finds songs: first among songs families already found, then with YouTube's official search.
// Pasted YouTube links are looked up directly and never use up a search.
// Google allows 100 searches a day by default, and lets apps keep results for up to 30 days.
const fs = require('fs');
const path = require('path');
const { fail } = require('./room');

const DAY = 24 * 60 * 60 * 1000;
const KEEP = 29 * DAY;     // forget results before Google's 30 days are up
const REFRESH = 24 * DAY;  // renew songs people chose, so they aren't forgotten
const DAILY = Number(process.env.DAILY_SEARCHES) || 100;
const RESERVED = process.env.MY_FAMILY ? Number(process.env.RESERVED_SEARCHES) || 30 : 0;

let key = '', file = '', saving = null;
let data = { videos: {}, queries: {}, day: '', used: 0 };

const wait = ms => ({ signal: AbortSignal.timeout(ms) });
const plain = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/['’]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const extra = /\b(karaoke|videoke|version|instrumental|minus one|lyrics|by)\b/g;

function clock(iso) { // PT1H2M3S -> 1:02:03
  const m = /^P(?:\d+D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(iso || '');
  if (!m) return '';
  const h = +m[1] || 0, min = +m[2] || 0, s = String(+m[3] || 0).padStart(2, '0');
  return h ? `${h}:${String(min).padStart(2, '0')}:${s}` : `${min}:${s}`;
}
const decode = s => String(s).replace(/&(amp|lt|gt|quot|#39);/g, (_, e) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': '\'' })[e]);

// ---------- saved results ----------
let books = { ids: () => [], update() {} }; // every songbook, so saved titles can be renewed too
function init(dir, songbooks) {
  if (songbooks) books = songbooks;
  file = path.join(dir, 'songs-found.json');
  key = process.env.YOUTUBE_API_KEY || '';
  if (!key) try { key = fs.readFileSync(path.join(dir, 'youtube-key.txt'), 'utf8').trim(); } catch (e) {}
  try { data = { ...data, ...JSON.parse(fs.readFileSync(file, 'utf8')) }; }
  catch (e) { if (e.code !== 'ENOENT') console.log('Remembered searches could not be read, so they start fresh.'); }
  tidy();
  setInterval(() => refresh().catch(e => console.log('Song refresh: ' + e.message)), 6 * 60 * 60 * 1000).unref();
  setTimeout(() => refresh().catch(e => console.log('Song refresh: ' + e.message)), 20000).unref();
  return { ready: !!key };
}
function flush() {
  clearTimeout(saving); saving = null;
  if (!file) return;
  fs.writeFileSync(file + '.tmp', JSON.stringify(data));
  fs.renameSync(file + '.tmp', file);
}
function changed() { if (!saving) saving = setTimeout(flush, 1500); }
function tidy() {
  const old = Date.now() - KEEP;
  for (const id in data.videos) if (data.videos[id].at < old) delete data.videos[id];
  for (const q in data.queries) if (data.queries[q].at < old) delete data.queries[q];
  const extraQueries = Object.keys(data.queries).sort((a, b) => data.queries[a].at - data.queries[b].at).slice(0, -5000);
  for (const q of extraQueries) delete data.queries[q];
}
const show = id => { const v = data.videos[id]; return v && { id, title: v.title, channel: v.channel, length: v.length }; };
function remember(v, found) {
  const before = data.videos[v.id] || {};
  data.videos[v.id] = { title: v.title, channel: v.channel, length: v.length, at: Date.now(), found: found || before.found, shared: before.shared };
}

// ---------- Google ----------
async function google(what, params) {
  const r = await fetch(`https://www.googleapis.com/youtube/v3/${what}?` + new URLSearchParams({ ...params, key }), wait(10000));
  const body = await r.json();
  if (r.ok) return body.items || [];
  const err = body.error || {}, reason = ((err.errors || [])[0] || {}).reason || '';
  throw Object.assign(new Error(err.message || 'status ' + r.status), { full: /quota|rateLimit/i.test(reason + err.message) });
}
async function details(ids) {
  const items = [];
  for (let i = 0; i < ids.length; i += 50)
    items.push(...await google('videos', { part: 'snippet,contentDetails,status', id: ids.slice(i, i + 50).join(',') }));
  return items.filter(v => v.status.embeddable !== false)
    .map(v => ({ id: v.id, title: decode(v.snippet.title), channel: decode(v.snippet.channelTitle), length: clock(v.contentDetails.duration) }));
}
async function refresh() {
  tidy();
  const saved = new Set(books.ids());
  const due = [...new Set([...saved, ...Object.keys(data.videos).filter(id => data.videos[id].shared)])]
    .filter(id => !data.videos[id] || data.videos[id].at < Date.now() - REFRESH);
  if (key && due.length) {
    const fresh = new Map((await details(due)).map(v => [v.id, v]));
    for (const id of due) {
      const v = fresh.get(id);
      if (v) remember(v); else delete data.videos[id]; // removed from YouTube, or can't be played here any more
      if (saved.has(id)) books.update(id, v ? v.title : null);
    }
  }
  changed();
}

// ---------- today's searches (Google's day starts at midnight Pacific time) ----------
function pacific() {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
    .formatToParts(new Date()).map(x => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, resetsAt: Date.now() + DAY - (p.hour * 3600 + p.minute * 60 + +p.second) * 1000 };
}
function spend(mine) {
  const { day, resetsAt } = pacific();
  if (data.day !== day) { data.day = day; data.used = 0; }
  if (data.used >= DAILY - (mine ? 0 : RESERVED)) fail('Today’s YouTube searches are used up. Paste a YouTube link instead, or pick from the Songbook.', { resetsAt });
  data.used++;
  changed();
}

// ---------- searching ----------
function known(q) { // songs that someone here has already found by searching and then picked
  const words = plain(q).replace(extra, ' ').split(' ').filter(Boolean);
  if (!words.length) return [];
  return Object.keys(data.videos).filter(id => {
    const v = data.videos[id];
    if (!v.shared) return false;
    const t = ' ' + plain(v.title + ' ' + v.channel);
    return words.every(w => t.includes(' ' + w));
  }).sort((a, b) => data.videos[b].shared - data.videos[a].shared).slice(0, 20).map(show);
}

const running = new Map(); // two phones searching the same song at once share one search
// allow(): is this house still within its own share? mine: may it use the reserved searches?
async function search(q, { more = false, allow = () => true, mine = false } = {}) {
  const query = (/karaoke|videoke|instrumental|minus one/i.test(q) ? q : q + ' karaoke').toLowerCase().replace(/\s+/g, ' ');
  const old = data.queries[query];
  if (old && old.at > Date.now() - KEEP) {
    const songs = old.ids.map(show).filter(Boolean);
    if (songs.length) return { songs, more: false };
  }
  if (!more) {
    const songs = known(q);
    if (songs.length) return { songs, more: !!key };
  }
  if (!key) fail('Song search needs a Google key, which isn’t set up here. Paste a YouTube link instead, or pick from the Songbook.');
  if (!running.has(query)) {
    if (!allow()) fail('Your family has used its searches for today. Paste a YouTube link instead, or pick from the Songbook.', { resetsAt: pacific().resetsAt });
    spend(mine);
    running.set(query, official(query).finally(() => running.delete(query)));
  }
  return { songs: await running.get(query), more: false };
}
async function official(query) {
  let items;
  try {
    items = await google('search', { part: 'snippet', type: 'video', videoEmbeddable: 'true', maxResults: 25, q: query });
  } catch (e) {
    if (e.full) { data.used = Math.max(data.used, DAILY); changed(); fail('Today’s YouTube searches are used up. Paste a YouTube link instead, or pick from the Songbook.', { resetsAt: pacific().resetsAt }); }
    throw e;
  }
  const ids = items.map(i => i.id && i.id.videoId).filter(Boolean);
  let songs = items.filter(i => i.id && i.id.videoId).map(i => ({ id: i.id.videoId, title: decode(i.snippet.title), channel: decode(i.snippet.channelTitle), length: '' }));
  if (ids.length) {
    try {
      const full = new Map((await details(ids)).map(v => [v.id, v]));
      songs = ids.map(id => full.get(id)).filter(Boolean);
    } catch (e) { console.log('Song lengths unavailable: ' + e.message); }
  }
  songs.forEach(v => remember(v, true));
  if (songs.length) data.queries[query] = { at: Date.now(), ids: songs.map(v => v.id) };
  changed();
  return songs;
}

// ---------- pasted links ----------
function readLink(input) { // -> video ID, '' for a YouTube link without a video, or null if it isn't a link
  const m = /(?:https?:\/\/)?(?:[\w-]+\.)*(youtube\.com|youtube-nocookie\.com|youtu\.be)(\/\S*)?/i.exec(input);
  if (!m) return null;
  let u;
  try { u = new URL('https://' + m[1].toLowerCase() + (m[2] || '/')); } catch (e) { return ''; }
  const id = u.hostname === 'youtu.be' ? u.pathname.split('/')[1]
    : u.searchParams.get('v') || (/^\/(?:shorts|live|embed|v)\/([^/]+)/.exec(u.pathname) || [])[1];
  return /^[\w-]{11}$/.test(id || '') ? id : '';
}
async function fromLink(id) {
  if (data.videos[id]) return show(id);
  let song, asked = false;
  if (key) {
    try { song = (await details([id]))[0]; asked = true; }
    catch (e) { console.log('Google key problem, using the public link lookup: ' + e.message); }
  }
  if (!asked) { // needs no key, so links keep working if the key ever stops
    const r = await fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + id), wait(8000));
    if (r.ok) { const v = await r.json(); song = { id, title: v.title, channel: v.author_name, length: '' }; }
    else if (r.status >= 500) throw new Error('YouTube status ' + r.status);
  }
  if (!song) fail('That video can’t be played here. It may be private, removed, or blocked from playing outside YouTube. Try another version.');
  remember(song);
  changed();
  return song;
}

// A song someone picked. Only songs found by searching are offered to other families, never pasted links.
function picked(id) {
  const v = data.videos[id];
  if (v && v.found) { v.shared = (v.shared || 0) + 1; changed(); }
  return v ? v.title : null;
}

module.exports = { init, search, readLink, fromLink, picked, flush, today: () => pacific().day, status: () => ({ ready: !!key, used: data.day === pacific().day ? data.used : 0, daily: DAILY }) };
