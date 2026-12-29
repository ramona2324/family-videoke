// One house: its queue, songbook, score and connected screens.
// The home version has a single room. The online version has one for each house.
const fs = require('fs');
const path = require('path');

const SCORE_MS = 10000;
const MAX_QUEUE = 200;
const MAX_SONGS = 2000;
const MAX_SCREENS = 60;
const VIDEO_ID = /^[\w-]{11}$/;

const text = (v, max) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);
const fail = (msg, extra) => { throw Object.assign(new Error(msg), { user: true, extra }); };

function rollScore() { // for fun only: mostly 80s and 90s, sometimes a perfect 100
  if (Math.random() < 0.08) return 100;
  return 75 + Math.floor(Math.sqrt(Math.random()) * 25);
}

class Room {
  // files: optional { scan() -> list of video paths } for songs stored on this PC
  // picked: told when someone picks a YouTube song; returns its real title if known
  // extra: function returning more details for the screens, such as the address
  constructor({ file, code = '', name = '', family = '', files = null, picked = () => null, extra = () => ({}) }) {
    Object.assign(this, { file, code, files, picked, extra });
    this.store = { name, family, lastUsed: Date.now(), nextCode: 1001, nextQid: 1, songs: [], queue: [] };
    this.state = { current: null, phase: 'idle', paused: false, restarts: 0, score: null, notice: null, preview: null };
    this.timer = null;
    this.previewTimer = null;
    this.available = new Set();
    this.screens = new Set();    // every connected page
    this.bigScreens = new Set(); // the ones showing lyrics, after Start is pressed
    this.load();
    this.scan();
    if (this.store.queue.length) this.next();
  }

  // ---------- saved data ----------
  load() {
    try {
      Object.assign(this.store, JSON.parse(fs.readFileSync(this.file, 'utf8')));
    } catch (e) {
      if (e.code === 'ENOENT') return;
      const bad = this.file + '.damaged-' + Date.now();
      fs.renameSync(this.file, bad);
      console.log('Saved data could not be read, so it was set aside as ' + bad);
    }
  }
  save() {
    fs.writeFileSync(this.file + '.tmp', JSON.stringify(this.store, null, 1));
    fs.renameSync(this.file + '.tmp', this.file);
  }

  touch() { // remember that this house is still in use
    if (Date.now() - this.store.lastUsed < 12 * 60 * 60 * 1000) return;
    this.store.lastUsed = Date.now();
    this.save();
  }

  // ---------- songbook ----------
  scan() {
    if (!this.files) return;
    const found = this.files.scan();
    const known = new Set(this.store.songs.filter(s => s.type === 'file').map(s => s.file));
    let changed = false;
    for (const file of found.sort()) {
      if (known.has(file)) continue;
      const title = path.basename(file, path.extname(file)).replace(/_/g, ' ');
      this.store.songs.push({ code: this.store.nextCode++, type: 'file', file, title });
      changed = true;
    }
    this.available = new Set(found);
    if (changed) this.save();
  }
  renew(id, title) { // YouTube changed a saved song's title, or removed it (null)
    const s = this.store.songs.find(x => x.id === id);
    if (!s || s.title === title) return;
    if (title) s.title = text(title, 160) || s.title;
    else this.store.songs = this.store.songs.filter(x => x !== s);
    this.save();
  }
  playable(s) { return s.type === 'yt' || this.available.has(s.file); }
  library() {
    this.scan();
    return this.store.songs.filter(s => this.playable(s)).map(({ code, type, title, id }) => ({ code, type, title, id }));
  }

  // ---------- live updates ----------
  snapshot() {
    return JSON.stringify({ ...this.state, queue: this.store.queue, house: this.store.name, code: this.code, bigScreens: this.bigScreens.size, now: Date.now(), ...this.extra() });
  }
  broadcast() {
    const s = 'data: ' + this.snapshot() + '\n\n';
    for (const res of this.screens) res.write(s);
  }
  ping() { for (const res of this.screens) res.write(': hi\n\n'); }
  connect(res, big) {
    if (this.screens.size >= MAX_SCREENS) return false;
    // X-Accel-Buffering stops online hosts from holding updates back
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' });
    this.touch();
    this.screens.add(res);
    if (big) this.bigScreens.add(res);
    res.on('close', () => {
      this.screens.delete(res);
      if (this.bigScreens.delete(res)) this.broadcast();
    });
    res.write('retry: 1500\n');
    if (big) this.broadcast(); else res.write('data: ' + this.snapshot() + '\n\n');
    return true;
  }

