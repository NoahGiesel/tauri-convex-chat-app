// The checks that keep the suite away from real data. Each one stops the run.
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { CONVEX_URL, DEPLOYMENT, DRIVEN_USERS, EXE, PROFILES, SEED_BACKEND, SITE_URL, STUB_URL } from './config.mjs';

const namesATarget = (key) => /^(CONVEX_|VITE_)/i.test(key);

/** `--grep` narrows what runs. Nothing else is accepted, so no flag can change the target or skip the start. */
export function parseRunArgs(argv) {
  const args = argv[0] === '--' ? argv.slice(1) : argv;
  if (args.length === 0) return {};
  if (args.length === 2 && args[0] === '--grep' && args[1]) return { grep: args[1] };
  throw new Error('pnpm e2e takes only --grep "<test>": the target is fixed and every run does the full start.');
}

/** The developer's environment is not inherited: `convex import --replace-all` wipes whatever it reaches. */
export function commandEnv(extra = {}, base = process.env) {
  return { ...Object.fromEntries(Object.entries(base).filter(([key]) => !namesATarget(key))), ...extra };
}

/** WDIO loads a `.env` from its working folder into itself, its workers and the apps. */
export function confirmCleanEnv(env = process.env) {
  const found = Object.keys(env).filter(namesATarget);
  if (found.length) throw new Error(`the developer's environment reached the suite: ${found.join(', ')}`);
}

/** Vite reads `.env` files, and only variables set here win over them. */
export function buildEnv(base = process.env) {
  const { CARGO_TARGET_DIR: _elsewhere, ...env } = commandEnv({}, base);
  return {
    ...env,
    VITE_CONVEX_URL: CONVEX_URL,
    VITE_CONVEX_SITE_URL: SITE_URL,
    VITE_E2E: '1',
    VITE_GIPHY_API_URL: `${STUB_URL}/v1/gifs`,
    VITE_GIPHY_API_KEY: 'e2e-fake-key',
  };
}

const canBind = (port, host) =>
  new Promise((resolve) => {
    const probe = net.createServer();
    probe.once('error', () => resolve(false));
    probe.listen(port, host, () => probe.close(() => resolve(true)));
  });

/** Both addresses, because on Windows binding one succeeds while something listens on the other. */
export async function findBusyPorts(ports) {
  const busy = [];
  for (const port of ports) {
    if (!(await canBind(port, '127.0.0.1')) || !(await canBind(port, '0.0.0.0'))) busy.push(port);
  }
  return busy;
}

function readEnvFile(file) {
  if (!fs.existsSync(file)) return {};
  const vars = {};
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^([A-Z_]+)=(\S*)/);
    if (match) vars[match[1]] = match[2];
  }
  return vars;
}

/**
 * Must pass before any Seed or Reset. The CLI acts on what this file names, and it reuses an
 * anonymous deployment from the home folder if one has the same name, so the data must be in the stage.
 * `backend` is the entry of `BACKENDS` that this folder belongs to: its ports are the only ones accepted.
 */
export function confirmStage(stage, backend = SEED_BACKEND) {
  // The CLI writes the VITE_ names here because the stage's package.json has Vite.
  const { CONVEX_DEPLOYMENT, VITE_CONVEX_URL, VITE_CONVEX_SITE_URL } = readEnvFile(path.join(stage, '.env.local'));
  if (CONVEX_DEPLOYMENT !== DEPLOYMENT || VITE_CONVEX_URL !== backend.convexUrl || VITE_CONVEX_SITE_URL !== backend.siteUrl) {
    throw new Error(`${stage} is not the Test backend: it names ${CONVEX_DEPLOYMENT ?? 'no deployment'} at ${VITE_CONVEX_URL ?? 'no URL'}`);
  }
  if (!fs.existsSync(path.join(stage, '.convex', 'local', 'default', 'config.json'))) {
    throw new Error(`${DEPLOYMENT} keeps its data outside the stage, so it may not be a fresh Test backend`);
  }
}

/** `report` is what the running app published in `window.__E2E__`, and `backend` the one the last Reset gave it. */
export function confirmInstance(name, report, backend = SEED_BACKEND) {
  if (report?.convexUrl !== backend.convexUrl || report?.siteUrl !== backend.siteUrl) {
    throw new Error(`${name} is not on the Test backend ${backend.name}: it reports ${JSON.stringify(report) ?? 'nothing'}`);
  }
}

/** A Test build with no profile of its own could reach a real session, so the folder must already exist. */
export function instanceCapability(name, profiles = PROFILES, platform = process.platform) {
  const profile = path.join(profiles, name);
  if (!fs.existsSync(profile)) throw new Error(`no profile for ${name} at ${profile}. Start the suite with pnpm e2e`);
  return {
    capabilities: {
      browserName: 'tauri',
      'tauri:options': { application: EXE },
      // WebView2 takes a folder. WKWebView has none, so the app derives its data store from the instance's name.
      'wdio:tauriServiceOptions': { env: platform === 'darwin' ? { E2E_INSTANCE: name, E2E_OFFSET: String(Math.max(DRIVEN_USERS.indexOf(name), 0) * 120) } : { WEBVIEW2_USER_DATA_FOLDER: profile } },
    },
  };
}

/** Older macOS versions silently fall back to one shared store, so two instances would share a session. */
export function macVersionProblem(version) {
  const major = Number.parseInt(String(version).split('.')[0], 10);
  if (!Number.isFinite(major)) return `could not read the macOS version (${JSON.stringify(version)})`;
  return major < 14 ? `pnpm e2e needs macOS 14 or newer, and this is ${version}: older versions share one data store between instances` : null;
}
