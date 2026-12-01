// Shared maths for the simulation. Everything here is deterministic: the
// server (Node 26) and every browser (Chrome) compute exactly the same numbers.
// Never use Math.random or Math.hypot anywhere under js/sim.

// Seeded dice. Each world carries its own generator state in its save.
export class Rng {
  constructor(state) { this.s = state | 0; }
  next() {
    this.s = (this.s + 0x6D2B79F5) | 0;
    let t = Math.imul(this.s ^ (this.s >>> 15), 1 | this.s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a, b) { return a + (b - a) * this.next(); }
  int(n) { return Math.floor(this.next() * n); }
  chance(p) { return this.next() < p; }
  pick(arr) { return arr[Math.floor(this.next() * arr.length)]; }
  gauss() {
    let u = 0, v = 0;
    while (u === 0) u = this.next();
    while (v === 0) v = this.next();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }
  // weighted choice: weights array -> index
  weighted(ws) {
    let tot = 0;
    for (const w of ws) tot += Math.max(0, w);
    if (tot <= 0) return this.int(ws.length);
    let r = this.next() * tot;
    for (let i = 0; i < ws.length; i++) { r -= Math.max(0, ws[i]); if (r <= 0) return i; }
    return ws.length - 1;
  }
}

// a stand-alone generator from a seed (world generation, names)
export function mulberry32(seed) {
  const r = new Rng(seed);
  return () => r.next();
}

// FNV-1a string hash -> unsigned 32-bit
export function hashStr(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}
export function hashMix(...parts) { return hashStr(parts.map(String).join('|')); }

export function hypot(x, y, z = 0) { return Math.sqrt(x * x + y * y + z * z); }
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (e0, e1, x) => { const t = clamp01((x - e0) / (e1 - e0)); return t * t * (3 - 2 * t); };
export const round3 = (v) => Math.round(v * 1000) / 1000;

// round every number in a plain object tree to 3 decimals (saves)
export function roundDeep(o) {
  if (typeof o === 'number') return Number.isInteger(o) ? o : round3(o);
  if (Array.isArray(o)) return o.map(roundDeep);
  if (o && typeof o === 'object') {
    const r = {};
    for (const k of Object.keys(o)) r[k] = roundDeep(o[k]);
    return r;
  }
  return o;
}

// value noise for planet surfaces
export function makeNoise2D(rand) {
  const p = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
  const perm = new Uint16Array(512);
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
  const vals = new Float32Array(256);
  for (let i = 0; i < 256; i++) vals[i] = rand();
  const lat = (ix, iy) => vals[perm[(ix & 255) + perm[iy & 255]]];
  return function (x, y) {
    const ix = Math.floor(x), iy = Math.floor(y);
    const fx = x - ix, fy = y - iy;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    return lerp(lerp(lat(ix, iy), lat(ix + 1, iy), sx), lerp(lat(ix, iy + 1), lat(ix + 1, iy + 1), sx), sy);
  };
}
export function fbm(noise, x, y, oct = 4) {
  let amp = 1, f = 1, s = 0, n = 0;
  for (let i = 0; i < oct; i++) { s += noise(x * f, y * f) * amp; n += amp; amp *= 0.5; f *= 2.03; }
  return s / n;
}
