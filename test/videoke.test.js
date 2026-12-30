const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'videoke-'));
const running = [];

async function start(port, args, env) {
  const dir = path.join(tmp, String(port));
  const child = spawn(process.execPath, ['-r', path.join(__dirname, 'fake-youtube.js'), path.join(__dirname, '..', 'server.js'), ...args],
    { env: { ...process.env, OPEN_SCREEN: '', PORT: port, DATA_DIR: path.join(dir, 'data'), SONGS_DIR: path.join(dir, 'songs'), ...env } });
  running.push(child);
  await new Promise((ok, no) => { child.stdout.on('data', d => /IS ON/.test(d) && ok()); child.stderr.on('data', d => no(new Error(String(d)))); });
  return child;
}
const stop = child => new Promise(ok => { child.on('exit', ok); child.kill(); });
const post = (url, body, headers = {}) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
async function state(base) {
  const c = new AbortController(), r = await fetch(base + '/api/events', { signal: c.signal });
  let t = '';
  for await (const chunk of r.body) { t += Buffer.from(chunk); if (/data: .*\n\n/.test(t)) break; }
  c.abort();
  return JSON.parse(/data: (.*)\n\n/.exec(t)[1]);
}

const ON = 'http://localhost:7481', HOME = 'http://localhost:7482';
const env = { FAMILY_CODE: 'old setting, ignored', YOUTUBE_API_KEY: 'test', FAMILY_SEARCHES: '4', FAMILY_HOUSES: '3', MY_FAMILY: 'Cruz', DAILY_SEARCHES: '11', RESERVED_SEARCHES: '3', CONTACT_EMAIL: 'help@example.com' };
let online, A, B, cruz, reyes;
let ip = 0;
const family = (name, code) => post(ON + '/api/family', { name, code }, { 'X-Forwarded-For': '198.51.100.' + ++ip });
const signIn = (name, code, from = '198.51.100.200') => post(ON + '/api/family/signin', { name, code }, { 'X-Forwarded-For': from });
const as = (token, p, body) => body ? post(ON + p, body, { Authorization: 'Bearer ' + token }) : fetch(ON + p, { headers: { Authorization: 'Bearer ' + token } });
const house = async (token, name) => (await (await as(token, '/api/family/house', { name })).json()).code;
const find = async (base, q) => { const r = await fetch(base + '/api/search?q=' + q); return { status: r.status, ...await r.json() }; };

before(async () => {
  fs.mkdirSync(path.join(tmp, '7482', 'songs'), { recursive: true });
  fs.writeFileSync(path.join(tmp, '7482', 'songs', 'Lola_Song.mp4'), 'not really a video');
  [online] = await Promise.all([start(7481, ['--online'], env), start(7482, [], {})]);
  cruz = (await (await family('Cruz', 'mano po lola')).json()).token; reyes = (await (await family('Reyes', 'mano po lola')).json()).token;
  A = `${ON}/r/${await house(cruz, 'Lola')}`; B = `${ON}/r/${await house(reyes, 'Tito')}`;
});
after(async () => { await Promise.all(running.filter(c => c.exitCode === null && !c.killed).map(stop)); fs.rmSync(tmp, { recursive: true, force: true }); });

test('anyone can start a family with a free name and a good code', async () => {
  const bad = async (...a) => { const r = await family(...a); assert.equal(r.status, 400); return (await r.json()).error; };
  assert.match(await bad('Santos', 'abc'), /at least 6/);
  assert.match(await bad('Santos', '123456'), /too easy/);
  assert.match(await bad(' CRUZ! ', 'long enough'), /already uses/);
  assert.match(await bad('--', 'long enough'), /at least 3/);
  const both = await Promise.all([family('Twins', 'long enough'), family('twins', 'long enough')]);
  assert.deepEqual(both.map(r => r.status).sort(), [200, 400]);
});

test('families only see their own houses, even with the same code', async () => {
  const mine = await (await as(cruz, '/api/family')).json(), theirs = await (await as(reyes, '/api/family')).json();
  assert.deepEqual([mine.name, mine.houses.map(h => h.name)], ['Cruz', ['Lola']]);
  assert.deepEqual([theirs.name, theirs.houses.map(h => h.name)], ['Reyes', ['Tito']]);
  for (const t of ['', 'x', cruz.slice(0, -2) + 'zz', reyes.split('.')[0] + '.' + cruz.split('.')[1]]) assert.equal((await as(t, '/api/family')).status, 401);
  assert.equal((await as('nope-nope-nope', '/api/family/house', { name: 'X' })).status, 401);
  assert.equal((await as(cruz, '/api/family/claim', { house: B.slice(-6) })).status, 400); // Reyes's house
});

