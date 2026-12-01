// Run one world at full speed without a browser and print its story.
//   node tools/headless.js [days=30] [slot=0] [claimAt=1764600000000] [uid=test]
import { World } from '../js/sim/world.js';
import { STAGES, DAY } from '../js/sim/constants.js';
import { describe } from '../js/sim/genome.js';
import { DK } from '../js/sim/knowledge.js';

const days = +(process.argv[2] || 30);
const slot = +(process.argv[3] || 0);
const claimAt = +(process.argv[4] || 1764600000000);
const uid = process.argv[5] || 'test';
const quiet = process.env.QUIET === '1';
const w = World.found({ slot, claimAt, uid });
const t0 = Date.now();
let lastStage = -1;
const end = days * DAY;
let shown = 0;
while (w.s.time < end) {
  w.step();
  if (w.s.stage !== lastStage) {
    lastStage = w.s.stage;
    console.log(`\n=== day ${(w.s.time / DAY).toFixed(2)}: ${STAGES[w.s.stage].name} (year ${Math.floor(w.s.years).toLocaleString()})`);
  }
  // an absent owner: nature answers every fork
  if (!quiet) for (; shown < w.s.chron.length; shown++) {
    const c = w.s.chron[shown];
    if (c.imp >= 2) console.log(`  d${(c.t / DAY).toFixed(2)} [${c.kind}] ${c.text}`);
  }
  shown = Math.min(shown, w.s.chron.length);
  w.events.length = 0;
}
const f = w.focal();
console.log(`\nAfter ${days} days (${((Date.now() - t0) / 1000).toFixed(1)}s): ${STAGES[w.s.stage].name}, world ${w.s.name}`);
console.log(`Species: ${f.name}: ${describe(f.g)}`);
console.log(`Living lineages: ${w.s.life.species.filter((s) => !s.died).length}, ever: ${w.s.life.nextId - 1}`);
if (w.s.people) console.log(`People: ${w.s.people.name} pop ${w.s.people.pop}, groups ${w.s.people.groups.length}, notables ${w.s.people.inds.length}, wars ${w.s.people.wars.length}`);
console.log('Knowledge:', DK.map((d) => `${d}:${w.s.know.lvl[d] || 0}`).join(' '));
console.log('Stage days:', w.s.stageAt.map((t) => (t / DAY).toFixed(1)).join(' → '));
console.log('Save size:', (JSON.stringify(w.serialize()).length / 1024).toFixed(0), 'KB');
