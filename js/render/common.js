// Shared bits for the three views: sky domes, colour helpers, soft textures.
import * as THREE from 'three';
import { starClass } from '../sim/galaxy.js';
import { G } from '../sim/genome.js';

export function skyDome(top, bottom, radius = 400) {
  const geo = new THREE.SphereGeometry(radius, 32, 16);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color(top) }, bottom: { value: new THREE.Color(bottom) } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'uniform vec3 top; uniform vec3 bottom; varying vec3 vP; void main(){ float f = smoothstep(-0.35, 0.8, vP.y); gl_FragColor = vec4(mix(bottom, top, f), 1.0); }',
  });
  return new THREE.Mesh(geo, mat);
}

export function softDotTexture(size = 64) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const x = c.getContext('2d');
  const gr = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.35, 'rgba(255,255,255,0.5)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = gr;
  x.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function rayTexture() {
  const c = document.createElement('canvas');
  c.width = 32; c.height = 256;
  const x = c.getContext('2d');
  const gr = x.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, 'rgba(255,255,255,0.55)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = gr;
  x.fillRect(0, 0, 32, 256);
  const g2 = x.createLinearGradient(0, 0, 32, 0);
  g2.addColorStop(0, 'rgba(0,0,0,1)'); g2.addColorStop(0.5, 'rgba(0,0,0,0)'); g2.addColorStop(1, 'rgba(0,0,0,1)');
  x.globalCompositeOperation = 'destination-out';
  x.fillStyle = g2;
  x.fillRect(0, 0, 32, 256);
  return new THREE.CanvasTexture(c);
}

// the colours of a world: its star, its water, its air and its living green
export function worldColors(w) {
  const p = w.planet;
  const star = new THREE.Color(starClass(p.star).color);
  const water = new THREE.Color().setHSL((0.5 + (p.hue - 0.5) * 0.35 + 1) % 1, 0.55, 0.22 + p.light * 0.12);
  const deep = water.clone().multiplyScalar(0.35);
  const air = new THREE.Color().setHSL((0.55 + (p.hue - 0.5) * 0.5 + 1) % 1, 0.25 + p.atmos * 0.35, 0.55 + p.atmos * 0.15).lerp(star, 0.25);
  // the green of this world is the colour of its most successful light-eater
  let best = null, bs = -1;
  for (const sp of w.s.life.species) {
    if (sp.died) continue;
    const sc = sp.bio * (sp.g[G.photo] + sp.g[G.chemo] * 0.5);
    if (sc > bs) { bs = sc; best = sp; }
  }
  const flora = best ? new THREE.Color().setHSL(best.g[G.hue], 0.45, 0.32) : new THREE.Color(0x4a6a3a);
  const landLife = w.s.life.species.some((sp) => !sp.died && sp.g[G.land] > 0.45 && sp.g[G.photo] > 0.3) || w.s.stage >= 2;
  const rock = new THREE.Color().setHSL((p.hue * 0.3 + 0.05) % 1, 0.18, 0.36);
  return { star, water, deep, air, flora, landLife, rock };
}

export function fmtYears(y) {
  if (y >= 1e9) return `${(y / 1e9).toFixed(2)} billion years`;
  if (y >= 1e6) return `${(y / 1e6).toFixed(1)} million years`;
  if (y >= 1e4) return `${Math.round(y / 1000)} thousand years`;
  return `${Math.floor(y).toLocaleString()} years`;
}
export function fmtCount(n) {
  if (n >= 1e12) return `${(n / 1e12).toFixed(1)} trillion`;
  if (n >= 1e9) return `${(n / 1e9).toFixed(1)} billion`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)} million`;
  if (n >= 1e4) return `${Math.round(n / 1000)} thousand`;
  return Math.round(n).toLocaleString();
}
// estimated individuals in a lineage from its biomass and size
export function lineageCount(sp) { return sp.bio * Math.pow(10, 12 - sp.g[G.size] * 10.5); }
