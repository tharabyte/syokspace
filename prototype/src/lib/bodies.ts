import { describeClass, bvToCss } from '../engine/color';
import { PC_TO_LY, prettyBayer } from '../engine/data';
import type { Universe, Body } from '../universe/Universe';
import { galaxyKind } from '../universe/galaxy';
import { TYPE_TEXT, type PlanetBody } from '../universe/systems';

export interface Fact { label: string; value: string }

export interface BodyInfo {
  key: string;
  kind: 'star' | 'galaxy' | 'planet' | 'station';
  /** planets: the star they orbit, for a link back */
  host?: { key: string; name: string };
  name: string;
  eyebrow: string;
  designation?: string;
  real: boolean;
  source: string;
  facts: Fact[];
  color: string;
  isSun: boolean;
}

/** Distances from AU up to billions of light years. Input in parsecs. */
export function formatDistance(pc: number): string {
  const ly = pc * PC_TO_LY;
  const km = pc * 3.0856776e13;
  if (km < 7.5e6) return `${km < 1000 ? Math.round(km) : km < 1e6 ? `${Math.round(km / 1000).toLocaleString()} thousand` : `${(km / 1e6).toFixed(1)} million`} km`;
  if (ly < 0.01) { const au = ly * 63241; return `${au < 10 ? au.toFixed(1) : Math.round(au).toLocaleString()} AU`; }
  if (ly < 10) return `${ly.toFixed(2)} ly`;
  if (ly < 1000) return `${ly < 100 ? ly.toFixed(1) : Math.round(ly)} ly`;
  if (ly < 1e6) return `${(ly / 1e3).toFixed(ly < 1e4 ? 2 : ly < 1e5 ? 1 : 0)} thousand ly`;
  if (ly < 1e9) return `${(ly / 1e6).toFixed(ly < 1e7 ? 2 : ly < 1e8 ? 1 : 0)} million ly`;
  return `${(ly / 1e9).toFixed(2)} billion ly`;
}

/** Speed in pc/s, shown as multiples of light speed or light years per second. */
export function formatSpeed(pcs: number): string {
  if (pcs <= 0) return 'Holding still';
  const c = pcs * 1.0293e8;
  if (c < 1) return `${(c * 299792).toLocaleString(undefined, { maximumFractionDigits: 0 })} km/s`;
  const lys = pcs * PC_TO_LY;
  if (lys < 0.1) return `${c < 100 ? c.toFixed(0) : Math.round(c).toLocaleString()} × light`;
  if (lys < 1000) return `${lys < 10 ? lys.toFixed(1) : Math.round(lys)} ly/s`;
  if (lys < 1e6) return `${(lys / 1e3).toFixed(lys < 1e4 ? 1 : 0)} thousand ly/s`;
  if (lys < 1e9) return `${(lys / 1e6).toFixed(lys < 1e7 ? 1 : 0)} million ly/s`;
  return `${(lys / 1e9).toFixed(1)} billion ly/s`;
}

export function formatLum(l: number): string {
  if (l >= 1000) return `${Math.round(l).toLocaleString()}×`;
  if (l >= 10) return `${l.toFixed(0)}×`;
  if (l >= 0.1) return `${l.toFixed(2)}×`;
  return `${l.toPrecision(2)}×`;
}

const GALAXY_TYPE = { elliptical: 'Elliptical', lenticular: 'Lenticular', spiral: 'Spiral', irregular: 'Irregular dwarf' };

function formatYear(days: number) {
  if (days < 2) return `${(days * 24).toFixed(0)} hours`;
  if (days < 400) return `${days < 10 ? days.toFixed(1) : Math.round(days)} days`;
  return `${(days / 365.25).toFixed(days < 3650 ? 1 : 0)} years`;
}

