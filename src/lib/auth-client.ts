import { convexClient, crossDomainClient } from "@convex-dev/better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";
import { CONVEX_SITE_URL } from "@/lib/backend";

// Better Auth gira sulle HTTP actions di Convex (dominio `.convex.site`).
// `crossDomainClient` salva la sessione in localStorage invece che nei cookie,
// così funziona anche dentro la webview di Tauri (origini tauri://localhost, ecc.).
export const authClient = createAuthClient({
  baseURL: CONVEX_SITE_URL,
  plugins: [convexClient(), crossDomainClient()],
});
