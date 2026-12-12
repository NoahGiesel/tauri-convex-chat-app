import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { ConvexReactClient } from "convex/react";
import { ConvexBetterAuthProvider, type AuthClient } from "@convex-dev/better-auth/react";
import "./index.css";
import App from "./App";
import { ErrorBoundary } from "@/components/error-boundary";
import { UpdaterProvider } from "@/hooks/use-updater";
import { I18nProvider } from "@/i18n/i18n-provider";
import { authClient } from "@/lib/auth-client";
import { CONVEX_SITE_URL, CONVEX_URL } from "@/lib/backend";
import { installTypography } from "@/lib/app-font";
import { installAutoHideScrollbars } from "@/lib/auto-hide-scrollbars";
import { ThemeProvider } from "@/themes/theme-provider";

installAutoHideScrollbars();
installTypography();

const convex = new ConvexReactClient(CONVEX_URL);

// La suite E2E legge da qui gli indirizzi in uso. In release il blocco sparisce.
if (import.meta.env.VITE_E2E) {
  Object.assign(window, {
    __E2E__: {
      convexUrl: CONVEX_URL,
      siteUrl: CONVEX_SITE_URL,
      // macOS: the suite cannot leave the page for about:blank and come back, so it stops the app's live traffic with this instead.
      stop: () => convex.close(),
    },
  });
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ThemeProvider>
      <I18nProvider>
        {/* Il tipo inferito dei plugin (convex + crossDomain) non combacia con quello del provider, ma il client è lo stesso. */}
        <ConvexBetterAuthProvider client={convex} authClient={authClient as unknown as AuthClient}>
          <UpdaterProvider>
            {/* Dentro i provider, così il messaggio d'errore ha tema e lingua; fuori da App, che è ciò che può fallire. */}
            <ErrorBoundary>
              <App />
            </ErrorBoundary>
          </UpdaterProvider>
        </ConvexBetterAuthProvider>
      </I18nProvider>
    </ThemeProvider>
  </StrictMode>,
);
