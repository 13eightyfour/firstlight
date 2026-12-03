// Firstlight's heartbeat. Run on a schedule (GitHub Actions every 10 minutes,
// .github/workflows/tick.yml; or the Cloud Run job `firstlight-tick`): founds
// newly claimed worlds, applies owners' choices, advances every world to "now",
// lets species that have reached each other meet, and saves everything back.
// Browsers only watch. Only one of the two schedules should run at a time.
//
//   FL_DB_URL       optional override of the database URL (e.g. a local mock)
//   FIREBASE_SERVICE_ACCOUNT  JSON key (only when running off Google Cloud)
//   RELEASE_WORLD   optional slot (0-15) to clear before running
//   MAX_RUN_DAYS    most sim days one run replays per world (default 0.5);
//                   a longer outage is skipped rather than replayed
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { World } from '../js/sim/world.js';
import { universePass } from '../js/sim/universe.js';
import { SLOTS, DAY } from '../js/sim/constants.js';
import { FL_DB_URL } from '../js/config.js';

const DB = (process.env.FL_DB_URL || FL_DB_URL).replace(/\/+$/, '');
const MAX_RUN = DAY * +(process.env.MAX_RUN_DAYS || 0.5); // most sim time one run will advance a world; after a longer outage the world simply resumes
const SLICE = 600;                // worlds advance together in slices this long
const CACHE = path.resolve('.fl-cache');
const t0 = Date.now();

// ---------------------------------------------------------------- auth
const b64url = (b) => Buffer.from(b).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
const ON_GCP = !!(process.env.CLOUD_RUN_JOB || process.env.K_SERVICE);
const SCOPES = 'https://www.googleapis.com/auth/firebase.database https://www.googleapis.com/auth/userinfo.email';

