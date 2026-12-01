// The living world before minds: lineages competing, hunting, sharing out the
// light and the planet's warmth. Each lineage is a mean genome plus a biomass.
// Every generation each lineage "tries" small random changes and keeps those
// that would do better in the ecology as it is right now, so what evolves
// depends on the planet, on the neighbours, and on everything that came before.
import { G, NG, mutate, distance, describe, bodyPlan, primordialGenome } from './genome.js';
import { clamp, clamp01 } from './util.js';
import { MAX_SPECIES, STAGE_INDEX, STAGES, DAY } from './constants.js';
import { harmPeople } from './people.js';

const ZONES = ['surface', 'deep', 'land', 'air'];

// ------------------------------------------------------------------ traits
function traits(g, w) {
  const v = (k) => g[G[k]];
  const p = w.planet;
  const multi = v('adhesion') > 0.5 && v('signal') > 0.4;
  // a lone cell can't grow big: size needs cells that stick, talk and specialise
  const hold = 0.05 + 0.25 * (v('adhesion') + v('signal')) + 0.5 * v('adhesion') * v('signal') + (multi ? 0.6 * v('differ') : 0);
  const big = Math.min(v('size'), hold);
  // only bodies with some size can leave the water
  const landW = big > 0.18 ? v('land') : v('land') * big * 3;
  const airW = landW * v('flight') * (big < 0.75 ? 1 : 0.3);
  const sea = 1 - landW;
  const hab = [sea * (1 - v('depth')), sea * v('depth'), landW - airW, airW];
  // senses work better or worse depending on the world
  const sense = Math.max(
    v('sight') * (0.4 + p.light * 0.6),
    v('echo') * (0.5 + p.atmos * 0.3 + sea * 0.3),
    v('smell') * 0.8,
    v('electro') * (0.3 + sea * 0.7),
    v('heat') * (1.1 - p.light * 0.5));
  const att = 0.35 * v('speed') + 0.35 * sense + 0.3 * v('brain') + 0.2 * v('social') + 0.2 * v('grasp') * v('brain');
  const def = 0.35 * v('speed') + 0.4 * v('armor') + 0.5 * v('toxin') + 0.3 * v('spines') + (multi ? 0.1 : 0.4 * v('adhesion'))
    + 0.3 * v('burrow') + 0.2 * sense + 0.25 * v('brain') + 0.2 * v('social');
  // a jack of all trades feeds less well at each: feeding modes compete
  let fsum = 0.05;
  for (const k of FEEDS) fsum += v(k);
  const fe = {};
  for (const k of FEEDS) fe[k] = v(k) * Math.pow(v(k) / fsum, 1.5);
  const autoness = clamp01((fe.photo + fe.chemo) / Math.max(0.05, fe.photo + fe.chemo + fe.hunt + fe.graze + fe.filter));
  // every part costs upkeep, more than proportionally as it grows
  let upkeep = 0;
  for (let i = 0; i < NG; i++) if (i !== G.size) upkeep += g[i] * g[i] * COST[i];
  upkeep = upkeep * 0.5 + v('size') * v('size') * SIZE_COST * (1.3 - w.s.climate.o2);
  // bigger bodies shade out, out-reach and out-last smaller ones
  return { g, multi, big, hab, sense, att, def, autoness, upkeep, landW, fe, w: 1 + big };
}
export const TUNE = { size: 0.35 };
let SIZE_COST = 0.15;
let BODY_GAIN = 2;
// how quickly lineages change in each stage (tuned for the month-long arc)
const EVO = [1, 0.6, 0.2, 0.3, 0.3, 0.3, 0.3];
// the story's own lineage is watched most closely, so we see more of its changes
const FOCAL_TRIES = [4, 2, 2, 2, 2, 2, 2];
export function setTune(k, v) { if (k === 'size') SIZE_COST = v; else if (k === 'body') BODY_GAIN = v; else if (k.startsWith('evo')) EVO[+k.slice(3)] = v; else if (k.startsWith('tries')) FOCAL_TRIES[+k.slice(5)] = v; }
const FEEDS = ['photo', 'hunt', 'graze', 'filter', 'chemo'];
import { GENES } from './genome.js';
const COST = GENES.map((d) => d.cost);

