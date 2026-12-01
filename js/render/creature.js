// Procedural bodies built straight from a genome. Nothing here is drawn by
// hand: shape, symmetry, limbs, eyes, armour, spines, colour and glow all come
// from the genes, so every lineage on every world looks like itself.
//
// makeKit(genome, mode) prepares shared geometry and materials once per
// lineage; kit.build() then makes a new animated instance cheaply.
import * as THREE from 'three';
import { G, bodyPlan } from '../sim/genome.js';

const v = (g, k) => g[G[k]];
const TAU = Math.PI * 2;

function palette(g) {
  const h = v(g, 'hue'), h2 = v(g, 'hue2');
  const sat = 0.45 + v(g, 'pattern') * 0.4;
  const base = new THREE.Color().setHSL(h, sat, 0.42 + v(g, 'transl') * 0.15);
  const accent = new THREE.Color().setHSL(h2, 0.75, 0.55);
  const dark = base.clone().multiplyScalar(0.45);
  const glow = new THREE.Color().setHSL(h2, 0.9, 0.6);
  return { base, accent, dark, glow };
}

function mat(color, opts = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.05, flatShading: true, ...opts });
}

// a lumpy sphere: soft cells wobble, radial ones grow lobes
function blobGeometry(g, detail = 2) {
  const geo = new THREE.IcosahedronGeometry(1, detail);
  const pos = geo.attributes.position;
  const lobes = v(g, 'sym') < 0.3 ? 3 + Math.round(v(g, 'segs') * 6) : 0;
  const lump = 0.05 + v(g, 'flex') * 0.12;
  const seed = v(g, 'hue') * 50 + v(g, 'pattern') * 13;
  const p = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    const a = Math.atan2(p.z, p.x);
    let r = 1 + Math.sin(p.x * 3.1 + seed) * Math.sin(p.y * 2.7 + seed * 0.7) * Math.sin(p.z * 3.3 + seed * 1.3) * lump;
    if (lobes) r += Math.cos(a * lobes) * 0.12 * (1 - Math.abs(p.y));
    if (v(g, 'sym') >= 0.3 && v(g, 'sym') < 0.78) p.z *= 1.25 + v(g, 'segs') * 0.4; // bilateral cells stretch
    p.multiplyScalar(r);
    pos.setXYZ(i, p.x, p.y * (0.75 + v(g, 'flex') * 0.25), p.z);
  }
  geo.computeVertexNormals();
  return geo;
}

// ---------------------------------------------------------------- kits
export function makeKit(g, mode) {
  const plan = bodyPlan(g);
  const pal = palette(g);
  const glowAmt = v(g, 'glow');
  const kit = { g, mode, plan, pal, geos: [], mats: [] };
  const keep = (x) => { (x.isMaterial ? kit.mats : kit.geos).push(x); return x; };
  kit.mBody = keep(mat(pal.base, { emissive: pal.glow, emissiveIntensity: glowAmt > 0.65 ? (glowAmt - 0.6) * 1.2 : 0.02 }));
  kit.mCell = keep(new THREE.MeshPhysicalMaterial({ color: pal.base, roughness: 0.25, transmission: 0, transparent: true, opacity: 0.55 + (1 - v(g, 'transl')) * 0.35, emissive: pal.glow, emissiveIntensity: 0.15 + Math.max(0, glowAmt - 0.5), flatShading: false, depthWrite: false }));
  kit.mDark = keep(mat(pal.dark));
  kit.mAccent = keep(mat(pal.accent, { emissive: pal.accent, emissiveIntensity: glowAmt > 0.5 ? 0.5 : 0.08 }));
  kit.mEye = keep(new THREE.MeshStandardMaterial({ color: 0x0b0b12, roughness: 0.15, metalness: 0.3 }));
  kit.mEyeShine = keep(new THREE.MeshBasicMaterial({ color: 0xffffff }));
  kit.mGlow = keep(new THREE.MeshBasicMaterial({ color: pal.glow, transparent: true, opacity: 0.9 }));
  kit.mLine = keep(new THREE.LineBasicMaterial({ color: pal.accent, transparent: true, opacity: 0.7 }));
  kit.gBlob = keep(blobGeometry(g, mode === 'cell' ? 2 : 1));
  kit.gSphere = keep(new THREE.IcosahedronGeometry(1, 1));
  kit.gSmall = keep(new THREE.IcosahedronGeometry(1, 0));
  kit.gCone = keep(new THREE.ConeGeometry(0.5, 1, 5));
  kit.gLimb = keep(new THREE.CylinderGeometry(0.5, 0.35, 1, 6));
  kit.gLimb.translate(0, -0.5, 0);
  kit.gPlate = keep(new THREE.IcosahedronGeometry(1, 0));
  kit.gWing = keep(wingGeometry());
  kit.build = () => (mode === 'cell' ? buildCell(kit) : mode === 'colony' ? buildColony(kit) : buildBody(kit, false));
  kit.buildUpright = () => buildBody(kit, true);
  kit.dispose = () => { for (const x of kit.geos) x.dispose(); for (const x of kit.mats) x.dispose(); };
  return kit;
}

