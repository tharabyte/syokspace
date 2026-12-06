// Real galaxies with measured positions, for the universe beyond the Milky Way.
//
//   node scripts/build-galaxies.mjs <ungc.tsv> <2mrs.tsv>
//
// ungc.tsv: VizieR J/AJ/145/101 (Updated Nearby Galaxy Catalog, Karachentsev+ 2013),
//           columns Name, RAJ2000, DEJ2000, Dist (Mpc), A26 (kpc), TT, i, b/a, KLum
// 2mrs.tsv: VizieR J/ApJS/199/26/table3 (2MASS Redshift Survey, Huchra+ 2012),
//           columns RAJ2000, DEJ2000 (deg), cz (km/s), Ktmag, Rext (log arcsec), b/a, type
//
// Output (public/data):
//   galaxies.f32   Float32 x7 per galaxy: x, y, z (parsecs from the Sun, three.js axes),
//                  diameter (pc), T-type, axis ratio, absolute K magnitude
//   galaxies.json  names for the galaxies that have one, and the source of each row range
import fs from 'node:fs';
import path from 'node:path';

const [, , ungcPath, mrsPath] = process.argv;
const H0 = 70; // km/s/Mpc, for turning redshift into distance
const out = path.resolve('public/data');

const ALIASES = {
  MESSIER031: 'Andromeda Galaxy',
  MESSIER033: 'Triangulum Galaxy',
  LMC: 'Large Magellanic Cloud',
  SMC: 'Small Magellanic Cloud',
  NGC5194: 'Whirlpool Galaxy',
  NGC4594: 'Sombrero Galaxy',
  NGC5128: 'Centaurus A',
  NGC3031: "Bode's Galaxy",
  NGC3034: 'Cigar Galaxy',
  NGC5457: 'Pinwheel Galaxy',
  NGC0253: 'Sculptor Galaxy',
  NGC4826: 'Black Eye Galaxy',
  NGC4258: 'Messier 106',
  NGC0300: 'NGC 300',
  NGC0055: 'NGC 55',
  NGC6822: "Barnard's Galaxy",
  NGC0205: 'Messier 110',
  NGC0221: 'Messier 32',
  IC0342: 'Hidden Galaxy',
  NGC5236: 'Southern Pinwheel',
  NGC2403: 'NGC 2403',
  NGC4736: 'Cat\'s Eye Galaxy',
  NGC5055: 'Sunflower Galaxy',
  NGC4449: 'NGC 4449',
  WLM: 'Wolf–Lundmark–Melotte',
};

const deg = Math.PI / 180;
function toThree(raDeg, decDeg, distPc) {
  const ra = raDeg * deg, dec = decDeg * deg;
  const x = Math.cos(dec) * Math.cos(ra), y = Math.cos(dec) * Math.sin(ra), z = Math.sin(dec);
  return [x * distPc, z * distPc, -y * distPc];
}
const hms = (s) => { const [h, m, x] = s.trim().split(/\s+/).map(Number); return (h + m / 60 + x / 3600) * 15; };
const dms = (s) => { const t = s.trim(); const sign = t.startsWith('-') ? -1 : 1; const [d, m, x] = t.replace(/^[+-]/, '').split(/\s+/).map(Number); return sign * (d + m / 60 + x / 3600); };

function rows(file) {
  return fs.readFileSync(file, 'utf8').split('\n')
    .filter((l) => l && !l.startsWith('#') && /^[ A-Za-z0-9+-]/.test(l) && !l.startsWith('---'))
    .map((l) => l.split('\t'));
}

const gal = [];
const names = {};

// Nearby galaxies: real distances out to ~11 Mpc.
const u = rows(ungcPath);
const uh = u[0].map((h) => h.trim());
const ui = Object.fromEntries(uh.map((h, i) => [h, i]));
for (const r of u.slice(2)) {
  const name = r[ui.Name]?.trim();
  const dist = +r[ui.Dist];
  if (!name || !(dist > 0)) continue;
  const [x, y, z] = toThree(hms(r[ui.RAJ2000]), dms(r[ui.DEJ2000]), dist * 1e6);
  const diam = (+r[ui.A26] || 2) * 1000;
  const tt = r[ui.TT].trim() === '' ? 5 : +r[ui.TT];
  const ba = +r[ui['b/a']] || 0.7;
  const kl = +r[ui.KLum];
  const absK = Number.isFinite(kl) && kl > 0 ? 3.28 - 2.5 * kl : -16;
  names[gal.length] = ALIASES[name] ?? name.replace(/^(NGC|UGC|IC|ESO|PGC)0*(\d)/, '$1 $2');
  gal.push([x, y, z, diam, tt, ba, absK]);
}
const ungcCount = gal.length;

// 2MASS Redshift Survey: ~44k bright galaxies; distance from redshift. Skip the
// nearby volume the UNGC already covers with better distances.
let mrsCount = 0;
if (mrsPath && fs.existsSync(mrsPath)) {
  const m = rows(mrsPath);
  const mh = m[0].map((h) => h.trim());
  const mi = Object.fromEntries(mh.map((h, i) => [h, i]));
  for (const r of m.slice(2)) {
    const cz = +r[mi.cz];
    if (!(cz > 900)) continue;
    const D = cz / H0; // Mpc
    const ra = +r[mi.RAJ2000], dec = +r[mi.DEJ2000];
    if (!Number.isFinite(ra) || !Number.isFinite(dec)) continue;
    const [x, y, z] = toThree(ra, dec, D * 1e6);
    const rext = +r[mi.Rext];
    const theta = (Number.isFinite(rext) ? 2 * Math.pow(10, rext) : 40) / 206265; // radians
    const diam = Math.max(3000, theta * D * 1e6);
    const t = parseInt((r[mi.type] || '').trim(), 10);
    const tt = Number.isFinite(t) && t > -7 && t < 12 ? t : 3;
    const ba = +r[mi['b/a']] || 0.7;
    const k = +r[mi.Ktmag];
    const absK = Number.isFinite(k) ? k - 5 * Math.log10(D * 1e6 / 10) : -22;
    gal.push([x, y, z, diam, tt, ba, absK]);
    mrsCount++;
  }
}

const f32 = new Float32Array(gal.length * 7);
gal.forEach((g, i) => f32.set(g, i * 7));
fs.writeFileSync(path.join(out, 'galaxies.f32'), Buffer.from(f32.buffer));
fs.writeFileSync(path.join(out, 'galaxies.json'), JSON.stringify({ count: gal.length, ungc: ungcCount, mrs: mrsCount, names }));
console.log(`galaxies ${gal.length} (UNGC ${ungcCount}, 2MRS ${mrsCount}), named ${Object.keys(names).length}`);
