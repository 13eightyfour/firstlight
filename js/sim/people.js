// Once minds wake, the focal lineage becomes a people: bands that grow, split,
// quarrel, trade, make war and peace, choose (or suffer) rulers, and learn.
// Each band holds a handful of named individuals who stand for the whole and
// whose temperaments differ: calm or aggressive, curious, cunning, devout,
// ambitious... Children inherit from their parents, so the people's character
// shifts as individuals live and die; customs and governments follow from the
// people who hold them, never from a script.
import { G, bodyPlan } from './genome.js';
import { clamp, clamp01, hypot } from './util.js';
import { GRID_W, GRID_H, MAX_NOTABLES, MAX_DEAD_KEPT, STAGE_INDEX } from './constants.js';
import { learn, level, DK } from './knowledge.js';
import { cellAt } from './galaxy.js';
import { knowMult } from './forks.js';

export let XP_RATE = 0.00012;
export function setXpRate(v) { XP_RATE = v; }
export const TRAITS = ['aggr', 'calm', 'curio', 'empathy', 'ambition', 'awe', 'conform', 'cunning'];
export const TRAIT_NAMES = { aggr: 'aggression', calm: 'calm', curio: 'curiosity', empathy: 'empathy', ambition: 'ambition', awe: 'reverence', conform: 'tradition', cunning: 'cunning' };
const ISSUES = { aggr: 'whether to fight', calm: 'patience against haste', curio: 'new ways against old', empathy: 'how to treat the weak', ambition: 'who should lead', awe: 'what is sacred', conform: 'the old customs', cunning: 'honesty' };

// ---------------------------------------------------------------- helpers
const P = (w) => w.s.people;
function habitable(w, c) {
  const pp = P(w);
  if (c.biome === 'ice') return false;
  return pp.aquatic ? !c.land && c.biome === 'shallow' : c.land;
}
function fertility(w, c) {
  if (P(w).aquatic) return c.land ? 0 : c.biome === 'shallow' ? 0.9 : 0.25;
  return c.fertile;
}
const cellIndex = (x, y) => ((y + GRID_H) % GRID_H) * GRID_W + ((x + GRID_W) % GRID_W);
function cellDist(a, b) {
  let dx = Math.abs(a.x - b.x);
  if (dx > GRID_W / 2) dx = GRID_W - dx;
  return hypot(dx, a.y - b.y);
}
export function capacity(w, grp) {
  const grow = level(w, 'growing'), shel = level(w, 'shelter'), ord = level(w, 'order');
  let fert = 0;
  for (const ci of grp.cells) fert += fertility(w, w.surf.cells[ci]) + 0.15;
  return 70 * fert * Math.pow(1 + 0.5 * grow, 1.6) * (1 + 0.15 * shel) * (1 + 0.05 * ord);
}
const mean = (arr, f) => (arr.length ? arr.reduce((a, x) => a + f(x), 0) / arr.length : 0);
const indsOf = (w, gid) => P(w).inds.filter((p) => p.g === gid);
export const groupById = (w, id) => P(w).groups.find((g) => g.id === id);

function lifespan(w) {
  const sp = w.s.life.species.find((x) => x.id === w.s.life.focal);
  return 35 + (sp ? sp.g[G.lifespan] : 0.3) * 70 + level(w, 'healing') * 4;
}