function catchRate(A, B) {
  const ds = A.big - B.big;
  let sizeOK = ds >= -0.05 ? 1 : Math.exp((ds + 0.05) * 20);
  if (ds > 0.35) sizeOK *= Math.exp(-(ds - 0.35) * 4);
  let ov = 0;
  for (let z = 0; z < 4; z++) ov += Math.min(A.hab[z], B.hab[z]);
  const x = (A.att - B.def + ds * 0.8) * 4;
  return sizeOK * ov / (1 + Math.exp(-x));
}
function eatPref(A, B) {
  return 1.6 * (A.fe.graze * B.autoness + A.fe.hunt * (1 - B.autoness * 0.5));
}

// ---------------------------------------------------------------- the ecology
function autoPotFor(t, w) {
  const p = w.planet, c = w.s.climate;
  const light = p.light * c.light, chem = p.volcanism * c.chem;
  return [light * t.fe.photo + chem * 0.3 * t.fe.chemo, light * 0.12 * t.fe.photo + chem * t.fe.chemo, light * t.fe.photo + chem * 0.2 * t.fe.chemo, light * t.fe.photo].map((x) => x * t.w);
}

function context(w, alive, T) {
  const p = w.planet, c = w.s.climate;
  const light = p.light * c.light, chem = p.volcanism * c.chem;
  const landOpen = w.surf.landShare;
  const caps = [700 * light * p.ocean, 320 * chem * p.ocean + 40, 700 * light * landOpen, 0];
  const autoPot = T.map((t) => autoPotFor(t, w));
  const demand = [0, 0, 0, 0];
  let total = 0, filterDemand = 0;
  alive.forEach((sp, i) => {
    for (let z = 0; z < 4; z++) demand[z] += sp.bio * T[i].hab[z] * autoPot[i][z];
    total += sp.bio;
    filterDemand += sp.bio * T[i].fe.filter;
  });
  const share = demand.map((d, z) => (d > 0 ? Math.min(1, caps[z] / d) : 1));
  // the drift is what producers make and others shed: it can't feed itself
  let prod = 0;
  for (let z = 0; z < 4; z++) prod += Math.min(caps[z], demand[z]);
  const drift = 0.18 * prod + 8;
  const filterShare = filterDemand > 0 ? Math.min(1, drift / filterDemand) : 1;
  // predation pressure on every lineage
  const n = alive.length;
  const eat = [];
  const D = new Array(n).fill(0);
  for (let i = 0; i < n; i++) {
    eat.push(new Array(n).fill(0));
    for (let j = 0; j < n; j++) {
      if (i === j) continue;
      const e = eatPref(T[i], T[j]) * catchRate(T[i], T[j]);
      eat[i][j] = e;
      D[j] += e * alive[i].bio * 0.5;
    }
  }
  const take = alive.map((sp, j) => (D[j] > 0 ? 0.35 * sp.bio * D[j] / (D[j] + sp.bio) : 0));
  // minds pay off in a crowded, changing world full of large animals
  let bigs = 0, onLand = 0;
  for (const t of T) { if (t.big > 0.3) bigs++; if (t.landW > 0.5) onLand = 1; }
  // the world keeps changing over the ages: drifting continents, new coasts,
  // shifting seas. The longer life stays as it is, the more room opens up
  // for something larger (in Drift and Bonding) or cleverer (in Bodies).
  const st = w.s.stage, inStage = (w.s.time - (w.s.stageAt[st] ?? 0)) / DAY;
  const press = st <= STAGE_INDEX.bodies ? clamp(inStage / STAGES[st].target - 0.5, 0, 4) : 0;
  const complexity = 0.1 + n * 0.02 + bigs * 0.05 + onLand * 0.1 + c.variability + (st === STAGE_INDEX.bodies ? press * 0.15 : 0);
  const bodyGain = BODY_GAIN + (st < STAGE_INDEX.bodies ? press * 0.8 : 0);
  return { bodyGain, press: st === STAGE_INDEX.bodies ? press : 0, autoPot, share, filterShare, eat, D, take, complexity, n, total };
}

