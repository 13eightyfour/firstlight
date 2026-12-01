// Reach: leaving the world. Moons, the sister planets, then probes and ships
// to other stars. When a probe reaches another visitor's home system, the
// server introduces the two species to each other (see universe.js).
import { level } from './knowledge.js';
import { galaxy, homeSystem, systemDistance } from './galaxy.js';
import { forkTrigger } from './forks.js';

export function initReach(w) {
  const home = homeSystem(w.s.slot).id;
  w.s.reach = { at: w.s.time, moons: 0, sisters: 0, probes: [], explored: [home], colonies: [], arrivals: [] };
  w.chron('stage', `The ${w.s.people.name} reached orbit. For the first time, they looked down on their whole world.`, 3);
}

const SISTER = { giant: 'a banded giant', rock: 'a bare rock world', ice: 'an ice world' };

export function reachGen(w) {
  const s = w.s, R = s.reach, rng = w.rng;
  if (!R || !s.people || s.people.extinct) return;
  const sky = level(w, 'sky'), ways = level(w, 'ways'), energy = level(w, 'energy'), shelter = level(w, 'shelter');
  const aim = s.forks.reach;
  if (R.moons < w.planet.moons && sky >= 9 && rng.chance(0.002)) {
    R.moons++;
    w.chron('reach', `The ${s.people.name} set foot on ${w.lang.named('moon' + R.moons, 2, 2)}, ${R.moons === 1 ? 'their nearest moon' : 'another of their moons'}.`, 2);
  }
  if (R.sisters < w.planet.siblings.length && sky >= 9 && ways >= 8 && rng.chance(0.0015)) {
    const sib = w.planet.siblings[R.sisters++];
    w.chron('reach', `A craft of the ${s.people.name} reached ${w.lang.named('sister' + R.sisters, 2, 3)}, ${SISTER[sib.kind]} of their home star.`, 2);
  }
  // probes and ships to other stars
  const flying = R.probes.filter((p) => !p.done).length;
  if (sky >= 10 && flying < 1 + Math.max(0, ways - 9) && rng.chance(0.003 * (aim === 'explore' || aim === 'others' ? 2 : aim === 'guard' ? 0.5 : 1))) {
    const range = 16 + Math.max(0, ways + energy - 18) * 7 + R.explored.length * 1.5;
    const from = R.explored[R.explored.length - 1];
    const targets = galaxy().systems.filter((sy) => !R.explored.includes(sy.id) && !R.probes.some((p) => !p.done && p.to === sy.id))
      .map((sy) => ({ sy, d: Math.min(...R.explored.map((e) => systemDistance(e, sy.id))) }))
      .filter((x) => x.d <= range)
      .sort((a, b) => (aim === 'others' ? (b.sy.home >= 0) - (a.sy.home >= 0) : 0) || a.d - b.d || a.sy.id - b.sy.id);
    if (targets.length) {
      const t = targets[0];
      const speed = 0.4 + 0.25 * Math.max(0, energy - 9);
      R.probes.push({ to: t.sy.id, from, depart: s.time, arrive: s.time + (t.d / speed) * 3600, kind: 'probe', done: false });
      if (R.probes.length === 1) w.chron('reach', `The ${s.people.name} launched their first probe towards another star, ${t.sy.name}.`, 3);
    }
  }
  if (sky >= 11 && shelter >= 9 && rng.chance(0.0008 * (aim === 'settle' ? 2.5 : 1))) {
    const cand = R.explored.filter((id) => id !== homeSystem(s.slot).id && !R.colonies.includes(id) && galaxy().systems[id].home < 0 && !R.probes.some((p) => !p.done && p.to === id));
    if (cand.length) {
      const id = cand[0];
      const d = systemDistance(homeSystem(s.slot).id, id);
      R.probes.push({ to: id, from: homeSystem(s.slot).id, depart: s.time, arrive: s.time + (d / (0.2 + 0.15 * Math.max(0, energy - 9))) * 3600, kind: 'ship', done: false });
      w.chron('reach', `A great ship set out to settle a world of ${galaxy().systems[id].name}.`, 2);
    }
  }
  for (const p of R.probes) {
    if (p.done || s.time < p.arrive) continue;
    p.done = true;
    const sy = galaxy().systems[p.to];
    if (p.kind === 'ship') {
      R.colonies.push(sy.id);
      w.chron('reach', `Settlers of the ${s.people.name} made a new home under the light of ${sy.name}.`, 3);
      continue;
    }
    if (!R.explored.includes(sy.id)) R.explored.push(sy.id);
    if (sy.home >= 0 && sy.home !== s.slot) {
      R.arrivals.push(sy.home);
      w.chron('reach', `A probe reached ${sy.name}, a star with a living world.`, 2);
      forkTrigger(w, 'contact');
    } else w.chron('reach', `A probe reached ${sy.name} and found ${sy.planets} worlds, none alive.`, 1);
  }
  if (R.probes.length > 80) R.probes = R.probes.filter((p) => !p.done).concat(R.probes.filter((p) => p.done).slice(-40));
}