// ---------------------------------------------------------------- individuals
function newInd(w, grp, parents) {
  const pp = P(w), rng = w.rng;
  const t = {};
  const bias = w.s.forks.bias;
  for (const k of TRAITS) {
    const base = parents.length ? mean(parents, (p) => p.t[k]) : grp.culture[k];
    let v = base + rng.gauss() * 0.12 + (grp.culture[k] - base) * 0.25 * grp.culture.conform;
    const b = bias.culture[k];
    if (b) v += (b[0] - v) * 0.3 * b[1];
    t[k] = clamp01(v);
  }
  const ind = { id: pp.nextInd++, name: w.lang.fresh(rng, 1, w.s.stage >= STAGE_INDEX.realms ? 3 : 2), g: grp.id, born: w.s.years, parents: parents.map((p) => p.id), t, fame: 0, role: '' };
  pp.inds.push(ind);
  return ind;
}
function die(w, ind, cause) {
  const pp = P(w);
  pp.inds.splice(pp.inds.indexOf(ind), 1);
  pp.dead.push({ id: ind.id, name: ind.name, g: ind.g, born: ind.born, died: w.s.years, cause, fame: ind.fame, parents: ind.parents, role: ind.role, t: ind.t });
  if (pp.dead.length > MAX_DEAD_KEPT) {
    // forget the least remembered first
    let worst = 0;
    for (let i = 1; i < pp.dead.length - 20; i++) if (pp.dead[i].fame < pp.dead[worst].fame) worst = i;
    pp.dead.splice(worst, 1);
  }
  const grp = groupById(w, ind.g);
  if (grp && grp.leader === ind.id) {
    grp.leader = null;
    if (ind.fame > 3 && grp.pop > 200) w.chron('death', `${ind.name}, who led the ${grp.name}, ${cause === 'age' ? 'died in old age' : cause === 'war' ? 'fell in battle' : 'died'}.`, 1);
  } else if (ind.fame > 6) w.chron('death', `${ind.name} of the ${grp ? grp.name : 'people'} ${cause === 'war' ? 'fell in battle' : 'died'}, long remembered.`, 1);
}

// ---------------------------------------------------------------- founding
export function wakePeople(w) {
  const s = w.s, rng = w.rng;
  const sp = w.s.life.species.find((x) => x.id === s.life.focal);
  const g = sp.g, b = bodyPlan(g);
  const aquatic = b.habitat === 'sea';
  const pp = { pop: 0, groups: [], inds: [], dead: [], wars: [], nextGroup: 1, nextInd: 1, extinct: false, aquatic, name: w.lang.named('people', 2, 2), wokeAt: s.time, wokeYears: Math.floor(s.years) };
  s.people = pp;
  const base = {
    aggr: g[G.aggr], calm: clamp01(1 - g[G.aggr] * 0.6 + g[G.play] * 0.2 - 0.1), curio: g[G.curio], empathy: clamp01(g[G.social] * 0.6 + g[G.care] * 0.5),
    ambition: 0.3 + rng.next() * 0.4, awe: rng.next() * 0.7, conform: clamp01(g[G.social] * 0.7 + 0.1), cunning: clamp01(g[G.brain] * 0.6),
  };
  // the first bands, on the best ground near each other
  const cells = w.surf.cells.filter((c) => habitable(w, c)).sort((a, b2) => fertility(w, b2) - fertility(w, a) || a.y - b2.y || a.x - b2.x);
  const start = cells.length ? cells[Math.min(cells.length - 1, rng.int(Math.max(1, Math.floor(cells.length / 5))))] : w.surf.cells[0];
  const n = 3 + rng.int(3);
  const near = cells.slice().sort((a, b2) => cellDist(a, start) - cellDist(b2, start) || a.y - b2.y || a.x - b2.x).slice(0, n);
  for (const c of near) {
    const culture = {};
    for (const k of TRAITS) culture[k] = clamp01(base[k] + rng.gauss() * 0.08);
    makeGroup(w, c, 20 + rng.int(20), culture, null);
  }
  for (const grp of pp.groups) for (let i = 0; i < 4; i++) newInd(w, grp, []);
  pp.pop = pp.groups.reduce((a, x) => a + x.pop, 0);
  w.chron('stage', `Something new stirred in the ${sp.name}: they began to wonder. They call themselves the ${pp.name}.`, 3);
}

function makeGroup(w, cell, pop, culture, parent) {
  const pp = P(w), rng = w.rng;
  const id = pp.nextGroup++;
  const grp = {
    id, name: w.lang.fresh(rng, 2, 2), x: cell.x, y: cell.y, cells: [cellIndex(cell.x, cell.y)], pop, culture,
    gov: { conc: clamp01(culture.ambition * 0.6 + culture.aggr * 0.3), str: 0.34, con: 0.33, bel: 0.33 },
    leader: null, rel: {}, war: [], weary: {}, realm: false, founded: w.s.years, parent, moved: 0, hue: rng.next(),
  };
  pp.groups.push(grp);
  return grp;
}

