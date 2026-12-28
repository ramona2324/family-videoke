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
const env = { FAMILY_CODE: 'Salu Salo', YOUTUBE_API_KEY: 'test', HOUSE_SEARCHES: '3', MAX_HOUSES: '4' };
let online, A, B;
const house = async name => (await (await post(ON + '/api/house', { name, familyCode: 'salu salo' })).json()).code;

before(async () => {
  fs.mkdirSync(path.join(tmp, '7482', 'songs'), { recursive: true });
  fs.writeFileSync(path.join(tmp, '7482', 'songs', 'Lola_Song.mp4'), 'not really a video');
  [online] = await Promise.all([start(7481, ['--online'], env), start(7482, [], {})]);
  A = `${ON}/r/${await house('Lola')}`; B = `${ON}/r/${await house('Tito')}`;
});
after(async () => { await Promise.all(running.filter(c => c.exitCode === null && !c.killed).map(stop)); fs.rmSync(tmp, { recursive: true, force: true }); });

test('adding a house needs the family code', async () => {
  assert.equal((await post(ON + '/api/house', { name: 'X', familyCode: 'wrong' })).status, 400);
  assert.equal((await post(ON + '/api/house', { name: 'X' })).status, 400);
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

test('searches are shared between houses and limited for each one', async () => {
  const find = (base, q) => fetch(base + '/api/search?q=' + q);
  const first = await (await find(A, 'anak')).json();
  assert.deepEqual([first[0].length, /^Rock & Roll/.test(first[0].title)], ['1:04:05', true]);
  assert.deepEqual(await (await find(B, 'ANAK')).json(), first);
  assert.equal((await (await find(A, 'quota')).json())[0].title, 'From page'); // falls back when Google refuses
  assert.equal((await find(A, 'third')).status, 200);
  assert.equal((await find(A, 'fourth')).status, 400);
  assert.equal((await find(A, 'anak')).status, 200); // remembered results stay free
  assert.equal((await find(B, 'fifth')).status, 200);
});

test('guessing codes gets blocked, without blocking other visitors', async () => {
  const guess = ip => fetch(ON + '/r/ZZZZZZ/api/library', { headers: { 'X-Forwarded-For': ip } });
  let last;
  for (let i = 0; i < 101; i++) last = await guess('203.0.113.9');
  assert.equal(last.status, 429);
  assert.equal((await guess('203.0.113.10')).status, 404);
  assert.equal((await fetch(A + '/api/library', { headers: { 'X-Forwarded-For': '203.0.113.9' } })).status, 200);
});

test('houses survive a restart, and the house limit holds', async () => {
  await stop(online);
  online = await start(7481, ['--online'], env);
  const a = await state(A);
  assert.equal(a.house, 'Lola'); assert.equal(a.current.title, 'Two');
  assert.equal((await (await fetch(B + '/api/library')).json())[0].title, 'Saved in B');
  assert.ok(await house('3')); assert.ok(await house('4')); assert.equal(await house('5'), undefined);
});

test('the countdown preview needs a big screen, and says so', async () => {
  const preview = extra => post(B + '/api/action', { type: 'preview', ...extra });
  const none = await preview();
  assert.equal(none.status, 400); assert.match((await none.json()).error, /No big screen/);
  const c = new AbortController(), r = await fetch(B + '/api/events?screen=1', { signal: c.signal });
  await r.body.getReader().read();
  assert.deepEqual(await (await fetch(B + '/api/house')).json(), { name: 'Tito', bigScreens: 1 });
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
});
