// Meetings between worlds. Run only by the server, between steps, because it
// needs every world at once. When one species' probe reaches another visitor's
// home system, both learn of each other; how each side feels comes from its
// own nature and from its owner's choice at the "contact" fork, and friendly
// neighbours share what they know.
import { describe } from './genome.js';
import { DK, learn, cost } from './knowledge.js';

function attitude(w) {
  const pick = w.s.forks.contact;
  if (pick) return pick;
  const pp = w.s.people;
  if (!pp || !pp.groups.length) return 'wary';
  const avg = (k) => pp.groups.reduce((a, g) => a + g.culture[k] * g.pop, 0) / Math.max(1, pp.pop);
  const warm = avg('empathy') + avg('calm') - avg('aggr') - avg('ambition') * 0.5;
  return warm > 0.35 ? 'friendly' : warm < -0.1 ? 'hostile' : 'wary';
}

function card(w) {
  const f = w.focal();
  return { name: w.s.people && !w.s.people.extinct ? w.s.people.name : f.name, world: w.s.name, slot: w.s.slot, stage: w.s.stage, desc: f ? describe(f.g) : '' };
}

// worlds: { slot: World }
export function universePass(worlds) {
  const log = [];
  for (const w of Object.values(worlds)) {
    const R = w.s.reach;
    if (!R || !R.arrivals.length) continue;
    for (const slot of R.arrivals.splice(0)) {
      const o = worlds[slot];
      if (!o) { w.chron('reach', 'The living world they found holds no one who answers yet.', 1); continue; }
      if (w.s.contacts[slot]) continue;
      const mine = attitude(w);
      w.s.contacts[slot] = { met: w.s.time, by: 'us', them: card(o), feel: mine };
      w.chron('contact', `First contact: the ${card(w).name} met the ${card(o).name} of ${o.s.name}. They chose to be ${mine}.`, 3, { slot });
      if (!o.s.contacts[w.s.slot]) {
        const theirs = o.s.reach ? attitude(o) : 'awed';
        o.s.contacts[w.s.slot] = { met: o.s.time, by: 'them', them: card(w), feel: theirs };
        o.chron('contact', o.s.reach
          ? `Visitors! A probe of the ${card(w).name} from ${w.s.name} arrived. Our people chose to be ${theirs}.`
          : `A strange light crossed the sky and lingered: something from beyond the world was watching.`, 3, { slot: w.s.slot });
      }
      log.push(`${w.s.slot} met ${slot}`);
    }
  }
  // neighbours who both feel friendly trade knowledge
  for (const w of Object.values(worlds)) {
    for (const [slot, c] of Object.entries(w.s.contacts)) {
      const o = worlds[slot];
      if (!o || c.feel !== 'friendly' || o.s.contacts[w.s.slot]?.feel !== 'friendly' || !w.s.people || w.s.people.extinct) continue;
      const gift = {};
      for (const d of DK) {
        const mine = w.s.know.lvl[d] || 0, theirs = o.s.know.lvl[d] || 0;
        if (theirs > mine) gift[d] = cost(mine) * 0.05;
      }
      for (const f of learn(w, gift, () => ({ name: card(o).name, g: null }))) {
        w.chron('discovery', `From the ${card(o).name} the ${card(w).name} learned of ${f.name}: ${f.gloss}.`, 2, { d: f.d, l: f.l });
      }
    }
  }
  return log;
}
