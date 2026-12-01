// Determinism check: a world saved and loaded twice must replay identically,
// and a freshly founded world must match one founded from the same claim.
//   node tools/determinism.js [days-before-save=6] [steps-after=20000]
import { World } from '../js/sim/world.js';
import { DAY } from '../js/sim/constants.js';
const pre = +(process.argv[2] || 6) * DAY, post = +(process.argv[3] || 20000);
const claim = { slot: 3, claimAt: 1764600123456, uid: 'det' };
const a0 = World.found(claim), b0 = World.found(claim);
console.log('founding identical:', JSON.stringify(a0.serialize()) === JSON.stringify(b0.serialize()));
const w = World.found(claim);
while (w.s.time < pre) { w.step(); w.events.length = 0; }
const save = JSON.stringify(w.serialize());
const a = World.deserialize(JSON.parse(save)), b = World.deserialize(JSON.parse(save));
let diverged = -1;
for (let i = 0; i < post; i++) {
  a.step(); b.step(); a.events.length = 0; b.events.length = 0;
  if (a.checksum() !== b.checksum()) { diverged = i; break; }
}
console.log(diverged < 0 ? `OK: ${post} steps after a reload stayed identical (stage ${a.s.stage})` : `DIVERGED at step ${diverged}`);
console.log('final saves identical:', JSON.stringify(a.serialize()) === JSON.stringify(b.serialize()));
