// Gli indirizzi del backend Convex che l'app usa.
//
// Di norma sono quelli scritti nella build. La build di test, e solo lei, può riceverne altri dalla suite E2E,
// che tiene più Test backend locali e a ogni Reset dà alle app quello già pronto. In release il blocco sparisce,
// perché `import.meta.env.VITE_E2E` vi è sempre assente.

/** La chiave di localStorage in cui la suite E2E scrive gli indirizzi, prima di caricare la pagina. */
export const E2E_BACKEND_KEY = "e2e-backend";

/** Solo indirizzi della macchina stessa: la build di test non parla mai con un backend vero. */
const LOOPBACK = /^http:\/\/127\.0\.0\.1:\d{1,5}$/;

function e2eBackend(): { convexUrl: string; siteUrl: string } | null {
  if (!import.meta.env.VITE_E2E) return null;
  const raw = localStorage.getItem(E2E_BACKEND_KEY);
  if (!raw) return null;
  const { convexUrl, siteUrl } = JSON.parse(raw) as { convexUrl?: unknown; siteUrl?: unknown };
  if (typeof convexUrl !== "string" || typeof siteUrl !== "string" || !LOOPBACK.test(convexUrl) || !LOOPBACK.test(siteUrl)) {
    throw new Error(`${E2E_BACKEND_KEY} non indica un Test backend locale: ${raw}`);
  }
  return { convexUrl, siteUrl };
}

const chosen = e2eBackend();

export const CONVEX_URL: string = chosen?.convexUrl ?? import.meta.env.VITE_CONVEX_URL;
export const CONVEX_SITE_URL: string = chosen?.siteUrl ?? import.meta.env.VITE_CONVEX_SITE_URL;