test('signing in and out', async () => {
  assert.equal((await signIn('Cruz', 'wrong code')).status, 400);
  assert.equal((await signIn('Nobody', 'mano po lola')).status, 400);
  const { token } = await (await signIn('cruz', 'MANO PO LOLA')).json();
  assert.equal((await as(token, '/api/family')).status, 200);
  await as(token, '/api/family/signout', {});
  assert.equal((await as(token, '/api/family')).status, 401);
  assert.equal((await as(cruz, '/api/family')).status, 200); // other devices stay signed in
  let last;
  for (let i = 0; i < 11; i++) last = await signIn('Cruz', 'guess ' + i, '198.51.100.201');
  assert.equal(last.status, 429);
  const saved = fs.readdirSync(path.join(tmp, '7481', 'data', 'families')).map(f => fs.readFileSync(path.join(tmp, '7481', 'data', 'families', f), 'utf8')).join('');
  assert.ok(!/mano po lola/i.test(saved) && !saved.includes(cruz)); // neither the code nor a device pass is readable
});

test('privacy and terms pages', async () => {
  const page = await (await fetch(ON + '/privacy')).text();
  assert.match(page, /mailto:help@example\.com/); assert.match(page, /180 days/); assert.ok(!page.includes('{{'));
  assert.match(await (await fetch(ON + '/terms')).text(), /youtube\.com\/t\/terms/);
});

test('the site can be installed as an app', async () => {
  const get = async p => { const r = await fetch(ON + p); assert.equal(r.status, 200, p); return r; };
  const app = await get('/app.webmanifest');
  assert.match(app.headers.get('content-type'), /manifest\+json/);
  const { icons, start_url, display } = await app.json();
  assert.deepEqual([start_url, display], ['/', 'standalone']);
  for (const i of icons) {
    const b = Buffer.from(await (await get(i.src)).arrayBuffer());
    assert.equal(`${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`, i.sizes, i.src); // a PNG of the promised size
  }
  assert.match((await get('/sw.js')).headers.get('content-type'), /javascript/);
  assert.match(await (await get('/offline.html')).text(), /Try again/);
  for (const p of ['/', '/r/' + A.slice(-6), '/r/' + A.slice(-6) + '/tv']) assert.match(await (await get(p)).text(), /app\.webmanifest/);
  for (const p of ['/house.html', '/package.json']) assert.equal((await fetch(ON + p)).status, 404, p);
});

test('houses do not affect each other', async () => {
  const add = (base, title) => post(base + '/api/action', { type: 'add', id: 'aaaaaaaaaaa', title, singer: 'Ana' });
  await add(A, 'One'); await add(A, 'Two'); await add(B, 'Other');
  const a = await state(A), b = await state(B);
  assert.deepEqual([a.current.title, a.queue.length, a.house], ['One', 1, 'Lola']);
  assert.deepEqual([b.current.title, b.queue.length, b.house], ['Other', 0, 'Tito']);
  await post(B + '/api/action', { type: 'remove', qid: a.queue[0].qid });
  await post(B + '/api/action', { type: 'pause' });
  await post(B + '/api/action', { type: 'skip' });
  await post(B + '/api/action', { type: 'save', id: 'bbbbbbbbbbb', title: 'Saved in B' });
  const a2 = await state(A);
  assert.deepEqual([a2.current.title, a2.queue.length, a2.paused, a2.preview], ['One', 1, false, null]);
  assert.deepEqual(await (await fetch(A + '/api/library')).json(), []);
  assert.equal((await (await fetch(B + '/api/library')).json())[0].code, 1001);
});

test('codes work in lowercase, and the home pages are not open online', async () => {
  assert.equal((await fetch(ON + '/r/' + A.slice(-6).toLowerCase() + '/api/library')).status, 200);
  for (const p of ['/tv', '/api/library', '/api/events', '/api/search?q=x', '/media/1001', '/r/' + A.slice(-6) + '/media/1001', '/data/rooms/' + A.slice(-6) + '.json', '/server.js'])
    assert.equal((await fetch(ON + p)).status, 404, p);
  assert.equal((await post(ON + '/api/action', { type: 'skip' })).status, 404);
  assert.equal((await fetch(ON + '/r/..%2f..%2fdata/api/library')).status, 404);
});

