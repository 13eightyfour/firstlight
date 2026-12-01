// Print ecology vitals every few hours of sim time.
import { World } from '../js/sim/world.js';
import { DAY, HOUR } from '../js/sim/constants.js';
import { G, bodyPlan } from '../js/sim/genome.js';
const days = +(process.argv[2] || 3), slot = +(process.argv[3] || 0), every = +(process.argv[4] || 6) * HOUR;
const w = World.found({ slot, claimAt: +(process.argv[5] || 1764600000000), uid: 'diag' });
const keys = (process.env.KEYS || 'adhesion,signal,differ,size,brain,social,grasp,hunt,photo').split(',');
console.log('planet', JSON.stringify({ light: w.planet.light.toFixed(2), temp: w.planet.temp.toFixed(2), volc: w.planet.volcanism.toFixed(2), ocean: w.planet.ocean.toFixed(2), grav: w.planet.gravity.toFixed(2) }));
while (w.s.time < days * DAY) {
  w.step(); w.events.length = 0;
  if (w.s.time % every === 0) {
    const al = w.s.life.species.filter((s) => !s.died);
    const f = w.focal();
    const tot = al.reduce((a, s) => a + s.bio, 0);
    console.log(`d${(w.s.time / DAY).toFixed(2)} st${w.s.stage} n${al.length} tot${tot.toFixed(0)} focal ${(f.bio).toFixed(0)} r${(f.rate||0).toFixed(3)} o2 ${w.s.climate.o2.toFixed(2)} | ` + keys.map((k) => `${k}:${f.g[G[k]].toFixed(2)}`).join(' ') + ' | ' + al.map((s) => `${bodyPlan(s.g).diet[0]}${s.bio.toFixed(0)}`).join(' ') + (w.s.people ? ` | pop ${w.s.people.pop} g${w.s.people.groups.length}` : ''));
  }
}
