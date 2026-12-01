// The Stars view: the galaxy everyone shares. Every home system is someone's
// world; their names and stages are shown, and the routes their probes have
// flown. Click a home system to go and watch that world.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { galaxy, starClass } from '../sim/galaxy.js';
import { STAGES } from '../sim/constants.js';
import { softDotTexture } from './common.js';

export class GalaxyView {
  constructor(r, app) {
    this.r = r;
    this.app = app;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x05060c);
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.5, 4000);
    this.camera.position.set(0, 120, 170);
    this.controls = new OrbitControls(this.camera, r.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.maxDistance = 450;
    this.controls.minDistance = 20;
    this.controls.autoRotate = true;
    this.controls.autoRotateSpeed = 0.15;
    this.dot = softDotTexture();
    this.labels = document.createElement('div');
    this.labels.className = 'galaxy-labels';
    document.body.appendChild(this.labels);
    this.build();
    this.ray = new THREE.Raycaster();
    this.ray.params.Points.threshold = 3;
    r.renderer.domElement.addEventListener('pointerup', (e) => this.click(e));
    r.renderer.domElement.addEventListener('pointerdown', (e) => { this.down = [e.clientX, e.clientY]; });
  }

  build() {
    const gx = galaxy();
    // dust of the spiral arms
    const n = 6000, pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
    const c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const arm = i % 2, t = Math.random();
      const ang = arm * Math.PI + t * 4.2 + (Math.random() - 0.5) * 0.9;
      const rad = 6 + t * 100 + (Math.random() - 0.5) * 14;
      pos.set([Math.cos(ang) * rad, (Math.random() - 0.5) * 6 * (1 - t * 0.5), Math.sin(ang) * rad], i * 3);
      c.setHSL(0.6 + Math.random() * 0.15 - t * 0.1, 0.5, 0.25 + Math.random() * 0.2);
      col.set([c.r, c.g, c.b], i * 3);
    }
    const dg = new THREE.BufferGeometry();
    dg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    dg.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.scene.add(new THREE.Points(dg, new THREE.PointsMaterial({ size: 1.6, map: this.dot, vertexColors: true, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending })));
    const core = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.dot, color: 0xffe6b0, transparent: true, opacity: 0.3, depthWrite: false, blending: THREE.AdditiveBlending }));
    core.scale.setScalar(38);
    this.scene.add(core);
    // the star systems
    const sp = new Float32Array(gx.systems.length * 3), sc = new Float32Array(gx.systems.length * 3);
    gx.systems.forEach((s, i) => {
      sp.set([s.x, s.y, s.z], i * 3);
      c.set(starClass(s.star).color);
      sc.set([c.r, c.g, c.b], i * 3);
    });
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    sg.setAttribute('color', new THREE.BufferAttribute(sc, 3));
    this.stars = new THREE.Points(sg, new THREE.PointsMaterial({ size: 5, map: this.dot, vertexColors: true, transparent: true, depthWrite: false }));
    this.scene.add(this.stars);
    this.routes = new THREE.Group();
    this.scene.add(this.routes);
    this.rings = new THREE.Group();
    this.scene.add(this.rings);
    this.labelEls = new Map();
  }

  // worlds: { slot: summary } from the server (or just our own when alone)
  setWorlds(worlds, current) {
    this.worlds = worlds;
    this.current = current;
    const gx = galaxy();
    while (this.routes.children.length) this.routes.children.pop();
    while (this.rings.children.length) this.rings.children.pop();
    for (const [slot, w] of Object.entries(worlds)) {
      if (!w || !w.name) continue;
      const home = gx.systems[gx.homes[slot]];
      const col = new THREE.Color().setHSL(w.hue || 0, 0.7, 0.6);
      const ring = new THREE.Mesh(new THREE.RingGeometry(2.6, 3.1, 32), new THREE.MeshBasicMaterial({ color: +slot === current ? 0xffffff : col, side: THREE.DoubleSide, transparent: true, opacity: 0.85 }));
      ring.position.set(home.x, home.y, home.z);
      ring.rotation.x = Math.PI / 2;
      this.rings.add(ring);
      for (const id of w.explored || []) {
        if (id === home.id) continue;
        const s = gx.systems[id];
        this.routes.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(home.x, home.y, home.z), new THREE.Vector3(s.x, s.y, s.z)]), new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: 0.5 })));
      }
    }
    this.labels.innerHTML = '';
    this.labelEls.clear();
    for (const [slot, w] of Object.entries(worlds)) {
      if (!w || !w.name) continue;
      const el = document.createElement('div');
      el.className = 'glabel' + (+slot === current ? ' here' : '');
      el.innerHTML = `<b>${w.name}</b><span>${w.people || w.species || ''} · ${STAGES[w.stage]?.name || ''}</span>`;
      el.onclick = () => this.app.watch(+slot);
      this.labels.appendChild(el);
      this.labelEls.set(+slot, el);
    }
  }

  click(e) {
    if (!this.down || Math.abs(e.clientX - this.down[0]) + Math.abs(e.clientY - this.down[1]) > 6 || this.r.lens !== 'stars') return;
    const rect = this.r.renderer.domElement.getBoundingClientRect();
    const m = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    this.ray.setFromCamera(m, this.camera);
    const hit = this.ray.intersectObject(this.stars)[0];
    if (!hit) return;
    const sys = galaxy().systems[hit.index];
    this.app.ui.showSystem(sys, this.worlds?.[sys.home]);
  }

  update(dt, visible) {
    this.labels.style.display = visible ? '' : 'none';
    this.controls.update();
    if (!visible) return;
    const gx = galaxy();
    const w = this.r.renderer.domElement.clientWidth, h = this.r.renderer.domElement.clientHeight;
    const v = new THREE.Vector3();
    for (const [slot, el] of this.labelEls) {
      const s = gx.systems[gx.homes[slot]];
      v.set(s.x, s.y + 4, s.z).project(this.camera);
      if (v.z > 1) { el.style.display = 'none'; continue; }
      el.style.display = '';
      el.style.transform = `translate(${((v.x + 1) / 2) * w}px, ${((1 - v.y) / 2) * h}px) translate(-50%, -100%)`;
    }
  }
}
