// One world: a homeworld in the shared galaxy and the story of the life on it.
// All state lives in the plain object `w.s` and is saved as JSON; everything
// else (planet, surface, language) is rebuilt from the seed on load.
import { Rng, hashMix, roundDeep, hashStr } from './util.js';
import { FIXED_DT, GEN, DAY, STAGES, STAGE_INDEX as SI, SAVE_VERSION, UNIVERSE, MAX_CHRONICLE } from './constants.js';
import { makePlanet, makeSurface, homeSystem } from './galaxy.js';
import { Language } from './language.js';
import { G, NG, bodyPlan, describe, signature, sigDistance, fillGenome, primordialGenome } from './genome.js';
import { initLife, lifeGen, climateGen, focalSpecies } from './life.js';
import { wakePeople, peopleGen } from './people.js';
import { level, DK } from './knowledge.js';
import { initForks, forksGen, forkTrigger, applyChoice, openFork } from './forks.js';
import { initReach, reachGen } from './reach.js';

export class World {
  // a brand-new world for the visitor who claimed `slot` at `claimAt` (ms).
  // `registry` holds fingerprints of every species recorded before then; the
  // founding is re-rolled until the first life is unlike all of them.
  static found({ slot, claimAt, uid, worldNo = 1, registry = [] }) {
    let salt = 0, w;
    for (;;) {
      const seed = hashMix(UNIVERSE, slot, claimAt, uid, worldNo, salt);
      w = new World(World.blank(seed, slot, claimAt, worldNo));
      w.begin();
      const sig = signature(focalSpecies(w).g);
      const close = registry.filter((r) => r && r.at < claimAt && r.sig).some((r) => sigDistance(r.sig, sig) < 0.07);
      if (!close || salt >= 24) break;
      salt++;
    }
    return World.deserialize(JSON.parse(JSON.stringify(w.serialize())));
  }

  static blank(seed, slot, claimAt, worldNo) {
    return {
      v: SAVE_VERSION, seed, slot, worldNo, claimAt, anchorWall: claimAt, anchorSim: 0,
      time: 0, step: 0, rng: seed ^ 0x2545f491, stage: 0, stageAt: [0], years: 0,
      climate: { temp: 0, light: 1, chem: 1, o2: 0, variability: 0 },
      life: null, people: null, know: { xp: {}, lvl: {}, found: [] }, reach: null,
      forks: initForks(), chron: [], contacts: {}, sigs: [], name: '',
    };
  }

  constructor(s) {
    this.s = s;
    this.rng = new Rng(s.rng);
    this.planet = makePlanet(s.seed, s.slot);
    this.surf = makeSurface(this.planet);
    this.lang = new Language(s.seed ^ 0x9e3779b9);
    this.events = [];       // chronicle entries added since the renderer last looked
    this.authoritative = false;
    this.focalPlan = s.life ? bodyPlan(focalSpecies(this)?.g || s.life.species[0].g) : null;
  }

  begin() {
    const s = this.s;
    s.climate.o2 = this.planet.o2Start;
    s.name = this.lang.named('world', 2, 3);
    initLife(this);
    this.focalPlan = bodyPlan(focalSpecies(this).g);
    s.sigs.push({ stage: 0, t: 0, sig: signature(focalSpecies(this).g) });
    this.chron('stage', `Under the light of ${this.planet.starName}, on the young world of ${s.name}, the first cells stirred: the ${focalSpecies(this).name}.`, 3);
  }

  // ---------------------------------------------------------------- time
  targetTime(wallMs) { return this.s.anchorSim + Math.floor((wallMs - this.s.anchorWall) / 1000); }
  get stage() { return STAGES[this.s.stage]; }

  step() {
    const s = this.s;
    s.time += FIXED_DT;
    s.step++;
    s.years += STAGES[s.stage].yearsPerSec * FIXED_DT;
    if (s.step % GEN === 0) this.gen();
  }

  gen() {
    const s = this.s;
    climateGen(this);
    lifeGen(this);
    const f = focalSpecies(this);
    if (f) this.focalPlan = bodyPlan(f.g);
    if (s.people && !s.people.extinct) peopleGen(this, STAGES[s.stage].yearsPerSec * GEN);
    if (s.reach) reachGen(this);
    this.checkStage();
    forksGen(this);
  }

