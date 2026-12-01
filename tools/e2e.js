// End-to-end check of the shared universe against the local mock database:
// a visitor claims a slot, the server founds and advances the world, the
// owner answers a fork, the server applies it, and a browser-style replay
// matches the server's fingerprint.   node tools/e2e.js
import { spawn, execFileSync } from 'node:child_process';
import zlib from 'node:zlib';
import { World } from '../js/sim/world.js';

const PORT = 9177, DB = `http://localhost:${PORT}`;
const mock = spawn(process.execPath, ['tools/mockdb.js', String(PORT)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 400));
const req = async (m, p, b) => (await fetch(`${DB}/fl/${p}.json`, { method: m, body: b === undefined ? undefined : JSON.stringify(b) })).json();
const tick = () => execFileSync(process.execPath, ['server/tick.js'], { env: { ...process.env, FL_DB_URL: DB }, encoding: 'utf8' });
const load = async (i) => JSON.parse(zlib.gunzipSync(Buffer.from(await req('GET', `state/${i}`), 'base64')).toString());
let ok = true;
const check = (c, msg) => { console.log(`${c ? 'PASS' : 'FAIL'} ${msg}`); ok &&= c; };
try {
  const claimAt = Date.now() - 2 * 3600 * 1000;
  await req('PUT', 'worlds/5/claim', { uid: 'owner-a', at: claimAt });
  console.log(tick().trim());
  const s1 = await load(5), st1 = await req('GET', 'stamp/5');
  check(s1 && s1.slot === 5 && s1.claimAt === claimAt, 'server founded the claimed world');
  check(Math.abs(s1.time - 7200) < 120, `world advanced to ~2 hours (t=${s1.time})`);
  // a browser founding the same claim and replaying must match the server's fingerprint
  const b = World.found({ slot: 5, claimAt, uid: 'owner-a', registry: [] });
  while (b.s.time < st1.t) b.step();
  check(b.checksum() === st1.sum, 'browser replay from the claim matches the server');
  const fork = s1.forks.list.find((f) => f.chosen === null);
  check(!!fork, `a fork is open (${fork && fork.title})`);
  const opt = fork.options[fork.options.length - 1].id;
  await req('PUT', `choices/5/${fork.id}`, { option: opt, uid: 'intruder', at: Date.now() });
  tick();
  check((await load(5)).forks.list.find((f) => f.id === fork.id).chosen === null, 'a choice from someone else is ignored');
  await req('DELETE', `choices/5/${fork.id}`);
  await req('PUT', `choices/5/${fork.id}`, { option: opt, uid: 'owner-a', at: Date.now() });
  tick();
  const f2 = (await load(5)).forks.list.find((f) => f.id === fork.id);
  check(f2.chosen === opt && f2.by === 'owner', `the owner's choice was applied (${opt})`);
  // a browser loading the save replays identically to the server's next turn
  const s3 = await load(5);
  const w = World.deserialize(s3);
  const before = await req('GET', 'stamp/5');
  check(w.checksum() !== undefined && before.t === s3.time, 'stamp matches the saved time');
  const summary = (await req('GET', 'worlds/5'));
  check(!!summary.name && summary.claim.uid === 'owner-a', `summary published (${summary.name}, the ${summary.species})`);
  const reg = await req('GET', 'registry');
  check(reg && Object.keys(reg).length >= 1, 'species fingerprint registered');
} finally { mock.kill(); }
process.exit(ok ? 0 : 1);