function wingGeometry() {
  const s = new THREE.Shape();
  s.moveTo(0, 0); s.quadraticCurveTo(0.6, 0.5, 1.4, 0.1); s.quadraticCurveTo(0.8, -0.2, 0, -0.25); s.lineTo(0, 0);
  const geo = new THREE.ShapeGeometry(s, 6);
  geo.rotateX(-Math.PI / 2);
  return geo;
}

// ---------------------------------------------------------------- one cell
function buildCell(kit) {
  const { g, plan } = kit;
  const root = new THREE.Group();
  const body = new THREE.Mesh(kit.gBlob, kit.mCell);
  root.add(body);
  const nucleus = new THREE.Mesh(kit.gSphere, kit.mDark);
  nucleus.scale.setScalar(0.35);
  nucleus.position.set(0.1, 0.05, -0.1);
  root.add(nucleus);
  // shell plates
  if (v(g, 'armor') > 0.35) {
    kit.gEdges ||= (kit.geos.push(new THREE.EdgesGeometry(kit.gPlate)), kit.geos[kit.geos.length - 1]);
    const wire = new THREE.LineSegments(kit.gEdges, kit.mLine);
    wire.scale.setScalar(1.14);
    root.add(wire);
  }
  // eyespot
  if (v(g, 'sight') > 0.2) {
    const eye = new THREE.Mesh(kit.gSphere, kit.mEye);
    eye.scale.setScalar(0.16 + v(g, 'sight') * 0.08);
    eye.position.set(0, 0.25, 0.92);
    root.add(eye);
  }
  // spines
  const nSp = Math.round(v(g, 'spines') * 14);
  for (let i = 0; i < nSp; i++) {
    const c = new THREE.Mesh(kit.gCone, kit.mAccent);
    const a = (i / nSp) * TAU, b = Math.sin(i * 2.3) * 0.8;
    const dir = new THREE.Vector3(Math.cos(a) * Math.cos(b), Math.sin(b), Math.sin(a) * Math.cos(b));
    c.position.copy(dir).multiplyScalar(1.05);
    c.scale.set(0.12, 0.45 + v(g, 'spines') * 0.3, 0.12);
    c.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    root.add(c);
  }
  // how it moves: whips, hairs, a pulsing bell or creeping feet
  const strands = [];
  if (plan.motility === 'whip' || plan.motility === 'hair') {
    const n = plan.motility === 'whip' ? 1 + Math.round(v(g, 'speed') * 2) : 18;
    const len = plan.motility === 'whip' ? 2.2 : 0.45;
    for (let i = 0; i < n; i++) {
      const pts = new Float32Array(10 * 3);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pts, 3));
      const line = new THREE.Line(geo, kit.mLine);
      const a = plan.motility === 'whip' ? Math.PI + (i - (n - 1) / 2) * 0.4 : (i / n) * TAU;
      const b = plan.motility === 'whip' ? 0 : Math.sin(i * 1.7) * 0.9;
      line.userData = { a, b, len, phase: i * 1.3 };
      root.add(line);
      strands.push(line);
    }
  }
  const wob = 0.04 + v(g, 'flex') * 0.08;
  const pulse = plan.motility === 'pulse';
  root.userData.tick = (t, speed) => {
    const s = Math.sin(t * (3 + speed * 4));
    body.scale.set(1 + s * wob, 1 - s * wob * (pulse ? 3 : 1), 1 + s * wob);
    for (const l of strands) {
      const { a, b, len, phase } = l.userData;
      const arr = l.geometry.attributes.position.array;
      const dir = new THREE.Vector3(Math.cos(a) * Math.cos(b), Math.sin(b), Math.sin(a) * Math.cos(b));
      const side = new THREE.Vector3(-dir.z, 0, dir.x).normalize();
      for (let k = 0; k < 10; k++) {
        const f = k / 9;
        const wave = Math.sin(t * 9 * (0.5 + speed) - f * 6 + phase) * 0.35 * f * len;
        arr[k * 3] = dir.x * (1 + f * len) + side.x * wave;
        arr[k * 3 + 1] = dir.y * (1 + f * len) + wave * 0.3;
        arr[k * 3 + 2] = dir.z * (1 + f * len) + side.z * wave;
      }
      l.geometry.attributes.position.needsUpdate = true;
    }
  };
  return root;
}

