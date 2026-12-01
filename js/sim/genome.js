// The genome: a list of continuous genes (0..1). There is no species list and
// no fixed body plans; everything a lineage is and looks like follows from
// these numbers, and they drift and are selected differently on every world.
//
// Save compatibility: genes are stored as arrays in this order. New genes may
// only ever be APPENDED, and old saves get them filled in by fillGenome().
import { clamp01, hashMix, mulberry32 } from './util.js';

export const GENES = [
  // feeding
  { k: 'photo',  grp: 'feed', mut: 0.05, cost: 0.10, init: [0, 1] },   // eats light
  { k: 'hunt',   grp: 'feed', mut: 0.05, cost: 0.15, init: [0, 1] },   // eats other living things
  { k: 'graze',  grp: 'feed', mut: 0.05, cost: 0.08, init: [0, 1] },   // eats producers
  { k: 'filter', grp: 'feed', mut: 0.05, cost: 0.05, init: [0, 1] },   // eats drift and the dead
  { k: 'chemo',  grp: 'feed', mut: 0.05, cost: 0.08, init: [0, 1] },   // eats the planet's chemistry
  // body
  { k: 'size',   grp: 'body', mut: 0.025, cost: 0.30, init: [0, 0.06] },
  { k: 'adhesion', grp: 'body', mut: 0.04, cost: 0.06, init: [0, 0.15] },
  { k: 'signal', grp: 'body', mut: 0.04, cost: 0.06, init: [0, 0.15] },
  { k: 'differ', grp: 'body', mut: 0.03, cost: 0.10, init: [0, 0.05] },
  { k: 'sym',    grp: 'body', mut: 0.03, cost: 0.00, init: [0, 1] },     // radial .. bilateral .. spiralled
  { k: 'segs',   grp: 'body', mut: 0.04, cost: 0.05, init: [0, 0.15] },
  { k: 'limbs',  grp: 'body', mut: 0.04, cost: 0.10, init: [0, 0.05] },
  { k: 'limbLen', grp: 'body', mut: 0.05, cost: 0.04, init: [0, 1] },
  { k: 'grasp',  grp: 'body', mut: 0.03, cost: 0.08, init: [0, 0.02] },
  { k: 'armor',  grp: 'body', mut: 0.04, cost: 0.14, init: [0, 0.15] },
  { k: 'spines', grp: 'body', mut: 0.04, cost: 0.07, init: [0, 0.1] },
  { k: 'toxin',  grp: 'body', mut: 0.04, cost: 0.10, init: [0, 0.15] },
  { k: 'speed',  grp: 'body', mut: 0.04, cost: 0.12, init: [0.1, 0.4] },
  { k: 'motil',  grp: 'body', mut: 0.05, cost: 0.00, init: [0, 1] },     // whip .. hair .. pulse .. crawl
  { k: 'flex',   grp: 'body', mut: 0.04, cost: 0.00, init: [0.5, 1] },   // rigid .. soft
  // senses
  { k: 'sight',  grp: 'sense', mut: 0.04, cost: 0.07, init: [0, 0.15] },
  { k: 'echo',   grp: 'sense', mut: 0.04, cost: 0.07, init: [0, 0.15] },
  { k: 'smell',  grp: 'sense', mut: 0.04, cost: 0.05, init: [0, 0.15] },
  { k: 'electro', grp: 'sense', mut: 0.04, cost: 0.06, init: [0, 0.15] },
  { k: 'heat',   grp: 'sense', mut: 0.04, cost: 0.05, init: [0, 0.15] },
  // where it lives
  { k: 'heatTol', grp: 'home', mut: 0.03, cost: 0.00, init: [0, 1] },    // cold-loving .. heat-loving
  { k: 'depth',  grp: 'home', mut: 0.04, cost: 0.00, init: [0, 1] },     // surface .. deep
  { k: 'land',   grp: 'home', mut: 0.03, cost: 0.06, init: [0, 0] },
  { k: 'flight', grp: 'home', mut: 0.03, cost: 0.12, init: [0, 0] },
  { k: 'burrow', grp: 'home', mut: 0.03, cost: 0.05, init: [0, 0] },
  // life history
  { k: 'fecund', grp: 'life', mut: 0.04, cost: 0.05, init: [0.7, 1] },
  { k: 'lifespan', grp: 'life', mut: 0.03, cost: 0.06, init: [0, 0.1] },
  { k: 'care',   grp: 'life', mut: 0.03, cost: 0.06, init: [0, 0.02] },
  // mind (instincts; individuals vary around these once minds wake)
  { k: 'brain',  grp: 'mind', mut: 0.022, cost: 0.22, init: [0, 0.03] },
  { k: 'social', grp: 'mind', mut: 0.04, cost: 0.04, init: [0, 0.1] },
  { k: 'curio',  grp: 'mind', mut: 0.04, cost: 0.02, init: [0, 0.4] },
  { k: 'aggr',   grp: 'mind', mut: 0.04, cost: 0.02, init: [0, 0.6] },
  { k: 'play',   grp: 'mind', mut: 0.04, cost: 0.01, init: [0, 0.3] },
  // looks (drift freely)
  { k: 'hue',    grp: 'look', mut: 0.03, cost: 0, init: [0, 1] },
  { k: 'hue2',   grp: 'look', mut: 0.03, cost: 0, init: [0, 1] },
  { k: 'pattern', grp: 'look', mut: 0.04, cost: 0, init: [0, 1] },
  { k: 'glow',   grp: 'look', mut: 0.04, cost: 0.01, init: [0, 1] },
  { k: 'transl', grp: 'look', mut: 0.04, cost: 0, init: [0.3, 0.9] },
  { k: 'crest',  grp: 'look', mut: 0.04, cost: 0.01, init: [0, 0.2] },
  { k: 'tail',   grp: 'look', mut: 0.04, cost: 0.01, init: [0, 0.3] },
  // reproduction
  { k: 'sexes',  grp: 'life', mut: 0.01, cost: 0, init: [0, 1] },
];
export const G = Object.fromEntries(GENES.map((g, i) => [g.k, i]));
export const NG = GENES.length;
const FEED = ['photo', 'hunt', 'graze', 'filter', 'chemo'].map((k) => G[k]);