test('searches are remembered, shared and limited', async () => {
  const first = await find(A, 'anak');
  assert.deepEqual([first.songs.length, first.songs[0].title, first.songs[0].length], [1, 'Rock & Roll anak', '1:04:05']);
  assert.deepEqual((await find(B, 'ANAK')).songs, first.songs); // costs nothing
  await post(A + '/api/action', { type: 'add', id: first.songs[0].id, title: 'made up' });
  const known = await find(B, 'roll anak'); // someone picked it, so it is offered before asking YouTube
  assert.deepEqual([known.songs.length, known.more], [1, true]);
  assert.equal((await find(B, 'roll anak&more')).more, false); // 1 for Reyes
  for (const q of ['b1', 'b2', 'b3']) assert.equal((await find(B, q)).status, 200);
  const over = await find(B, 'b4');
  assert.equal(over.status, 400); assert.match(over.error, /Your family/); assert.ok(over.resetsAt > Date.now());
  assert.equal((await find(B, 'anak')).status, 200);
  for (const q of ['a1', 'a2', 'a3']) assert.equal((await find(A, q)).status, 200); // 8 used in all
  const t = (await (await family('Third', 'long enough')).json()).token, C = `${ON}/r/${await house(t, 'C')}`;
  assert.match((await find(C, 'c1')).error, /Today’s YouTube searches/); // the last 3 are kept for MY_FAMILY
});

test('a family’s searches start again at the time the page promises', async () => {
  const clock = path.join(tmp, 'clock'), base = 'http://localhost:7488';
  fs.writeFileSync(clock, '0');
  await start(7488, ['--online'], { ...env, FAMILY_SEARCHES: '1', CLOCK: clock });
  const { token } = await (await post(base + '/api/family', { name: 'Siargao', code: 'mano po lola' })).json();
  const { code } = await (await post(base + '/api/family/house', { name: 'Lola' }, { Authorization: 'Bearer ' + token })).json();
  assert.equal((await find(`${base}/r/${code}`, 'one')).songs.length, 1);
  const { resetsAt } = await find(`${base}/r/${code}`, 'two');
  assert.ok(resetsAt);
  fs.writeFileSync(clock, String(resetsAt - Date.now() - 60000));
  assert.ok((await find(`${base}/r/${code}`, 'two')).error);
  fs.writeFileSync(clock, String(resetsAt - Date.now() + 1000));
  assert.equal((await find(`${base}/r/${code}`, 'two')).songs.length, 1);
});

test('pasted YouTube links work without using a search', async () => {
  for (const l of ['https://www.youtube.com/watch?v=ccccccccccc&list=x', 'youtu.be/ccccccccccc?si=abc', 'https://m.youtube.com/shorts/ccccccccccc', 'Sing this! https://music.youtube.com/watch?v=ccccccccccc']) {
    const r = await find(B, encodeURIComponent(l)); // Reyes has no searches left
    assert.deepEqual([r.status, r.songs && r.songs[0].id], [200, 'ccccccccccc'], l);
  }
  assert.match((await find(B, encodeURIComponent('https://youtube.com/@channel'))).error, /doesn’t open a video/);
  assert.match((await find(B, encodeURIComponent('https://youtu.be/ggggggggggg'))).error, /can’t be played/);
  await post(B + '/api/action', { type: 'save', id: 'ccccccccccc', title: 'x' });
  assert.match((await find(B, 'Video ccccccccccc')).error, /Your family/); // pasted links are never offered to others
});

test('a deleted house says it is gone, and a real one does not', async () => {
  assert.equal((await (await fetch(ON + '/r/YYYYYY/api/house')).json()).gone, true);
  assert.equal((await (await fetch(A + '/api/house')).json()).gone, undefined);
});

test('guessing codes gets blocked, without blocking other visitors', async () => {
  const guess = ip => fetch(ON + '/r/ZZZZZZ/api/library', { headers: { 'X-Forwarded-For': ip } });
  let last;
  for (let i = 0; i < 101; i++) last = await guess('203.0.113.9');
  assert.equal(last.status, 429);
  assert.equal((await guess('203.0.113.10')).status, 404);
  assert.equal((await fetch(A + '/api/library', { headers: { 'X-Forwarded-For': '203.0.113.9' } })).status, 200);
});

