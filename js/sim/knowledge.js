// Knowledge grows only out of what a people lives through: hunger teaches
// growing, cold teaches warmth and shelter, sickness teaches healing, war
// teaches making and order, wonder teaches the sky. There is no tech tree;
// the only prerequisites are physical (you cannot cast metal without heat),
// and every world's discoveries come in a different order, under different
// names, shaped by what its planet offers.
import { clamp } from './util.js';

export const DOMAINS = [
  { k: 'energy',  gloss: 'heat and power' },
  { k: 'making',  gloss: 'tools and materials' },
  { k: 'growing', gloss: 'raising food' },
  { k: 'shelter', gloss: 'building' },
  { k: 'healing', gloss: 'bodies and sickness' },
  { k: 'ways',    gloss: 'travel and finding the way' },
  { k: 'signs',   gloss: 'speech, marks and numbers' },
  { k: 'lore',    gloss: 'how the world works' },
  { k: 'order',   gloss: 'customs, law and rule' },
  { k: 'sky',     gloss: 'the sky and what lies beyond' },
];
export const DK = DOMAINS.map((d) => d.k);
export const MAX_LEVEL = 12;

// only physical prerequisites
function allowed(lv, d, next) {
  const L = (k) => lv[k] || 0;
  switch (d) {
    case 'making': return next <= 3 || L('energy') >= next - 3;
    case 'shelter': return next <= 2 || L('making') >= next - 2;
    case 'growing': return next <= 2 || L('making') >= next - 3;
    case 'healing': return next <= 3 || L('lore') >= next - 3;
    case 'ways': return next <= 3 || (L('making') >= next - 2 && (next <= 6 || L('energy') >= next - 2));
    case 'lore': return next <= 3 || L('signs') >= next - 2;
    case 'order': return next <= 2 || L('signs') >= next - 3;
    case 'sky': return next <= 2 || (L('signs') >= next - 2 && (next <= 5 || (L('energy') >= next - 1 && L('making') >= next - 1)));
    case 'energy': return next <= 2 || L('making') >= next - 2;
    default: return true;
  }
}

export const cost = (level) => 60 * Math.pow(2.05, level);

// words for each band of a domain, filled in from the planet
const GLOSSES = {
  energy: [['taming {energy}', 'keeping {energy} through the night', 'carrying {energy} from place to place'],
    ['bending {energy} to work', 'storing power in {mat}', 'engines of {energy}'], ['the unseen current', 'power from the smallest things', 'power drawn from the star itself']],
  making: [['sharp edges of {mat}', 'cord and binding', 'shaping {mat2}'], ['melting {mat} into new forms', 'machines of many parts', 'tools that make tools'],
    ['materials no world gave them', 'building at the scale of dust', 'self-making machines']],
  growing: [['knowing which things are good to eat', 'keeping food through hard seasons', 'tending wild patches'],
    ['raising food on purpose', 'breeding better crops and herds', 'water led to the fields'], ['food from the smallest builders of life', 'feeding millions from little ground', 'gardens sealed from the world']],
  shelter: [['windbreaks and hollows', 'raised frames of {mat2}', 'lasting homes'], ['walls of {mat}', 'towers and great halls', 'cities laid out by plan'],
    ['structures that float or sink at will', 'homes sealed against any air', 'habitats beyond the world']],
  healing: [['herbs and poultices', 'setting broken limbs', 'caring for the sick apart'], ['seeing the tiny things that sicken', 'cutting to cure', 'medicines made, not found'],
    ['reading the body\'s own code', 'mending the code of life', 'long, long lives']],
  ways: [['tracking and trails', 'floating on the water', 'reading the land'], ['wheels and roads', 'great vessels', 'machines that carry many'],
    ['flight', 'crossing the world in hours', 'lifting free of the world']],
  signs: [['names for everything', 'counting', 'marks that hold meaning'], ['writing', 'numbers that predict', 'copying words for many'],
    ['thinking machines', 'all knowledge everywhere at once', 'speaking across the void']],
  lore: [['watching how things fall and flow', 'knowing the seasons', 'sorting living things'], ['testing ideas', 'the stuff all things are made of', 'how life changes over ages'],
    ['the hidden rules beneath matter', 'the age and size of everything', 'bending space a little']],
  order: [['customs everyone keeps', 'settling feuds by rule', 'elders who judge'], ['written law', 'offices and duties', 'rule over many places'],
    ['governing whole worlds', 'law for strangers from beyond', 'councils across the stars']],
  sky: [['naming the lights above', 'tracking the moons and seasons', 'calendars of the star'], ['lenses that bring the sky close', 'the paths of worlds', 'rockets of {energy}'],
    ['reaching orbit', 'landing on other worlds', 'crossing between stars']],
};

export function discoveryGloss(w, d, level) {
  const band = level <= 3 ? 0 : level <= 7 ? 1 : 2;
  const opts = GLOSSES[d][band];
  const p = w.planet;
  const energy = w.s.climate.o2 > 0.3 ? p.energyO2 : p.energyNoO2;
  const txt = opts[(level + w.s.seed) % opts.length];
  return txt.replace('{energy}', energy).replace('{mat}', p.materials[0]).replace('{mat2}', p.materials[1]);
}

// add experience; returns new discoveries
export function learn(w, xpGain, by) {
  const K = w.s.know;
  const out = [];
  for (const d of DK) {
    const add = xpGain[d] || 0;
    if (add <= 0) continue;
    K.xp[d] = (K.xp[d] || 0) + add;
    const lv = K.lvl[d] || 0;
    if (lv >= MAX_LEVEL) { K.xp[d] = Math.min(K.xp[d], cost(lv)); continue; }
    const c = cost(lv);
    if (K.xp[d] >= c) {
      if (!allowed(K.lvl, d, lv + 1)) { K.xp[d] = Math.min(K.xp[d], c * 1.5); continue; }
      K.xp[d] -= c;
      K.lvl[d] = lv + 1;
      const name = w.lang.named(`d:${d}:${lv + 1}`, 2, 3);
      const found = { d, l: lv + 1, t: w.s.time, y: Math.floor(w.s.years), name, gloss: discoveryGloss(w, d, lv + 1), by: by ? by(d) : null };
      K.found.push(found);
      out.push(found);
    }
  }
  return out;
}

export const level = (w, d) => w.s.know.lvl[d] || 0;
export const totalLevel = (w) => DK.reduce((a, d) => a + (w.s.know.lvl[d] || 0), 0);
export function capability(w, ...ds) { return ds.reduce((a, d) => a + level(w, d), 0) / ds.length; }
export const clampLevel = (x) => clamp(x, 0, MAX_LEVEL);
