// The World view: the whole planet turning in its star's light. Land greens
// only once something living has crept out of the sea; later the people's
// lands are painted in their colours, with sparks where wars burn and craft
// circling once they reach orbit.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GRID_W, GRID_H } from '../sim/constants.js';
import { worldColors, softDotTexture } from './common.js';

const R = 10;
const BIOME = {
  deep: (c) => c.deep, shallow: (c) => c.water.clone().lerp(c.deep, 0.2),
  ice: () => new THREE.Color(0xe9eef5), peaks: (c) => c.rock.clone().multiplyScalar(1.2),
  dunes: (c) => new THREE.Color().setHSL(0.09, 0.35, 0.58).lerp(c.rock, 0.3),
  fronds: (c) => (c.landLife ? c.flora.clone() : c.rock.clone()),
  plains: (c) => (c.landLife ? c.flora.clone().lerp(new THREE.Color(0xb8a878), 0.45) : c.rock.clone().multiplyScalar(1.1)),
};

function latLon(x, y, r = R) {
  const lon = ((x + 0.5) / GRID_W) * Math.PI * 2 - Math.PI;
  const lat = Math.PI / 2 - ((y + 0.5) / GRID_H) * Math.PI;
  return new THREE.Vector3(Math.cos(lat) * Math.cos(lon) * r, Math.sin(lat) * r, -Math.cos(lat) * Math.sin(lon) * r);
}

export class GlobeView {
  constructor(r) {
    this.r = r;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 2000);
    this.camera.position.set(0, 10, 46);
    this.controls = new OrbitControls(this.camera, r.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.minDistance = 14;
    this.controls.maxDistance = 80;
    this.controls.enablePan = false;
    this.dot = softDotTexture();
    this.canvas = document.createElement('canvas');
    this.canvas.width = 1024; this.canvas.height = 512;
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.paintIn = 0;
    this.addStars();
  }

