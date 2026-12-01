// Forks: the few great turning points where a world's owner may choose a
// direction. A choice never commands; it tilts what is selected for (bodies)
// or what children grow up valuing (minds), and the tilt fades over days.
// Individuals still vary, and a people pushed far from its own nature may
// split apart. If the owner doesn't answer within FORK_WINDOW, the species
// follows its own leaning. Only the server applies an owner's choice, so every
// browser replays the same history.
import { G, bodyPlan } from './genome.js';
import { clamp01 } from './util.js';
import { FORK_WINDOW, STAGE_INDEX as SI, HOUR, DAY } from './constants.js';
import { level, totalLevel } from './knowledge.js';

const GENE_DECAY = 0.99992;     // half-life about 3 days
const CULTURE_DECAY = 0.99996;  // about 6 days
const focal = (w) => w.s.life.species.find((x) => x.id === w.s.life.focal);
const gv = (w, k) => { const f = focal(w); return f ? f.g[G[k]] : 0; };
const since = (w, st) => w.s.time - (w.s.stageAt[st] ?? w.s.time);

// helpers to build options
const genes = (targets, nudge = 0.06) => ({ genes: targets, nudge });
const lean = (w, targets) => 0.2 + Object.entries(targets).reduce((a, [k, t]) => a + (1 - Math.abs(gv(w, k) - t)), 0) / Object.keys(targets).length;
const cultLean = (w, targets) => {
  const pp = w.s.people;
  if (!pp || !pp.groups.length) return 1;
  let s = 0, n = 0;
  for (const [k, t] of Object.entries(targets)) {
    if (k === 'conc') continue;
    const m = pp.groups.reduce((a, g) => a + g.culture[k] * g.pop, 0) / Math.max(1, pp.pop);
    s += 1 - Math.abs(m - t); n++;
  }
  return 0.2 + (n ? s / n : 0.5);
};

