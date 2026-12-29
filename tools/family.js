// For the person running the site. Run where the data is saved, then restart the videoke.
//   node tools/family.js list
//   node tools/family.js reset "Dela Cruz" "new family code"
//   node tools/family.js delete "Dela Cruz" --yes
const fs = require('fs');
const path = require('path');
const { Families, nameKey, lock, checkCode } = require('../family');

const DATA = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const ROOMS = path.join(DATA, 'rooms');
const families = new Families(path.join(DATA, 'families'), Infinity);
const [what, name, value] = process.argv.slice(2);
const houses = f => (fs.existsSync(ROOMS) ? fs.readdirSync(ROOMS) : []).filter(x => x.endsWith('.json'))
  .map(x => ({ file: path.join(ROOMS, x), room: JSON.parse(fs.readFileSync(path.join(ROOMS, x), 'utf8')) })).filter(h => h.room.family === f.id);

(async () => {
  if (what === 'list') {
    for (const f of families.all.values()) console.log(`${f.name}: ${houses(f).length} houses, last used ${new Date(f.lastUsed).toDateString()}`);
    return;
  }
  const f = families.names.get(nameKey(name));
  if (!['reset', 'delete'].includes(what)) return console.log('Use: list, reset "Family" "new code", or delete "Family" --yes');
  if (!f) return console.log('No family has that name.');
  if (what === 'reset') {
    checkCode(value);
    Object.assign(f, await lock(value), { devices: [] });
    families.save(f);
    console.log(`${f.name} has a new code, and every device was signed out. Restart the videoke now.`);
  } else if (value !== '--yes') {
    console.log(`This permanently deletes ${f.name} and its ${houses(f).length} houses and songbooks. Add --yes to do it.`);
  } else {
    houses(f).forEach(h => fs.rmSync(h.file));
    families.remove(f);
    console.log(`${f.name} was deleted. Restart the videoke now.`);
  }
})().catch(e => { console.log(e.message); process.exitCode = 1; });