export function fillGenome(arr, salt = 0) {
  if (arr.length >= NG) return arr;
  const r = mulberry32(hashMix('fill', salt, arr.length));
  const out = arr.slice();
  for (let i = arr.length; i < NG; i++) { const [a, b] = GENES[i].init; out.push(a + (b - a) * r()); }
  return out;
}

// the first living cell of a world
export function primordialGenome(rng, planet) {
  const g = GENES.map((d) => d.init[0] + (d.init[1] - d.init[0]) * rng.next());
  // one way of feeding dominates the very first life
  const lead = rng.weighted([planet.light * 1.2, 0.5, 0.15, 0.7, planet.volcanism * 1.4]);
  for (let i = 0; i < FEED.length; i++) g[FEED[i]] = FEED[i] === FEED[lead] ? 0.55 + rng.next() * 0.4 : rng.next() * 0.3;
  g[G.hunt] = Math.min(g[G.hunt], FEED[lead] === G.hunt ? 1 : 0.25);
  g[G.heatTol] = clamp01(planet.temp + rng.gauss() * 0.08);
  const sense = rng.int(5);
  g[G.sight + sense] = 0.15 + rng.next() * 0.15;
  return g;
}

// small random changes; `n` genes are nudged, looks always drift a little
export function mutate(g, rng, scale = 1, n = 3) {
  const out = g.slice();
  for (let i = 0; i < n; i++) {
    const j = rng.int(NG);
    out[j] = clamp01(out[j] + rng.gauss() * GENES[j].mut * scale);
  }
  const lj = G.hue + rng.int(7);
  out[lj] = clamp01(out[lj] + rng.gauss() * GENES[lj].mut * 0.5);
  return out;
}

const W = GENES.map((d) => (d.grp === 'look' ? 0.4 : d.grp === 'mind' ? 0.8 : 1));
export function distance(a, b) {
  let s = 0;
  for (let i = 0; i < NG; i++) { const d = a[i] - b[i]; s += d * d * W[i]; }
  return Math.sqrt(s / NG);
}

// a compact fingerprint used by the universe registry
export function signature(g) {
  const ks = ['photo', 'hunt', 'graze', 'chemo', 'size', 'sym', 'segs', 'limbs', 'armor', 'toxin', 'sight', 'echo', 'heatTol', 'depth', 'hue', 'pattern'];
  return ks.map((k) => Math.round(g[G[k]] * 1000) / 1000);
}
export function sigDistance(a, b) {
  let s = 0;
  for (let i = 0; i < a.length; i++) { const d = a[i] - (b[i] ?? 0); s += d * d; }
  return Math.sqrt(s / a.length);
}

export const gene = (g, k) => g[G[k]];

