// The galaxy every visitor shares, and the planets in it. The galaxy's layout
// comes only from UNIVERSE, so every browser and the server see the same stars.
// A homeworld's own nature comes from its world seed, so no two are alike.
import { UNIVERSE, SLOTS, GRID_W, GRID_H } from './constants.js';
import { mulberry32, hashMix, hashStr, makeNoise2D, fbm, clamp01, hypot } from './util.js';
import { Language } from './language.js';

export const STAR_CLASSES = [
  { id: 'ember', color: 0xff8a5c, light: 0.45, w: 4 },
  { id: 'amber', color: 0xffc070, light: 0.7, w: 3 },
  { id: 'gold',  color: 0xfff0b0, light: 1.0, w: 3 },
  { id: 'white', color: 0xf4f6ff, light: 1.25, w: 2 },
  { id: 'blue',  color: 0xa8c4ff, light: 1.6, w: 1 },
];

let _galaxy = null;
export function galaxy() {
  if (_galaxy) return _galaxy;
  const r = mulberry32(hashStr(UNIVERSE));
  const lang = new Language(hashStr(UNIVERSE + ':stars'));
  const systems = [];
  const N = 44;
  for (let i = 0; i < N; i++) {
    // two loose spiral arms plus a scattered halo
    let x, y, z;
    for (let tries = 0; tries < 40; tries++) {
      const arm = i % 2;
      const t = 0.15 + r() * 0.85;
      const ang = arm * Math.PI + t * 4.2 + (r() - 0.5) * 0.7;
      const rad = 12 + t * 88;
      x = Math.cos(ang) * rad + (r() - 0.5) * 10;
      z = Math.sin(ang) * rad + (r() - 0.5) * 10;
      y = (r() - 0.5) * 6;
      if (systems.every((s) => hypot(s.x - x, s.y - y, s.z - z) > 9)) break;
    }
    const ws = STAR_CLASSES.map((c) => c.w);
    let pick = r() * ws.reduce((a, b) => a + b, 0), cls = 0;
    for (; cls < ws.length - 1; cls++) { pick -= ws[cls]; if (pick <= 0) break; }
    systems.push({ id: i, x, y, z, star: STAR_CLASSES[cls].id, name: lang.named('star' + i, 2, 3), planets: 2 + Math.floor(r() * 6), home: -1 });
  }
  // spread the home systems through the galaxy
  const order = systems.map((s) => s.id).sort((a, b) => hashMix('home', a) - hashMix('home', b));
  const homes = [];
  for (const id of order) {
    if (homes.length >= SLOTS) break;
    const s = systems[id];
    if (homes.every((h) => hypot(systems[h].x - s.x, systems[h].z - s.z) > 18)) homes.push(id);
  }
  for (const id of order) { if (homes.length >= SLOTS) break; if (!homes.includes(id)) homes.push(id); }
  homes.forEach((id, slot) => { systems[id].home = slot; });
  _galaxy = { systems, homes };
  return _galaxy;
}
export const starClass = (id) => STAR_CLASSES.find((c) => c.id === id) || STAR_CLASSES[2];
export const homeSystem = (slot) => galaxy().systems[galaxy().homes[slot]];
export function systemDistance(a, b) {
  const s = galaxy().systems;
  return hypot(s[a].x - s[b].x, s[a].y - s[b].y, s[a].z - s[b].z);
}

// Hard things a people can shape, chosen per world.
const MATERIALS = ['stone', 'glassy sand', 'crystal', 'shell', 'red ore', 'basalt', 'bone', 'coral rock', 'ice', 'clay'];
// What their earliest energy might come from: depends on the air.
const ENERGIES_O2 = ['flame', 'flame', 'flame', 'hot springs'];
const ENERGIES_NO = ['hot springs', 'vent heat', 'sun-stones', 'living light', 'lightning stones'];

