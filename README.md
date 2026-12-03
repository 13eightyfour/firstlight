# Firstlight

**From a single cell to the stars.** Every visitor owns one home system in a
shared galaxy. Their species starts as a single cell, and from then on it
evolves, thinks, quarrels, learns and finally reaches for the stars, around the
clock and on its own. At a handful of great turning points, the world's owner
(and only its owner) chooses a direction. Everyone else can watch.

Three.js on GitHub Pages; a GitHub Actions workflow advances every world every
10 minutes; Firebase Realtime Database holds the saves.

## How a world unfolds

| Stage | What happens | Typical real time |
|---|---|---|
| **Drift** | Single cells share out the light, the warm rock and each other | ~1–2 days |
| **Bonding** | Cells cling together, talk and specialise into bodies | ~1–4 days |
| **Bodies** | Creatures, hunters and hunted, new lineages, sea or land or air | ~2.5–7 days |
| **Waking** | Minds and the first tools; a people names itself | ~1 day |
| **Kin** | Bands grow, split over beliefs, feud, trade and make war | ~3+ days |
| **Realms** | Walls, rulers, conquest and unions, learning | ~6–20 days |
| **Reach** | Orbit, moons, sister planets, probes to other stars, first contact | open-ended |

In test runs, worlds reach orbit after 18–36 days (about a month). Some race,
some stall for a while, because what happens is up to the world.

**Nothing is scripted.**
- **Bodies come from a genome.** Each lineage is a genome of 46 continuous
  genes (feeding, size, symmetry, segments, limbs, senses, armour, venom,
  brain, social instinct, colour...). Each generation, every lineage tries
  small random changes and keeps the ones that do better in the ecology as it
  is right then. That ecology depends on the planet (star, gravity, oceans,
  volcanism), the neighbours, and a slowly breathing atmosphere: the light-eaters
  fill the air with breath, and more breath lets bodies grow.
- **Lineages split and die out.** When the story's lineage dwindles, it
  carries on through a thriving branch.
- **Bodies are built from the genes.** There is no species list.
- **Individuals differ.** From Waking on, each band holds named individuals
  with their own temperaments (aggression, calm, curiosity, empathy,
  ambition, reverence, tradition, cunning) inherited from one, two or three
  parents (depending on the species). A band's character and government follow
  from the people in it. Schisms, wars, conquests, unions and leaders all
  emerge from them.
- **Knowledge grows from experience.** It spans 10 broad domains. Hunger
  teaches growing, cold teaches warmth and shelter, war teaches making and
  order, wonder teaches the sky. The only prerequisites are physical (no metal
  without heat). Discoveries are named in the world's own generated language
  and shaped by its materials and air. A world without breathable air never
  discovers flame; it finds vent heat or sun-stones instead.

**No two worlds are the same.**
- **Different seeds.** A world's seed mixes the universe, the slot, the exact
  moment of the claim and the owner's id, so a reclaimed slot is a new world.
- **History matters.** Evolution is chaotic and depends on everything that
  came before.
- **A registry of every species.** The server records a fingerprint of every
  species at every stage. A new world's first life is re-rolled until it is
  unlike all of them.

## Owner choices (forks)

There are about 15 turning points across the whole arc. Each is generated from
the species' real situation: you are only offered the air if gravity and the
atmosphere allow flight, and only offered sight if the star is bright enough.

- **A choice tilts, it doesn't command.** In evolution it changes what gets
  selected for. In culture it changes what children grow up valuing. The tilt
  fades over days.
- **Pushing too hard has a cost.** A people pushed far from its own nature is
  more likely to split.
- **The world never waits.** A fork stays open for 24 real hours. Unanswered,
  the species follows its own leaning.
- **Only the owner can choose.**
  1. Visitors sign in anonymously with Firebase Auth (no account, no
     personal data).
  2. Database rules allow a choice only from the uid that claimed the world,
     and only once per fork.
  3. The server applies it at its next turn, so every browser replays the same
     history.
- **Ownership lives in one browser.** Clearing the browser's site data loses
  ownership of the world.

## Determinism

The server and every browser compute the same history. All of this is required:
- seeded dice per world (`js/sim/util.js`);
- fixed one-second steps;
- no `Math.random`, `Math.hypot` or clocks under `js/sim`;
- Node 26 on the server, to match Chrome's engine;
- saves rounded to 3 decimals.

Browsers compare a fingerprint with the server's every minute and quietly
reload the server's copy if they differ.

```bash
node tools/determinism.js
```

```bash
node tools/e2e.js
```

```bash
node tools/pace.js 8 40
```

What these do:
- `tools/determinism.js` checks that two loads of one save stay identical.
- `tools/e2e.js` runs the whole claim, found, choose and apply loop against
  the local mock database.
- `tools/pace.js` prints stage timings across many worlds. Also
  `node tools/headless.js 30` tells one world's story, and
  `?preview=<days>&seed=<n>` in the page shows a throwaway world that far
  along.

**Saves must stay compatible.** Worlds are never restarted. New genes may
only be appended to `GENES`, and new state only ever added with defaults in
`migrate()` (`js/sim/world.js`).

## Setting up the shared universe

Firstlight uses its **own** Realtime Database inside the `genesis-isles`
Firebase project. It never touches Genesis Isles' `/cradle` data or rules.

**1. Create the database** in the Firebase console (project `genesis-isles`):
1. Go to **Build → Realtime Database**, open the database list menu and
   choose **Create database**.
