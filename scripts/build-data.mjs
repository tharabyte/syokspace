// Turns the raw HYG star catalogue and Stellarium constellation lines into
// compact files the browser can load fast.
//
//   node scripts/build-data.mjs <hyg.csv> <stellarium-modern-index.json>
//
// Output (public/data):
//   stars.f32    Float32 x5 per star: x, y, z (parsecs, three.js axes), absolute magnitude, colour index
//   ids.u32      Uint32 x2 per star: HIP, HD (0 = none)
//   spect.u8     spectral class byte: 0..6 = O B A F G K M, 7 = white dwarf, 255 = unknown
//   names.json   named stars: index, proper name, Bayer/Flamsteed, constellation, apparent magnitude
//   meta.json    constellations (abbr -> name), line segments, star count, Sol index
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';

const [, , hygPath, conPath] = process.argv;
if (!hygPath || !conPath) {
  console.error('usage: node scripts/build-data.mjs <hyg.csv> <modern-index.json>');
  process.exit(1);
}
const out = path.resolve('public/data');
fs.mkdirSync(out, { recursive: true });

function parseLine(line) {
  const cells = [];
  let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) {
      if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') q = false;
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === ',') { cells.push(cur); cur = ''; }
    else cur += c;
  }
  cells.push(cur);
  return cells;
}

const KEEP = ['hip', 'hd', 'proper', 'bf', 'con', 'mag', 'absmag', 'ci', 'x', 'y', 'z', 'spect', 'lum'];

// Stream the CSV: the current HYG release is large.
let col = null;
const stars = [];
const rl = readline.createInterface({ input: fs.createReadStream(hygPath), crlfDelay: Infinity });
for await (const line of rl) {
  if (!line) continue;
  if (!col) {
    col = Object.fromEntries(parseLine(line).map((h, i) => [h.trim(), i]));
    for (const k of [...KEEP, 'dist']) if (!(k in col)) throw new Error('missing column ' + k);
    continue;
  }
  const raw = parseLine(line);
  const dist = +raw[col.dist];
  if (!(dist >= 0) || dist >= 100000) continue; // HYG uses 100000 for unknown distance
  const s = {};
  for (const k of KEEP) s[k] = (raw[col[k]] ?? '').trim();
  stars.push(s);
}

const N = stars.length;
const f32 = new Float32Array(N * 5);
const u32 = new Uint32Array(N * 2);
const u8 = new Uint8Array(N);
const names = [];
const hipToIndex = new Map();
let sol = -1;
const CLASSES = 'OBAFGKM';

stars.forEach((s, i) => {
  // Equatorial (x to vernal equinox, z to north celestial pole) -> three.js (y up). A pure rotation.
  f32[i * 5] = +s.x;
  f32[i * 5 + 1] = +s.z;
  f32[i * 5 + 2] = -s.y;
  f32[i * 5 + 3] = +s.absmag;
  const ci = s.ci === '' ? 0.65 : +s.ci;
  f32[i * 5 + 4] = Number.isFinite(ci) ? ci : 0.65;
  const hip = s.hip ? +s.hip : 0;
  u32[i * 2] = hip;
  u32[i * 2 + 1] = s.hd ? +s.hd : 0;
  if (hip) hipToIndex.set(hip, i);
  const sp = s.spect;
  const k = sp.startsWith('D') ? 7 : CLASSES.indexOf(sp.replace(/^(sd|d|g|c)/, '')[0] ?? '');
  u8[i] = k >= 0 ? k : 255;
  if (s.proper === 'Sol') sol = i;
  if (s.proper || (s.bf && +s.mag < 5.5)) {
    names.push({
      i,
      p: s.proper || undefined,
      bf: s.bf || undefined,
      con: s.con || undefined,
      m: Math.round(+s.mag * 100) / 100,
      sp: sp || undefined,
      lum: s.lum ? Math.round(+s.lum * 1000) / 1000 : undefined,
    });
  }
});

const con = JSON.parse(fs.readFileSync(conPath, 'utf8')).constellations;
const conNames = {};
const segs = [];
for (const k of con) {
  const abbr = k.id.split(' ').pop();
  conNames[abbr] = k.common_name?.native ?? abbr;
  for (const line of k.lines) {
    for (let j = 0; j < line.length - 1; j++) {
      const a = hipToIndex.get(+line[j]), b = hipToIndex.get(+line[j + 1]);
      if (a !== undefined && b !== undefined) segs.push(a, b);
    }
  }
}

fs.writeFileSync(path.join(out, 'stars.f32'), Buffer.from(f32.buffer));
fs.writeFileSync(path.join(out, 'ids.u32'), Buffer.from(u32.buffer));
fs.writeFileSync(path.join(out, 'spect.u8'), Buffer.from(u8.buffer));
fs.writeFileSync(path.join(out, 'names.json'), JSON.stringify(names));
fs.writeFileSync(path.join(out, 'meta.json'), JSON.stringify({ count: N, sol, constellations: conNames, lines: segs }));
console.log(`stars ${N}, named ${names.length}, sol ${sol}, line segments ${segs.length / 2}`);
