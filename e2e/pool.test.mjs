// How a Reset picks a Test backend. `pnpm e2e:guards` runs this file.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createPool } from './pool.mjs';

const backends = ['b0', 'b1', 'b2', 'b3', 'b4'].map((name) => ({ name }));
const [b0] = backends;
const tick = () => new Promise((resolve) => setImmediate(resolve));

/** A loader whose imports end when the test says so. `calls` lists each import, `running` those not yet ended. */
function fakeLoader() {
  const calls = [];
  const loader = (seed, backend) =>
    new Promise((resolve, reject) => {
      const call = { seed, backend: backend.name, resolve, reject, ended: false };
      if (calls.some((other) => other.backend === call.backend && !other.ended)) fake.overlaps += 1;
      calls.push(call);
      const end = (fn) => (value) => {
        call.ended = true;
        fn(value);
      };
      call.resolve = end(resolve);
      call.reject = end(reject);
    });
  const running = () => calls.filter((call) => !call.ended);
  const finishAll = async () => {
    for (let i = 0; i < 10; i++) {
      for (const call of running()) call.resolve();
      await tick();
    }
  };
  const fake = { loader, calls, running, finishAll, overlaps: 0 };
  return fake;
}

/** One Reset, as `reset.mjs` does it, with every import ending at once. */
async function resetTo(pool, fake, seed) {
  const chosen = pool.backendFor(seed);
  await fake.finishAll();
  const backend = await chosen;
  pool.use(backend, seed);
  return backend;
}

describe('the backend a Reset takes', () => {
  it('is never the one the apps are on, and holds the Seed', async () => {
    const fake = fakeLoader();
    const pool = createPool(backends, b0, fake.loader);
    const backend = await resetTo(pool, fake, 'friends');
    assert.notEqual(backend, b0);
    assert.ok(fake.calls.some((call) => call.backend === backend.name && call.seed === 'friends'));
    assert.equal(pool.backendInUse(), backend);
  });

  it('is already loaded when the next test wants the same Seed', async () => {
    const fake = fakeLoader();
    const pool = createPool(backends, b0, fake.loader);
    await resetTo(pool, fake, 'friends');
    await fake.finishAll();
    const before = fake.calls.length;
    const next = pool.backendFor('friends');
    assert.equal(fake.running().length, 0);
    await next;
    assert.equal(fake.calls.length, before, 'a hit starts no import of its own');
  });

  it('leaves the backend in use alone until the apps have left it', async () => {
    const fake = fakeLoader();
    const pool = createPool(backends, b0, fake.loader);
    const first = await resetTo(pool, fake, 'friends');
    await fake.finishAll();
    const chosen = await pool.backendFor('friends');
    assert.ok(!fake.running().some((call) => call.backend === first.name), 'no import on the backend the apps still use');
    pool.use(chosen, 'friends');
    await tick();
    assert.ok(fake.running().some((call) => call.backend === first.name && call.seed === 'friends'));
  });

  it('runs one import at a time on a backend', async () => {
    const fake = fakeLoader();
    const pool = createPool(backends, b0, fake.loader);
    const first = pool.backendFor('friends');
    await tick();
    fake.running()[0].resolve();
    pool.use(await first, 'friends');
    // Idle backends now load friends. Before those end, the Seed changes, and base is queued behind them.
    const second = pool.backendFor('base');
    await tick();
    fake.running().find((call) => call.seed === 'base').resolve();
    pool.use(await second, 'base');
    await fake.finishAll();
    assert.equal(fake.overlaps, 0);
    assert.ok(fake.calls.filter((call) => call.seed === 'base').length > 2, 'idle backends went on to load base');
  });

  it('keeps one idle backend on the Seed before, for a run that goes back to it', async () => {
    const fake = fakeLoader();
    const pool = createPool(backends, b0, fake.loader);
    await resetTo(pool, fake, 'friends');
    await fake.finishAll();
    await resetTo(pool, fake, 'base');
    await fake.finishAll();
    const before = fake.calls.length;
    await pool.backendFor('friends');
    assert.equal(fake.calls.length, before, 'going back to friends is a hit');
  });

  it('fails the Reset that takes a backend whose import failed, and loads the Seed again the next time', async () => {
    const fake = fakeLoader();
    const pool = createPool(backends.slice(0, 2), b0, fake.loader);
    const first = pool.backendFor('friends');
    await tick();
    fake.running()[0].reject(new Error('import failed'));
    await assert.rejects(first, /import failed/);
    const again = pool.backendFor('friends');
    await tick();
    assert.equal(fake.running().length, 1, 'the Seed is loaded again');
    await fake.finishAll();
    assert.equal((await again).name, 'b1');
  });

  it('prefers a backend whose import has ended over one still loading', async () => {
    const fake = fakeLoader();
    const pool = createPool(backends, b0, fake.loader);
    await resetTo(pool, fake, 'friends');
    await fake.finishAll();
    const second = await resetTo(pool, fake, 'friends');
    // The backend left behind is still loading. Another idle one is ready.
    const left = fake.running().map((call) => call.backend);
    const third = await pool.backendFor('friends');
    assert.notEqual(third, second);
    assert.ok(!left.includes(third.name));
  });
  it('loads the Seeds a past run says come next, before a test asks for them', async () => {
    const fake = fakeLoader();
    const pool = createPool(backends, b0, fake.loader);
    const backend = pool.backendFor('friends');
    await fake.finishAll();
    pool.use(await backend, 'friends', ['friends', 'base', 'base', 'media']);
    await fake.finishAll();
    const before = fake.calls.length;
    for (const seed of ['friends', 'base', 'media']) {
      const next = pool.backendFor(seed);
      await tick();
      assert.equal(fake.calls.length, before, `${seed} was ready`);
      await next;
    }
  });

  it('with no past run, keeps one idle backend on another Seed and loads the rest with this one', async () => {
    const fake = fakeLoader();
    const pool = createPool(backends, b0, fake.loader);
    await resetTo(pool, fake, 'friends');
    await fake.finishAll();
    const seeds = fake.calls.filter((call) => call.seed === 'friends').map((call) => call.backend);
    assert.equal(new Set(seeds).size, 4, 'the backend in use and three idle ones');
  });
});