2. Name it, for example `firstlight-universe`. Use location `europe-west1`
   and **locked mode**.
3. On that new database's **Rules** tab, paste `firebase-rules.json` and
   click **Publish**.

**2. Turn on anonymous sign-in:** go to **Build → Authentication → Sign-in
method → Anonymous → Enable**.

**3. Get the Web API key:** go to **Project settings → General → Your apps**.
If there is no web app yet, add one (no hosting needed). Copy `apiKey`.

**4. Fill in `js/config.js`:**
- `FL_DB_URL` is the new database's URL;
- `FIREBASE_API_KEY` is the key from step 3.

Both are public by design; the rules protect the data.

**5. The server.** The workflow `.github/workflows/tick.yml` runs
`server/tick.js` every 10 minutes on GitHub Actions. It needs one repository
secret, `FIREBASE_SERVICE_ACCOUNT`: the JSON key of a service account allowed
to use the database (for example `firstlight-server`, below). Add it under
**Settings → Secrets and variables → Actions → New repository secret**. Free a
home system from **Actions → Tick → Run workflow** with `release_world` set.
GitHub may pause scheduled workflows after 60 days without commits; re-enable
it on the Actions tab if that happens.

**Alternative: Cloud Run.** The job `firstlight-tick` (europe-west1) does the
same under its own identity, with no stored key. Its scheduler
`firstlight-every-10-min` is **paused** since Cloud Run jobs in the
`genesis-isles` project began failing on 2026-12-02. Only one of the two may
run at a time: disable the Actions workflow before resuming the scheduler
(`gcloud scheduler jobs resume firstlight-every-10-min --location=europe-west1`).

Create the job's identity and let it use the database:

```bash
gcloud iam service-accounts create firstlight-server --display-name="Firstlight server"
```

```bash
gcloud projects add-iam-policy-binding genesis-isles --member=serviceAccount:firstlight-server@genesis-isles.iam.gserviceaccount.com --role=roles/firebasedatabase.admin
```

Build the image and create the job:

```bash
gcloud builds submit --region=europe-west1 --tag europe-west1-docker.pkg.dev/genesis-isles/cloud-run-source-deploy/firstlight-tick:latest --service-account=projects/genesis-isles/serviceAccounts/cradle-builder@genesis-isles.iam.gserviceaccount.com --default-buckets-behavior=regional-user-owned-bucket .
```

```bash
gcloud run jobs create firstlight-tick --region=europe-west1 --image=europe-west1-docker.pkg.dev/genesis-isles/cloud-run-source-deploy/firstlight-tick:latest --service-account=firstlight-server@genesis-isles.iam.gserviceaccount.com --task-timeout=540s --max-retries=0
```

Create the scheduler's identity and let it start the job:

```bash
gcloud iam service-accounts create firstlight-scheduler --display-name="Firstlight scheduler"
```

```bash
gcloud run jobs add-iam-policy-binding firstlight-tick --region=europe-west1 --member=serviceAccount:firstlight-scheduler@genesis-isles.iam.gserviceaccount.com --role=roles/run.invoker
```

```bash
gcloud scheduler jobs create http firstlight-every-10-min --location=europe-west1 --schedule="*/10 * * * *" --http-method=POST --uri=https://run.googleapis.com/v2/projects/genesis-isles/locations/europe-west1/jobs/firstlight-tick:run --oauth-service-account-email=firstlight-scheduler@genesis-isles.iam.gserviceaccount.com
```

**After any change under `js/sim/`,** rebuild with the `gcloud builds submit`
command above, then update the job:

```bash
gcloud run jobs update firstlight-tick --region=europe-west1 --image=europe-west1-docker.pkg.dev/genesis-isles/cloud-run-source-deploy/firstlight-tick:latest
```

Then push the site. Changes to the UI or rendering only need the push.

**To free a home system** so someone new can claim it:

```bash
gcloud run jobs execute firstlight-tick --region=europe-west1 --update-env-vars=RELEASE_WORLD=3
```

Then clear the variable again:

```bash
gcloud run jobs update firstlight-tick --region=europe-west1 --remove-env-vars=RELEASE_WORLD
```

## Running locally

```bash
node tools/serve.js 8091
```

Open http://localhost:8091. With no database configured, you play alone: the
world is saved in this browser and catches up when you return.

To try the shared universe locally, start the mock database:

```bash
node tools/mockdb.js 9099
```

Then run `localStorage.setItem('fl-db', 'http://localhost:9099')` in the
browser console, reload, and turn the universe by hand:

```bash
FL_DB_URL=http://localhost:9099 node server/tick.js
```

## Files

```
index.html, css/        the page
js/main.js              loading, replaying, syncing with the server, the clock
js/net/net.js           anonymous sign-in, claims, choices, downloads
js/sim/                 the simulation (shared with the server; deterministic)
  genome.js             genes, body plans, descriptions
  life.js               ecology, evolution, speciation, climate and fortune
  people.js             individuals, bands, government, schisms, war and peace
  knowledge.js          domains and discoveries
  forks.js              owner turning points
  reach.js              orbit, probes, colonies
  universe.js           meetings between worlds (server only)
  galaxy.js             the shared galaxy and each homeworld's nature
  world.js              one world: stepping, stages, saves, fingerprints
js/render/              Three.js views: Life (diorama), World (globe), Stars (galaxy)
js/ui/ui.js             panels, story, fork card
server/tick.js          the server (GitHub Actions or Cloud Run)
tools/                  local server, mock database, tests and pacing tools
```
