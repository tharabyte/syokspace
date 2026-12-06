// Builds public/data/exoplanets.json from the NASA Exoplanet Archive "pscomppars" table (CSV).
// Each host is matched to a HYG star at the same spot when there is one, so its planets
// orbit a star you can already fly to; otherwise the host is placed from its own coordinates.
//
//   node scripts/build-exoplanets.mjs <pscomppars.csv>
//
// The CSV comes from:
// https://exoplanetarchive.ipac.caltech.edu/TAP/sync?query=select+pl_name,hostname,ra,dec,sy_dist,pl_orbsmax,pl_rade,pl_orbper,pl_orbeccen,pl_eqt,pl_bmasse,disc_year,discoverymethod,st_teff,st_rad,sy_vmag+from+pscomppars&format=csv
import fs from 'node:fs';

const [, , csvPath] = process.argv;
const root = new URL('..', import.meta.url).pathname;

function parseCsv(text) {
  const rows = [];
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    const out = []; let cur = '', q = false;
    for (const ch of line) {
      if (ch === '"') q = !q;
      else if (ch === ',' && !q) { out.push(cur); cur = ''; }
      else cur += ch;
    }
    out.push(cur);
    rows.push(out);
  }
  return rows;
}

const [head, ...rows] = parseCsv(fs.readFileSync(csvPath, 'utf8'));
const col = Object.fromEntries(head.map((h, i) => [h, i]));
const num = (r, k) => { const v = r[col[k]]; return v === '' || v === undefined ? null : +v; };

const f32 = new Float32Array(fs.readFileSync(root + 'public/data/stars.f32').buffer.slice(0));
const nStars = f32.length / 5;
// unit directions and distances of every HYG star
const dir = new Float32Array(nStars * 3), dist = new Float32Array(nStars);
for (let i = 0; i < nStars; i++) {
  const x = f32[i * 5], y = f32[i * 5 + 1], z = f32[i * 5 + 2];
  const d = Math.hypot(x, y, z) || 1e-9;
  dist[i] = d; dir[i * 3] = x / d; dir[i * 3 + 1] = y / d; dir[i * 3 + 2] = z / d;
}

const rad = (d) => (d * Math.PI) / 180;
const hosts = new Map();
const planets = [];
for (const r of rows) {
  const hostName = r[col.hostname];
  let h = hosts.get(hostName);
  if (!h) {
    const ra = rad(num(r, 'ra')), dec = rad(num(r, 'dec')), d = num(r, 'sy_dist');
    if (d === null) continue;
    h = { name: hostName, ra, dec, d, teff: num(r, 'st_teff'), rad: num(r, 'st_rad'), vmag: num(r, 'sy_vmag'), idx: hosts.size };
    hosts.set(hostName, h);
  }
  planets.push({
    n: r[col.pl_name], h: h.idx,
    a: num(r, 'pl_orbsmax'), r: num(r, 'pl_rade'), p: num(r, 'pl_orbper'), e: num(r, 'pl_orbeccen'),
    t: num(r, 'pl_eqt'), m: num(r, 'pl_bmasse'), y: num(r, 'disc_year'), d: r[col.discoverymethod],
  });
}

// match hosts to HYG: close on the sky and a distance that roughly agrees. Near stars drift
// fastest across the sky (HYG is epoch 2000, the archive newer), so they get more room.
let matched = 0;
const outHosts = [];
for (const h of hosts.values()) {
  const ux = Math.cos(h.dec) * Math.cos(h.ra), uy = Math.sin(h.dec), uz = -Math.cos(h.dec) * Math.sin(h.ra);
  // HYG sometimes lists one star twice: every entry that matches points at the same host
  const cosTol = Math.cos(rad((40 + 400 / Math.max(h.d, 1)) / 3600));
  let best = -1, bestDot = cosTol;
  const also = [];
  for (let i = 0; i < nStars; i++) {
    const dot = ux * dir[i * 3] + uy * dir[i * 3 + 1] + uz * dir[i * 3 + 2];
    if (dot > cosTol && Math.abs(dist[i] - h.d) / h.d < 0.35) {
      also.push(i);
      if (dot > bestDot) { bestDot = dot; best = i; }
    }
  }
  if (best >= 0) matched++;
  const absMag = h.vmag !== null ? h.vmag - 5 * Math.log10(h.d / 10) : 5;
  outHosts.push({
    name: h.name, star: best, also: also.length > 1 ? also.filter((i) => i !== best) : undefined,
    pos: best >= 0 ? undefined : [+(ux * h.d).toFixed(4), +(uy * h.d).toFixed(4), +(uz * h.d).toFixed(4)],
    teff: h.teff, rad: h.rad, absMag: +absMag.toFixed(2),
  });
}

const round = (v, n = 4) => (v === null ? null : +v.toPrecision(n));
const out = {
  source: 'NASA Exoplanet Archive, Planetary Systems Composite Parameters',
  built: new Date().toISOString().slice(0, 10),
  hosts: outHosts,
  planets: planets.map((p) => ({ ...p, a: round(p.a), r: round(p.r), p: round(p.p, 6), e: round(p.e, 3), t: round(p.t), m: round(p.m) })),
};
fs.writeFileSync(root + 'public/data/exoplanets.json', JSON.stringify(out));
console.log(`${planets.length} planets around ${hosts.size} stars; ${matched} hosts matched to HYG stars`);
