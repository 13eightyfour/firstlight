// Stage timings across many worlds (owners absent; nature answers every fork).
//   node tools/pace.js [worlds=6] [days=35]
import { World } from '../js/sim/world.js';
import { DAY, STAGES } from '../js/sim/constants.js';
import { setXpRate } from '../js/sim/people.js';
if (process.env.XP) setXpRate(+process.env.XP);
const n = +(process.argv[2] || 6), days = +(process.argv[3] || 35);
for (let i = 0; i < n; i++) {
  const w = World.found({ slot: i % 16, claimAt: 1764600000000 + i * 7919, uid: 'pace' + i });
  const t0 = Date.now();
  while (w.s.time < days * DAY) { w.step(); w.events.length = 0; w.s.chron.length = Math.min(w.s.chron.length, 400); }
  const pp = w.s.people;
  console.log(`world ${i}: ${STAGES[w.s.stage].name.padEnd(7)} stages at days ${w.s.stageAt.map((t) => (t / DAY).toFixed(1)).join(' → ')}  species ever ${w.s.life.nextId - 1} alive ${w.s.life.species.filter((s) => !s.died).length}${pp ? ` pop ${pp.pop} groups ${pp.groups.length} wars ${pp.wars.length}` : ''} lvl ${Object.values(w.s.know.lvl).reduce((a, b) => a + b, 0)} (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
}
