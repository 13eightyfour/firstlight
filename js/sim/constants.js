// ============================================================================
//  Firstlight constants. Changing anything here changes the simulation, so the
//  server must be redeployed together with the site (see README).
// ============================================================================

// The universe everyone shares. Galaxy layout comes from this alone.
export const UNIVERSE = 'firstlight-1';
export const SLOTS = 16;                 // home systems that visitors can claim
export const SAVE_VERSION = 1;

// ----- Time -----------------------------------------------------------------
// One sim-second is one real second. The world advances in fixed steps of
// FIXED_DT so the server and every browser compute the same history.
export const FIXED_DT = 1;
export const TIME_SCALE = 1;
export const HOUR = 3600;
export const DAY = 86400;
export const GEN = 30;                   // steps per ecology / society generation
export const FORK_WINDOW = DAY;          // how long an owner has to answer a fork

// The great stages of a species' story. Only reaching thresholds moves a world
// on, so real pace varies; these are the rough targets (real days spent in the
// stage) that rates are tuned around: ~1 month from cell to first spaceflight.
export const STAGES = [
  { id: 'drift', minDays: 0.5,   name: 'Drift',   blurb: 'single cells in a young sea',             yearsPerSec: 14000, target: 1 },
  { id: 'bonding', minDays: 1, name: 'Bonding', blurb: 'cells cling together into bodies',        yearsPerSec: 6000,  target: 2 },
  { id: 'bodies', minDays: 2.5,  name: 'Bodies',  blurb: 'creatures, rivals and new lineages',      yearsPerSec: 1600,  target: 5 },
  { id: 'waking', minDays: 1,  name: 'Waking',  blurb: 'the first minds and the first tools',     yearsPerSec: 0.6,   target: 2 },
  { id: 'kin', minDays: 3,     name: 'Kin',     blurb: 'bands, tribes, customs and feuds',         yearsPerSec: 0.05,  target: 6 },
  { id: 'realms', minDays: 6,  name: 'Realms',  blurb: 'settlements, rulers, wars and learning',  yearsPerSec: 0.004, target: 12 },
  { id: 'reach', minDays: 0,   name: 'Reach',   blurb: 'leaving the world for the stars',          yearsPerSec: 0.001, target: 0 },
];
export const STAGE_INDEX = Object.fromEntries(STAGES.map((s, i) => [s.id, i]));

// ----- Life -----------------------------------------------------------------
export const MAX_SPECIES = 14;           // living lineages tracked at once
export const MIN_POP = 40;               // below this a lineage is gone
export const MAX_NOTABLES = 260;         // named individuals alive at once (from Waking)
export const MAX_DEAD_KEPT = 160;
export const MAX_CHRONICLE = 400;

// ----- Planet surface grid (equirectangular) ----------------------------------
export const GRID_W = 48;
export const GRID_H = 24;