function freeCellNear(w, grp, maxD) {
  const pp = P(w);
  const taken = new Set();
  for (const o of pp.groups) for (const ci of o.cells) taken.add(ci);
  let best = null, bs = -1;
  for (let dy = -maxD; dy <= maxD; dy++) {
    for (let dx = -maxD; dx <= maxD; dx++) {
      const c = cellAt(w.surf, grp.x + dx, grp.y + dy);
      if (!habitable(w, c) || taken.has(cellIndex(c.x, c.y))) continue;
      const sc = fertility(w, c) + 0.3 - hypot(dx, dy) * 0.05 + w.rng.next() * 0.1;
      if (sc > bs) { bs = sc; best = c; }
    }
  }
  return best;
}

// ---------------------------------------------------------------- one generation
export function peopleGen(w, yrs) {
  const s = w.s, pp = P(w), rng = w.rng;
  if (!pp || pp.extinct) return;
  const bias = s.forks.bias;
  const ls = lifespan(w);
  const xp = Object.fromEntries(DK.map((d) => [d, 0]));
  const credit = {};

  for (const grp of pp.groups.slice()) {
    const members = indsOf(w, grp.id);
    // culture follows the living
    if (members.length) for (const k of TRAITS) grp.culture[k] += (mean(members, (m) => m.t[k]) - grp.culture[k]) * 0.08;
    // growth or famine
    const cap = capacity(w, grp);
    grp.cap = cap;
    const r = 0.035 * (0.6 + 0.4 * (1 - grp.culture.aggr * 0.3));
    if (grp.pop < cap) grp.pop = cap / (1 + ((cap - grp.pop) / Math.max(1, grp.pop)) * Math.exp(-r * yrs));
    else grp.pop = Math.max(cap, grp.pop * Math.exp(-0.05 * yrs));
    // experience
    const c = w.surf.cells[grp.cells[0]];
    const hunger = clamp01(grp.pop / cap - 0.8) * 3;
    const cold = 1 - c.warm;
    const dens = clamp01(grp.pop / cap);
    const atWar = grp.war.length ? 1 : 0;
    const cu = grp.culture;
    const contacts = Object.keys(grp.rel).length;
    const stim = {
      energy: cold * 0.8 + (1 - w.planet.light) * 0.3 + 0.2,
      making: 0.4 + atWar * 0.6 + hunger * 0.3 + cu.cunning * 0.4,
      growing: hunger * 1.2 + 0.15 + (dens > 0.7 ? 0.4 : 0),
      shelter: cold * 0.6 + dens * 0.4 + 0.15,
      healing: dens * 0.5 + atWar * 0.4 + cu.empathy * 0.4 + 0.05,
      ways: (grp.moved > 0 ? 0.8 : 0) + (c.coast ? 0.3 : 0) + cu.curio * 0.3 + Math.min(0.5, contacts * 0.08),
      signs: Math.log10(grp.pop + 1) / 5 + Math.min(0.6, contacts * 0.1) + 0.2,
      lore: cu.curio * 0.8 + cu.awe * 0.3 + 0.1,
      order: Math.pow(grp.pop / 100, 0.3) * 0.3 + atWar * 0.6 + cu.conform * 0.3,
      sky: cu.awe * 0.8 + cu.curio * 0.3 + w.planet.moons * 0.1 + 0.05,
    };
    grp.moved = Math.max(0, grp.moved - 1);
    const mult = XP_RATE * Math.sqrt(grp.pop) * (0.4 + cu.curio) * (1 + 0.25 * level(w, 'signs') + 0.1 * level(w, 'lore'));
    for (const d of DK) {
      const add = stim[d] * mult * knowMult(w, d);
      xp[d] += add;
      if (!credit[d] || add > credit[d].v) credit[d] = { v: add, g: grp.id };
    }

    // individuals age, die, are born
    for (const m of members) {
      const age = s.years - m.born;
      const pDie = 1 - Math.exp(-yrs * (0.008 + Math.max(0, age - ls * 0.7) * 0.02 + hunger * 0.02));
      if (rng.chance(pDie)) die(w, m, age > ls * 0.7 ? 'age' : hunger > 0.3 ? 'hunger' : 'illness');
    }
    const want = clamp(Math.round(3 + Math.log2(grp.pop + 1) * 1.4), 3, 22);
    let have = indsOf(w, grp.id);
    let births = 0;
    while (have.length < want && pp.inds.length < MAX_NOTABLES && births++ < 3) {
      const sexes = w.focalPlan.sexes;
      const adults = have.filter((m) => s.years - m.born > 14);
      const parents = [];
      for (let i = 0; i < sexes && adults.length; i++) parents.push(adults.splice(rng.int(adults.length), 1)[0]);
      newInd(w, grp, parents);
      have = indsOf(w, grp.id);
    }
    if (!have.length) newInd(w, grp, []);
    governance(w, grp);
  }

  // discoveries, credited to the most curious mind where it was learned
  const found = learn(w, xp, (d) => {
    const gid = credit[d] ? credit[d].g : null;
    const cands = pp.inds.filter((m) => m.g === gid);
    if (!cands.length) return null;
    let best = cands[0];
    for (const m of cands) if (m.t.curio + m.t.cunning * 0.5 + rng.next() * 0.3 > best.t.curio + best.t.cunning * 0.5) best = m;
    best.fame += 3; best.role = best.role || 'thinker';
    return { id: best.id, name: best.name, g: gid };
  });
  for (const f of found) {
    const grp = f.by ? groupById(w, f.by.g) : null;
    w.chron('discovery', `${f.by ? `${f.by.name} of the ${grp ? grp.name : pp.name}` : `The ${pp.name}`} discovered ${f.name}: ${f.gloss}.`, f.l >= 8 ? 2 : 1, { d: f.d, l: f.l });
  }

  relations(w, yrs);
  splitting(w);
  realms(w);
  pp.pop = Math.floor(pp.groups.reduce((a, x) => a + x.pop, 0));
  if (pp.pop < 6 || !pp.groups.length) extinction(w);
}

