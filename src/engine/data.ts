export interface NamedStar {
  i: number;
  p?: string;
  bf?: string;
  con?: string;
  m: number;
  sp?: string;
  lum?: number;
}

export interface StarData {
  count: number;
  sol: number;
  /** x, y, z, absMag, ci per star */
  f32: Float32Array;
  ids: Uint32Array;
  spect: Uint8Array;
  names: NamedStar[];
  byIndex: Map<number, NamedStar>;
  constellations: Record<string, string>;
  lines: number[];
}

async function bin(url: string, onBytes: (n: number) => void): Promise<ArrayBuffer> {
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`Could not load ${url}`);
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    total += value.length;
    onBytes(value.length);
  }
  const out = new Uint8Array(total);
  let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  return out.buffer;
}

export async function loadStars(onProgress: (fraction: number) => void): Promise<StarData> {
  const base = import.meta.env.BASE_URL + 'data/';
  const meta = await (await fetch(base + 'meta.json')).json();
  const expected = meta.count * (20 + 8 + 1);
  let got = 0;
  const tick = (n: number) => { got += n; onProgress(Math.min(1, got / expected)); };
  const [f32, ids, spect, names] = await Promise.all([
    bin(base + 'stars.f32', tick),
    bin(base + 'ids.u32', tick),
    bin(base + 'spect.u8', tick),
    fetch(base + 'names.json').then((r) => r.json() as Promise<NamedStar[]>),
  ]);
  return {
    count: meta.count,
    sol: meta.sol,
    f32: new Float32Array(f32),
    ids: new Uint32Array(ids),
    spect: new Uint8Array(spect),
    names,
    byIndex: new Map(names.map((n) => [n.i, n])),
    constellations: meta.constellations,
    lines: meta.lines,
  };
}

const GREEK: Record<string, string> = {
  Alp: 'α', Bet: 'β', Gam: 'γ', Del: 'δ', Eps: 'ε', Zet: 'ζ', Eta: 'η', The: 'θ', Iot: 'ι', Kap: 'κ', Lam: 'λ',
  Mu: 'μ', Nu: 'ν', Xi: 'ξ', Omi: 'ο', Pi: 'π', Rho: 'ρ', Sig: 'σ', Tau: 'τ', Ups: 'υ', Phi: 'φ', Chi: 'χ', Psi: 'ψ', Ome: 'ω',
};

/** "21Alp Ori" -> "α Ori"; "58    Ori" -> "58 Ori" */
export function prettyBayer(bf?: string): string | undefined {
  if (!bf) return undefined;
  const m = bf.trim().match(/^(\d+)?\s*([A-Z][a-z]{1,2})?(\d)?\s+([A-Z][A-Za-z]{2})$/);
  if (!m) return bf.replace(/\s+/g, ' ');
  const [, flam, greek, sup, con] = m;
  if (greek && GREEK[greek]) return `${GREEK[greek]}${sup ? sup : ''} ${con}`;
  return `${flam} ${con}`;
}

export const PC_TO_LY = 3.26156;