export const FORKS = {
  // -------------------------------------------------- Drift
  feed: {
    stage: SI.drift, when: (w) => w.s.time > 15 * 60,
    title: 'How should the first life feed?',
    text: 'The young sea holds starlight, warm rock, drifting remains and other living things. Which way of living should our cells lean towards?',
    options: (w) => [
      w.planet.light > 0.25 && { id: 'light', label: 'Drink the starlight', text: 'Catch the light falling into the shallows.', fx: genes({ photo: 0.9, depth: 0.1 }) },
      { id: 'hunt', label: 'Hunt other cells', text: 'Chase and engulf other living things.', fx: genes({ hunt: 0.85, speed: 0.6 }) },
      { id: 'drift', label: 'Sift the drift', text: 'Live on what falls and dies.', fx: genes({ filter: 0.85 }) },
      w.planet.volcanism > 0.25 && { id: 'vents', label: 'Feed on the vents', text: 'Live off the warmth and minerals of the deep.', fx: genes({ chemo: 0.9, depth: 0.85 }) },
    ],
  },
  defend: {
    stage: SI.drift, when: (w) => since(w, SI.drift) > 5 * HOUR,
    title: 'Hunted',
    text: 'Other lineages have learned to eat ours. How should we survive them?',
    options: () => [
      { id: 'shell', label: 'Grow shells', text: 'Hard walls that are hard to swallow.', fx: genes({ armor: 0.75, flex: 0.3 }) },
      { id: 'swift', label: 'Be swift', text: 'Outswim anything that follows.', fx: genes({ speed: 0.85 }) },
      { id: 'poison', label: 'Turn bitter', text: 'Taste so foul that hunters learn to leave us be.', fx: genes({ toxin: 0.8 }) },
      { id: 'cling', label: 'Cling together', text: 'Many cells stuck together are too big to eat.', fx: genes({ adhesion: 0.8, signal: 0.7 }, 0.08) },
    ],
  },
  // -------------------------------------------------- Bonding
  form: {
    stage: SI.bonding, when: (w) => since(w, SI.bonding) > 2 * HOUR,
    title: 'The shape of a body',
    text: 'Our cells now live as one. What shape should that body take?',
    options: () => [
      { id: 'radial', label: 'Round, like a flower', text: 'The same in every direction; meets the world on all sides.', fx: genes({ sym: 0.12 }, 0.1) },
      { id: 'bilateral', label: 'A front and a back', text: 'A head that leads, a body that follows.', fx: genes({ sym: 0.55, segs: 0.4 }, 0.1) },
      { id: 'spiral', label: 'A spiral', text: 'Coiled and turning as it grows.', fx: genes({ sym: 0.92 }, 0.1) },
      { id: 'chain', label: 'A chain of parts', text: 'Many repeated segments, each a little different.', fx: genes({ segs: 0.85, sym: 0.5 }, 0.1) },
    ],
  },
  specialise: {
    stage: SI.bonding, when: (w) => gv(w, 'differ') > 0.32,
    title: 'The first specialists',
    text: 'Some of our cells are starting to do one job only. Which job matters most?',
    options: () => [
      { id: 'sense', label: 'Sensing', text: 'Cells that feel the world from afar.', fx: genes({ sight: 0.6, smell: 0.5, electro: 0.4 }) },
      { id: 'move', label: 'Moving', text: 'Cells that pull and push.', fx: genes({ speed: 0.75, limbs: 0.3, motil: 0.85 }) },
      { id: 'gut', label: 'Digesting', text: 'Cells that break down anything.', fx: genes({ graze: 0.7, hunt: 0.6, size: 0.45 }) },
      { id: 'guard', label: 'Guarding', text: 'Cells that harden and sting.', fx: genes({ spines: 0.7, armor: 0.6, toxin: 0.5 }) },
    ],
  },
  // -------------------------------------------------- Bodies
  sense: {
    stage: SI.bodies, when: (w) => since(w, SI.bodies) > 6 * HOUR,
    title: 'How to know the world',
    text: 'A body needs one sense above the others. Which should guide ours?',
    options: (w) => [
      w.planet.light > 0.3 && { id: 'sight', label: 'Sight', text: 'Eyes to catch the star\'s light.', fx: genes({ sight: 0.9 }) },
      { id: 'echo', label: 'Echoes', text: 'Calls that come back shaped by the world.', fx: genes({ echo: 0.9 }) },
      { id: 'smell', label: 'Taste on the current', text: 'Following trails of scent through water and air.', fx: genes({ smell: 0.9 }) },
      bodyPlan(focal(w).g).habitat === 'sea' && { id: 'electro', label: 'Living sparks', text: 'Feeling the tiny currents every body gives off.', fx: genes({ electro: 0.9 }) },
      w.planet.light < 0.65 && { id: 'heat', label: 'Warmth', text: 'Seeing heat in the dark.', fx: genes({ heat: 0.9 }) },
    ],
  },
  land: {
    stage: SI.bodies, when: (w) => gv(w, 'size') > 0.3 && w.surf.coastShare > 0.02,
    title: 'The edge of the sea',
    text: 'Past the shoreline lies empty ground. Where should our lineage make its home?',
    options: (w) => [
      { id: 'land', label: 'Crawl onto land', text: 'Dry ground, open air and no rivals yet.', fx: genes({ land: 0.85, limbs: 0.5, depth: 0.1 }) },
      { id: 'sea', label: 'Stay in the sea', text: 'Master the waters instead.', fx: genes({ land: 0.02, depth: 0.5 }) },
      w.planet.gravity < 1.4 && w.planet.atmos > 0.3 && { id: 'air', label: 'Take to the air', text: 'Lift off on light, wide limbs.', fx: genes({ land: 0.8, flight: 0.8, size: 0.4 }) },
      { id: 'burrow', label: 'Go below', text: 'Dig into the ground and the sea floor.', fx: genes({ burrow: 0.85, land: 0.5 }) },
    ],
  },
  social: {
    stage: SI.bodies, when: (w) => gv(w, 'brain') > 0.32,
    title: 'Alone or together?',
    text: 'Our creatures are growing cleverer. How should they live with each other?',
    options: () => [
      { id: 'alone', label: 'Alone', text: 'Each fends for itself, wary of all others.', fx: genes({ social: 0.1, aggr: 0.6 }) },
      { id: 'pairs', label: 'In pairs, raising young', text: 'Long care for few offspring.', fx: genes({ care: 0.85, social: 0.45, fecund: 0.3 }) },
      { id: 'packs', label: 'In packs', text: 'Hunt and guard together.', fx: genes({ social: 0.75, aggr: 0.55, brain: 0.7 }) },
      { id: 'swarm', label: 'As a swarm', text: 'Many as one, each small part in a great whole.', fx: genes({ social: 0.95, signal: 0.8, aggr: 0.3 }) },
    ],
  },
  // -------------------------------------------------- Waking
  mind: {
    stage: SI.waking, when: (w) => since(w, SI.waking) > 1 * HOUR,
    title: 'What drives the first minds?',
    text: 'Our creatures have begun to think. What should their thoughts lean towards?',
    options: () => [
      { id: 'curio', label: 'Curiosity', text: 'Poke at everything; ask why.', fx: { culture: { curio: 0.85 } } },
      { id: 'kind', label: 'Fellow-feeling', text: 'Care for the others of the band.', fx: { culture: { empathy: 0.85, calm: 0.65 } } },
      { id: 'cunning', label: 'Cunning', text: 'Find the trick, the trap, the better way.', fx: { culture: { cunning: 0.85 } } },
      { id: 'caution', label: 'Caution', text: 'Stay patient, stay alive.', fx: { culture: { calm: 0.85, aggr: 0.25 } } },
    ],
  },
  // -------------------------------------------------- Kin
  strangers: {
    stage: SI.kin, when: (w) => since(w, SI.kin) > 3 * HOUR && w.s.people && w.s.people.groups.length >= 2,
    title: 'Strangers',
    text: 'Bands now meet bands they don\'t know. How should our people treat strangers?',
    options: () => [
      { id: 'welcome', label: 'Welcome them', text: 'Share food, trade, take partners.', fx: { culture: { empathy: 0.8, aggr: 0.2 } } },
      { id: 'wary', label: 'Keep a careful distance', text: 'Neither friend nor foe until proven.', fx: { culture: { calm: 0.75, conform: 0.6 } } },
      { id: 'drive', label: 'Drive them off', text: 'This land is ours.', fx: { culture: { aggr: 0.8, ambition: 0.6 } } },
      { id: 'absorb', label: 'Make them ours', text: 'Win them over, or win over them.', fx: { culture: { ambition: 0.8, cunning: 0.6 } } },
    ],
  },
  revere: {
    stage: SI.kin, when: (w) => since(w, SI.kin) > DAY,
    title: 'What is sacred?',
    text: 'Our people tell stories around their gatherings. What do those stories hold highest?',
    options: () => [
      { id: 'sky', label: 'The lights above', text: 'The star, the moons, the far points of light.', fx: { culture: { awe: 0.85 }, know: { sky: 1.8, lore: 1.2 } } },
      { id: 'life', label: 'The living land', text: 'Everything that grows and breathes.', fx: { culture: { awe: 0.7, empathy: 0.6 }, know: { growing: 1.5, healing: 1.3 } } },
      { id: 'elders', label: 'Those who came before', text: 'The ancestors and their ways.', fx: { culture: { conform: 0.85, awe: 0.6 }, know: { order: 1.6, signs: 1.2 } } },
      { id: 'nothing', label: 'Nothing is sacred', text: 'Only what can be seen and tested.', fx: { culture: { awe: 0.15, curio: 0.8 }, know: { lore: 1.6, making: 1.2 } } },
    ],
  },
  food: {
    stage: SI.kin, when: (w) => since(w, SI.kin) > 2 * DAY,
    title: 'Settle or wander?',
    text: 'Food is the great worry of every band. How should our people feed themselves?',
    options: () => [
      { id: 'settle', label: 'Settle and grow food', text: 'Stay in one place and tend it.', fx: { culture: { conform: 0.6, calm: 0.6 }, know: { growing: 1.7, shelter: 1.4 } } },
      { id: 'roam', label: 'Roam and hunt', text: 'Follow the herds and the seasons.', fx: { culture: { curio: 0.6, aggr: 0.55 }, know: { ways: 1.6, making: 1.3 } } },
      { id: 'herd', label: 'Keep herds', text: 'Tame other creatures and move with them.', fx: { culture: { empathy: 0.55 }, know: { growing: 1.3, ways: 1.3 } } },
    ],
  },
  // -------------------------------------------------- Realms
  power: {
    stage: SI.realms, when: (w) => since(w, SI.realms) > 2 * HOUR,
    title: 'Who should rule?',
    text: 'Realms need decisions made for many. Where should power sit?',
    options: () => [
      { id: 'one', label: 'One voice', text: 'A single ruler decides.', fx: { culture: { conc: 0.9, ambition: 0.65 }, know: { order: 1.3 } } },
      { id: 'council', label: 'A council', text: 'A few, chosen or proven, decide together.', fx: { culture: { conc: 0.5 }, know: { order: 1.2, signs: 1.1 } } },
      { id: 'all', label: 'Everyone', text: 'All grown folk have a say.', fx: { culture: { conc: 0.15, empathy: 0.65 }, know: { signs: 1.3 } } },
      { id: 'none', label: 'No rulers', text: 'Custom and agreement, never command.', fx: { culture: { conc: 0.03, conform: 0.7 }, know: { lore: 1.2 } } },
    ],
  },
  firstWar: {
    stage: SI.kin, when: () => false, triggered: true,
    title: 'The first war',
    text: 'Blood has been spilled between our own bands. How should our people answer war?',
    options: () => [
      { id: 'peace', label: 'Honour peace', text: 'Make peace whenever it can be made.', fx: { culture: { calm: 0.8, empathy: 0.75, aggr: 0.2 }, know: { healing: 1.3, order: 1.2 } } },
      { id: 'win', label: 'Fight to win', text: 'If we must fight, fight to the end.', fx: { culture: { aggr: 0.8, ambition: 0.7 }, know: { making: 1.4, energy: 1.2 } } },
      { id: 'guard', label: 'Defend only', text: 'Never strike first; never yield.', fx: { culture: { calm: 0.7, aggr: 0.45 }, know: { shelter: 1.4 } } },
    ],
  },
  pursuit: {
    stage: SI.realms, when: (w) => totalLevel(w) >= 40,
    title: 'What is worth knowing?',
    text: 'Our scholars can\'t study everything at once. Where should the realm\'s curiosity go?',
    options: () => [
      { id: 'machines', label: 'Machines and power', text: 'Engines, metals, forces.', fx: { know: { making: 1.6, energy: 1.6 } } },
      { id: 'life', label: 'Life and healing', text: 'Bodies, food, long lives.', fx: { know: { healing: 1.7, growing: 1.5 } } },
      { id: 'sky', label: 'The sky', text: 'Lenses, paths of worlds, leaving the ground.', fx: { know: { sky: 1.8, ways: 1.3 } } },
      { id: 'mind', label: 'Words and thought', text: 'Writing, numbers, thinking machines.', fx: { know: { signs: 1.7, lore: 1.5 } } },
    ],
  },
  // -------------------------------------------------- Reach
  reachOut: {
    stage: SI.reach, when: (w) => since(w, SI.reach) > HOUR,
    title: 'Why go out there?',
    text: 'Our people have reached orbit. What should they seek among the stars?',
    options: () => [
      { id: 'settle', label: 'New homes', text: 'Settle other worlds.', fx: { reach: 'settle', know: { shelter: 1.3, growing: 1.2 } } },
      { id: 'explore', label: 'The unknown', text: 'Send probes as far as they can fly.', fx: { reach: 'explore', know: { ways: 1.5, sky: 1.3 } } },
      { id: 'others', label: 'Others like us', text: 'Listen and search for other minds.', fx: { reach: 'others', know: { signs: 1.4, sky: 1.3 } } },
      { id: 'guard', label: 'Safety', text: 'Watch the dark and guard the home system.', fx: { reach: 'guard', know: { making: 1.4, energy: 1.3 } } },
    ],
  },
  contact: {
    stage: SI.reach, when: () => false, triggered: true,
    title: 'We are not alone',
    text: 'Our probes have found another thinking species. How should we meet them?',
    options: () => [
      { id: 'reach', label: 'Reach out', text: 'Send greetings and gifts of knowledge.', fx: { contact: 'friendly', culture: { empathy: 0.7 } } },
      { id: 'watch', label: 'Watch in silence', text: 'Learn all we can before they know of us.', fx: { contact: 'wary', culture: { cunning: 0.7 } } },
      { id: 'strength', label: 'Show strength', text: 'Make it clear we are not to be trifled with.', fx: { contact: 'hostile', culture: { aggr: 0.7 } } },
    ],
  },
};