// ---------------------------------------------------------------- rule
function governance(w, grp) {
  const s = w.s, pp = P(w), bias = s.forks.bias;
  const members = indsOf(w, grp.id);
  const cu = grp.culture;
  // what kind of power the people accept comes from who they are
  let conc = clamp01(cu.ambition * 0.5 + cu.aggr * 0.35 + cu.conform * 0.2 - cu.empathy * 0.25 + 0.1);
  if (bias.culture.conc) conc += (bias.culture.conc[0] - conc) * bias.culture.conc[1] * 0.6;
  const g = grp.gov;
  g.conc += (conc - g.conc) * 0.05;
  const str = cu.aggr + cu.ambition, con = cu.empathy + cu.calm, bel = cu.awe + cu.conform;
  const tot = str + con + bel || 1;
  g.str += (str / tot - g.str) * 0.05; g.con += (con / tot - g.con) * 0.05; g.bel += (bel / tot - g.bel) * 0.05;
  if (!grp.leader || !members.some((m) => m.id === grp.leader)) {
    let best = null, bs = -1;
    for (const m of members) {
      const age = s.years - m.born;
      if (age < 14) continue;
      const sc = g.str * (m.t.aggr + m.t.ambition) + g.con * (m.t.empathy + m.t.calm + m.fame * 0.05) + g.bel * (m.t.awe + m.fame * 0.05 + age * 0.005);
      if (sc > bs) { bs = sc; best = m; }
    }
    if (best) {
      grp.leader = best.id; best.role = 'leader'; best.fame += 2;
      if (grp.pop > 300 && w.s.stage >= STAGE_INDEX.kin) w.chron('leader', `${best.name} now leads the ${grp.name} (${govName(w, grp).toLowerCase()}).`, 1);
    }
  }
}