  checkStage() {
    const s = this.s;
    const f = focalSpecies(this);
    if (!f) return;
    const v = (k) => f.g[G[k]];
    const st = s.stage;
    // evolution and history both need time: no stage passes in less than its minimum
    const ripe = s.time - (s.stageAt[st] ?? 0) >= STAGES[st].minDays * DAY;
    if (s.people && s.people.extinct && st >= SI.waking) {
      s.stage = SI.bodies;
      s.reach = null;
      this.chron('stage', 'With no thinking minds left, the world belongs to the beasts again.', 2);
      return;
    }
    if (!ripe) return;
    if (st === SI.drift && v('adhesion') > 0.5 && v('signal') > 0.4) this.advance('The cells of the {sp} began to cling together and share their work: the first bodies.');
    else if (st === SI.bonding && v('differ') > 0.55 && v('size') > 0.3) this.advance('The {sp} grew into true creatures, with parts for every task.');
    else if (st === SI.bodies && v('brain') > 0.62 && v('social') > 0.4 && v('grasp') > 0.4) { this.advance(null); wakePeople(this); }
    else if (st === SI.waking && level(this, 'signs') >= 1 && (level(this, 'making') >= 1 || level(this, 'energy') >= 1)) this.advance('The {pp} passed knowledge from parent to child: the age of kin began.');
    else if (st === SI.kin && s.people.groups.some((g) => g.realm)) this.advance(null);
    else if (st === SI.realms && level(this, 'sky') >= 8 && level(this, 'energy') >= 8 && level(this, 'making') >= 8) { this.advance(null); initReach(this); }
  }

  advance(text) {
    const s = this.s;
    s.stage++;
    s.stageAt[s.stage] = s.time;
    const f = focalSpecies(this);
    s.sigs.push({ stage: s.stage, t: s.time, sig: signature(f.g) });
    if (text) this.chron('stage', text.replace('{sp}', f.name).replace('{pp}', s.people ? s.people.name : f.name), 3);
  }

  // ---------------------------------------------------------------- story
  chron(kind, text, imp = 1, extra = null) {
    const s = this.s;
    const e = { t: s.time, y: Math.floor(s.years), st: s.stage, kind, text, imp };
    if (extra) e.x = extra;
    s.chron.push(e);
    if (s.chron.length > MAX_CHRONICLE) {
      // forget minor entries first
      const i = s.chron.findIndex((c) => c.imp <= 1);
      s.chron.splice(i >= 0 ? i : 0, 1);
    }
    this.events.push(e);
  }
  forkTrigger(kind) { forkTrigger(this, kind); }
  applyChoice(forkId, optionId) { return applyChoice(this, forkId, optionId); }
  openFork() { return openFork(this); }
  focal() { return focalSpecies(this); }

  // what the galaxy map and other players see of this world
  summary() {
    const s = this.s, f = focalSpecies(this);
    return {
      name: s.name, slot: s.slot, worldNo: s.worldNo, stage: s.stage, species: f ? f.name : '',
      people: s.people && !s.people.extinct ? s.people.name : '', pop: s.people && !s.people.extinct ? s.people.pop : 0,
      desc: f ? describe(f.g) : '', hue: f ? f.g[G.hue] : 0, years: Math.floor(s.years),
      explored: s.reach ? s.reach.explored : [], colonies: s.reach ? s.reach.colonies : [],
      fork: openFork(this) ? { id: openFork(this).id, title: openFork(this).title, deadline: openFork(this).deadline } : null,
    };
  }

  // ---------------------------------------------------------------- saves
  serialize() {
    this.s.rng = this.rng.s;
    return roundDeep(this.s);
  }
  static deserialize(o) {
    migrate(o);
    return new World(o);
  }
  // a cheap fingerprint of the whole state, compared with the server's
  checksum() {
    const s = this.s;
    let h = (this.rng.s ^ Math.imul(s.step, 2654435761)) >>> 0;
    const mix = (x) => { h = Math.imul(h ^ (Math.round(x * 1000) | 0), 16777619) >>> 0; };
    for (const sp of s.life.species) {
      if (sp.died) continue;
      mix(sp.bio);
      let gs = 0;
      for (let i = 0; i < sp.g.length; i++) gs += sp.g[i] * (i + 1);
      mix(gs);
    }
    if (s.people) {
      mix(s.people.pop);
      mix(s.people.inds.length);
      for (const g of s.people.groups) mix(g.pop);
    }
    for (const d of DK) mix(s.know.xp[d] || 0);
    mix(s.stage);
    return h >>> 0;
  }
}

// Bring old saves up to date. Never remove a field; only ever add with defaults.
function migrate(o) {
  if (!o.v) o.v = 1;
  o.contacts ||= {};
  o.sigs ||= [];
  o.forks ||= initForks();
  o.forks.bias ||= { genes: {}, culture: {}, know: {} };
  for (const sp of o.life?.species || []) if (sp.g.length < NG) sp.g = fillGenome(sp.g, sp.id);
  o.v = SAVE_VERSION;
}

export { STAGES, SI, homeSystem, primordialGenome, hashStr };
