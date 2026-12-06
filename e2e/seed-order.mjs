// The order in which a run asks for Seeds, so the next run's pool can load a Seed before the test that wants it.
// A full green run keeps its order in `e2e/.seed-order.json`. With none, or for a test the last run did not have, the pool
// guesses as it would with no order at all.
import fs from 'node:fs';
import { SEED_ORDER_FILE, SEED_ORDER_RECORD } from './config.mjs';

/** `known` holds `[test title, Seed]` per Reset of the last full run, in order. */
export function seedOrder(known) {
  const asked = [];
  let cursor = 0;
  return {
    asked,
    /** Records this Reset, and returns the Seeds of the next `count` Resets of the last run, after this one. */
    next(title, seed, count) {
      asked.push([title, seed]);
      const at = known.findIndex(([t, s], i) => i >= cursor && t === title && s === seed);
      if (at < 0) return [];
      cursor = at + 1;
      return known.slice(cursor, cursor + count).map(([, s]) => s);
    },
  };
}

function readKnown() {
  try {
    const known = JSON.parse(fs.readFileSync(SEED_ORDER_FILE, 'utf8'));
    return Array.isArray(known) ? known : [];
  } catch {
    return [];
  }
}

/** The order the last full run left, ready to compare with this run's. */
export const loadSeedOrder = () => seedOrder(readKnown());

/** Where `run.mjs` finds this run's order once the run is over. */
export const saveSeedOrder = (order) => fs.writeFileSync(SEED_ORDER_RECORD, JSON.stringify(order.asked));
