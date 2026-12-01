// Firstlight. Each visitor owns one home system in a shared galaxy. Their
// species starts as a single cell and lives on its own, around the clock; at a
// few great turning points the owner may choose a direction.
//
// With a shared database configured (js/config.js) the worlds live on the
// server (server/tick.js, every 10 minutes) and keep going while no one is
// watching. This page downloads a saved world and replays it forward with the
// same dice and fixed steps as the server, so what you see is what the server
// computes; every minute it compares fingerprints and quietly reloads if they
// differ. Without a database it runs a world in this browser alone.
import { World } from './sim/world.js';
import { SLOTS, DAY } from './sim/constants.js';
import { Renderer } from './render/renderer.js';
import { UI } from './ui/ui.js';
import { Net } from './net/net.js';

const LOCAL_SAVE = 'fl-local-v1';
const CHECK_EVERY = 60000;
const SUMS_KEPT = 4000;

class App {
  constructor() {
    this.net = new Net();
    // ?preview=<days>: a throwaway world run forward that many days, never saved (for checking later stages)
    this.preview = +(new URLSearchParams(location.search).get('preview') || 0);
    this.mode = this.net.enabled && !this.preview ? 'shared' : 'local';
    this.sums = new Map();
    this.pending = {};
    this.own = null;
    this.start().catch((e) => { console.error(e); this.splash(`Something went wrong: ${String(e.message || e)}. Try reloading.`); });
  }

  splash(text) {
    let el = document.getElementById('splash');
    if (!text) { el?.classList.add('gone'); setTimeout(() => el?.remove(), 600); return; }
    if (!el) { el = document.createElement('div'); el.id = 'splash'; document.body.appendChild(el); }
    el.innerHTML = `<div class="panel"><div class="glow"></div><h2>Firstlight</h2><p>${text}</p></div>`;
  }

  async start() {
    if (this.mode === 'shared') {
      try { await this.startShared(); } catch (e) {
        console.warn('Universe unreachable, playing alone', e);
        this.net.status = 'offline';
        this.mode = 'local';
      }
    }
    if (this.mode === 'local') await this.startLocal();
    this.renderer = new Renderer(document.getElementById('view'), this);
    this.renderer.setWorld(this.world);
    this.ui = new UI(this);
    this.world.events.length = 0;
    this.refreshGalaxy();
    this.splash(null);
    this.last = performance.now();
    requestAnimationFrame((t) => this.frame(t));
    if (this.mode === 'shared') setInterval(() => this.check(), CHECK_EVERY);
    else { setInterval(() => this.saveLocal(), 20000); window.addEventListener('beforeunload', () => this.saveLocal()); }
  }

  // ------------------------------------------------------------- shared universe
  async startShared() {
    this.splash('Reaching the universe…');
    await this.net.signIn();
    await this.net.refresh();
    this.own = this.net.myWorld();
    if (this.own === null && this.net.freeSlots().length) {
      this.splash('Finding you an empty star…');
      this.own = await this.net.claim();
    }
    const saved = localStorage.getItem('fl-watch');
    let watch = saved !== null && this.net.worlds[saved]?.claim ? +saved : this.own;
    if (watch === null) {
      const list = Object.entries(this.net.worlds).filter(([, w]) => w?.claim).sort((a, b) => (b[1].stage || 0) - (a[1].stage || 0));
      if (!list.length) throw new Error('No world to watch');
      watch = +list[0][0];
    }
    const { world, stamp } = await this.fetchWorld(watch, 'Downloading the world…');
    this.world = world;
    this.watching = watch;
    this.stamp = stamp;
    await this.checkPending();
  }

  async fetchWorld(slot, title) {
    const snap = await this.net.loadState(slot);
    let world, stamp = null;
    if (snap && snap.obj.claimAt === this.net.worlds[slot]?.claim?.at) {
      world = World.deserialize(snap.obj);
      stamp = snap.stamp;
    } else {
      // a world so new the server hasn't turned it yet: found it exactly as the server will
      const claim = this.net.worlds[slot].claim;
      this.splash('The first cells are stirring…');
      world = World.found({ slot, claimAt: claim.at, uid: claim.uid, registry: await this.net.registry() });
    }
    this.record(world);
    await this.replayTo(world, world.targetTime(Date.now()), title);
    return { world, stamp };
  }

  record(w) { this.recording = w; this.sums.clear(); this.sums.set(w.s.time, w.checksum()); }

  stepWorld(w) {
    w.step();
    if (w === this.recording) {
      this.sums.set(w.s.time, w.checksum());
      if (this.sums.size > SUMS_KEPT) this.sums.delete(this.sums.keys().next().value);
    }
  }

  replayTo(w, target, title) {
    return new Promise((resolve) => {
      const total = Math.max(1, target - w.s.time), start = w.s.time;
      const chunk = () => {
        const t0 = performance.now();
        while (w.s.time + 1 <= target && performance.now() - t0 < 40) { this.stepWorld(w); w.events.length = 0; }
        if (title && total > 3000) this.splash(`${title} ${Math.round(((w.s.time - start) / total) * 100)}%`);
        if (w.s.time + 1 <= target) setTimeout(chunk, 0); else resolve(w);
      };
      chunk();
    });
  }

