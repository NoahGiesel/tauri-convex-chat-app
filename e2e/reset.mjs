// A Reset puts the apps on a Test backend that holds exactly one Seed. Fixtures own it, so it runs before every test.
import fs from 'node:fs';
import path from 'node:path';
import { APP_URL, BACKEND_STORAGE_KEY, BACKENDS, DRIVEN_USERS, IS_MAC, FAILURES, INTERFACE_WAIT_MS, MAIN_WINDOW, SEED_BACKEND, SESSIONS_FILE, TEST_RAN_FILE } from './config.mjs';
import { confirmInstance } from './guards.mjs';
import { backendFor, use } from './pool.mjs';
import { screenshotName } from './report.mjs';
import { loadSeedOrder, saveSeedOrder } from './seed-order.mjs';

const WAIT = { timeout: INTERFACE_WAIT_MS, interval: 50 };

const instance = (name) => browser.getInstance(name);
const forEachInstance = (action) => Promise.all(DRIVEN_USERS.map((name) => action(instance(name), name)));

/** Waits for the app page to load, then checks that this instance talks to `backend`. */
async function confirmLoadedApp(b, name, backend) {
  await b.waitUntil(() => b.execute(() => document.readyState === 'complete' && location.href !== 'about:blank'), {
    ...WAIT,
    timeoutMsg: `${name} did not load the app`,
  });
  confirmInstance(name, await b.execute(() => window.__E2E__), backend);
}

const seedOrder = loadSeedOrder();
let testTitle = '';
beforeEach('the test that may ask for a Seed', function nameTheTest() {
  testTitle = this.currentTest.fullTitle();
});
after("this run's order of Seeds, which run.mjs keeps after a full green run", () => saveSeedOrder(seedOrder));

// A failing root hook runs no tests at all. Every spec reaches this through its Fixture, before any session exists.
// The apps start on the address the Test build holds.
before('every instance is on the Test backend', () => forEachInstance((b, name) => confirmLoadedApp(b, name, SEED_BACKEND)));

/** A hung app answers nothing, and only the limit ends the wait. */
function withinLimit(work, what) {
  let timer;
  const limit = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${what} took over ${INTERFACE_WAIT_MS} ms`)), INTERFACE_WAIT_MS);
  });
  return Promise.race([work, limit]).finally(() => clearTimeout(timer));
}

/** One dead instance must not cost the picture of the other. */
async function saveScreenshot(b, name, testTitle) {
  try {
    fs.mkdirSync(FAILURES, { recursive: true });
    await withinLimit(b.saveScreenshot(path.join(FAILURES, screenshotName(testTitle, name))), `a screenshot of ${name}`);
  } catch (err) {
    console.error(`[e2e] no screenshot of ${name}: ${err.message}`);
  }
}

async function stopIfDead(b, name, testTitle) {
  try {
    await withinLimit(b.execute(() => true), `a ping of ${name}`);
  } catch (err) {
    const message = `${name} stopped responding, so the run stops. Last test: ${testTitle}. ${err.message}`;
    // WDIO fails too when it closes the dead session, and that loses the report holding the throw below.
    console.error(`[e2e] FAILED: ${message}`);
    throw new Error(message);
  }
}

// A hook, not WDIO's afterTest: Mocha does not wait for that after a timeout, so a picture would race the next Reset.
// It runs after the last test too, and a throw in a root hook stops every later test: a dead instance is never restarted.
afterEach('a failed test leaves pictures, and a dead instance stops the run', async function afterEveryTest() {
  const { state } = this.currentTest;
  const title = this.currentTest.fullTitle();
  fs.writeFileSync(TEST_RAN_FILE, title);
  if (state === 'failed') await forEachInstance((b, name) => saveScreenshot(b, name, title));
  await forEachInstance((b, name) => stopIfDead(b, name, title));
});

async function closePopouts(b) {
  for (const handle of await b.getWindowHandles()) {
    if (handle === MAIN_WINDOW) continue;
    await b.switchToWindow(handle);
    await b.closeWindow();
  }
  await b.switchToWindow(MAIN_WINDOW);
}

/** This must come first of the page steps, because about:blank has no localStorage. The app reads the backend at its start. */
const prepareStorage = (b, name, signedIn, backend) => {
  const cookie = signedIn ? JSON.parse(fs.readFileSync(SESSIONS_FILE, 'utf8'))[name] : null;
  const address = JSON.stringify({ convexUrl: backend.convexUrl, siteUrl: backend.siteUrl });
  return b.execute(
    (session, key, value) => {
      localStorage.clear();
      if (session) localStorage.setItem('better-auth_cookie', session);
      localStorage.setItem(key, value);
    },
    cookie,
    BACKEND_STORAGE_KEY,
    address,
  );
};

/** Live apps write into fresh data through `heartbeat` and `markRead`. `url()` returns before the navigation ends. */
async function leaveApp(b, name) {
  if (IS_MAC) {
    // WKWebView does not come back from about:blank to the app's own scheme through WebDriver, so the page stays and the app is stopped.
    await b.executeAsync((done) => {
      try {
        window.__E2E__.stop().then(() => done(), () => done());
      } catch {
        done();
      }
    });
    return;
  }
  await b.url('about:blank');
  await b.waitUntil(async () => (await b.execute(() => location.href)) === 'about:blank', {
    ...WAIT,
    timeoutMsg: `${name} did not leave the app page`,
  });
}

async function loadApp(b, name, backend) {
  if (IS_MAC) {
    // `reload()` returns before the page is gone, so the old page is marked and the wait is for one without the mark.
    await b.execute(() => {
      window.notReloadedYet = true;
      location.reload();
    });
    await b.waitUntil(() => b.execute(() => !window.notReloadedYet && document.readyState === 'complete'), {
      ...WAIT,
      timeoutMsg: `${name} did not reload the app`,
    });
  } else {
    await b.url(APP_URL);
  }
  await confirmLoadedApp(b, name, backend);
}

/** The backend left behind is loaded again only once the apps have left it, because live apps write into it. */
export async function reset(seed, { signedIn = true } = {}) {
  await forEachInstance(closePopouts);
  const upcoming = seedOrder.next(testTitle, seed, BACKENDS.length - 1);
  const backend = await backendFor(seed);
  await forEachInstance((b, name) => prepareStorage(b, name, signedIn, backend));
  await forEachInstance(leaveApp);
  use(backend, seed, upcoming);
  await forEachInstance((b, name) => loadApp(b, name, backend));
}
