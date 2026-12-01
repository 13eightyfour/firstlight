// The Life view: a living diorama of the world as it is now.
// Drift and Bonding are seen down a microscope in the young sea; from Bodies on
// we pull back to a stretch of coast with creatures in the water, on the land
// and in the air, and later the camps, towns and launch towers of the people.
// Motion here is only for show; what lives and dies comes from the simulation.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { makeKit, modeFor } from './creature.js';
import { skyDome, softDotTexture, rayTexture, worldColors } from './common.js';
import { G, bodyPlan, distance } from '../sim/genome.js';
import { makeNoise2D, mulberry32, fbm } from '../sim/util.js';
import { STAGE_INDEX as SI } from '../sim/constants.js';
import { level } from '../sim/knowledge.js';

const rand = Math.random; // cosmetic only

export class LifeView {
  constructor(r) {
    this.r = r;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.1, 2000);
    this.controls = new OrbitControls(this.camera, r.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.autoRotate = true;
    this.controls.autoRotateSpeed = 0.25;
    this.kits = new Map();     // species id -> { kit, agents: [], g }
    this.mode = null;
    this.world = null;
    this.t = 0;
    this.checkIn = 0;
    this.dot = softDotTexture();
  }

  setWorld(w) {
    this.world = w;
    this.rebuild();
  }

  clear() {
    for (const k of this.kits.values()) { for (const a of k.agents) a.obj.removeFromParent(); k.kit.dispose(); }
    this.kits.clear();
    while (this.scene.children.length) {
      const o = this.scene.children.pop();
      o.traverse?.((x) => { if (x.geometry && !x.userData.shared) x.geometry.dispose(); });
    }
    this.camps = null;
  }

  rebuild() {
    this.clear();
    const w = this.world;
    this.mode = w.s.stage <= SI.bonding ? 'micro' : 'diorama';
    this.cols = worldColors(w);
    if (this.mode === 'micro') this.buildMicro(); else this.buildDiorama();
    this.syncLife(true);
    if (this.mode === 'diorama') this.syncPeople(true);
  }