export function govName(w, grp) {
  const g = grp.gov;
  const basis = g.str >= g.con && g.str >= g.bel ? 'str' : g.con >= g.bel ? 'con' : 'bel';
  if (g.conc > 0.62) return { str: 'Rule by the strongest', con: 'A chosen first-speaker', bel: 'A sacred ruler' }[basis];
  if (g.conc > 0.38) return { str: 'A council of warriors', con: 'A council of elders', bel: 'A council of seers' }[basis];
  return { str: 'Whoever can hold the rest', con: 'All grown folk decide together', bel: 'Custom alone rules' }[basis];
}

// ---------------------------------------------------------------- neighbours, peace and war
function relations(w, yrs) {
  const pp = P(w), rng = w.rng, s = w.s;
  const reach = 3 + level(w, 'ways') * 1.5;
  const gs = pp.groups;
  for (let i = 0; i < gs.length; i++) {
    for (let j = i + 1; j < gs.length; j++) {
      const a = gs[i], b = gs[j];
      const d = cellDist(a, b);
      if (d > reach) { delete a.rel[b.id]; delete b.rel[a.id]; continue; }
      let r = a.rel[b.id] ?? (a.parent === b.id || b.parent === a.id ? 0.3 : 0);
      const ca = a.culture, cb = b.culture;
      let ideo = 0;
      for (const k of TRAITS) ideo += Math.abs(ca[k] - cb[k]);
      const crowd = (a.pop / (a.cap || 1) > 0.9 && b.pop / (b.cap || 1) > 0.9 && d < 3) ? 0.04 : 0;
      const trade = (level(w, 'signs') + level(w, 'ways')) * 0.002;
      r += 0.012 * (ca.empathy + cb.empathy + ca.calm + cb.calm - 1.2 * (ca.aggr + cb.aggr + ca.ambition * 0.5 + cb.ambition * 0.5)) + trade - crowd - ideo * 0.004 + rng.gauss() * 0.02;
      const atWar = a.war.includes(b.id);
      if (atWar) r -= 0.01;
      r = clamp(r * 0.998, -1, 1);
      a.rel[b.id] = r; b.rel[a.id] = r;
      if (!atWar && r < -0.55 && a.pop > 20 && b.pop > 20) {
        const la = leaderOf(w, a), lb = leaderOf(w, b);
        const hawk = Math.max(la ? la.t.aggr : ca.aggr, lb ? lb.t.aggr : cb.aggr);
        if (hawk > 0.5 && rng.chance(0.05 + (hawk - 0.5) * 0.3)) startWar(w, hawk === (la ? la.t.aggr : ca.aggr) ? a : b, hawk === (la ? la.t.aggr : ca.aggr) ? b : a);
      }
      if (!atWar && r > 0.85 && level(w, 'order') >= 4 && rng.chance(0.002)) { unite(w, a.pop >= b.pop ? a : b, a.pop >= b.pop ? b : a); return; }
    }
  }
  for (const a of gs.slice()) for (const bid of a.war.slice()) {
    if (!pp.groups.includes(a)) break;
    const b = groupById(w, bid);
    if (!b) { a.war = a.war.filter((x) => x !== bid); continue; }
    if (a.id < b.id) battle(w, a, b, yrs);
  }
}
const leaderOf = (w, grp) => P(w).inds.find((m) => m.id === grp.leader);

function startWar(w, a, b) {
  const pp = P(w);
  a.war.push(b.id); b.war.push(a.id);
  a.weary[b.id] = 0; b.weary[a.id] = 0;
  const first = !pp.wars.length;
  pp.wars.push({ a: a.id, b: b.id, an: a.name, bn: b.name, start: w.s.years, end: null, outcome: null, dead: 0 });
  if (pp.wars.length > 60) pp.wars.shift();
  w.chron('war', `${first ? 'For the first time, ' : ''}the ${a.name} went to war against the ${b.name}.`, first ? 3 : 2);
  if (first) w.forkTrigger('firstWar');
}

