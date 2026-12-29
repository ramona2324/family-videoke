// Families: a name plus a code they choose themselves. Each family has its own houses.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { promisify } = require('util');
const { text, fail } = require('./room');

const scrypt = promisify(crypto.scrypt);
const MAX_DEVICES = 60;
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const nameKey = s => text(s, 40).normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const codeKey = s => text(s, 100).normalize('NFKC').toLowerCase(); // capitals don't matter: codes get typed on TV remotes
const EASY = /^(.)\1*$|^(0?12345\d*|7?654321|password\d*|qwerty\d*|abc123|videoke|karaoke|family)$/;

async function lock(code, salt = crypto.randomBytes(16).toString('hex')) {
  return { salt, hash: (await scrypt(codeKey(code), salt, 32)).toString('hex') };
}
function checkCode(code) {
  if (codeKey(code).length < 6) fail('Make the family code at least 6 characters long.');
  if (EASY.test(codeKey(code))) fail('That family code is too easy to guess. Try a few words only your family knows.');
}

class Families {
  constructor(dir, max) {
    Object.assign(this, { dir, max, all: new Map(), names: new Map(), creating: new Set() });
    fs.mkdirSync(dir, { recursive: true });
    for (const f of fs.readdirSync(dir)) {
      if (!f.endsWith('.json')) continue;
      try { this.keep(JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))); }
      catch (e) { console.log(`Family file ${f} could not be read: ${e.message}`); }
    }
  }
  keep(f) { this.all.set(f.id, f); this.names.set(nameKey(f.name), f); }
  save(f) {
    const file = path.join(this.dir, f.id + '.json');
    fs.writeFileSync(file + '.tmp', JSON.stringify(f, null, 1));
    fs.renameSync(file + '.tmp', file);
  }
  signIn(f) { // a device keeps a random token, never the family code
    const token = f.id + '.' + crypto.randomBytes(24).toString('base64url');
    f.devices = [{ hash: sha(token), at: Date.now() }, ...f.devices].slice(0, MAX_DEVICES);
    f.lastUsed = Date.now();
    this.save(f);
    return token;
  }
  async create(name, code) {
    const shown = text(name, 40), k = nameKey(name);
    if (k.length < 3) fail('Give your family a name with at least 3 letters.');
    checkCode(code);
    if (this.names.has(k) || this.creating.has(k)) fail('Another family already uses that name. Try adding your town or barangay.');
    if (this.all.size >= this.max) fail('This videoke has no space for more families right now.');
    this.creating.add(k);
    try {
      const f = { id: crypto.randomBytes(6).toString('hex'), name: shown, ...await lock(code), devices: [], created: Date.now(), lastUsed: Date.now() };
      this.keep(f);
      return { family: f, token: this.signIn(f) };
    } finally { this.creating.delete(k); }
  }
  async enter(name, code) {
    const f = this.names.get(nameKey(name));
    const { hash } = await lock(code, f ? f.salt : 'none'); // same work either way, so timing doesn't reveal names
    if (!f || !crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(f.hash, 'hex')))
      fail('That family name and code don’t match. Check both with the person who created the family.');
    return { family: f, token: this.signIn(f) };
  }
  byToken(token) {
    const f = this.all.get(String(token || '').split('.')[0]);
    return f && f.devices.some(d => d.hash === sha(token)) ? f : null;
  }
  signOut(f, token) { f.devices = f.devices.filter(d => d.hash !== sha(token)); this.save(f); }
  remove(f) {
    this.all.delete(f.id); this.names.delete(nameKey(f.name));
    fs.rmSync(path.join(this.dir, f.id + '.json'), { force: true });
  }
}
module.exports = { Families, nameKey, lock, checkCode };