// ---------------------------------------------------------------- a colony of cells
function buildColony(kit) {
  const { g, plan } = kit;
  const root = new THREE.Group();
  const n = 5 + Math.round(v(g, 'size') * 30 + v(g, 'adhesion') * 8);
  const cells = [];
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(kit.gBlob, i % 4 === 0 && v(g, 'differ') > 0.25 ? kit.mAccent : kit.mCell);
    let x, y, z;
    const f = i / n;
    if (plan.symmetry === 'radial') { const a = i * 2.399; const r = Math.sqrt(f) * 1.6; x = Math.cos(a) * r; z = Math.sin(a) * r; y = Math.sin(i) * 0.25; }
    else if (plan.symmetry === 'bilateral') { x = (i % 3 - 1) * 0.55; z = (f - 0.5) * 3.2; y = ((i >> 2) % 2) * 0.4 - 0.2; }
    else { const a = f * TAU * 2; const r = 0.3 + f * 1.4; x = Math.cos(a) * r; z = Math.sin(a) * r; y = f * 0.8 - 0.4; }
    m.position.set(x, y, z);
    m.scale.setScalar(0.42 + Math.sin(i * 3.1) * 0.06);
    m.userData.base = m.position.clone();
    root.add(m);
    cells.push(m);
  }
  root.userData.tick = (t, speed) => {
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i], b = c.userData.base;
      const s = Math.sin(t * (2 + speed * 3) + i * 0.7) * 0.06;
      c.position.set(b.x * (1 + s), b.y + s, b.z * (1 + s));
    }
  };
  return root;
}