  // ------------------------------------------------------------- the young sea
  buildMicro() {
    const c = this.cols, sc = this.scene;
    const top = c.water.clone().lerp(c.star, 0.25).multiplyScalar(1.4), bottom = c.deep.clone().multiplyScalar(0.5);
    sc.add(skyDome(top, bottom, 300));
    sc.fog = new THREE.FogExp2(c.deep.clone().lerp(c.water, 0.5), 0.022);
    sc.add(new THREE.HemisphereLight(top, bottom, 1.1));
    const sun = new THREE.DirectionalLight(c.star, 1.4);
    sun.position.set(10, 40, 5);
    sc.add(sun);
    // drifting specks
    const n = 900, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { pos[i * 3] = (rand() - 0.5) * 120; pos[i * 3 + 1] = (rand() - 0.5) * 60; pos[i * 3 + 2] = (rand() - 0.5) * 120; }
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.specks = new THREE.Points(pg, new THREE.PointsMaterial({ size: 0.35, map: this.dot, transparent: true, opacity: 0.55, depthWrite: false, color: top }));
    sc.add(this.specks);
    // light falling through the water
    const rt = rayTexture();
    this.rays = [];
    for (let i = 0; i < 7; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(6 + rand() * 8, 90), new THREE.MeshBasicMaterial({ map: rt, color: c.star, transparent: true, opacity: 0.1 + this.world.planet.light * 0.12, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
      m.position.set((rand() - 0.5) * 70, 20, (rand() - 0.5) * 70);
      m.rotation.z = (rand() - 0.5) * 0.4;
      m.userData.phase = rand() * 6;
      sc.add(m);
      this.rays.push(m);
    }
    // warm vents glow on worlds with a restless crust
    if (this.world.planet.volcanism > 0.3) {
      const vent = new THREE.PointLight(0xff7a3a, 40 * this.world.planet.volcanism, 60, 1.5);
      vent.position.set(-12, -24, 8);
      sc.add(vent);
    }
    this.bounds = { x: 34, y: 16, z: 34, floor: -16 };
    this.camera.position.set(0, 4, 38);
    this.controls.target.set(0, 0, 0);
    this.controls.maxDistance = 90;
    this.controls.minDistance = 6;
  }

  // ------------------------------------------------------------- the coast
  buildDiorama() {
    const w = this.world, c = this.cols, sc = this.scene, p = w.planet;
    const horizon = c.air.clone().lerp(c.star, 0.15);
    sc.add(skyDome(c.air.clone().multiplyScalar(0.8), horizon.clone().multiplyScalar(1.15), 500));
    sc.fog = new THREE.Fog(horizon, 90, 260 - p.atmos * 90);
    sc.add(new THREE.HemisphereLight(horizon, c.deep, 0.9));
    const sun = new THREE.DirectionalLight(c.star, 1.8);
    sun.position.set(60, 90, 30);
    sc.add(sun);
    const sunDisc = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.dot, color: c.star, fog: false, depthWrite: false }));
    sunDisc.scale.setScalar(70);
    sunDisc.position.set(240, 260, 120);
    sc.add(sunDisc);
    // terrain: a stretch of shore shaped by this world's own noise
    const R = mulberry32(p.seed ^ 0x51a);
    const nz = makeNoise2D(R);
    const size = 160, segs = 110;
    const geo = new THREE.PlaneGeometry(size, size, segs, segs);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const tmp = new THREE.Color();
    const sand = new THREE.Color().setHSL((p.hue * 0.4 + 0.08) % 1, 0.3, 0.55);
    const snow = new THREE.Color(0xeef2f8);
    const ocean = p.ocean;
    this.heightAt = (x, z) => {
      const e = fbm(nz, x * 0.018 + 3, z * 0.018 + 7, 5);
      const coast = (x / size) * 1.4; // land rises towards +x: always a shoreline
      return (e - 0.45 + coast - (ocean - 0.6) * 0.6) * 34;
    };
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      let h = this.heightAt(x, z);
      const edge = Math.max(Math.abs(x), Math.abs(z)) / (size / 2);
      if (edge > 0.85) h -= (edge - 0.85) * 60;
      pos.setY(i, h);
      if (h < -1) tmp.copy(c.deep).lerp(sand, Math.max(0, 1 + h / 14) * 0.6);
      else if (h < 1.2) tmp.copy(sand);
      else if (h > 15 && p.temp < 0.6) tmp.copy(snow);
      else if (h > 10) tmp.copy(c.rock);
      else tmp.copy(c.landLife ? c.flora : c.rock).lerp(c.rock, Math.min(1, (h - 1) / 14) * 0.5);
      tmp.offsetHSL(0, 0, (rand() - 0.5) * 0.04);
      colors[i * 3] = tmp.r; colors[i * 3 + 1] = tmp.g; colors[i * 3 + 2] = tmp.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const ground = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9 }));
    sc.add(ground);
    // the sea
    const water = new THREE.Mesh(new THREE.PlaneGeometry(size * 3, size * 3, 1, 1).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: c.water, transparent: true, opacity: 0.8, roughness: 0.12, metalness: 0.25, emissive: c.water, emissiveIntensity: 0.15, depthWrite: false }));
    sc.add(water);
    this.water = water;
    // plants: whatever colour this world's light-eaters are
    this.addFlora(size);
    this.bounds = { size, floor: -18 };
    this.camera.position.set(-78, 34, 62);
    this.controls.target.set(4, 0, 0);
    this.controls.maxDistance = 220;
    this.controls.minDistance = 10;
    this.controls.maxPolarAngle = Math.PI * 0.49;
  }

  addFlora(size) {
    const c = this.cols;
    const n = 420;
    const geo = new THREE.ConeGeometry(0.9, 3.2, 5);
    geo.translate(0, 1.6, 0);
    const m = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: c.flora, flatShading: true, roughness: 0.8 }), n);
    const kelpMat = new THREE.MeshStandardMaterial({ color: c.flora.clone().offsetHSL(0.05, 0, 0.05), flatShading: true, transparent: true, opacity: 0.9 });
    const kelp = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.15, 0.3, 6, 4).translate(0, 3, 0), kelpMat, 200);
    const d = new THREE.Object3D();
    let li = 0, ki = 0;
    for (let i = 0; i < 2000 && (li < n || ki < 200); i++) {
      const x = (rand() - 0.5) * size * 0.85, z = (rand() - 0.5) * size * 0.85;
      const h = this.heightAt(x, z);
      if (h > 1.4 && h < 13 && li < n && c.landLife) {
        d.position.set(x, h - 0.2, z);
        d.scale.setScalar(0.5 + rand() * 1.1);
        d.rotation.set((rand() - 0.5) * 0.2, rand() * 6, 0);
        d.updateMatrix();
        m.setMatrixAt(li++, d.matrix);
      } else if (h < -2 && h > -14 && ki < 200) {
        d.position.set(x, h, z);
        d.scale.set(1, 0.3 + rand() * Math.min(0.8, -h / 9), 1);
        d.rotation.set((rand() - 0.5) * 0.3, 0, (rand() - 0.5) * 0.3);
        d.updateMatrix();
        kelp.setMatrixAt(ki++, d.matrix);
      }
    }
    m.count = li; kelp.count = ki;
    this.scene.add(m, kelp);
  }

  // ------------------------------------------------------------- creatures
  syncLife(force = false) {
    const w = this.world;
    const alive = w.s.life.species.filter((sp) => !sp.died);
    const ids = new Set(alive.map((sp) => sp.id));
    for (const [id, k] of this.kits) {
      if (!ids.has(id)) { for (const a of k.agents) a.obj.removeFromParent(); k.kit.dispose(); this.kits.delete(id); }
    }
    const people = w.s.people && !w.s.people.extinct;
    for (const sp of alive) {
      const isFocal = sp.id === w.s.life.focal;
      if (people && isFocal && this.mode === 'diorama') {
        // the people are drawn in their camps instead
        const k = this.kits.get(sp.id);
        if (k) { for (const a of k.agents) a.obj.removeFromParent(); k.agents = []; }
      }
      let k = this.kits.get(sp.id);
      const mode = this.mode === 'micro' ? (modeFor(sp.g) === 'cell' ? 'cell' : 'colony') : modeFor(sp.g);
      if (!k || k.mode !== mode || distance(k.g, sp.g) > 0.035) {
        if (k) { for (const a of k.agents) a.obj.removeFromParent(); k.kit.dispose(); }
        k = { kit: makeKit(sp.g.slice(), mode), agents: [], g: sp.g.slice(), mode, focal: isFocal };
        this.kits.set(sp.id, k);
      }
      k.focal = isFocal;
      if (people && isFocal && this.mode === 'diorama') continue;
      const want = Math.max(1, Math.min(isFocal ? 22 : 14, Math.round(1 + Math.log10(sp.bio + 1) * 3.2) + (isFocal ? 4 : 0)));
      while (k.agents.length < want) k.agents.push(this.spawn(k, sp));
      while (k.agents.length > want) k.agents.pop().obj.removeFromParent();
    }
    if (force) for (const k of this.kits.values()) for (const a of k.agents) this.place(a, k);
  }

  spawn(k, sp) {
    const obj = k.kit.build();
    const plan = k.kit.plan;
    let scale;
    if (this.mode === 'micro') scale = (k.mode === 'cell' ? 0.7 + sp.g[G.size] * 6 : 1.1 + sp.g[G.size] * 2) * (k.focal ? 1.25 : 1);
    else scale = Math.max(0.35, Math.min(5, 0.6 + Math.log10(plan.lengthM * 10 + 1) * 1.6)) * (k.focal ? 1.15 : 1);
    obj.scale.setScalar(scale);
    this.scene.add(obj);
    const a = { obj, vel: new THREE.Vector3(), target: new THREE.Vector3(), speed: 0.4 + sp.g[G.speed] * 1.4, phase: rand() * 10, habitat: plan.habitat, sp: sp.id, hunts: sp.g[G.hunt] > 0.45, scale };
    this.place(a, k);
    return a;
  }

  place(a, k) {
    const p = a.obj.position;
    if (this.mode === 'micro') {
      p.set((rand() - 0.5) * this.bounds.x * 2, (rand() - 0.5) * this.bounds.y * 2, (rand() - 0.5) * this.bounds.z * 2);
      if (k.kit.g[G.depth] > 0.6) p.y = this.bounds.floor + rand() * 6;
    } else {
      for (let i = 0; i < 40; i++) {
        const x = (rand() - 0.5) * this.bounds.size * 0.8, z = (rand() - 0.5) * this.bounds.size * 0.8;
        const h = this.heightAt(x, z);
        if (a.habitat === 'sea' && h < -2.5) { p.set(x, h + 1 + rand() * Math.max(0.5, -h - 3), z); break; }
        if ((a.habitat === 'land' || a.habitat === 'burrow') && h > 1.2 && h < 16) { p.set(x, h, z); break; }
        if (a.habitat === 'air' && h > -3) { p.set(x, Math.max(h, 0) + 8 + rand() * 14, z); break; }
      }
    }
    this.newTarget(a);
  }

  newTarget(a) {
    const p = a.obj.position, t = a.target;
    const r = this.mode === 'micro' ? 14 : 18;
    t.set(p.x + (rand() - 0.5) * r * 2, p.y + (rand() - 0.5) * (this.mode === 'micro' ? r : 0), p.z + (rand() - 0.5) * r * 2);
    if (this.mode === 'micro') {
      t.x = Math.max(-this.bounds.x, Math.min(this.bounds.x, t.x));
      t.y = Math.max(this.bounds.floor, Math.min(this.bounds.y, t.y));
      t.z = Math.max(-this.bounds.z, Math.min(this.bounds.z, t.z));
    } else {
      const lim = this.bounds.size * 0.42;
      t.x = Math.max(-lim, Math.min(lim, t.x)); t.z = Math.max(-lim, Math.min(lim, t.z));
      const h = this.heightAt(t.x, t.z);
      if (a.habitat === 'sea') { if (h > -2.5) { t.copy(p); t.x -= 6; } t.y = Math.min(-1.2, Math.max(h + 1, p.y + (rand() - 0.5) * 4)); }
      else if (a.habitat === 'air') t.y = Math.max(h, 0) + 8 + rand() * 14;
      else { if (h < 1.2 || h > 16) t.copy(p); else t.y = h; }
    }
  }

  moveAgents(dt) {
    const prey = [];
    if (this.mode === 'micro') for (const k of this.kits.values()) for (const a of k.agents) if (!a.hunts) prey.push(a);
    for (const k of this.kits.values()) {
      for (const a of k.agents) {
        const p = a.obj.position;
        // hunters chase the nearest smaller thing for a while (for show)
        if (a.hunts && this.mode === 'micro' && prey.length && rand() < 0.01) {
          let best = null, bd = 400;
          for (const q of prey) { if (q.scale >= a.scale) continue; const d = q.obj.position.distanceToSquared(p); if (d < bd) { bd = d; best = q; } }
          a.chase = best;
        }
        if (a.chase) {
          a.target.copy(a.chase.obj.position);
          if (a.target.distanceTo(p) < a.scale * 1.2) { this.place(a.chase, this.kits.get(a.chase.sp) || k); a.chase = null; }
        }
        const to = a.target.clone().sub(p);
        const d = to.length();
        if (d < 1 || rand() < 0.002) { this.newTarget(a); a.chase = null; }
        to.normalize().multiplyScalar(a.speed * (a.chase ? 2.2 : 1));
        a.vel.lerp(to, Math.min(1, dt * 1.5));
        p.addScaledVector(a.vel, dt * (this.mode === 'micro' ? 2.2 : 3));
        if (this.mode === 'diorama' && (a.habitat === 'land' || a.habitat === 'burrow')) p.y = this.heightAt(p.x, p.z);
        if (a.vel.lengthSq() > 0.0004) {
          const look = p.clone().add(a.vel);
          if (this.mode === 'diorama' && a.habitat !== 'air' && a.habitat !== 'sea') look.y = p.y;
          a.obj.lookAt(look);
        }
        a.obj.userData.tick?.(this.t + a.phase, Math.min(1.5, a.vel.length()));
      }
    }
  }

  // ------------------------------------------------------------- the people
  syncPeople(force = false) {
    const w = this.world, pp = w.s.people;
    if (this.mode !== 'diorama') return;
    if (!pp || pp.extinct) { if (this.camps) { for (const c of this.camps.values()) c.root.removeFromParent(); this.camps = null; } return; }
    this.camps ||= new Map();
    const groups = pp.groups.slice().sort((a, b) => b.pop - a.pop).slice(0, 7);
    const keep = new Set(groups.map((g) => g.id));
    for (const [id, c] of this.camps) if (!keep.has(id)) { c.root.removeFromParent(); this.camps.delete(id); }
    const shelter = level(w, 'shelter'), energy = level(w, 'energy');
    const kitEntry = this.kits.get(w.s.life.focal);
    const main = groups[0];
    groups.forEach((g, gi) => {
      let c = this.camps.get(g.id);
      const tier = shelter >= 8 ? 3 : shelter >= 5 ? 2 : shelter >= 2 ? 1 : 0;
      const huts = Math.max(2, Math.min(18, Math.round(2 + Math.log2(g.pop / 30 + 1) * 1.6)));
      const sig = `${tier}:${huts}:${g.realm ? 1 : 0}:${g.war.length ? 1 : 0}:${energy >= 6 ? 1 : 0}:${w.s.reach ? 1 : 0}`;
      if (c && c.sig === sig && !force) return;
      if (c) c.root.removeFromParent();
      const spot = this.campSpot(g, main, gi, pp.aquatic);
      c = { sig, root: this.buildCamp(g, tier, huts, pp.aquatic, energy, gi === 0 && w.s.reach, spot), walkers: [], spot };
      c.root.position.copy(spot);
      this.scene.add(c.root);
      // a few of the people moving about
      if (kitEntry) {
        const upright = kitEntry.kit.plan.manipulators && !pp.aquatic && kitEntry.kit.plan.symmetry !== 'radial';
        const n = Math.min(8, 2 + Math.round(Math.log2(g.pop / 50 + 1)));
        for (let i = 0; i < n; i++) {
          const o = upright ? kitEntry.kit.buildUpright() : kitEntry.kit.build();
          o.scale.setScalar(0.9);
          const ang = rand() * Math.PI * 2, rr = 2 + rand() * 7;
          o.position.set(spot.x + Math.cos(ang) * rr, 0, spot.z + Math.sin(ang) * rr);
          this.scene.add(o);
          c.root.userData.walkers ||= [];
          c.walkers.push({ obj: o, ang, rr, sp: 0.1 + rand() * 0.25, phase: rand() * 10 });
        }
      }
      this.camps.set(g.id, c);
    });
  }

  campSpot(g, main, gi, aquatic) {
    if (gi === 0) {
      for (let x = 30; x > -60; x -= 2) {
        const h = this.heightAt(x, 0);
        if (aquatic ? h < -4 && h > -14 : h > 2 && h < 9) return new THREE.Vector3(x, aquatic ? h : h, 0);
      }
      return new THREE.Vector3(10, Math.max(0, this.heightAt(10, 0)), 0);
    }
    let dx = g.x - main.x; if (Math.abs(dx) > 24) dx -= Math.sign(dx) * 48;
    const dy = g.y - main.y;
    let ang = Math.atan2(dy, dx) + gi * 0.4, rr = 22 + gi * 7;
    for (let i = 0; i < 30; i++) {
      const x = Math.cos(ang) * rr + 10, z = Math.sin(ang) * rr;
      const h = this.heightAt(x, z);
      if (Math.abs(x) < 70 && Math.abs(z) < 70 && (aquatic ? h < -4 && h > -15 : h > 1.6 && h < 12)) return new THREE.Vector3(x, h, z);
      ang += 0.5; rr += 2;
    }
    return new THREE.Vector3(10 + gi * 8, Math.max(0, this.heightAt(10 + gi * 8, 0)), 0);
  }

  buildCamp(g, tier, huts, aquatic, energy, launch, spot) {
    const root = new THREE.Group();
    const wall = new THREE.Color().setHSL(g.hue, 0.25, 0.62), roof = new THREE.Color().setHSL((g.hue + 0.5) % 1, 0.45, 0.42);
    const mW = new THREE.MeshStandardMaterial({ color: wall, flatShading: true, roughness: 0.85 });
    const mR = new THREE.MeshStandardMaterial({ color: roof, flatShading: true, roughness: 0.7 });
    const mL = new THREE.MeshStandardMaterial({ color: 0xffd28a, emissive: 0xffb050, emissiveIntensity: 1.2 });
    const round = g.culture.calm + g.culture.awe > g.culture.ambition + g.culture.aggr; // rounder forms for calmer folk
    for (let i = 0; i < huts; i++) {
      const a = i * 2.399, rr = 2.5 + Math.sqrt(i) * 2.6;
      const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
      const h = this.heightAt(spot.x + x, spot.z + z) - spot.y;
      let m;
      if (aquatic) { m = new THREE.Mesh(new THREE.SphereGeometry(1 + tier * 0.5, 7, 5, 0, Math.PI * 2, 0, Math.PI / 2), i % 3 ? mW : mR); }
      else if (tier === 0) { m = new THREE.Mesh(new THREE.ConeGeometry(1.1, 1.8, 5, 1, true, 0, Math.PI * 1.3), mR); m.position.y = 0.9; }
      else if (tier === 1) { m = round ? new THREE.Mesh(new THREE.SphereGeometry(1.3, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), mW) : new THREE.Mesh(new THREE.ConeGeometry(1.3, 2.4, 6), mR); if (!round) m.position.y = 1.2; }
      else if (tier === 2) {
        m = new THREE.Group();
        const body = new THREE.Mesh(round ? new THREE.CylinderGeometry(1.3, 1.4, 2, 8) : new THREE.BoxGeometry(2.2, 2, 2.2), mW);
        body.position.y = 1;
        const top = new THREE.Mesh(round ? new THREE.ConeGeometry(1.6, 1.4, 8) : new THREE.ConeGeometry(1.8, 1.4, 4), mR);
        top.position.y = 2.7; if (!round) top.rotation.y = Math.PI / 4;
        m.add(body, top);
        if (i === 0) { const t = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.2, 7, 6), mW); t.position.set(0, 3.5, 0); const tt = new THREE.Mesh(new THREE.ConeGeometry(1.3, 2, 6), mR); tt.position.y = 7.8; m.add(t, tt); }
      } else {
        m = new THREE.Group();
        const hgt = 4 + (i % 4) * 2.5;
        const tower = new THREE.Mesh(round ? new THREE.CylinderGeometry(0.9, 1.4, hgt, 10) : new THREE.BoxGeometry(1.8, hgt, 1.8), mW);
        tower.position.y = hgt / 2;
        const cap = new THREE.Mesh(round ? new THREE.SphereGeometry(1.1, 10, 6) : new THREE.OctahedronGeometry(1.2), i % 2 ? mL : mR);
        cap.position.y = hgt + 0.6;
        m.add(tower, cap);
      }
      m.position.x += x; m.position.z += z; m.position.y += h;
      root.add(m);
    }
    // the heart of the camp: a fire, a glow, a beacon
    const heart = new THREE.Mesh(new THREE.IcosahedronGeometry(0.45 + Math.min(1, energy / 8), 0), mL);
    heart.position.y = 0.6;
    root.add(heart);
    root.userData.heart = heart;
    if (g.realm && !aquatic) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(4 + Math.sqrt(huts) * 2.8, 0.35, 4, 28), mW);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.4;
      root.add(ring);
    }
    if (g.war.length) {
      const flame = new THREE.PointLight(0xff3020, 30, 30, 1.5);
      flame.position.set(0, 4, 0);
      root.add(flame);
      root.userData.war = flame;
    } else if (heart) {
      const glow = new THREE.PointLight(0xffb060, 14, 22, 1.6);
      glow.position.set(0, 2.5, 0);
      root.add(glow);
    }
    if (launch) {
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.8, 14, 6), mW);
      const ty = this.heightAt(spot.x - 8, spot.z + 4) - spot.y;
      tower.position.set(-8, ty + 7, 4);
      root.add(tower);
      root.userData.launch = new THREE.Vector3(-8, ty + 14, 4);
    }
    return root;
  }

  updateCamps(dt) {
    if (!this.camps) return;
    for (const c of this.camps.values()) {
      const base = c.spot;
      for (const wk of c.walkers) {
        wk.ang += wk.sp * dt * 0.5;
        const x = base.x + Math.cos(wk.ang) * wk.rr, z = base.z + Math.sin(wk.ang) * wk.rr;
        const y = this.world.s.people?.aquatic ? Math.min(-1.5, this.heightAt(x, z) + 1.5) : this.heightAt(x, z);
        wk.obj.lookAt(x + Math.cos(wk.ang + 1.57), y, z + Math.sin(wk.ang + 1.57));
        wk.obj.position.set(x, y, z);
        wk.obj.userData.tick?.(this.t + wk.phase, 0.6);
      }
      const r = c.root.userData;
      if (r.heart) r.heart.scale.setScalar(1 + Math.sin(this.t * 6 + base.x) * 0.12);
      if (r.war) r.war.intensity = 20 + Math.sin(this.t * 13) * 12;
      if (r.launch) this.launches(c, dt);
    }
  }

  launches(c, dt) {
    c.rocketT = (c.rocketT ?? 8) - dt;
    if (c.rocketT < 0 && !c.rocket) {
      const m = new THREE.Mesh(new THREE.ConeGeometry(0.5, 2.4, 6), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffaa55, emissiveIntensity: 0.8 }));
      m.position.copy(c.root.userData.launch).add(c.root.position);
      this.scene.add(m);
      c.rocket = { m, v: 0 };
    }
    if (c.rocket) {
      c.rocket.v += dt * 6;
      c.rocket.m.position.y += c.rocket.v * dt;
      if (c.rocket.m.position.y > 300) { c.rocket.m.removeFromParent(); c.rocket = null; c.rocketT = 30 + rand() * 30; }
    }
  }

  // ------------------------------------------------------------- per frame
  update(dt) {
    this.t += dt;
    const w = this.world;
    if (!w) return;
    const wantMode = w.s.stage <= SI.bonding ? 'micro' : 'diorama';
    if (wantMode !== this.mode) this.rebuild();
    this.checkIn -= dt;
    if (this.checkIn < 0) { this.checkIn = 2.5; this.syncLife(); this.syncPeople(); }
    this.moveAgents(dt);
    this.updateCamps(dt);
    if (this.specks) { this.specks.rotation.y += dt * 0.004; this.specks.position.y = Math.sin(this.t * 0.1) * 1.5; }
    if (this.rays) for (const r of this.rays) r.material.opacity = (0.08 + w.planet.light * 0.1) * (0.6 + Math.sin(this.t * 0.4 + r.userData.phase) * 0.4);
    if (this.water) this.water.position.y = Math.sin(this.t * 0.6) * 0.08;
    this.controls.update();
  }

  // focus the camera on one lineage
  focusSpecies(id) {
    const k = this.kits.get(id);
    if (!k || !k.agents.length) return false;
    const p = k.agents[0].obj.position;
    this.controls.target.copy(p);
    this.camera.position.copy(p).add(new THREE.Vector3(0, 4, 10).multiplyScalar(Math.max(1, k.agents[0].scale)));
    this.controls.autoRotate = false;
    return true;
  }
}