  addStars() {
    const n = 1500, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const v = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().multiplyScalar(600 + Math.random() * 200);
      pos.set([v.x, v.y, v.z], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.scene.add(new THREE.Points(g, new THREE.PointsMaterial({ size: 2.2, map: this.dot, transparent: true, depthWrite: false, color: 0xcfd8ff })));
  }

  setWorld(w) {
    this.world = w;
    if (this.root) this.root.removeFromParent();
    const c = (this.cols = worldColors(w));
    const p = w.planet;
    this.root = new THREE.Group();
    this.scene.add(this.root);
    if (this.sun) this.sun.removeFromParent();
    this.sun = new THREE.DirectionalLight(c.star, 2.2);
    this.sun.position.set(40, 10, 25);
    this.scene.add(this.sun);
    if (!this.amb) { this.amb = new THREE.AmbientLight(0x404a66, 0.35); this.scene.add(this.amb); }
    this.planet = new THREE.Mesh(new THREE.SphereGeometry(R, 96, 64), new THREE.MeshStandardMaterial({ map: this.tex, roughness: 0.85 }));
    this.planet.rotation.z = (p.tilt * Math.PI) / 180;
    this.root.add(this.planet);
    // air
    const atm = new THREE.Mesh(new THREE.SphereGeometry(R * 1.06, 64, 32), new THREE.ShaderMaterial({
      transparent: true, side: THREE.BackSide, blending: THREE.AdditiveBlending, depthWrite: false,
      uniforms: { col: { value: c.air.clone() }, k: { value: 0.4 + p.atmos * 0.9 } },
      vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vN = normalize(normalMatrix*normal); vec4 mv = modelViewMatrix*vec4(position,1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }',
      fragmentShader: 'uniform vec3 col; uniform float k; varying vec3 vN; varying vec3 vV; void main(){ float f = pow(1.0 - abs(dot(vN, vV)), 2.5); gl_FragColor = vec4(col * f * k * 1.6, f * k); }',
    }));
    this.root.add(atm);
    // moons and rings
    this.moons = [];
    for (let i = 0; i < p.moons; i++) {
      const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.6 + ((p.seed >> (i * 3)) & 7) * 0.12, 2), new THREE.MeshStandardMaterial({ color: 0xb8b2a8, flatShading: true }));
      m.userData = { r: 17 + i * 5, sp: 0.05 / (i + 1), a: i * 2 };
      this.root.add(m);
      this.moons.push(m);
    }
    if (p.rings) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(R * 1.4, R * 2.1, 96), new THREE.MeshBasicMaterial({ color: c.rock.clone().lerp(new THREE.Color(0xffffff), 0.4), transparent: true, opacity: 0.35, side: THREE.DoubleSide }));
      ring.rotation.x = Math.PI / 2 - 0.2;
      this.root.add(ring);
    }
    this.marks = new THREE.Group();
    this.planet.add(this.marks);
    this.craft = [];
    this.paint();
  }

  paint() {
    const w = this.world, c = (this.cols = worldColors(w));
    const x = this.canvas.getContext('2d');
    const cw = this.canvas.width / GRID_W, ch = this.canvas.height / GRID_H;
    x.filter = 'blur(7px)';
    for (const cell of w.surf.cells) {
      const col = BIOME[cell.biome](c);
      if (cell.land && cell.biome !== 'ice' && cell.biome !== 'peaks') col.offsetHSL(0, 0, (cell.wet - 0.5) * 0.08);
      x.fillStyle = `#${col.getHexString()}`;
      x.fillRect(cell.x * cw - 6, cell.y * ch - 6, cw + 12, ch + 12);
    }
    x.filter = 'none';
    // the people's lands
    const pp = w.s.people;
    while (this.marks.children.length) this.marks.children.pop();
    if (pp && !pp.extinct) {
      for (const g of pp.groups) {
        const col = new THREE.Color().setHSL(g.hue, 0.7, 0.55);
        x.fillStyle = `rgba(${Math.round(col.r * 255)},${Math.round(col.g * 255)},${Math.round(col.b * 255)},${g.realm ? 0.45 : 0.28})`;
        for (const ci of g.cells) { const cell = w.surf.cells[ci]; x.fillRect(cell.x * cw, cell.y * ch, cw, ch); }
        const mk = new THREE.Mesh(new THREE.IcosahedronGeometry(0.12 + Math.min(0.5, Math.log10(g.pop + 1) * 0.08), 1), new THREE.MeshBasicMaterial({ color: g.war.length ? 0xff4030 : col }));
        mk.position.copy(latLon(g.x, g.y, R * 1.01));
        this.marks.add(mk);
      }
      // wars as arcs between the foes
      for (const g of pp.groups) for (const id of g.war) {
        if (id < g.id) continue;
        const o = pp.groups.find((q) => q.id === id);
        if (!o) continue;
        const a = latLon(g.x, g.y, R * 1.01), b = latLon(o.x, o.y, R * 1.01);
        const mid = a.clone().add(b).multiplyScalar(0.5).normalize().multiplyScalar(R * 1.25);
        const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
        this.marks.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(curve.getPoints(16)), new THREE.LineBasicMaterial({ color: 0xff5040 })));
      }
    }
    this.tex.needsUpdate = true;
    // craft in orbit
    const R2 = w.s.reach;
    const want = R2 ? Math.min(12, 2 + R2.probes.length + R2.moons) : 0;
    while (this.craft.length < want) {
      const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.dot, color: 0xffffff, depthWrite: false }));
      m.scale.setScalar(0.6);
      m.userData = { r: R * (1.25 + Math.random() * 0.4), a: Math.random() * 6, sp: 0.2 + Math.random() * 0.3, tilt: (Math.random() - 0.5) * 2 };
      this.root.add(m);
      this.craft.push(m);
    }
  }

  update(dt) {
    if (!this.world) return;
    this.planet.rotation.y += dt * 0.03;
    for (const m of this.moons) { m.userData.a += dt * m.userData.sp; m.position.set(Math.cos(m.userData.a) * m.userData.r, Math.sin(m.userData.a * 0.7) * 1.5, Math.sin(m.userData.a) * m.userData.r); }
    for (const s of this.craft) { const u = s.userData; u.a += dt * u.sp; s.position.set(Math.cos(u.a) * u.r, Math.sin(u.a) * u.tilt * 3, Math.sin(u.a) * u.r); }
    this.paintIn -= dt;
    if (this.paintIn < 0) { this.paintIn = 8; this.paint(); }
    this.controls.update();
  }
}