// leanings: how naturally the species would pick each option on its own
function natureWeight(w, opt) {
  const fx = opt.fx;
  if (fx.genes) return lean(w, fx.genes);
  if (fx.culture) return cultLean(w, fx.culture);
  return 1;
}

export function initForks() {
  return { list: [], nextId: 1, queue: [], done: {}, bias: { genes: {}, culture: {}, know: {} }, reach: null, contact: null };
}

function liveOptions(w, kind) {
  return FORKS[kind].options(w).filter(Boolean).map((o) => ({ id: o.id, label: o.label, text: o.text }));
}

export function forkTrigger(w, kind) {
  const F = w.s.forks;
  if (!FORKS[kind] || F.done[kind] || F.queue.includes(kind)) return;
  F.queue.push(kind);
}

export const openFork = (w) => w.s.forks.list.find((f) => f.chosen === null) || null;

export function forksGen(w) {
  const s = w.s, F = s.forks;
  // biases fade
  for (const [map, decay] of [[F.bias.genes, GENE_DECAY], [F.bias.culture, CULTURE_DECAY], [F.bias.know, CULTURE_DECAY]]) {
    for (const k of Object.keys(map)) { map[k][1] *= decay; if (map[k][1] < 0.03) delete map[k]; }
  }
  const open = openFork(w);
  if (open) {
    if (s.time >= open.deadline) resolve(w, open, null);
    return;
  }
  // a new turning point?
  for (const [kind, def] of Object.entries(FORKS)) {
    if (F.done[kind] || F.queue.includes(kind) || def.triggered) continue;
    if (def.stage === s.stage && def.when(w)) F.queue.push(kind);
  }
  while (F.queue.length) {
    const kind = F.queue.shift();
    if (F.done[kind]) continue;
    const def = FORKS[kind];
    if (def.stage > s.stage + 1 || s.stage - def.stage > 1) { F.done[kind] = true; continue; } // the moment passed
    const options = liveOptions(w, kind);
    if (options.length < 2) { F.done[kind] = true; continue; }
    F.done[kind] = true;
    const f = { id: `f${F.nextId++}`, kind, t: s.time, deadline: s.time + FORK_WINDOW, title: def.title, text: def.text, options, chosen: null, by: null, at: null, stage: s.stage };
    F.list.push(f);
    if (F.list.length > 40) F.list.shift();
    w.chron('fork', `A turning point: ${def.title.toLowerCase().replace(/\?$/, '')}.`, 2, { fork: f.id });
    break;
  }
}

