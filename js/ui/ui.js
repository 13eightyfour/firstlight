// The interface around the views: the world's title and stage, the story so
// far, its living lineages, its people and what they know, the galaxy, and the
// fork card where a world's owner (and only its owner) chooses a direction.
import { STAGES, STAGE_INDEX as SI, DAY } from '../sim/constants.js';
import { G, describe, bodyPlan } from '../sim/genome.js';
import { DOMAINS, cost, level } from '../sim/knowledge.js';
import { TRAITS, TRAIT_NAMES, govName } from '../sim/people.js';
import { fmtYears, fmtCount, lineageCount } from '../render/common.js';
import { starClass } from '../sim/galaxy.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const ICON = { stage: '✦', species: '❧', extinct: '✝', fortune: '☄', fork: '⑂', discovery: '✧', war: '⚔', schism: '⚡', realm: '♜', leader: '♛', death: '☽', band: '➶', union: '∞', reach: '🜂', contact: '◎' };
const left = (s) => { const h = Math.max(0, s) / 3600; return h >= 1 ? `${Math.floor(h)}h ${Math.floor((h % 1) * 60)}m` : `${Math.max(1, Math.round(h * 60))}m`; };
const bar = (v, cls = '') => `<span class="bar ${cls}"><i style="width:${Math.round(Math.max(0, Math.min(1, v)) * 100)}%"></i></span>`;

export class UI {
  constructor(app) {
    this.app = app;
    this.tab = localStorage.getItem('fl-tab') || 'story';
    this.root = document.createElement('div');
    this.root.id = 'ui';
    this.root.innerHTML = `
      <header id="top">
        <div class="title"><h1 id="wname">…</h1><div id="wsub"></div></div>
        <ol id="stages"></ol>
        <div class="lenses">
          <button data-lens="life" title="Life up close">Life</button>
          <button data-lens="world" title="The whole planet">World</button>
          <button data-lens="stars" title="The shared galaxy">Stars</button>
        </div>
      </header>
      <aside id="side">
        <nav id="tabs">
          <button data-tab="story">Story</button><button data-tab="life">Life</button><button data-tab="people">People</button><button data-tab="know">Knowledge</button><button data-tab="galaxy">Galaxy</button>
        </nav>
        <div id="pane"></div>
      </aside>
      <button id="sidetoggle" title="Show or hide the panel">☰</button>
      <section id="fork" hidden></section>
      <footer id="bottom"><span id="status"></span><span id="ownership"></span><button id="home" hidden>Back to my world</button></footer>
      <div id="toasts"></div>
      <div id="syscard" hidden></div>`;
    document.body.appendChild(this.root);
    this.$ = (id) => this.root.querySelector('#' + id);
    this.root.querySelectorAll('[data-lens]').forEach((b) => { b.onclick = () => this.setLens(b.dataset.lens); });
    this.root.querySelectorAll('[data-tab]').forEach((b) => { b.onclick = () => { this.tab = b.dataset.tab; localStorage.setItem('fl-tab', this.tab); this.renderPane(true); }; });
    this.$('sidetoggle').onclick = () => document.body.classList.toggle('noside');
    if (window.innerWidth < 760) document.body.classList.add('noside');
    this.$('home').onclick = () => this.app.goHome();
    this.$('pane').addEventListener('click', (e) => this.paneClick(e));
    this.$('fork').addEventListener('click', (e) => this.forkClick(e));
    this.paneT = 0;
    this.seen = 0;
    this.forkMin = window.innerWidth < 760;
    this.setLens(localStorage.getItem('fl-lens') || 'life');
  }

  setLens(l) {
    this.app.renderer?.setLens(l);
    localStorage.setItem('fl-lens', l);
    this.root.querySelectorAll('[data-lens]').forEach((b) => b.classList.toggle('on', b.dataset.lens === l));
    if (l === 'stars') this.app.refreshGalaxy?.();
  }

  get w() { return this.app.world; }

  // ---------------------------------------------------------------- per frame
  frame(dt) {
    this.paneT -= dt;
    if (this.paneT < 0) { this.paneT = 1; this.renderTop(); this.renderPane(); this.renderFork(); this.renderBottom(); }
    // new important moments pop up
    const w = this.w;
    while (w.events.length) {
      const e = w.events.shift();
      if (e.imp >= 3 || e.kind === 'fork') this.toast(e.text, e.kind);
    }
  }

