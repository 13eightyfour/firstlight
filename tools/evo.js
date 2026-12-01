// Days to reach each evolutionary stage across worlds (stops at Waking).
import { World } from '../js/sim/world.js';
import { DAY } from '../js/sim/constants.js';
import { setTune } from '../js/sim/life.js';
const n = +(process.argv[2] || 8), days = +(process.argv[3] || 14);
if (process.env.SIZE) setTune('size', +process.env.SIZE);
for (const k of ['body', 'evo0', 'evo1', 'evo2', 'tries0', 'tries1', 'tries2']) if (process.env[k]) setTune(k, +process.env[k]);
const res = [];
for (let i = 0; i < n; i++) {
  const w = World.found({ slot: i % 16, claimAt: 1764600000000 + i * 7919, uid: 'evo' + i });
  while (w.s.time < days * DAY && w.s.stage < 3) { w.step(); w.events.length = 0; }
  res.push(w.s.stageAt.slice(1, 4).map((t) => (t / DAY).toFixed(1)));
  console.log(`world ${i}: ${res[i].join(' → ') || '-'}  (light ${w.planet.light.toFixed(2)} volc ${w.planet.volcanism.toFixed(2)})`);
}