function battle(w, a, b, yrs) {
  const rng = w.rng, pp = P(w);
  const mk = level(w, 'making');
  const sa = a.pop * (0.5 + a.culture.aggr) * (1 + rng.next() * 0.5), sb = b.pop * (0.5 + b.culture.aggr) * (1 + rng.next() * 0.5);
  const k = Math.min(0.5, 0.012 * yrs * (1 + mk * 0.1));
  const la = Math.min(a.pop * 0.5, b.pop * k * (sb / (sa + sb)) * 1.5), lb = Math.min(b.pop * 0.5, a.pop * k * (sa / (sa + sb)) * 1.5);
  a.pop -= la; b.pop -= lb;
  const war = pp.wars.find((x) => x.end === null && ((x.a === a.id && x.b === b.id) || (x.a === b.id && x.b === a.id)));
  if (war) war.dead += Math.round(la + lb);
  a.weary[b.id] = (a.weary[b.id] || 0) + la / Math.max(1, a.pop + la);
  b.weary[a.id] = (b.weary[a.id] || 0) + lb / Math.max(1, b.pop + lb);
  // a warrior may fall, or win renown
  for (const grp of [a, b]) {
    const ms = indsOf(w, grp.id).filter((m) => w.s.years - m.born > 14);
    if (!ms.length) continue;
    const m = ms[rng.int(ms.length)];
    if (rng.chance(0.08 * Math.min(1, yrs))) die(w, m, 'war');
    else if (rng.chance(0.2)) { m.fame += 1; if (!m.role) m.role = 'warrior'; }
  }
  // conquest
  const conquer = (win, lose) => {
    endWar(w, win, lose, `The ${win.name} conquered the ${lose.name}.`, win.id);
    absorb(w, win, lose, 0.7);
  };
  if (b.pop < a.pop * 0.3 && a.culture.ambition > 0.35) return conquer(a, b);
  if (a.pop < b.pop * 0.3 && b.culture.ambition > 0.35) return conquer(b, a);
  // or peace, sooner when the leaders are calm and kind
  const lA = leaderOf(w, a), lB = leaderOf(w, b);
  const dove = Math.max(lA ? lA.t.calm + lA.t.empathy : 1, lB ? lB.t.calm + lB.t.empathy : 1);
  const tired = Math.max(a.weary[b.id] || 0, b.weary[a.id] || 0);
  if (rng.chance(clamp(0.004 + tired * 0.1 * dove, 0, 0.5))) endWar(w, a, b, `The ${a.name} and the ${b.name} made peace.`, null);
}

function endWar(w, a, b, text, victor) {
  const pp = P(w);
  a.war = a.war.filter((x) => x !== b.id); b.war = b.war.filter((x) => x !== a.id);
  delete a.weary[b.id]; delete b.weary[a.id];
  const war = pp.wars.find((x) => x.end === null && ((x.a === a.id && x.b === b.id) || (x.a === b.id && x.b === a.id)));
  if (war) { war.end = w.s.years; war.outcome = victor ? (victor === war.a ? 'a' : 'b') : 'peace'; }
  a.rel[b.id] = victor ? -0.3 : 0.05; b.rel[a.id] = a.rel[b.id];
  w.chron('war', text, 2);
}

function absorb(w, win, lose, keep) {
  const pp = P(w);
  win.pop += lose.pop * keep;
  for (const k of TRAITS) win.culture[k] = win.culture[k] * 0.8 + lose.culture[k] * 0.2;
  for (const m of pp.inds) if (m.g === lose.id) { m.g = win.id; if (m.id === lose.leader) m.role = ''; }
  for (const ci of lose.cells) if (!win.cells.includes(ci)) win.cells.push(ci);
  for (const o of pp.groups) {
    if (o.war.includes(lose.id)) { o.war = o.war.filter((x) => x !== lose.id); delete o.weary[lose.id]; }
    delete o.rel[lose.id];
  }
  pp.groups.splice(pp.groups.indexOf(lose), 1);
}

function unite(w, a, b) {
  absorb(w, a, b, 1);
  w.chron('union', `The ${a.name} and the ${b.name} joined together as one, by choice.`, 2);
}