function planetInfo(b: PlanetBody): BodyInfo {
  const d = b.def;
  const size = b.earthRadii < 0.95 || b.earthRadii > 1.05 ? `${b.earthRadii < 10 ? b.earthRadii.toFixed(b.earthRadii < 1 ? 2 : 1) : Math.round(b.earthRadii)}× Earth` : 'Same as Earth';
  const temp = b.temp !== null ? `about ${Math.round(b.temp - 273)} °C` : '';
  const host = { key: b.host, name: b.hostName };
  if (b.source === 'solar') {
    return {
      key: b.key, kind: 'planet', name: b.name, isSun: false, host,
      eyebrow: b.def!.id === 'moon' ? "Earth's moon" : `${d!.kind} · Solar System`,
      real: true,
      source: `Real, at its position for today from NASA JPL orbital elements. Planets are places to visit; notes go on stars and galaxies.`,
      color: d!.color,
      facts: [
        { label: b.def!.id === 'moon' ? 'From Earth' : 'From the Sun', value: b.def!.id === 'moon' ? '384 thousand km' : `${b.a.toFixed(b.a < 2 ? 2 : 1)} AU` },
        { label: 'Size', value: size },
        { label: 'Day', value: d!.dayText },
        { label: b.def!.id === 'moon' ? 'Moons' : 'Year', value: b.def!.id === 'moon' ? 'None' : d!.year },
      ],
    };
  }
  const real = b.source === 'exoplanet';
  return {
    key: b.key, kind: 'planet', name: b.name, isSun: false, host,
    eyebrow: `${real ? 'Exoplanet' : 'Generated planet'} · ${TYPE_TEXT[b.type]}`,
    real,
    source: real
      ? `Real planet, from the NASA Exoplanet Archive${b.discovered ? `, found in ${b.discovered.year} by ${b.discovered.method.toLowerCase()}` : ''}. Its size and orbit are measured; how it looks here is our guess. Planets are places to visit; notes go on stars and galaxies.`
      : `Not in any catalogue. syokspace made this planet from its star, so it is always here. Planets are places to visit; notes go on stars and galaxies.`,
    color: '#9fb6d8',
    facts: [
      { label: 'From its star', value: `${b.a < 0.1 ? b.a.toFixed(3) : b.a.toFixed(b.a < 10 ? 2 : 1)} AU` },
      { label: 'Size', value: size },
      { label: 'Year', value: b.period ? formatYear(b.period) : 'Unknown' },
      { label: 'Surface', value: temp || TYPE_TEXT[b.type] },
    ],
  };
}

export function bodyInfo(u: Universe, b: Body): BodyInfo {
  if (b.kind === 'planet') return planetInfo(b);
  if (b.kind === 'station') {
    const host = u.body(b.host);
    return {
      key: b.key, kind: 'station', name: b.name, isSun: false, eyebrow: 'Station', real: false,
      host: host ? { key: host.key, name: host.name } : undefined,
      source: 'Built by the people who live here.', facts: [], color: '#bcd0ff',
    };
  }
  const fromSun = b.pos.length();
  if (b.kind === 'star') {
    const isSun = !!b.isSun;
    const app = b.absMag + 5 * Math.log10(Math.max(fromSun, 1e-9)) - 5;
    const n = b.real ? u.stars.byIndex.get(+b.key.slice(2)) : undefined;
    const seen = n?.m ?? app;
    const galaxy = b.galaxy === 'mw' ? 'the Milky Way' : u.body(b.galaxy)?.name ?? 'its galaxy';
    return {
      key: b.key, kind: 'star', name: b.name, isSun,
      eyebrow: isSun ? 'Our star' : b.real ? b.constellation ?? 'Uncharted' : b.galaxy === 'mw' ? 'Generated star · Milky Way' : `Generated star · ${u.body(b.galaxy)?.name ?? 'another galaxy'}`,
      designation: b.designation,
      real: b.real,
      source: b.real
        ? 'Real star, from the HYG catalogue (Hipparcos, Yale, Gliese).'
        : `Not in any catalogue. syokspace made this star from the measured shape of ${galaxy}. It is always in the same place, so notes left here stay.`,
      color: isSun ? '#fff3d6' : bvToCss(b.ci),
      facts: [
        { label: 'From the Sun', value: isSun ? 'Home' : formatDistance(fromSun) },
        { label: 'Type', value: isSun ? 'Yellow dwarf (G2)' : describeClass(b.cls) },
        { label: 'Brightness', value: isSun ? '1× (by definition)' : `${formatLum(b.lum)} the Sun` },
        { label: 'Seen from Earth', value: isSun ? 'Daylight' : seen <= 6 ? `Naked eye, ${seen.toFixed(1)}` : seen <= 30 ? `Telescope, ${seen.toFixed(1)}` : 'Too far to see' },
      ],
    };
  }
  const kind = galaxyKind(b.type);
  const isMw = b.key === 'mw';
  const ungc = b.key.startsWith('r:') && +b.key.slice(2) < u.cat.ungc;
  const appK = b.absK + 5 * Math.log10(Math.max(fromSun, 10) / 10);
  const nakedEye = ['Andromeda Galaxy', 'Large Magellanic Cloud', 'Small Magellanic Cloud', 'Triangulum Galaxy'].includes(b.name);
  return {
    key: b.key, kind: 'galaxy', name: b.name, isSun: false,
    eyebrow: isMw ? 'Our galaxy' : b.real ? `${GALAXY_TYPE[kind]} galaxy` : `Generated ${GALAXY_TYPE[kind].toLowerCase()} galaxy`,
    real: b.real,
    source: isMw
      ? 'Our galaxy. Its shape here is a model built from measurements: a barred spiral about 100,000 light years across.'
      : !b.real
        ? 'Beyond the surveys. syokspace generated this galaxy along a model of the cosmic web. It is always in the same place.'
        : ungc
          ? 'Real galaxy, with a measured distance (Updated Nearby Galaxy Catalogue).'
          : 'Real galaxy from the 2MASS Redshift Survey. Its distance comes from how fast it moves away from us.',
    color: kind === 'elliptical' || kind === 'lenticular' ? '#ffd9a8' : '#bcd0ff',
    facts: [
      { label: 'From the Sun', value: isMw ? '26 thousand ly to the centre' : formatDistance(fromSun) },
      { label: 'Type', value: isMw ? 'Barred spiral' : GALAXY_TYPE[kind] },
      { label: 'Across', value: formatDistance(b.diameter) },
      { label: 'Seen from Earth', value: isMw ? 'The band across the sky' : nakedEye ? 'Naked eye, dark skies' : appK < 9 ? 'Small telescope' : 'Large telescope' },
    ],
  };
}