// per-biomass growth rate of genome `g` (traits t) in the ecology, as lineage i
function rate(w, t, i, alive, T, ctx, isMutant) {
  const g = t.g, s = w.s;
  let auto = 0;
  const pots = isMutant ? autoPotFor(t, w) : ctx.autoPot[i];
  for (let z = 0; z < 4; z++) auto += t.hab[z] * pots[z] * ctx.share[z];
  const filt = t.fe.filter * ctx.filterShare * (1 - t.big * 0.3) * 0.6;
  let hunt = 0, threat = 0;
  const bi = alive[i].bio;
  for (let j = 0; j < ctx.n; j++) {
    if (j === i) continue;
    const e = isMutant ? eatPref(t, T[j]) * catchRate(t, T[j]) : ctx.eat[i][j];
    if (e > 0 && ctx.D[j] > 0) {
      const mine = e * bi * 0.5;
      const Dj = isMutant ? ctx.D[j] - ctx.eat[i][j] * bi * 0.5 + mine : ctx.D[j];
      hunt += (ctx.take[j] * mine / Math.max(1e-6, Dj)) * 0.45 / Math.max(1e-6, bi);
    }
    const ein = isMutant ? eatPref(T[j], t) * catchRate(T[j], t) : ctx.eat[j][i];
    threat += ein * alive[j].bio * 0.5;
  }
  const loss = threat > 0 ? 0.35 * threat / (threat + bi) : 0;
  const v = (k) => g[G[k]];
  // temperature, gravity and the dry land all have their say
  const temp = clamp01(w.planet.temp + s.climate.temp);
  let fit = Math.exp(-((v('heatTol') - temp) ** 2) / (2 * 0.13 * 0.13));
  if (t.landW > 0.3) fit *= 1 - Math.max(0, t.big - 0.5) * Math.max(0, w.planet.gravity - 1) * 0.35;
  const minds = 1 + v('brain') * ctx.complexity * (0.6 + v('social') * 0.4) * (t.multi ? 1 : 0.1)
    + v('grasp') * v('brain') * (0.25 + ctx.press * 0.1) + v('care') * v('brain') * 0.15 + v('social') * v('brain') * ctx.press * 0.1;
  const colony = 1 + 0.3 * v('adhesion') * v('signal') + (t.multi ? 0.25 * v('differ') + 0.1 * v('segs') * v('differ') : 0);
  // a bigger body gathers more, stores more and outlasts hard times
  const body = 1 + ctx.bodyGain * t.big;
  const r = (auto + filt + hunt) * fit * minds * colony * body - t.upkeep - loss;
  return clamp(r, -0.6, 0.6);
}

function evoRate(w) {
  // evolution keeps going in the background, but slows once a people's own history takes over
  return EVO[w.s.stage] ?? 0.3;
}

// ---------------------------------------------------------------- one generation
export function lifeGen(w) {
  const s = w.s, L = s.life, rng = w.rng;
  const alive = L.species.filter((sp) => !sp.died);
  if (!alive.length) return reseed(w);
  const T = alive.map((sp) => traits(sp.g, w));
  const ctx = context(w, alive, T);
  const rates = alive.map((sp, i) => rate(w, T[i], i, alive, T, ctx, false));
  const peopleLed = s.people && !s.people.extinct;
  // biomass changes
  alive.forEach((sp, i) => {
    if (peopleLed && sp.id === L.focal) { sp.bio = Math.max(1, s.people.pop / 400); sp.rate = 0; return; }
    const grow = 0.5 + 0.5 * sp.g[G.fecund];
    sp.bio = Math.max(0, sp.bio * (1 + rates[i] * grow));
    // the story's lineage always keeps a refuge somewhere (a sheltered bay, a
    // deep crack): only catastrophe or its own people's fate can end it
    if (sp.id === L.focal) {
      if (sp.bio < 2) { sp.bio = 2; sp.refuge = (sp.refuge || 0) + 1; } else sp.refuge = 0;
    }
    sp.rate = rates[i];
  });
  // each lineage tries small changes and keeps what works here and now
  const er = evoRate(w);
  const bias = s.forks.bias;
  alive.forEach((sp, i) => {
    if (peopleLed && sp.id === L.focal) return;
    if (sp.refuge) return; // a tiny refuge population changes little
    const tries = sp.id === L.focal ? FOCAL_TRIES[s.stage] ?? 2 : 1;
    for (let k = 0; k < tries; k++) {
      if (!rng.chance(er)) continue;
      const mg = mutate(sp.g, rng, 1, 3);
      const mt = traits(mg, w);
      let delta = rate(w, mt, i, alive, T, ctx, true) - rates[i];
      // being different from your neighbours opens room to live
      delta += 0.03 * (nearest(mg, alive, i) - nearest(sp.g, alive, i));
      // the owner's chosen direction (only for their own lineage)
      if (sp.id === L.focal) {
        for (const [gk, [target, str]] of Object.entries(bias.genes)) {
          const j = G[gk];
          delta += str * 0.5 * (Math.abs(sp.g[j] - target) - Math.abs(mg[j] - target));
        }
      }
      delta += rng.gauss() * 0.0008;
      if (delta > 0) {
        for (let j = 0; j < NG; j++) sp.g[j] = sp.g[j] + (mg[j] - sp.g[j]) * 0.6;
        T[i] = traits(sp.g, w);
      }
    }
  });
  // a lineage clinging on in its refuge lives on through a thriving branch
  const fsp = alive.find((sp) => sp.id === L.focal);
  if (fsp && !peopleLed && (fsp.refuge || 0) > 480) handOn(w, fsp, alive);
  // lineages split
  if (alive.length < MAX_SPECIES && rng.chance(0.0045 * er)) speciate(w, alive);
  // and lineages end
  for (const sp of alive) {
    if (sp.bio < 0.5 && !(peopleLed && sp.id === L.focal)) {
      sp.died = s.time;
      if (sp.id === L.focal) succeed(w, sp);
      else if (sp.notable) w.chron('extinct', `The ${sp.name} are gone.`, 1);
    }
  }
  prune(L);
}

