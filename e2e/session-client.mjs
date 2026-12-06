// A Convex client that acts as a user, from the session the app keeps in localStorage. Seeds and Scripted users share it.
import { getCookie } from '@convex-dev/better-auth/client/plugins';
import { ConvexHttpClient } from 'convex/browser';
import { APP_ORIGIN, SEED_BACKEND } from './config.mjs';

/** `backend`: Seeds are built on the Seed backend, and a Scripted user acts on the one the apps use. */
export async function clientFor(session, who, backend = SEED_BACKEND) {
  const res = await fetch(`${backend.siteUrl}/api/auth/convex/token`, {
    headers: { origin: APP_ORIGIN, 'better-auth-cookie': getCookie(session) },
  });
  if (!res.ok) throw new Error(`token ${who}: ${res.status} ${await res.text()}`);
  const client = new ConvexHttpClient(backend.convexUrl);
  client.setAuth((await res.json()).token);
  return client;
}
