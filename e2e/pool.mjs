// Which Test backend the apps use, and which Seed each of the others is loading. Only Resets call it.
//
// An import takes seconds and a test about one, so the import cannot happen inside the Reset. A Reset takes a backend that
// already holds its Seed, and the one the apps leave starts loading in the background. The guess for every idle backend is
// the Seed of the test now running, because tests in a row mostly share one. One idle backend keeps the Seed it has,
// for a run that goes back to it. When the last full run's order of Seeds is known, the guess is the Seeds it asked for
// next instead (see `seed-order.mjs`). A guess that misses costs the import the Reset then waits for.
import { BACKENDS, SEED_BACKEND } from './config.mjs';
import { importSeedInBackground } from './stage.mjs';

/** Idle backends that keep a Seed other than the one in use. */
const KEEP_OTHER = 1;

/** `loadSeed(seed, backend)` returns a promise that settles once the backend holds the Seed. The apps start on `startOn`. */
export function createPool(backends, startOn, loadSeed) {
  /** `ready` settles when the backend holds `seed`, and rejects if the import failed. `order` says which load started first. */
  const slots = backends.map((backend) => ({ backend, seed: null, ready: Promise.resolve(), done: true, order: 0 }));
  let inUse = slots.find((slot) => slot.backend === startOn);
  let loads = 0;

  /** Imports run one after another on a backend: a new one waits for the last, which may still be running. */
  function load(slot, seed) {
    const ready = slot.ready.catch(() => {}).then(() => loadSeed(seed, slot.backend));
    Object.assign(slot, { seed, ready, done: false, order: ++loads });
    ready.then(
      () => {
        if (slot.ready === ready) slot.done = true;
      },
      // A failed import stays in `ready` for the Reset that takes this backend. Until then the guess is off.
      () => {
        if (slot.ready === ready) slot.seed = null;
      },
    );
  }

  /** A backend for a miss: one with no Seed, then one whose Seed another idle backend also holds, then the oldest load. */
  function spare(idle) {
    const held = (seed) => idle.filter((slot) => slot.seed === seed).length;
    return idle.find((slot) => slot.seed === null) ?? idle.find((slot) => held(slot.seed) > 1) ?? [...idle].sort((a, b) => a.order - b.order)[0];
  }

  return {
    /**
     * Waits for a backend other than the one in use that holds `seed`, and returns it. The apps stay where they are
     * until `use` moves them, so a failure here leaves them as they were.
     */
    async backendFor(seed) {
      const idle = slots.filter((slot) => slot !== inUse);
      const holding = idle.filter((slot) => slot.seed === seed).sort((a, b) => Number(b.done) - Number(a.done) || a.order - b.order);
      let slot = holding[0];
      if (!slot) {
        slot = spare(idle);
        load(slot, seed);
      }
      await slot.ready;
      return slot.backend;
    },

    /**
     * Call once the apps have left the backend in use, which they wrote into, and before they load `backend`.
     * `upcoming` holds the Seeds the next Resets will likely want, when a past run says so. The idle backends load those.
     * With none, every idle backend but `KEEP_OTHER` loads `seed`. The backend left behind always loads again.
     */
    use(backend, seed, upcoming = []) {
      const left = inUse;
      inUse = slots.find((slot) => slot.backend === backend);
      const idle = slots.filter((slot) => slot !== inUse);
      const wanted = upcoming.length
        ? [...upcoming, ...idle.map(() => seed)].slice(0, idle.length)
        : idle.slice(KEEP_OTHER).map(() => seed);

      // A clean backend that holds or loads a wanted Seed keeps it, the readiest first.
      const clean = idle.filter((slot) => slot !== left).sort((a, b) => Number(b.done) - Number(a.done) || a.order - b.order);
      const keep = new Set();
      for (const slot of clean) {
        const at = wanted.indexOf(slot.seed);
        if (at < 0) continue;
        wanted.splice(at, 1);
        keep.add(slot);
      }
      // The rest load what is still wanted: the one left behind first, then the oldest loads. One with nothing to load
      // keeps its Seed, which is the newest of the others.
      const rest = [left, ...clean.filter((slot) => !keep.has(slot)).sort((a, b) => a.order - b.order)];
      for (const slot of rest) {
        if (wanted.length) load(slot, wanted.shift());
        else if (slot === left) load(left, seed);
      }
    },

    /** The backend the apps use. A Scripted user and a test's CLI call go here. */
    backendInUse: () => inUse.backend,
  };
}

const pool = createPool(BACKENDS, SEED_BACKEND, importSeedInBackground);
export const { backendFor, use, backendInUse } = pool;
