// Owns the WebGL canvas and the three views (Life, World, Stars).
import * as THREE from 'three';
import { LifeView } from './lifeview.js';
import { GlobeView } from './globeview.js';
import { GalaxyView } from './galaxyview.js';

export class Renderer {
  constructor(el, app) {
    this.el = el;
    this.app = app;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    el.appendChild(this.renderer.domElement);
    this.life = new LifeView(this);
    this.globe = new GlobeView(this);
    this.stars = new GalaxyView(this, app);
    this.lens = 'life';
    this.setLens('life');
    window.addEventListener('resize', () => this.resize());
    this.resize();
  }

  setWorld(w) {
    this.world = w;
    this.life.setWorld(w);
    this.globe.setWorld(w);
  }

  setLens(lens) {
    this.lens = lens;
    this.life.controls.enabled = lens === 'life';
    this.globe.controls.enabled = lens === 'world';
    this.stars.controls.enabled = lens === 'stars';
  }

  view() { return this.lens === 'world' ? this.globe : this.lens === 'stars' ? this.stars : this.life; }

  resize() {
    const w = this.el.clientWidth || window.innerWidth, h = this.el.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h);
    for (const v of [this.life, this.globe, this.stars]) { v.camera.aspect = w / h; v.camera.updateProjectionMatrix(); }
  }

  update(dt) {
    // the Life view keeps simulating creature motion only while visible
    if (this.lens === 'life') this.life.update(dt);
    if (this.lens === 'world') this.globe.update(dt);
    this.stars.update(dt, this.lens === 'stars');
    const v = this.view();
    this.renderer.render(v.scene, v.camera);
  }
}