  toast(text, kind = 'info') {
    const el = document.createElement('div');
    el.className = `toast k-${kind}`;
    el.innerHTML = `<span>${ICON[kind] || '•'}</span> ${esc(text)}`;
    this.$('toasts').prepend(el);
    setTimeout(() => el.classList.add('out'), 7000);
    setTimeout(() => el.remove(), 8000);
    while (this.$('toasts').children.length > 4) this.$('toasts').lastChild.remove();
  }

  renderTop() {
    const w = this.w, s = w.s, f = w.focal();
    document.title = `${s.name} · Firstlight`;
    this.$('wname').textContent = s.name;
    const who = s.people && !s.people.extinct ? `the ${s.people.name}` : f ? `the ${f.name}` : '';
    const when = s.people ? `year ${Math.floor(s.years - (s.people.wokeYears || 0)).toLocaleString()} since waking` : fmtYears(s.years);
    this.$('wsub').innerHTML = `${esc(w.planet.starName)} · ${esc(who)} · ${when}`;
    const st = this.$('stages');
    st.innerHTML = STAGES.map((x, i) => `<li class="${i < s.stage ? 'past' : i === s.stage ? 'now' : ''}" title="${esc(x.name)}: ${esc(x.blurb)}"><i></i><span>${esc(x.name)}</span></li>`).join('');
    document.documentElement.style.setProperty('--accent-h', Math.round((f ? f.g[G.hue] : 0.5) * 360));
  }

  renderBottom() {
    const a = this.app;
    this.$('status').innerHTML = `<i class="dot ${a.net.status}"></i>${a.mode === 'shared' ? (a.net.status === 'online' ? 'Shared universe' : 'Reconnecting…') : 'Playing alone (no server set up)'}`;
    const mine = a.isOwner();
    this.$('ownership').textContent = mine ? 'This is your world' : a.own !== null && a.own !== undefined ? `Watching someone else's world` : 'Watching (all home systems are taken)';
    this.$('home').hidden = mine || a.own === null || a.own === undefined;
  }

  // ---------------------------------------------------------------- forks
  renderFork() {
    const w = this.w, f = w.openFork();
    const el = this.$('fork');
    const recent = w.s.forks.list.filter((x) => x.chosen && w.s.time - x.at < 1800).pop();
    if (!f && !recent) { el.hidden = true; this.forkKey = null; return; }
    const owner = this.app.isOwner();
    const pending = f && this.app.pending[f.id];
    const key = f ? `${f.id}:${owner}:${pending || ''}:${Math.floor((f.deadline - w.s.time) / 60)}` : `done:${recent.id}`;
    if (key === this.forkKey) return;
    this.forkKey = key;
    el.hidden = false;
    if (!f) {
      const o = recent.options.find((x) => x.id === recent.chosen);
      el.className = 'done';
      el.innerHTML = `<h3>${esc(recent.title)}</h3><p>${recent.by === 'owner' ? 'The guiding hand chose' : 'Left to their own nature, they chose'}: <b>${esc(o?.label)}</b>.</p>`;
      return;
    }
    el.className = (owner ? 'mine' : 'theirs') + (this.forkMin ? ' min' : '');
    const t = left(f.deadline - w.s.time);
    let foot;
    if (pending) foot = `<p class="note">You chose <b>${esc(f.options.find((o) => o.id === pending)?.label)}</b>. It takes hold at the universe's next turn (within 10 minutes).</p>`;
    else if (owner) foot = `<p class="note">Choose within ${t}, or your species will follow its own leaning. A choice tilts their path; it doesn't command it.</p>`;
    else foot = `<p class="note">This world's owner has ${t} to choose. If they don't, the species follows its own leaning.</p>`;
    el.innerHTML = `<button class="fold" title="Fold or unfold">${this.forkMin ? '▴' : '▾'}</button><div class="kicker">A turning point${this.forkMin ? ` · ${t} left` : ''}</div><h3>${esc(f.title)}</h3><p>${esc(f.text)}</p>
      <div class="opts">${f.options.map((o) => `<button ${owner && !pending ? '' : 'disabled'} data-opt="${o.id}" class="${pending === o.id ? 'picked' : ''}"><b>${esc(o.label)}</b><span>${esc(o.text)}</span></button>`).join('')}</div>${foot}`;
  }

  forkClick(e) {
    if (e.target.closest('.fold') || (this.forkMin && e.target.closest('#fork'))) { this.forkMin = !this.forkMin; this.forkKey = null; this.renderFork(); return; }
    const b = e.target.closest('[data-opt]');
    if (!b || b.disabled) return;
    const f = this.w.openFork();
    if (f) this.app.choose(f.id, b.dataset.opt);
  }