  close() { clearTimeout(this.timer); clearTimeout(this.previewTimer); }

  // ---------- singing ----------
  next() {
    clearTimeout(this.timer);
    const st = this.state;
    st.current = this.store.queue.shift() || null;
    st.phase = st.current ? 'playing' : 'idle';
    st.paused = false; st.score = null; st.notice = null;
    this.save();
  }
  nextIn(ms) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => { this.next(); this.broadcast(); }, ms);
  }
  act(a) {
    if (!a || !Object.hasOwn(actions, a.type)) fail('Unknown action');
    this.touch();
    const out = actions[a.type].call(this, a) || {};
    this.broadcast();
    return out;
  }
}

const actions = {
  add(a) {
    if (this.store.queue.length >= MAX_QUEUE) fail('The queue is full.');
    let song;
    if (a.code) {
      this.scan();
      song = this.store.songs.find(s => s.code === Number(a.code) && this.playable(s));
      if (!song) fail('No song has number ' + text(a.code, 8) + '.');
    } else {
      if (!VIDEO_ID.test(a.id || '')) fail('That is not a YouTube video.');
      song = { type: 'yt', id: a.id, title: text(this.picked(a.id) || a.title, 160) || 'YouTube song' };
    }
    const { type, id, title, code } = song;
    this.store.queue.push({ qid: this.store.nextQid++, type, id, title, code, singer: text(a.singer, 24) });
    if (this.state.phase === 'idle') this.next(); else this.save();
    return { title };
  },
  remove(a) { this.store.queue = this.store.queue.filter(q => q.qid !== a.qid); this.save(); },
  top(a) {
    const q = this.store.queue, i = q.findIndex(x => x.qid === a.qid);
    if (i > 0) { q.unshift(q.splice(i, 1)[0]); this.save(); }
  },
  skip(a) { if (this.state.current && (!a.qid || a.qid === this.state.current.qid)) this.next(); },
  pause() { if (this.state.phase === 'playing') this.state.paused = !this.state.paused; },
  restart() { if (this.state.phase === 'playing') { this.state.restarts++; this.state.paused = false; } },
  ended(a) { // sent by the big screen; the qid check stops two screens skipping twice
    if (this.state.phase !== 'playing' || this.state.current.qid !== a.qid) return;
    this.state.phase = 'score'; this.state.score = rollScore();
    this.nextIn(SCORE_MS);
  },
  error(a) {
    if (this.state.phase !== 'playing' || this.state.current.qid !== a.qid || this.state.notice) return;
    this.state.notice = 'This video can’t be played here. Moving to the next song.';
    this.nextIn(5000);
  },
  save(a) {
    if (!VIDEO_ID.test(a.id || '')) fail('That is not a YouTube video.');
    let s = this.store.songs.find(x => x.id === a.id);
    if (!s) {
      if (this.store.songs.length >= MAX_SONGS) fail('The songbook is full.');
      s = { code: this.store.nextCode++, type: 'yt', id: a.id, title: text(this.picked(a.id) || a.title, 160) || 'YouTube song' };
      this.store.songs.push(s); this.save();
    }
    return { code: s.code };
  },
  unsave(a) { this.store.songs = this.store.songs.filter(s => !(s.type === 'yt' && s.code === a.code)); this.save(); },
  preview(a) { // 15 seconds of countdown, then 20 of fireworks
    clearTimeout(this.previewTimer);
    if (a.stop) { this.state.preview = null; return; }
    if (!this.bigScreens.size) fail('No big screen is on. Open the big screen and press Start the videoke, then try again.');
    this.state.preview = Date.now() + 15000;
    this.previewTimer = setTimeout(() => { this.state.preview = null; this.broadcast(); }, 35000);
  },
};

module.exports = { Room, text, fail };
