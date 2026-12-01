// Every world grows its own tongue: a seeded set of sounds and syllable shapes.
// All names (species, peoples, places, discoveries, stars) are words in it.
import { mulberry32, hashStr } from './util.js';

const ONSETS = ['k', 'm', 'n', 't', 'r', 'l', 's', 'v', 'b', 'd', 'g', 'h', 'th', 'sh', 'z', 'y', 'f', 'p', 'kh', 'j', 'w', 'q', 'ch', 'dr', 'tr', 'br', 'sk', 'st', 'gl', 'x', 'ph', 'ts', 'mm', 'ng', 'vr', 'zh'];
const VOWELS = ['a', 'e', 'i', 'o', 'u', 'ae', 'ia', 'ou', 'ei', 'y', 'aa', 'oo', 'ui', 'ao', 'io', 'au', 'eo', 'ii'];
const CODAS = ['n', 'r', 'l', 's', 'th', 'k', 'm', 'sh', 'x', 'nd', 'rn', 'lt', 'ng', 'z', 'q', 'v', 'sk', 'rm'];
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

function sample(arr, n, r) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a.slice(0, n);
}

export class Language {
  constructor(seed) {
    this.seed = seed >>> 0;
    const r = mulberry32(this.seed * 31 + 7);
    this.onsets = sample(ONSETS, 8 + Math.floor(r() * 10), r);
    this.vowels = sample(VOWELS, 4 + Math.floor(r() * 6), r);
    this.codas = sample(CODAS, 2 + Math.floor(r() * 7), r);
    this.codaRate = 0.12 + r() * 0.5;
    this.onsetRate = 0.6 + r() * 0.4;
    this.joiner = r() < 0.3 ? (r() < 0.5 ? "'" : '-') : '';
    this.cache = {};
  }
  syl(r) {
    const on = r() < this.onsetRate ? this.onsets[Math.floor(r() * this.onsets.length)] : '';
    const v = this.vowels[Math.floor(r() * this.vowels.length)];
    const co = r() < this.codaRate ? this.codas[Math.floor(r() * this.codas.length)] : '';
    return on + v + co;
  }
  word(min, max, r) {
    const n = min + Math.floor(r() * (max - min + 1));
    let s = '';
    for (let i = 0; i < n; i++) s += (i === 1 && this.joiner && r() < 0.35 ? this.joiner : '') + this.syl(r);
    s = s.replace(/(.)\1\1+/g, '$1$1');
    if (s.replace(/['-]/g, '').length < 2) s += this.vowels[0];
    return cap(s.slice(0, 11));
  }
  // the same key always gives the same word in this language
  named(key, min = 2, max = 3) {
    if (!this.cache[key]) this.cache[key] = this.word(min, max, mulberry32(hashStr(key) ^ this.seed));
    return this.cache[key];
  }
  // a fresh word from the world's dice (people's names etc.)
  fresh(rng, min = 1, max = 2) { return this.word(min, max, () => rng.next()); }
}