test('everything survives a restart, and house limits hold', async () => {
  const old = path.join(tmp, '7481', 'data', 'rooms', 'HQ4L2S.json'); // made by the version before families
  const count = () => { try { return JSON.parse(fs.readFileSync(path.join(tmp, '7481', 'data', 'songs-found.json'), 'utf8')).used; } catch (e) { return 0; } };
  for (let i = 0; i < 60 && count() < 8; i++) await new Promise(ok => setTimeout(ok, 50)); // saved a moment later
  await stop(online);
  fs.writeFileSync(old, JSON.stringify({ name: 'Old', nextCode: 1002, nextQid: 1, songs: [{ code: 1001, type: 'yt', id: 'ddddddddddd', title: 'Kept' }], queue: [] }));
  online = await start(7481, ['--online'], env);
  const a = await state(A);
  assert.equal(a.house, 'Lola'); assert.equal(a.current.title, 'Two');
  assert.equal((await (await fetch(B + '/api/library')).json())[0].title, 'Saved in B');
  assert.equal((await find(A, 'anak')).songs[0].title, 'Rock & Roll anak');
  assert.match((await find(`${ON}/r/HQ4L2S`, 'new')).error, /Today’s/); // the daily count is remembered too
  assert.equal((await (await fetch(ON + '/r/HQ4L2S/api/library')).json())[0].title, 'Kept');
  assert.equal((await as(cruz, '/api/family/claim', { house: 'hq4l2s' })).status, 200);
  assert.equal((await as(reyes, '/api/family/claim', { house: 'HQ4L2S' })).status, 400);
  assert.ok(await house(cruz, '3')); assert.equal(await house(cruz, '4'), undefined);
  assert.deepEqual((await (await as(cruz, '/api/family')).json()).houses.map(h => h.name), ['3', 'Lola', 'Old']);
});

test('the family tool resets a forgotten code', async () => {
  const tool = (...a) => new Promise(ok => { let t = ''; const c = spawn(process.execPath, [path.join(__dirname, '..', 'tools', 'family.js'), ...a], { env: { ...process.env, DATA_DIR: path.join(tmp, '7481', 'data') } }); c.stdout.on('data', d => t += d); c.on('close', () => ok(t)); });
  assert.match(await tool('list'), /Reyes: 1 houses/);
  assert.match(await tool('delete', 'Reyes'), /Add --yes/);
  await stop(online);
  assert.match(await tool('reset', 'Reyes', 'brand new code'), /has a new code/);
  online = await start(7481, ['--online'], env);
  assert.equal((await as(reyes, '/api/family')).status, 401);
  assert.equal((await signIn('Reyes', 'mano po lola')).status, 400);
  assert.equal((await signIn('Reyes', 'brand new code')).status, 200);
});

test('the countdown preview needs a big screen, and says so', async () => {
  const preview = extra => post(B + '/api/action', { type: 'preview', ...extra });
  const none = await preview();
  assert.equal(none.status, 400); assert.match((await none.json()).error, /No big screen/);
  const c = new AbortController(), r = await fetch(B + '/api/events?screen=1', { signal: c.signal });
  await r.body.getReader().read();
  assert.deepEqual(await (await fetch(B + '/api/house')).json(), { name: 'Tito', bigScreens: 1, family: true });
  assert.equal((await preview()).status, 200);
  assert.ok((await state(B)).preview > Date.now()); assert.equal((await state(A)).preview, null);
  await preview({ stop: true });
  assert.equal((await state(B)).preview, null);
  c.abort();
  for (let i = 0; i < 40 && (await state(B)).bigScreens; i++) await new Promise(ok => setTimeout(ok, 50));
  assert.equal((await state(B)).bigScreens, 0);
});

test('the home version still works without a code', async () => {
  for (const p of ['/', '/tv', '/songbook', '/qr.svg', '/media/1001']) assert.equal((await fetch(HOME + p)).status, 200, p);
  assert.deepEqual(await (await fetch(HOME + '/api/library')).json(), [{ code: 1001, type: 'file', title: 'Lola Song' }]);
  await post(HOME + '/api/action', { type: 'add', code: '1001' });
  const s = await state(HOME);
  assert.equal(s.current.title, 'Lola Song');
  assert.match(s.url, /^http:\/\/.+:7482$/); assert.ok(s.newYear);
  await post(HOME + '/api/action', { type: 'ended', qid: s.current.qid });
  const after = await state(HOME);
  assert.equal(after.phase, 'score'); assert.ok(after.score >= 75 && after.score <= 100);
  assert.equal((await fetch(HOME + '/r/ABCDEF/tv')).status, 404);
  assert.match((await find(HOME, 'anak')).error, /Google key/); // never reads YouTube's own pages
  assert.equal((await find(HOME, 'https://youtu.be/ccccccccccc')).songs[0].title, 'Linked ccccccccccc');
});

test('pasted links still work when the Google key stops working', async () => {
  const base = 'http://localhost:7483';
  await start(7483, [], { YOUTUBE_API_KEY: 'broken' });
  const r = await find(base, 'https://youtu.be/ccccccccccc');
  assert.deepEqual([r.status, r.songs && r.songs[0].title], [200, 'Linked ccccccccccc']);
  assert.match((await find(base, 'https://youtu.be/ggggggggggg')).error, /can’t be played/);
  const s = await find(base, 'anak');
  assert.equal(s.status, 502); assert.match(s.error, /paste a YouTube link/);
});