  // ---------------------------------------------------------------- the side panel
  renderPane(force = false) {
    this.root.querySelectorAll('[data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === this.tab));
    const pane = this.$('pane');
    if (!force && pane.matches(':hover') && this.tab !== 'story') return; // don't shift things under the pointer
    const html = this[`tab_${this.tab}`]();
    if (html !== this.lastHtml) { pane.innerHTML = html; this.lastHtml = html; }
  }

  tab_story() {
    const s = this.w.s;
    const items = s.chron.slice(-160).reverse().filter((c) => c.imp >= 1);
    const woke = s.people ? s.people.wokeYears || 0 : 0;
    return `<div class="story">${items.map((c) => `<div class="ev k-${c.kind} imp${c.imp}"><span class="ic">${ICON[c.kind] || '•'}</span><div><small>${esc(STAGES[c.st]?.name)} · ${c.st <= SI.bodies || c.y < woke ? fmtYears(c.y) : `year ${(c.y - woke).toLocaleString()}`}</small><p>${esc(c.text)}</p></div></div>`).join('')}</div>`;
  }

  tab_life() {
    const w = this.w, s = w.s, f = w.focal();
    const alive = s.life.species.filter((x) => !x.died).sort((a, b) => b.bio - a.bio);
    const b = bodyPlan(f.g);
    const tr = (k, label) => `<div class="tr"><span>${label}</span>${bar(f.g[G[k]])}</div>`;
    return `<div class="card focal"><div class="kicker">Our lineage</div><h2>The ${esc(f.name)}</h2><p>${esc(describe(f.g))}.</p>
      <p class="muted">${s.people && !s.people.extinct ? `${fmtCount(s.people.pop)} thinking beings` : `about ${fmtCount(lineageCount(f))} alive`} · ${b.sexes === 1 ? 'buds new young alone' : b.sexes === 2 ? 'two parents' : 'three parents for every child'}</p>
      <div class="traits">${tr('size', 'Size')}${tr('speed', 'Speed')}${tr('armor', 'Armour')}${tr('toxin', 'Venom')}${tr('brain', 'Brain')}${tr('social', 'Togetherness')}${tr('curio', 'Curiosity')}${tr('aggr', 'Aggression')}</div></div>
      <h4>Living lineages (${alive.length})</h4>
      <div class="lineages">${alive.map((x) => `<button class="lin ${x.id === f.id ? 'me' : ''}" data-sp="${x.id}"><i style="background:hsl(${Math.round(x.g[G.hue] * 360)},55%,50%)"></i><div><b>${esc(x.name)}</b><span>${esc(describe(x.g))}</span></div><em>${fmtCount(lineageCount(x))}</em></button>`).join('')}</div>
      <p class="muted small">${s.life.nextId - 1} lineages have lived on ${esc(s.name)} so far. Air: ${Math.round(s.climate.o2 * 100)}% of its breath.</p>`;
  }

  tab_people() {
    const w = this.w, pp = w.s.people;
    if (!pp) return `<p class="empty">No minds yet. Somewhere in the ${esc(w.focal().name)}, given time, something may begin to wonder.</p>`;
    if (pp.extinct) return `<p class="empty">The ${esc(pp.name)} are gone. Their kind lives on only as beasts.</p>`;
    const groups = pp.groups.slice().sort((a, b) => b.pop - a.pop);
    const byId = (id) => pp.inds.find((m) => m.id === id);
    const traitBars = (t) => TRAITS.map((k) => `<div class="tr sm"><span>${TRAIT_NAMES[k]}</span>${bar(t[k])}</div>`).join('');
    const notable = pp.inds.slice().sort((a, b) => b.fame - a.fame).slice(0, 8);
    const wars = pp.wars.slice(-6).reverse();
    return `<div class="card"><div class="kicker">The people</div><h2>The ${esc(pp.name)}</h2><p class="muted">${fmtCount(pp.pop)} living in ${groups.length} ${groups.some((g) => g.realm) ? 'peoples and realms' : 'bands'} · ${pp.aquatic ? 'of the sea' : 'of the land'}</p></div>
      ${groups.slice(0, 12).map((g) => { const l = byId(g.leader); return `<div class="card grp"><i class="sw" style="background:hsl(${Math.round(g.hue * 360)},60%,55%)"></i><h3>${esc(g.name)} ${g.realm ? '<em>realm</em>' : ''} ${g.war.length ? '<em class="war">at war</em>' : ''}</h3>
        <p class="muted">${fmtCount(g.pop)} · ${esc(govName(w, g))}${l ? ` · led by ${esc(l.name)}` : ''}</p>
        <details><summary>Their character</summary>${traitBars(g.culture)}</details></div>`; }).join('')}
      <h4>Remembered names</h4>
      ${notable.map((m) => `<details class="ind"><summary><b>${esc(m.name)}</b> <span class="muted">${esc(m.role || 'one of the people')}, ${Math.floor(w.s.years - m.born)} years</span></summary>${traitBars(m.t)}</details>`).join('')}
      ${wars.length ? `<h4>Wars</h4>${wars.map((x) => `<p class="small">${esc(x.an)} against ${esc(x.bn)}: ${x.end === null ? 'still raging' : x.outcome === 'peace' ? 'ended in peace' : `won by the ${esc(x.outcome === 'a' ? x.an : x.bn)}`} · ${fmtCount(x.dead)} dead</p>`).join('')}` : ''}`;
  }

  tab_know() {
    const w = this.w, K = w.s.know;
    if (!w.s.people) return '<p class="empty">Knowledge begins with the first minds.</p>';
    const found = K.found.slice(-40).reverse();
    return `<div class="domains">${DOMAINS.map((d) => { const lv = level(w, d.k); return `<div class="dom"><span>${esc(w.lang.named('dom:' + d.k, 2, 2))} <small>${esc(d.gloss)}</small></span><b>${lv}</b>${bar((K.xp[d.k] || 0) / cost(lv), 'thin')}</div>`; }).join('')}</div>
      <h4>Discoveries</h4>${found.map((x) => `<div class="disc"><b>${esc(x.name)}</b> <span>${esc(x.gloss)}</span><small>${x.by ? esc(x.by.name) + ' · ' : ''}year ${(x.y - (w.s.people.wokeYears || 0)).toLocaleString()}</small></div>`).join('') || '<p class="muted">Nothing worked out yet.</p>'}
      <p class="muted small">Every discovery grows out of what the people live through: hunger, cold, sickness, war, wonder. No two worlds learn in the same order.</p>`;
  }

  tab_galaxy() {
    const a = this.app, worlds = a.galaxyWorlds();
    const rows = Object.entries(worlds).sort((x, y) => (y[1].stage || 0) - (x[1].stage || 0));
    const contacts = Object.values(this.w.s.contacts || {});
    return `<p class="muted">${rows.length} world${rows.length === 1 ? '' : 's'} share this galaxy${a.mode === 'shared' ? ` · ${a.net.freeSlots().length} home systems still free` : ''}.</p>
      ${rows.map(([slot, w]) => `<button class="lin ${+slot === a.watching ? 'me' : ''}" data-watch="${slot}"><i style="background:hsl(${Math.round((w.hue || 0) * 360)},55%,50%)"></i><div><b>${esc(w.name || 'A new world')}</b><span>${esc(w.people || w.species || 'first life stirring')} · ${esc(STAGES[w.stage || 0].name)}${+slot === a.own ? ' · yours' : ''}${w.fork ? ' · at a turning point' : ''}</span></div></button>`).join('')}
      ${contacts.length ? `<h4>Contacts</h4>${contacts.map((c) => `<p class="small"><b>The ${esc(c.them.name)}</b> of ${esc(c.them.world)}: we are ${esc(c.feel)}. <span class="muted">${esc(c.them.desc)}</span></p>`).join('')}` : ''}`;
  }

  paneClick(e) {
    const sp = e.target.closest('[data-sp]');
    if (sp) { this.setLens('life'); this.app.renderer.life.focusSpecies(+sp.dataset.sp); return; }
    const wt = e.target.closest('[data-watch]');
    if (wt) this.app.watch(+wt.dataset.watch);
  }

  showSystem(sys, world) {
    const el = this.$('syscard');
    el.hidden = false;
    const sc = starClass(sys.star);
    el.innerHTML = `<button class="x">×</button><h3>${esc(sys.name)}</h3><p class="muted">A ${sc.id} star with ${sys.planets} worlds.</p>
      ${world ? `<p><b>${esc(world.name)}</b>: ${esc(world.people || world.species)} · ${esc(STAGES[world.stage].name)}</p><button data-go="${sys.home}">Watch this world</button>` : sys.home >= 0 ? '<p>A home system waiting for someone new.</p>' : '<p>No one calls it home.</p>'}`;
    el.querySelector('.x').onclick = () => { el.hidden = true; };
    const go = el.querySelector('[data-go]');
    if (go) go.onclick = () => { el.hidden = true; this.app.watch(+go.dataset.go); };
  }
}
