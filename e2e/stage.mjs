// The disposable folder that the Convex CLI runs from, so it only ever sees the Test backends.
// It holds what the backends share (snapshots, sessions, the stub's files) and one Convex project folder per backend.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { ConvexHttpClient } from 'convex/browser';
import { makeFunctionReference } from 'convex/server';
import { BACKEND_VERSION, BACKENDS, ROOT, SEED_BACKEND, SNAPSHOTS, STAGE, TEST_LIMIT_MS } from './config.mjs';
import { commandEnv, confirmStage } from './guards.mjs';

const CONVEX_BIN = path.join(ROOT, 'node_modules', 'convex', 'bin', 'main.js');

/** Every node_modules link goes first, so that deleting the stage cannot reach the real node_modules. */
function removeStage(stage) {
  const folders = fs.existsSync(stage) ? [stage, ...fs.readdirSync(stage).map((name) => path.join(stage, name))] : [];
  for (const folder of folders) {
    const link = path.join(folder, 'node_modules');
    if (fs.lstatSync(link, { throwIfNoEntry: false })) fs.unlinkSync(link);
  }
  fs.rmSync(stage, { recursive: true, force: true });
}

/** The Seed file is only ever copied into the stage, never into the repo's `convex/`. */
export function prepareStage(root = ROOT, stage = STAGE, projects = BACKENDS.map((b) => b.stage)) {
  removeStage(stage);
  fs.mkdirSync(stage, { recursive: true });
  for (const project of projects) {
    fs.mkdirSync(project, { recursive: true });
    fs.cpSync(path.join(root, 'convex'), path.join(project, 'convex'), { recursive: true });
    fs.copyFileSync(path.join(root, 'package.json'), path.join(project, 'package.json'));
    fs.symlinkSync(path.join(root, 'node_modules'), path.join(project, 'node_modules'), 'junction');
    fs.copyFileSync(path.join(root, 'e2e', 'stage-seed.ts'), path.join(project, 'convex', 'e2eSeed.ts'));
  }
}

/** Starts one fresh anonymous deployment. `convex dev` writes `.env.local` in its project folder, not in the repo. */
export function startBackend(backend) {
  return spawn(
    process.execPath,
    [
      CONVEX_BIN, 'dev',
      '--local-cloud-port', String(backend.convexPort), '--local-site-port', String(backend.sitePort),
      '--local-backend-version', BACKEND_VERSION,
      '--typecheck', 'disable', '--tail-logs', 'disable',
    ],
    // Set here, after the developer's CONVEX_* variables are gone. It is what makes this anonymous.
    { cwd: backend.stage, env: commandEnv({ CONVEX_AGENT_MODE: 'anonymous' }), stdio: ['ignore', 'pipe', 'pipe'] },
  );
}

/** Every other CLI call goes through here or `convexInBackground`, so none can run before its folder is confirmed. */
export function convexInStage(args, backend = SEED_BACKEND) {
  confirmStage(backend.stage, backend);
  // This blocks the event loop, so no test limit can fire while it runs. It needs its own.
  const res = spawnSync(process.execPath, [CONVEX_BIN, ...args], { cwd: backend.stage, env: commandEnv(), encoding: 'utf8', timeout: TEST_LIMIT_MS });
  if (res.status !== 0) throw new Error(`convex ${args.join(' ')} on ${backend.name} failed\n${res.stdout}\n${res.stderr}`);
  return res;
}

/** The same, without blocking: a test goes on while another backend loads a Seed. */
export function convexInBackground(args, backend) {
  confirmStage(backend.stage, backend);
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [CONVEX_BIN, ...args], { cwd: backend.stage, env: commandEnv(), stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    child.stdout.on('data', (chunk) => { output += chunk; });
    child.stderr.on('data', (chunk) => { output += chunk; });
    const timer = setTimeout(() => child.kill(), TEST_LIMIT_MS);
    child.once('error', reject);
    child.once('exit', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve(output);
      else reject(new Error(`convex ${args.join(' ')} on ${backend.name} failed\n${output}`));
    });
  });
}

/**
 * Calls a function the way `convex run` does, with the admin key in the backend's folder, but without starting a CLI
 * process, which costs about half a second. Internal functions too, so Seeds and tests reach the Seed file's.
 */
export function runAsAdmin(backend, name, args = {}) {
  confirmStage(backend.stage, backend);
  const config = JSON.parse(fs.readFileSync(path.join(backend.stage, '.convex', 'local', 'default', 'config.json'), 'utf8'));
  if (config.ports?.cloud !== backend.convexPort) throw new Error(`${backend.stage} keeps the key of another backend`);
  const client = new ConvexHttpClient(backend.convexUrl);
  client.setAdminAuth(config.adminKey);
  return client.function(makeFunctionReference(name), undefined, args);
}

const importArgs = (seed) => ['import', '--replace-all', '--yes', path.join(SNAPSHOTS, `${seed}.zip`)];

/** Replaces everything on one Test backend with one Seed. */
export function importSeed(seed, backend = SEED_BACKEND) {
  convexInStage(importArgs(seed), backend);
}

/** Seeds come from the Seed backend, so on any other the profiles must move to this backend's issuer, before an app loads. */
export async function importSeedInBackground(seed, backend) {
  await convexInBackground(importArgs(seed), backend);
  if (backend === SEED_BACKEND) return;
  await runAsAdmin(backend, 'e2eSeed:rehomeProfiles', { fromIssuer: SEED_BACKEND.siteUrl, toIssuer: backend.siteUrl });
}