// ---------------------------------------------------------------- spreading and splitting
function splitting(w) {
  const pp = P(w), rng = w.rng, s = w.s, bias = s.forks.bias;
  if (pp.groups.length >= 40) return;
  for (const grp of pp.groups.slice()) {
    const members = indsOf(w, grp.id);
    // a crowded band sends some of its people to new ground
    if (grp.pop > (grp.cap || 1) * 0.92 && grp.pop > 50 && rng.chance(0.12) && !grp.realm) {
      const c = freeCellNear(w, grp, 2 + Math.floor(level(w, 'ways') / 2));
      if (c) {
        const leaving = members.filter(() => rng.chance(0.35));
        const culture = {};
        for (const k of TRAITS) culture[k] = clamp01((leaving.length ? mean(leaving, (m) => m.t[k]) : grp.culture[k]) + rng.gauss() * 0.04);
        const ng = makeGroup(w, c, grp.pop * 0.35, culture, grp.id);
        grp.pop *= 0.65;
        for (const m of leaving) m.g = ng.id;
        ng.moved = 20;
        if (pp.groups.length <= 8) w.chron('band', `Some of the ${grp.name} set out for new ground and became the ${ng.name}.`, 0);
        continue;
      }
    }
    // or splits over what it believes
    if (members.length >= 6 && rng.chance(0.01)) {
      let spread = 0, worst = TRAITS[0], wv = -1;
      for (const k of TRAITS) {
        const mu = mean(members, (m) => m.t[k]);
        const v = mean(members, (m) => (m.t[k] - mu) ** 2);
        spread += v;
        if (v > wv) { wv = v; worst = k; }
      }
      let unrest = 0;
      for (const [k, [tgt, str]] of Object.entries(bias.culture)) if (grp.culture[k] !== undefined) unrest += Math.abs(grp.culture[k] - tgt) * str;
      if (spread * 3 + unrest * 0.5 + (1 - grp.culture.conform) * 0.2 > 0.55 + rng.next() * 0.6) {
        const mu = mean(members, (m) => m.t[worst]);
        const leaving = members.filter((m) => (m.t[worst] > mu) === (grp.culture[worst] < mu));
        if (leaving.length < 2 || leaving.length > members.length - 2) continue;
        const c = freeCellNear(w, grp, 3 + level(w, 'ways'));
        if (!c) continue;
        const culture = {};
        for (const k of TRAITS) culture[k] = clamp01(mean(leaving, (m) => m.t[k]));
        const share = leaving.length / members.length;
        const ng = makeGroup(w, c, grp.pop * share, culture, grp.id);
        grp.pop *= 1 - share;
        for (const m of leaving) { m.g = ng.id; if (m.id === grp.leader) grp.leader = null; }
        ng.rel[grp.id] = -0.35; grp.rel[ng.id] = -0.35;
        ng.moved = 20;
        w.chron('schism', `The ${grp.name} split over ${ISSUES[worst]}; those who left call themselves the ${ng.name}.`, 1);
        if (pp.groups.length >= 40) return;
      }
    }
  }
}

// bands with homes, food and customs become realms that hold land
function realms(w) {
  const pp = P(w), s = w.s;
  for (const grp of pp.groups) {
    if (!grp.realm && level(w, 'shelter') >= 3 && level(w, 'order') >= 2 && level(w, 'growing') >= 3 && grp.pop >= 300) {
      grp.realm = true;
      const first = !pp.groups.some((g) => g !== grp && g.realm);
      w.chron('realm', `${first ? 'The first realm arose: ' : ''}the ${grp.name} raised lasting walls and claimed the land around them.`, first ? 3 : 1);
    }
    if (grp.realm && (s.step / 30) % 20 === 0) {
      const want = 1 + Math.floor(Math.sqrt(grp.pop / 500));
      if (grp.cells.length < want) {
        const c = freeCellNear(w, grp, 2 + Math.floor(grp.cells.length / 3));
        if (c) grp.cells.push(cellIndex(c.x, c.y));
      }
    }
  }
}

function extinction(w) {
  const pp = P(w);
  pp.extinct = true;
  pp.extinctAt = w.s.time;
  w.chron('extinct', `The last of the ${pp.name} died. Their kind lives on only as beasts, for now.`, 3);
}

export function harmPeople(w, f) {
  const pp = P(w);
  if (!pp || pp.extinct) return;
  for (const g of pp.groups) g.pop *= f;
}