function nearest(g, alive, self) {
  let best = 1;
  for (let j = 0; j < alive.length; j++) if (j !== self) best = Math.min(best, distance(g, alive[j].g));
  return best;
}

// a lineage splits in two: the daughter tries a different way of living
export function speciate(w, alive, parent = null) {
  const s = w.s, L = s.life, rng = w.rng;
  const p = parent || alive[rng.weighted(alive.map((sp) => Math.sqrt(sp.bio) * (s.people && sp.id === L.focal ? 0 : 1)))];
  if (!p || p.bio < 4) return null;
  const g = mutate(p.g, rng, 3.5, 10);
  const jump = rng.int(4);
  const nudge = (k, d) => { g[G[k]] = clamp01(g[G[k]] + d); };
  if (jump === 0) { const feeds = ['photo', 'hunt', 'graze', 'filter', 'chemo']; nudge(rng.pick(feeds), 0.25); nudge(rng.pick(feeds), -0.2); }
  else if (jump === 1) { nudge('depth', rng.gauss() * 0.3); nudge('land', rng.next() * 0.12); }
  else if (jump === 2) { nudge('size', rng.gauss() * 0.08); }
  else { nudge('armor', rng.gauss() * 0.2); nudge('toxin', rng.gauss() * 0.2); nudge('speed', rng.gauss() * 0.2); }
  const id = L.nextId++;
  const sp = { id, name: w.lang.named('sp' + id, 2, 3), parent: p.id, born: s.time, died: null, g, bio: p.bio * 0.2, rate: 0, notable: false };
  p.bio *= 0.8;
  L.species.push(sp);
  const b = bodyPlan(g);
  const focalKin = p.id === L.focal;
  if (focalKin || (b.diet === 'hunt' && !L.species.some((o) => o !== sp && !o.died && bodyPlan(o.g).diet === 'hunt'))) {
    sp.notable = true;
    w.chron('species', `A new lineage, the ${sp.name}, split from the ${p.name}: ${describe(g).toLowerCase()}.`, focalKin ? 2 : 1);
  }
  return sp;
}

const ADV = ['adhesion', 'signal', 'differ', 'size', 'brain', 'social', 'grasp'].map((k) => G[k]);
const advance = (g) => ADV.reduce((a, j) => a + g[j], 0);
function handOn(w, fsp, alive) {
  const L = w.s.life;
  const isKin = (sp) => { for (let p = sp, n = 0; p && n < 40; n++) { if (p.parent === fsp.id) return true; p = L.species.find((x) => x.id === p.parent); } return false; };
  let best = null, bs = -1;
  for (const sp of alive) {
    if (sp === fsp || sp.bio < 40 || advance(sp.g) < advance(fsp.g) - 0.15) continue;
    const sc = (isKin(sp) ? 1 : 0) - distance(sp.g, fsp.g) * 3 + Math.log10(sp.bio) * 0.1;
    if (sc > bs) { bs = sc; best = sp; }
  }
  if (!best) return;
  fsp.refuge = 0;
  L.focal = best.id;
  best.notable = true;
  w.chron('species', `The ${fsp.name} dwindled to a few sheltered pockets. Their story goes on through the thriving ${best.name}.`, 2);
}

// our line ended: the closest surviving relative carries the story on
function succeed(w, dead) {
  const L = w.s.life;
  const alive = L.species.filter((sp) => !sp.died);
  if (!alive.length) return;
  let best = alive[0], bd = 9;
  for (const sp of alive) { const d = distance(sp.g, dead.g) - (sp.parent === dead.id ? 0.05 : 0); if (d < bd) { bd = d; best = sp; } }
  L.focal = best.id;
  best.notable = true;
  w.chron('extinct', `The ${dead.name} died out. Their closest kin, the ${best.name}, carry the story on.`, 3);
}