  async check() {
    if (this.mode !== 'shared' || this.busy) return;
    try {
      await this.net.refresh();
      this.refreshGalaxy();
      await this.checkPending();
      const st = await this.net.getStamp(this.watching);
      if (!st || (this.stamp && st.t === this.stamp.t)) return;
      if (this.world.s.time < st.t) return;
      if (this.sums.get(st.t) === st.sum) { this.stamp = st; return; }
      console.info(`Firstlight: fingerprint differs at t=${st.t}; loading the server's world`);
      await this.resync(this.watching);
    } catch (e) { this.net.status = 'offline'; console.warn(e); }
  }

  // an owner's answer that the server hasn't applied yet
  async checkPending() {
    for (const id of Object.keys(this.pending)) if (!this.world.openFork() || this.world.openFork().id !== id) delete this.pending[id];
    const f = this.world.openFork();
    if (f && this.isOwner() && !this.pending[f.id]) {
      const c = await this.net.myChoice(this.own, f.id).catch(() => null);
      if (c && c.option) this.pending[f.id] = c.option;
    }
  }

  async resync(slot) {
    if (this.busy) return;
    this.busy = true;
    try {
      const { world, stamp } = await this.fetchWorld(slot, null);
      const switching = slot !== this.watching;
      this.world = world;
      this.watching = slot;
      this.stamp = stamp;
      world.events.length = 0;
      if (switching || !this.renderer.world || this.renderer.world.s.stage !== world.s.stage) this.renderer.setWorld(world);
      else { this.renderer.world = world; this.renderer.life.world = world; this.renderer.globe.world = world; }
      this.refreshGalaxy();
    } catch (e) { console.warn('Resync failed', e); } finally { this.busy = false; }
  }

  async watch(slot) {
    if (this.mode !== 'shared') { this.ui.toast('Other worlds appear once the shared universe is set up.', 'info'); return; }
    if (slot === this.watching || !this.net.worlds[slot]?.claim) return;
    if (slot === this.own) localStorage.removeItem('fl-watch'); else localStorage.setItem('fl-watch', String(slot));
    this.ui.toast('Travelling to another world…', 'info');
    await this.resync(slot);
    this.ui.setLens('life');
  }
  goHome() { if (this.own !== null) this.watch(this.own); }

  isOwner() { return this.mode === 'local' || (this.own !== null && this.own === this.watching); }

  async choose(forkId, option) {
    if (!this.isOwner()) return;
    if (this.mode === 'local') { this.world.applyChoice(forkId, option); this.saveLocal(); return; }
    try {
      await this.net.choose(this.own, forkId, option);
      this.pending[forkId] = option;
      this.ui.toast('Your choice is made. It takes hold at the universe\'s next turn.', 'fork');
    } catch (e) {
      console.warn(e);
      this.ui.toast(e.status === 401 || e.status === 403 ? 'That choice has already been made.' : 'Could not reach the universe; try again in a moment.', 'info');
    }
  }

  galaxyWorlds() {
    const out = {};
    if (this.mode === 'shared') for (const [i, w] of Object.entries(this.net.worlds)) if (w?.claim) out[i] = w.name ? w : { stage: 0 };
    out[this.watching] = this.world.summary();
    return out;
  }
  refreshGalaxy() { this.renderer?.stars.setWorlds(this.galaxyWorlds(), this.watching); }

  // ------------------------------------------------------------- alone in a browser
  async startLocal() {
    if (this.preview) {
      const w = World.found({ slot: +(new URLSearchParams(location.search).get('slot') || 0), claimAt: Date.now() - this.preview * DAY * 1000, uid: 'preview-' + (new URLSearchParams(location.search).get('seed') || '1') });
      this.record(w);
      await this.replayTo(w, w.targetTime(Date.now()), `Running ${this.preview} days of history…`);
      this.world = w; this.watching = w.s.slot; this.own = w.s.slot;
      return;
    }
    let w = null;
    try {
      const raw = localStorage.getItem(LOCAL_SAVE);
      if (raw) w = World.deserialize(JSON.parse(raw));
    } catch (e) { console.warn('Local save unreadable', e); }
    if (!w) {
      let uid = localStorage.getItem('fl-local-uid');
      if (!uid) { uid = 'local-' + crypto.randomUUID(); localStorage.setItem('fl-local-uid', uid); }
      w = World.found({ slot: Math.floor(Math.random() * SLOTS), claimAt: Date.now(), uid });
    }
    // while closed it kept living, up to a month
    const behind = w.targetTime(Date.now()) - w.s.time;
    if (behind > 30 * DAY) { w.s.anchorSim = w.s.time + 30 * DAY; w.s.anchorWall = Date.now(); }
    this.record(w);
    await this.replayTo(w, w.targetTime(Date.now()), 'Catching up with your world…');
    this.world = w;
    this.watching = w.s.slot;
    this.own = w.s.slot;
  }
  saveLocal() {
    if (this.mode !== 'local' || this.preview) return;
    try { localStorage.setItem(LOCAL_SAVE, JSON.stringify(this.world.serialize())); } catch (e) { console.warn('Save failed', e); }
  }

  // ------------------------------------------------------------- the clock
  frame(now) {
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    const w = this.world;
    const target = w.targetTime(Date.now());
    if (this.mode === 'shared' && !this.busy && target - w.s.time > 1800) this.resync(this.watching);
    let n = 0;
    while (w.s.time + 1 <= target && n++ < 600) this.stepWorld(w);
    this.renderer.update(dt);
    this.ui.frame(dt);
    requestAnimationFrame((t) => this.frame(t));
  }
}

window.app = new App();