// The nature of a homeworld, from its seed and its star.
export function makePlanet(seed, slot) {
  const sys = homeSystem(slot);
  const sc = starClass(sys.star);
  const r = mulberry32(seed ^ 0x51ed27);
  const orbit = 0.7 + r() * 0.6;
  const thick = r();
  const temp = clamp01(0.5 + (sc.light / (orbit * orbit) - 1) * 0.28 + (thick - 0.5) * 0.2 + (r() - 0.5) * 0.15);
  const p = {
    seed, slot, system: sys.id, star: sys.star, starName: sys.name,
    orbit, temp,
    light: clamp01(sc.light / (orbit * orbit) * (1 - thick * 0.35) * 0.8),
    atmos: thick,
    o2Start: r() * 0.12,
    gravity: 0.4 + r() * 1.9,
    ocean: 0.35 + r() * 0.58,
    volcanism: r(),
    moons: Math.floor(r() * r() * 5),
    tilt: r() * 40,
    dayHours: 8 + Math.floor(r() * 50),
    rings: r() < 0.12,
    hue: r(),
    materials: [],
  };
  const mats = MATERIALS.slice();
  for (let i = 0; i < 2; i++) p.materials.push(mats.splice(Math.floor(r() * mats.length), 1)[0]);
  p.energyNoO2 = ENERGIES_NO[Math.floor(r() * ENERGIES_NO.length)];
  p.energyO2 = ENERGIES_O2[Math.floor(r() * ENERGIES_O2.length)];
  // other planets in the home system (worlds to reach later)
  p.siblings = [];
  for (let i = 0; i < sys.planets - 1; i++) p.siblings.push({ kind: r() < 0.4 ? 'giant' : r() < 0.5 ? 'rock' : 'ice', d: 0.3 + i * 0.7 + r() * 0.4 });
  return p;
}

// The surface: a coarse equirectangular grid of height, warmth and moisture.
export function makeSurface(p) {
  const r = mulberry32(p.seed ^ 0x7a11);
  const n = makeNoise2D(r), m = makeNoise2D(r);
  const h = new Float32Array(GRID_W * GRID_H), warm = new Float32Array(GRID_W * GRID_H), wet = new Float32Array(GRID_W * GRID_H);
  for (let y = 0; y < GRID_H; y++) {
    for (let x = 0; x < GRID_W; x++) {
      // wrap east-west by sampling a cylinder
      const a = (x / GRID_W) * Math.PI * 2;
      const cx = Math.cos(a) * 2.2 + 5, cz = Math.sin(a) * 2.2 + 5;
      const i = y * GRID_W + x;
      h[i] = fbm(n, cx + y * 0.37, cz + y * 0.21, 5);
      wet[i] = fbm(m, cx * 1.3 + 11, cz * 1.3 + y * 0.3, 3);
      const lat = Math.abs(y + 0.5 - GRID_H / 2) / (GRID_H / 2);
      warm[i] = clamp01(p.temp + 0.28 - lat * (0.45 + p.tilt / 200));
    }
  }
  // sea level so that `ocean` of the surface is under water
  const sorted = Array.from(h).sort((a, b) => a - b);
  const sea = sorted[Math.floor(p.ocean * (sorted.length - 1))];
  const cells = [];
  let land = 0, coast = 0;
  for (let y = 0; y < GRID_H; y++) {
    for (let x = 0; x < GRID_W; x++) {
      const i = y * GRID_W + x;
      const isLand = h[i] > sea;
      const height = (h[i] - sea) / Math.max(0.05, 1 - sea);
      let biome;
      if (!isLand) biome = h[i] < sea - 0.08 ? 'deep' : 'shallow';
      else if (warm[i] < 0.15) biome = 'ice';
      else if (height > 0.55) biome = 'peaks';
      else if (wet[i] < 0.38 && warm[i] > 0.5) biome = 'dunes';
      else if (wet[i] > 0.55) biome = 'fronds';
      else biome = 'plains';
      if (!isLand && warm[i] < 0.08) biome = 'ice';
      cells.push({ x, y, land: isLand, height, warm: warm[i], wet: wet[i], biome });
      if (isLand) land++;
    }
  }
  for (const c of cells) {
    if (!c.land) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const o = cells[((c.y + dy + GRID_H) % GRID_H) * GRID_W + ((c.x + dx + GRID_W) % GRID_W)];
      if (o && !o.land) { c.coast = true; coast++; break; }
    }
  }
  // how many people a cell can feed (before farming)
  for (const c of cells) {
    c.fertile = !c.land ? 0 : c.biome === 'fronds' ? 1 : c.biome === 'plains' ? 0.8 : c.biome === 'dunes' ? 0.25 : c.biome === 'peaks' ? 0.3 : 0.1;
    if (c.coast) c.fertile += 0.3;
  }
  return { cells, landShare: land / cells.length, coastShare: coast / cells.length, sea };
}
export const cellAt = (surf, x, y) => surf.cells[((y + GRID_H) % GRID_H) * GRID_W + ((x + GRID_W) % GRID_W)];
