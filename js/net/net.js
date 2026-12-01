// Connects a browser to the shared Firstlight universe (Firebase Realtime
// Database REST API). The server (server/tick.js) owns and advances every
// world. A browser can only:
//   - sign in anonymously (Firebase Auth) so it has a private owner id,
//   - claim one empty home system,
//   - record its owner's choice at an open fork,
// and download saved worlds to watch.
//
// Layout under /fl:
//   worlds/<i>          { claim: {uid, at}, ...summary written by the server }
//   state/<i>           gzip+base64 of the saved world
//   stamp/<i>           { t, sum, worldNo, at }
//   choices/<i>/<fork>  { option, uid, at }   (create-only, owner only)
//   registry/<key>      { at, sig }           fingerprints of past species
//   meta                { lastTick }
import { FL_DB_URL, FIREBASE_API_KEY } from '../config.js';
import { SLOTS } from '../sim/constants.js';

const TS = { '.sv': 'timestamp' };
const AUTH_KEY = 'fl-auth';

async function unGzipB64(b64) {
  const bin = atob(b64);
  const buf = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
  const stream = new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).text();
}

export class Net {
  constructor() {
    this.url = (localStorage.getItem('fl-db') || FL_DB_URL || '').replace(/\/+$/, '');
    this.mock = /^http:\/\/(localhost|127\.0\.0\.1)/.test(this.url);
    this.enabled = !!this.url && (this.mock || !!FIREBASE_API_KEY) && typeof DecompressionStream !== 'undefined';
    this.status = this.enabled ? 'connecting' : 'alone';
    this.worlds = {};
    this.meta = null;
    this.auth = null;
  }

  // ---------------------------------------------------------------- identity
  async signIn() {
    if (this.mock) {
      let uid = localStorage.getItem('fl-mock-uid');
      if (!uid) { uid = 'mock-' + crypto.randomUUID(); localStorage.setItem('fl-mock-uid', uid); }
      this.auth = { uid };
      return uid;
    }
    let a = null;
    try { a = JSON.parse(localStorage.getItem(AUTH_KEY) || 'null'); } catch { a = null; }
    if (a && a.refresh) {
      if (Date.now() < a.exp - 60000) { this.auth = a; return a.uid; }
      const r = await fetch(`https://securetoken.googleapis.com/v1/token?key=${FIREBASE_API_KEY}`, {
        method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: a.refresh }),
      });
      if (r.ok) {
        const j = await r.json();
        a = { uid: j.user_id, id: j.id_token, refresh: j.refresh_token, exp: Date.now() + (+j.expires_in) * 1000 };
        localStorage.setItem(AUTH_KEY, JSON.stringify(a));
        this.auth = a;
        return a.uid;
      }
      // keep the old identity record: losing it would mean losing the world
      console.warn('Firstlight: could not refresh sign-in', r.status);
      throw new Error('sign-in refresh failed');
    }
    const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${FIREBASE_API_KEY}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ returnSecureToken: true }),
    });
    if (!r.ok) throw new Error(`anonymous sign-in failed: ${r.status}`);
    const j = await r.json();
    a = { uid: j.localId, id: j.idToken, refresh: j.refreshToken, exp: Date.now() + (+j.expiresIn) * 1000 };
    localStorage.setItem(AUTH_KEY, JSON.stringify(a));
    this.auth = a;
    return a.uid;
  }
  get uid() { return this.auth ? this.auth.uid : null; }

  async req(method, path, body, needAuth = false) {
    if (needAuth && !this.mock) await this.signIn();
    const q = needAuth && !this.mock && this.auth?.id ? `?auth=${encodeURIComponent(this.auth.id)}` : '';
    const r = await fetch(`${this.url}/fl/${path}.json${q}`, { method, body: body === undefined ? undefined : JSON.stringify(body) });
    if (!r.ok) { const e = new Error(`${method} ${path}: ${r.status}`); e.status = r.status; throw e; }
    return r.json();
  }

  async refresh() {
    this.worlds = (await this.req('GET', 'worlds')) || {};
    this.meta = await this.req('GET', 'meta');
    this.status = 'online';
    return this.worlds;
  }

  myWorld() {
    for (const [i, w] of Object.entries(this.worlds)) if (w?.claim?.uid && w.claim.uid === this.uid) return +i;
    return null;
  }
  freeSlots() {
    const out = [];
    for (let i = 0; i < SLOTS; i++) if (!this.worlds[i]?.claim) out.push(i);
    return out;
  }

  // claim an empty home system; returns its index or null if all are taken
  async claim() {
    const free = this.freeSlots().sort(() => Math.random() - 0.5);
    for (const i of free) {
      try {
        await this.req('PUT', `worlds/${i}/claim`, { uid: this.uid, at: TS }, true);
        const c = await this.req('GET', `worlds/${i}/claim`);
        if (c && c.uid === this.uid) { (this.worlds[i] ||= {}).claim = c; return i; }
      } catch (e) { if (e.status !== 401 && e.status !== 403) throw e; }
    }
    return null;
  }

  async registry() {
    const r = (await this.req('GET', 'registry')) || {};
    return Object.values(r);
  }

  async getStamp(i) { return this.req('GET', `stamp/${i}`); }
  async loadState(i) {
    const [stamp, str] = await Promise.all([this.getStamp(i), this.req('GET', `state/${i}`)]);
    if (!str) return null;
    return { stamp, obj: JSON.parse(await unGzipB64(str)) };
  }

  // the owner's answer at a fork; the server applies it on its next turn
  async choose(slot, forkId, option) {
    await this.req('PUT', `choices/${slot}/${forkId}`, { option, uid: this.uid, at: TS }, true);
  }
  async myChoice(slot, forkId) { return this.req('GET', `choices/${slot}/${forkId}`); }
}
