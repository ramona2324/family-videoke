// Minimal QR encoder: versions 3 to 5, error level L, mask 0, byte mode (up to 106 characters).
// Enough for a web address, with nothing to install.
const VERSIONS = [
  { SIZE: 29, DATA: 55, EC: 15 },
  { SIZE: 33, DATA: 80, EC: 20 },
  { SIZE: 37, DATA: 108, EC: 26 },
];

const EXP = [], LOG = [];
for (let i = 0, x = 1; i < 255; i++) {
  EXP[i] = x; LOG[x] = i;
  x <<= 1; if (x & 256) x ^= 0x11d;
}
const mul = (a, b) => (a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0);

function errorBytes(data, EC) {
  let gen = [1];
  for (let i = 0; i < EC; i++) {
    const next = new Array(gen.length + 1).fill(0);
    gen.forEach((g, j) => { next[j] ^= g; next[j + 1] ^= mul(g, EXP[i]); });
    gen = next;
  }
  const rem = data.concat(new Array(EC).fill(0));
  for (let i = 0; i < data.length; i++) {
    const f = rem[i];
    if (f) gen.forEach((g, j) => { rem[i + j] ^= mul(g, f); });
  }
  return rem.slice(data.length);
}

function matrix(text) {
  const bytes = [...Buffer.from(text, 'utf8')];
  const version = VERSIONS.find(v => bytes.length <= v.DATA - 2);
  if (!version) throw new Error('Address is too long for the QR code');
  const { SIZE, DATA, EC } = version, align = SIZE - 7;
  let bits = '0100' + bytes.length.toString(2).padStart(8, '0') +
    bytes.map(b => b.toString(2).padStart(8, '0')).join('') + '0000';
  const data = bits.match(/.{8}/g).map(b => parseInt(b, 2));
  for (let p = 0xec; data.length < DATA; p ^= 0xec ^ 0x11) data.push(p);
  bits = data.concat(errorBytes(data, EC)).map(b => b.toString(2).padStart(8, '0')).join('');

  const m = Array.from({ length: SIZE }, () => new Array(SIZE).fill(null));
  const finder = (r0, c0) => {
    for (let r = -1; r <= 7; r++) for (let c = -1; c <= 7; c++) {
      if (!m[r0 + r] || m[r0 + r][c0 + c] === undefined) continue;
      const d = Math.max(Math.abs(r - 3), Math.abs(c - 3));
      m[r0 + r][c0 + c] = d !== 2 && d !== 4 ? 1 : 0;
    }
  };
  finder(0, 0); finder(0, SIZE - 7); finder(SIZE - 7, 0);
  for (let r = -2; r <= 2; r++) for (let c = -2; c <= 2; c++)
    m[align + r][align + c] = Math.max(Math.abs(r), Math.abs(c)) !== 1 ? 1 : 0;
  for (let i = 8; i < SIZE - 8; i++) m[6][i] = m[i][6] = i % 2 ? 0 : 1;

  const fmt = '111011111000100'; // level L, mask 0
  for (let i = 0; i < 15; i++) {
    const v = +fmt[i];
    if (i < 6) m[8][i] = v; else if (i === 6) m[8][7] = v; else if (i === 7) m[8][8] = v;
    else if (i === 8) m[7][8] = v; else m[14 - i][8] = v;
    if (i < 7) m[SIZE - 1 - i][8] = v; else m[8][SIZE - 15 + i] = v;
  }
  m[SIZE - 8][8] = 1;

  let k = 0, up = true;
  for (let col = SIZE - 1; col > 0; col -= 2) {
    if (col === 6) col--;
    for (let i = 0; i < SIZE; i++) {
      const r = up ? SIZE - 1 - i : i;
      for (const c of [col, col - 1]) {
        if (m[r][c] !== null) continue;
        m[r][c] = +(bits[k++] || 0) ^ ((r + c) % 2 === 0 ? 1 : 0);
      }
    }
    up = !up;
  }
  return m;
}

exports.svg = text => {
  let d = '';
  const m = matrix(text);
  m.forEach((row, r) => row.forEach((v, c) => { if (v) d += `M${c + 4} ${r + 4}h1v1h-1z`; }));
  const n = m.length + 8;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h${n}v${n}H0z"/><path d="${d}"/></svg>`;
};