// ---------------------------------------------------------------- a creature
function buildBody(kit, upright) {
  const { g, plan } = kit;
  const root = new THREE.Group();
  const rig = new THREE.Group();
  root.add(rig);
  const segs = [], limbs = [], wings = [], tails = [];
  const nSeg = plan.symmetry === 'radial' ? 1 : Math.max(2, plan.segments);
  const headSize = 0.32 + v(g, 'brain') * 0.25;
  const thick = 0.3 + (1 - v(g, 'limbLen')) * 0.15 + v(g, 'armor') * 0.08;
  const len = 1.6;

  if (plan.symmetry === 'radial') {
    // a dome or star with arms all around
    const dome = new THREE.Mesh(kit.gBlob, kit.mBody);
    dome.scale.set(0.8, 0.45 + v(g, 'size') * 0.2, 0.8);
    rig.add(dome);
    segs.push(dome);
    const arms = Math.max(4, plan.limbs || 5 + Math.round(v(g, 'segs') * 4));
    for (let i = 0; i < arms; i++) {
      const a = (i / arms) * TAU;
      const arm = chain(kit, 4 + Math.round(v(g, 'limbLen') * 4), 0.13, 0.32 + v(g, 'limbLen') * 0.2, kit.mBody);
      arm.position.set(Math.cos(a) * 0.65, -0.1, Math.sin(a) * 0.65);
      arm.rotation.y = -a + Math.PI / 2;
      arm.userData.phase = i * 0.9;
      rig.add(arm);
      tails.push(arm);
    }
  } else {
    // a spine of segments; spirals coil, bilateral bodies run straight
    for (let i = 0; i < nSeg; i++) {
      const f = i / Math.max(1, nSeg - 1);
      const m = new THREE.Mesh(kit.gSphere, i % 2 && v(g, 'pattern') > 0.5 ? kit.mAccent : kit.mBody);
      const r = thick * (0.75 + Math.sin(f * Math.PI) * 0.5);
      m.scale.set(r * 1.1, r, (len / nSeg) * 0.85);
      let x = 0, z = (0.5 - f) * len, y = 0;
      if (plan.symmetry === 'spiral') { const a = f * Math.PI * 1.6; x = Math.sin(a) * 0.45; z = Math.cos(a) * 0.6 * (1 - f * 0.4); y = f * 0.25; }
      m.position.set(x, y, z);
      m.userData.base = m.position.clone();
      rig.add(m);
      segs.push(m);
      if (v(g, 'armor') > 0.45) {
        const plate = new THREE.Mesh(kit.gPlate, kit.mDark);
        plate.scale.set(r * 1.15, r * 0.55, (len / nSeg) * 0.6);
        plate.position.set(0, r * 0.55, 0);
        m.add(plate);
        plate.scale.divide(m.scale);
      }
    }
    // head
    const head = new THREE.Mesh(kit.gSphere, kit.mBody);
    head.scale.setScalar(headSize);
    const front = segs[0].position;
    head.position.set(front.x, front.y + 0.05, front.z + (len / nSeg) * 0.5 + headSize * 0.6);
    rig.add(head);
    segs.unshift(head);
    // eyes
    const eyes = plan.eyes;
    for (let i = 0; i < eyes; i++) {
      const e = new THREE.Mesh(kit.gSphere, kit.mEye);
      const side = eyes === 1 ? 0 : (i % 2 ? 1 : -1);
      const row = Math.floor(i / 2);
      e.scale.setScalar(0.12 + v(g, 'sight') * 0.08 - row * 0.02);
      e.position.set(side * headSize * 0.55, headSize * (0.35 - row * 0.25), headSize * 0.75);
      head.add(e);
      e.scale.divideScalar(headSize);
      e.position.divideScalar(headSize);
      const sh = new THREE.Mesh(kit.gSmall, kit.mEyeShine);
      sh.scale.setScalar(0.3); sh.position.set(0.3, 0.3, 0.6);
      e.add(sh);
    }
    // feelers for echo and smell
    if (v(g, 'smell') > 0.45 || v(g, 'electro') > 0.5) {
      for (const s of [-1, 1]) {
        const f = chain(kit, 4, 0.04, 0.18, kit.mAccent);
        f.position.set(s * headSize * 0.4, headSize * 0.5, headSize * 0.5);
        f.rotation.set(-0.6, s * 0.4, 0);
        f.userData.phase = s;
        head.add(f);
        f.scale.divideScalar(headSize);
        f.position.divideScalar(headSize);
        tails.push(f);
      }
    }
    // limbs on pairs of segments
    const pairs = Math.floor(plan.limbs / 2);
    const legLen = 0.35 + v(g, 'limbLen') * 0.75;
    for (let p = 0; p < pairs; p++) {
      const si = 1 + Math.floor(((p + 0.5) / pairs) * (segs.length - 1));
      const seg = segs[Math.min(segs.length - 1, si)];
      for (const s of [-1, 1]) {
        const leg = new THREE.Group();
        const upper = new THREE.Mesh(kit.gLimb, kit.mBody);
        upper.scale.set(0.11, legLen * 0.55, 0.11);
        const knee = new THREE.Group();
        knee.position.y = -legLen * 0.55;
        const lower = new THREE.Mesh(kit.gLimb, v(g, 'pattern') > 0.6 ? kit.mAccent : kit.mBody);
        lower.scale.set(0.08, legLen * 0.5, 0.08);
        knee.add(lower);
        leg.add(upper, knee);
        leg.position.set(seg.position.x + s * thick * 0.8, seg.position.y - thick * 0.3, seg.position.z);
        leg.rotation.z = s * (0.5 + (plan.habitat === 'sea' ? 0.6 : 0.1));
        leg.userData = { s, phase: p * 1.7 + (s > 0 ? Math.PI : 0), knee, base: leg.rotation.z };
        rig.add(leg);
        limbs.push(leg);
      }
    }
    // tail
    if (v(g, 'tail') > 0.3 || plan.habitat === 'sea') {
      const tail = chain(kit, 3 + Math.round(v(g, 'tail') * 5), thick * 0.5, 0.25, kit.mBody);
      const back = segs[segs.length - 1].position;
      tail.position.set(back.x, back.y, back.z - 0.15);
      tail.rotation.y = Math.PI;
      tail.userData.phase = 0;
      rig.add(tail);
      tails.push(tail);
    }
    // crest and spines along the back
    const nSp = Math.round(Math.max(v(g, 'crest') - 0.3, 0) * 10 + v(g, 'spines') * 6);
    for (let i = 0; i < nSp; i++) {
      const seg = segs[1 + (i % (segs.length - 1))];
      const c = new THREE.Mesh(kit.gCone, v(g, 'crest') > v(g, 'spines') ? kit.mAccent : kit.mDark);
      c.scale.set(0.08, 0.25 + v(g, 'spines') * 0.3, 0.14);
      c.position.set(seg.position.x, seg.position.y + thick * 0.9, seg.position.z + (i % 2) * 0.08);
      rig.add(c);
    }
    // wings
    if (plan.winged) {
      for (const s of [-1, 1]) {
        const wgm = new THREE.Mesh(kit.gWing, kit.mAccent);
        wgm.material.side = THREE.DoubleSide;
        const seg = segs[Math.min(2, segs.length - 1)];
        wgm.position.set(seg.position.x + s * thick * 0.6, seg.position.y + thick * 0.4, seg.position.z);
        wgm.scale.set(s * (0.8 + v(g, 'flight') * 0.7), 1, 0.9);
        rig.add(wgm);
        wings.push(wgm);
      }
    }
  }
  // glowing spots
  if (v(g, 'glow') > 0.6) {
    for (let i = 0; i < 6; i++) {
      const seg = segs[i % segs.length];
      const d = new THREE.Mesh(kit.gSmall, kit.mGlow);
      d.scale.setScalar(0.05);
      d.position.set(seg.position.x + Math.sin(i * 2.1) * 0.2, seg.position.y + 0.18, seg.position.z);
      rig.add(d);
    }
  }
  // stand up: the thinking land-dwellers with hands walk on their hind limbs
  if (upright && plan.symmetry !== 'radial') {
    rig.rotation.x = -Math.PI / 2 + 0.25;
    rig.position.y = len * 0.45;
  } else if (plan.habitat !== 'sea' && limbs.length) rig.position.y = 0.2 + v(g, 'limbLen') * 0.5;
  rig.scale.setScalar(1);

  root.userData.tick = (t, speed) => {
    const w = t * (4 + speed * 6);
    for (let i = 1; i < segs.length; i++) {
      const s = segs[i];
      if (!s.userData.base) continue;
      s.position.x = s.userData.base.x + Math.sin(w * 0.5 - i * 0.8) * 0.05 * (plan.habitat === 'sea' ? 2 : 1);
    }
    for (const l of limbs) {
      const sw = Math.sin(w + l.userData.phase);
      l.rotation.x = sw * 0.6 * speed;
      l.userData.knee.rotation.x = Math.max(0, -sw) * 0.8 * speed;
    }
    for (const c of tails) {
      let k = 0;
      c.traverse((o) => { if (o.userData.link) { o.rotation.y = Math.sin(w * 0.6 - k * 0.7 + (c.userData.phase || 0)) * 0.25; k++; } });
    }
    for (const wg of wings) wg.rotation.z = Math.sin(t * 10) * 0.6 * Math.sign(wg.scale.x);
  };
  return root;
}

// a bendy chain of shrinking links (tails, tentacles, feelers)
function chain(kit, n, r0, step, material) {
  const root = new THREE.Group();
  let parent = root;
  for (let i = 0; i < n; i++) {
    const link = new THREE.Group();
    link.userData.link = true;
    link.position.z = i === 0 ? 0 : step;
    const m = new THREE.Mesh(kit.gSphere, material);
    const r = r0 * (1 - (i / n) * 0.7);
    m.scale.set(r, r, step * 0.7);
    m.position.z = step * 0.5;
    link.add(m);
    parent.add(link);
    parent = link;
  }
  return root;
}

// which kind of model suits this lineage right now
export function modeFor(g) {
  const p = bodyPlan(g);
  if (!p.multicell) return 'cell';
  if (v(g, 'differ') < 0.45 || v(g, 'size') < 0.3) return 'colony';
  return 'body';
}