// everything died: life starts over around the deep vents
function reseed(w) {
  const L = w.s.life;
  const g = primordialGenome(w.rng, w.planet);
  const id = L.nextId++;
  L.species.push({ id, name: w.lang.named('sp' + id, 2, 3), parent: null, born: w.s.time, died: null, g, bio: 30, rate: 0, notable: true });
  L.focal = id;
  w.chron('extinct', 'Every living thing perished. Around the deep vents, life began again.', 3);
}

function prune(L) {
  const dead = L.species.filter((sp) => sp.died);
  if (dead.length <= 70) return;
  dead.sort((a, b) => a.died - b.died);
  const drop = new Set(dead.slice(0, dead.length - 70).filter((sp) => !sp.notable || dead.length > 120).map((sp) => sp.id));
  L.species = L.species.filter((sp) => !drop.has(sp.id));
}

// ---------------------------------------------------------------- the first life
export function initLife(w) {
  const s = w.s, rng = w.rng;
  const L = { species: [], nextId: 1, focal: 1 };
  s.life = L;
  const g0 = primordialGenome(rng, w.planet);
  L.species.push({ id: L.nextId++, name: w.lang.named('sp1', 2, 3), parent: null, born: 0, died: null, g: g0, bio: 60, rate: 0, notable: true });
  // a few cousins share the young sea
  const n = 2 + rng.int(3);
  for (let i = 0; i < n; i++) {
    const g = primordialGenome(rng, w.planet);
    const id = L.nextId++;
    L.species.push({ id, name: w.lang.named('sp' + id, 2, 3), parent: null, born: 0, died: null, g, bio: 30 + rng.next() * 30, rate: 0, notable: false });
  }
}

// ---------------------------------------------------------------- climate and fortune
const EVENTS = [
  { k: 'impact', w: 0.5, text: 'A falling star struck the world. Skies darkened and much life perished.' },
  { k: 'cold', w: 1.2, text: 'The world cooled; ice crept out from the poles.' },
  { k: 'warm', w: 1.2, text: 'The world warmed; the seas grew restless and rich.' },
  { k: 'fire', w: 0.8, text: 'The ground split and burned: an age of eruptions began.' },
  { k: 'flare', w: 0.5, text: 'The star flared, scouring the shallows with harsh light.' },
  { k: 'bloom', w: 0.9, text: 'Minerals welled up from the deep and life bloomed.' },
];
export function climateGen(w) {
  const s = w.s, c = s.climate, rng = w.rng;
  // living light-eaters slowly fill the air with breathable gas
  const L = s.life;
  let photo = 0, tot = 0;
  for (const sp of L.species) if (!sp.died) { photo += sp.bio * sp.g[G.photo]; tot += sp.bio; }
  c.o2 = clamp01(c.o2 + (0.3 + 0.6 * photo / Math.max(1, tot) - c.o2) * 0.0001);
  // events relax back towards normal
  c.temp *= 0.9993; c.light = 1 + (c.light - 1) * 0.999; c.chem = 1 + (c.chem - 1) * 0.999;
  c.variability *= 0.9997;
  if (s.stage >= STAGE_INDEX.realms) return; // later fortune comes through the people's own story
  if (!rng.chance(1 / 900)) return;
  const e = EVENTS[rng.weighted(EVENTS.map((x) => x.w))];
  if (e.k === 'impact') { for (const sp of L.species) if (!sp.died) sp.bio *= 0.25 + rng.next() * 0.4; c.temp -= 0.08; c.light *= 0.7; }
  if (e.k === 'cold') c.temp -= 0.08 + rng.next() * 0.08;
  if (e.k === 'warm') c.temp += 0.07 + rng.next() * 0.07;
  if (e.k === 'fire') { c.chem *= 1.6; c.light *= 0.85; c.temp += 0.04; }
  if (e.k === 'flare') { c.light *= 1.3; for (const sp of L.species) if (!sp.died && sp.g[G.depth] < 0.4) sp.bio *= 0.7; }
  if (e.k === 'bloom') { c.chem *= 1.3; c.light *= 1.1; }
  c.variability = Math.min(0.4, c.variability + 0.08);
  harmPeople(w, e.k === 'impact' ? 0.6 : 0.95);
  w.chron('fortune', e.text, e.k === 'impact' ? 2 : 1);
}

export function focalSpecies(w) { return w.s.life.species.find((sp) => sp.id === w.s.life.focal); }
export { ZONES };