// the owner's choice (applied by the server only)
export function applyChoice(w, forkId, optionId) {
  const f = w.s.forks.list.find((x) => x.id === forkId);
  if (!f || f.chosen !== null || !f.options.some((o) => o.id === optionId)) return false;
  resolve(w, f, optionId);
  return true;
}

function resolve(w, f, optionId) {
  const s = w.s, F = s.forks;
  const defs = FORKS[f.kind].options(w).filter(Boolean);
  let opt = defs.find((o) => o.id === optionId);
  let by = 'owner';
  if (!opt) {
    const live = defs.filter((o) => f.options.some((x) => x.id === o.id));
    const pool = live.length ? live : defs;
    opt = pool[w.rng.weighted(pool.map((o) => natureWeight(w, o)))];
    by = 'nature';
  }
  f.chosen = opt.id; f.by = by; f.at = s.time;
  const fx = opt.fx;
  if (fx.genes) {
    const sp = focal(w);
    for (const [k, t] of Object.entries(fx.genes)) {
      F.bias.genes[k] = [t, 1];
      if (sp) sp.g[G[k]] = clamp01(sp.g[G[k]] + Math.sign(t - sp.g[G[k]]) * Math.min(Math.abs(t - sp.g[G[k]]), fx.nudge));
    }
  }
  if (fx.culture) {
    for (const [k, t] of Object.entries(fx.culture)) F.bias.culture[k] = [t, 1];
    if (s.people) for (const m of s.people.inds) for (const [k, t] of Object.entries(fx.culture)) if (m.t[k] !== undefined) m.t[k] = clamp01(m.t[k] + (t - m.t[k]) * 0.15 * (0.5 + m.t.conform));
  }
  if (fx.know) for (const [d, m] of Object.entries(fx.know)) F.bias.know[d] = [m, 1];
  if (fx.reach) F.reach = fx.reach;
  if (fx.contact) F.contact = fx.contact;
  w.chron('fork', by === 'owner' ? `The guiding hand chose: ${opt.label.toLowerCase()}.` : `Left to their own nature, they chose: ${opt.label.toLowerCase()}.`, 2, { fork: f.id });
}

// read helpers for the simulation
export function geneBias(w) { return Object.entries(w.s.forks.bias.genes); }
export function cultureBias(w, k) { const b = w.s.forks.bias.culture[k]; return b ? b : null; }
export function knowMult(w, d) { const b = w.s.forks.bias.know[d]; return b ? 1 + (b[0] - 1) * b[1] : 1; }
export { level };