// ---------------------------------------------------------------- body plan
// Readable features derived from the genes. Used by the simulation (fitness),
// the descriptions and the renderer, so all three always agree.
export function bodyPlan(g) {
  const v = (k) => g[G[k]];
  const multicell = v('adhesion') > 0.5 && v('signal') > 0.4;
  const symmetry = v('sym') < 0.3 ? 'radial' : v('sym') < 0.78 ? 'bilateral' : 'spiral';
  const lengthM = 1e-5 * Math.pow(10, v('size') * 6);       // 10 µm .. 10 m
  const segments = 1 + Math.round(v('segs') * 9);
  const limbsRaw = v('size') > 0.25 ? Math.round(v('limbs') * 10) : 0;
  let limbs = symmetry === 'bilateral' ? limbsRaw - (limbsRaw % 2) : limbsRaw;
  if (limbs === 1) limbs = 0;
  const senses = ['sight', 'echo', 'smell', 'electro', 'heat'].map((k) => [k, v(k)]).sort((a, b) => b[1] - a[1]);
  const feeds = ['photo', 'hunt', 'graze', 'filter', 'chemo'].map((k) => [k, v(k)]).sort((a, b) => b[1] - a[1]);
  const eyes = v('sight') < 0.2 ? 0 : symmetry === 'bilateral' ? 2 + 2 * Math.floor(v('sight') * v('crest') * 3) : 1 + Math.floor(v('sight') * 6);
  const habitat = v('flight') > 0.5 && v('land') > 0.4 ? 'air' : v('land') > 0.5 ? 'land' : v('burrow') > 0.6 ? 'burrow' : 'sea';
  const motility = v('motil') < 0.25 ? 'whip' : v('motil') < 0.5 ? 'hair' : v('motil') < 0.75 ? 'pulse' : 'crawl';
  const sexes = v('sexes') < 0.18 ? 1 : v('sexes') < 0.85 ? 2 : 3;
  return {
    multicell, symmetry, lengthM, segments, limbs, eyes, habitat, motility, sexes,
    manipulators: v('grasp') > 0.45 && (limbs >= 2 || v('flex') > 0.7) ? Math.max(2, Math.round(v('grasp') * 4)) : 0,
    senses: senses.filter(([, x]) => x > 0.25).map(([k]) => k),
    primarySense: senses[0][1] > 0.2 ? senses[0][0] : null,
    diet: feeds[0][0], diet2: feeds[1][1] > 0.35 ? feeds[1][0] : null,
    armored: v('armor') > 0.5, spiny: v('spines') > 0.5, venomous: v('toxin') > 0.55,
    glows: v('glow') > 0.65, winged: v('flight') > 0.35,
  };
}

const DIET = { photo: 'drinks starlight', hunt: 'hunts', graze: 'grazes', filter: 'sifts the drift', chemo: 'feeds on the rocks\' warmth' };
const SENSE = { sight: 'sees', echo: 'hears its way by echoes', smell: 'tastes the water and air', electro: 'feels living sparks', heat: 'feels warmth at a distance' };
const fmtLen = (m) => (m < 1e-3 ? `${Math.round(m * 1e6)} µm` : m < 1 ? `${Math.round(m * 1000)} mm` : `${m.toFixed(1)} m`);

// a short plain description of what the lineage is like now
export function describe(g) {
  const b = bodyPlan(g);
  const parts = [];
  if (!b.multicell) parts.push(`a single ${g[G.flex] > 0.6 ? 'soft' : 'shelled'} cell (${fmtLen(b.lengthM)})`);
  else {
    let body = `${b.symmetry} ${b.segments > 3 ? `${b.segments}-segmented ` : ''}body (${fmtLen(b.lengthM)})`;
    if (b.limbs) body = `${b.limbs}-limbed ${body}`;
    parts.push(`a ${body}`);
  }
  parts.push(`that ${DIET[b.diet]}${b.diet2 ? ` and ${DIET[b.diet2]}` : ''}`);
  if (b.primarySense) parts.push(SENSE[b.primarySense]);
  const def = [b.armored && 'armoured', b.spiny && 'spined', b.venomous && 'venomous', b.glows && 'glowing'].filter(Boolean);
  let s = parts.join(', ');
  if (def.length) s += `; ${def.join(', ')}`;
  if (b.multicell) s += `; lives ${b.habitat === 'sea' ? 'in the sea' : b.habitat === 'land' ? 'on land' : b.habitat === 'air' ? 'on the wing' : 'in burrows'}`;
  if (b.manipulators) s += `; grips with ${b.manipulators} ${b.limbs ? 'hands' : 'tendrils'}`;
  return s.charAt(0).toUpperCase() + s.slice(1);
}