export interface SearchHit { key: string; name: string; sub: string }

export function buildSearch(u: Universe) {
  const d = u.stars;
  const items: { key: string; name: string; sub: string; hay: string; rank: number }[] = [];
  for (const n of d.names) {
    const s = u.realStar(n.i);
    const bayer = prettyBayer(n.bf);
    const con = n.con ? d.constellations[n.con] ?? n.con : '';
    items.push({
      key: s.key, name: s.name,
      sub: [bayer !== s.name ? bayer : '', con].filter(Boolean).join(' · '),
      hay: [s.name, n.p, bayer, n.bf, con, d.ids[n.i * 2] ? `hip ${d.ids[n.i * 2]}` : ''].join(' ').toLowerCase(),
      rank: (n.p ? 0 : 10) + n.m,
    });
  }
  items.push({ key: 'mw', name: 'Milky Way', sub: 'Our galaxy', hay: 'milky way galaxy home', rank: -20 });
  for (const p of u.system(`h:${d.sol}`)) items.push({ key: p.key, name: p.name, sub: p.def?.id === 'moon' ? "Earth's moon" : p.def?.dwarf ? 'Dwarf planet · Solar System' : 'Planet · Solar System', hay: `${p.name} planet`.toLowerCase(), rank: -25 });
  if (u.exo) u.exo.planets.forEach((p, i) => items.push({ key: `pl:x:${i}`, name: p.n, sub: `Exoplanet · ${u.exo!.hosts[p.h].name}`, hay: `${p.n} ${u.exo!.hosts[p.h].name} exoplanet`.toLowerCase(), rank: 8 }));
  for (const [i, name] of Object.entries(u.cat.names)) {
    const famous = !/^(NGC|UGC|IC|ESO|PGC|KK|KKH|KKs|DDO|AGC|LV|dw|HIPASS|SDSS|Cas|BTS|LeG|And|FM|Sc|SMDG|JKB|d0|BK|HS|HIZSS|KDG|MCG|LSBC|CGCG|GR)/i.test(name);
    items.push({
      key: `r:${i}`, name, sub: 'Galaxy', hay: `${name} galaxy`.toLowerCase(), rank: famous ? -10 : 5,
    });
  }
  return (q: string): SearchHit[] => {
    const s = q.trim().toLowerCase();
    if (!s) return [];
    const hipMatch = s.match(/^hip\s*(\d+)$/);
    if (hipMatch) {
      const h = +hipMatch[1];
      for (let i = 0; i < d.count; i++) if (d.ids[i * 2] === h) { const st = u.realStar(i); return [{ key: st.key, name: st.name, sub: `HIP ${h}` }]; }
      return [];
    }
    return items
      .filter((it) => it.hay.includes(s))
      .sort((a, b) => Number(b.name.toLowerCase().startsWith(s)) - Number(a.name.toLowerCase().startsWith(s)) || a.rank - b.rank)
      .slice(0, 8);
  };
}

/** Name lookup for deep links and the sample notes: proper star names and galaxy names. */
export function nameIndex(u: Universe) {
  const m = new Map<string, string>();
  for (const n of u.stars.names) if (n.p) m.set(n.p.toLowerCase(), `h:${n.i}`);
  m.set('sun', `h:${u.stars.sol}`);
  for (const [i, name] of Object.entries(u.cat.names)) if (!m.has(name.toLowerCase())) m.set(name.toLowerCase(), `r:${i}`);
  m.set('milky way', 'mw');
  for (const p of u.system(`h:${u.stars.sol}`)) m.set(p.name.toLowerCase(), p.key);
  u.exo?.planets.forEach((p, i) => { if (!m.has(p.n.toLowerCase())) m.set(p.n.toLowerCase(), `pl:x:${i}`); });
  u.exo?.hosts.forEach((h, i) => { if (h.star < 0 && !m.has(h.name.toLowerCase())) m.set(h.name.toLowerCase(), `x:${i}`); });
  return (name: string) => m.get(name.trim().toLowerCase());
}