async function accessToken() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!raw && ON_GCP) {
    // on Google Cloud: use the job's own identity, no key needed
    const r = await fetch(`http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token?scopes=${SCOPES.replace(' ', ',')}`,
      { headers: { 'Metadata-Flavor': 'Google' } });
    if (!r.ok) throw new Error(`metadata token failed: ${r.status} ${await r.text()}`);
    return (await r.json()).access_token;
  }
  if (!raw) return null;
  const sa = JSON.parse(raw);
  const iat = Math.floor(Date.now() / 1000);
  const claim = { iss: sa.client_email, aud: 'https://oauth2.googleapis.com/token', iat, exp: iat + 3600, scope: SCOPES };
  const unsigned = `${b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${b64url(JSON.stringify(claim))}`;
  const sig = crypto.createSign('RSA-SHA256').update(unsigned).sign(sa.private_key);
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${b64url(sig)}` }),
  });
  if (!r.ok) throw new Error(`token request failed: ${r.status} ${await r.text()}`);
  return (await r.json()).access_token;
}

let TOKEN = null;
async function db(method, p, body, query = '') {
  const q = [query, TOKEN ? `access_token=${TOKEN}` : ''].filter(Boolean).join('&');
  const url = `${DB}/fl/${p}.json${q ? `?${q}` : ''}`;
  // every call here is safe to repeat; retry when a connection drops (pooled
  // connections go stale while the worlds are being advanced)
  for (let attempt = 1; ; attempt++) {
    try {
      const r = await fetch(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });
      if (r.ok) return r.json();
      if (r.status < 500 || attempt >= 4) throw new Error(`${method} ${p}: ${r.status} ${await r.text()}`);
    } catch (e) {
      if (attempt >= 4 || /^(GET|PUT|PATCH|DELETE) /.test(e.message)) throw e;
    }
    await new Promise((res) => setTimeout(res, 1500 * attempt));
  }
}

const encode = (obj) => zlib.gzipSync(JSON.stringify(obj), { level: 9 }).toString('base64');
const decode = (str) => JSON.parse(zlib.gunzipSync(Buffer.from(str, 'base64')).toString('utf8'));
const sameStamp = (a, b) => a && b && a.t === b.t && a.sum === b.sum && a.worldNo === b.worldNo;
function readCache(i) {
  try { return { stamp: JSON.parse(fs.readFileSync(path.join(CACHE, `stamp-${i}.json`), 'utf8')), state: fs.readFileSync(path.join(CACHE, `state-${i}.b64`), 'utf8') }; } catch { return null; }
}
function writeCache(i, stamp, state) {
  fs.mkdirSync(CACHE, { recursive: true });
  fs.writeFileSync(path.join(CACHE, `stamp-${i}.json`), JSON.stringify(stamp));
  fs.writeFileSync(path.join(CACHE, `state-${i}.b64`), state);
}

// ---------------------------------------------------------------- main
async function main() {
  if (!DB) { console.log('No database configured (js/config.js FL_DB_URL) — nothing to do.'); return; }
  if (!process.env.FIREBASE_SERVICE_ACCOUNT && !process.env.FL_DB_URL && !ON_GCP) { console.log('No credentials (FIREBASE_SERVICE_ACCOUNT secret) — nothing to do.'); return; }
  TOKEN = await accessToken();
  const now = Date.now();
  const rel = process.env.RELEASE_WORLD;
  if (rel !== undefined && rel !== '' && /^\d+$/.test(rel) && +rel < SLOTS) {
    for (const p of [`worlds/${rel}`, `state/${rel}`, `stamp/${rel}`, `choices/${rel}`]) await db('DELETE', p);
    for (const f of [`stamp-${rel}.json`, `state-${rel}.b64`]) fs.rmSync(path.join(CACHE, f), { force: true });
    console.log(`slot ${rel} released`);
  }
  const worldsMeta = (await db('GET', 'worlds')) || {};
  const stamps = (await db('GET', 'stamp')) || {};
  const present = (await db('GET', 'state', undefined, 'shallow=true')) || {};
  let registry = null;
  const sims = {};
  for (let i = 0; i < SLOTS; i++) {
    const claim = worldsMeta[i]?.claim;
    if (!claim) continue;
    const st = stamps[i];
    let sim = null;
    if (st || present[i]) {
      const cached = readCache(i);
      let str = sameStamp(cached?.stamp, st) ? cached.state : null;
      if (!str) str = await db('GET', `state/${i}`);
      if (str) {
        try { sim = World.deserialize(decode(str)); } catch (e) { console.error(`world ${i} could not be loaded:`, e.message); continue; }
        if (sim.s.claimAt !== claim.at) sim = null; // the slot was released and claimed again
      }
    }
    if (!sim) {
      // a new claim: found the world exactly as the claimer's browser did
      registry ||= Object.values((await db('GET', 'registry')) || {});
      sim = World.found({ slot: i, claimAt: claim.at, uid: claim.uid, registry });
      console.log(`world ${i}: founded — ${sim.s.name}, the ${sim.focal().name}`);
    }
    sim.authoritative = true;
    sims[i] = sim;
  }
  // owners' choices at open forks
  const choices = (await db('GET', 'choices')) || {};
  for (const [i, sim] of Object.entries(sims)) {
    const open = sim.openFork();
    const c = open && choices[i] && choices[i][open.id];
    if (c && c.uid === worldsMeta[i].claim.uid && sim.applyChoice(open.id, c.option)) console.log(`world ${i}: owner chose ${c.option} at ${open.id}`);
  }
  const ids = Object.keys(sims).map(Number);
  console.log(`loaded ${ids.length} world(s): ${ids.join(', ') || 'none'}`);

  // advance all worlds together
  const target = {};
  for (const i of ids) {
    const s = sims[i];
    const want = s.targetTime(now);
    if (want - s.s.time > MAX_RUN) {
      // after an outage: catch up a little, then carry on from now rather than replaying it all
      target[i] = s.s.time + MAX_RUN;
      s.reanchor = true;
    } else target[i] = Math.max(s.s.time, want);
  }
  for (;;) {
    let moved = false;
    for (const i of ids) {
      const s = sims[i];
      const end = Math.min(target[i], s.s.time + SLICE);
      while (s.s.time + 1 <= end) { s.step(); s.events.length = 0; moved = true; }
    }
    if (!moved) break;
  }
  for (const i of ids) if (sims[i].reanchor) { sims[i].s.anchorSim = sims[i].s.time; sims[i].s.anchorWall = now; console.log(`world ${i}: re-anchored after an outage`); }
  for (const l of universePass(sims)) console.log('contact:', l);

  // save
  for (const i of ids) {
    const s = sims[i];
    const stamp = { t: s.s.time, sum: s.checksum(), worldNo: s.s.worldNo, at: now };
    const state = encode(s.serialize());
    await db('PUT', `state/${i}`, state);
    await db('PUT', `stamp/${i}`, stamp);
    await db('PATCH', `worlds/${i}`, { ...s.summary(), lastTick: now });
    for (const g of s.s.sigs) {
      const key = `${i}-${s.s.claimAt}-${g.stage}`;
      if (!s.savedSigs?.has(key)) await db('PUT', `registry/${key}`, { at: s.s.claimAt + g.t * 1000, sig: g.sig });
    }
    writeCache(i, stamp, state);
    console.log(`world ${i}: ${s.s.name} · stage ${s.s.stage} · ${s.focal().name} · ${(state.length / 1024).toFixed(0)}KB`);
  }
  await db('PATCH', 'meta', { lastTick: now, worlds: ids.length });
  console.log(`done in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
}

main().catch((e) => { console.error(e); process.exit(1); });
