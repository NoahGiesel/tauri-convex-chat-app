import path from "node:path";
import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

/** Solo per la build di test, che `pnpm e2e` compila con `--debug`: una release si ferma se ne trova una. */
const TEST_ONLY_VARS = ["VITE_E2E", "VITE_GIPHY_API_URL"];

/**
 * Dimensione del testo scelta in Impostazioni › Aspetto: ogni font-size in px, rem o var(--text-*) del CSS
 * compilato diventa calc(… * var(--font-scale, 1)), così cambiano anche le misure scritte a mano (text-[15px]).
 * Gli em e le percentuali restano: seguono già il genitore.
 */
export function scaleFontSizes(css: string): string {
  return css.replace(/(?<![\w-])font-size:(\s*)([^;}!]+?)(\s*)(?=[;}!])/g, (match, before: string, value: string, after: string) =>
    /px|rem|var\(--text-/.test(value) && !value.includes("--font-scale")
      ? `font-size:${before}calc(${value} * var(--font-scale, 1))${after}`
      : match,
  );
}

function fontScalePlugin(): Plugin {
  return {
    name: "font-scale",
    transform(code, id) {
      if (!/\.css($|\?)/.test(id) || /[?&](raw|url)\b/.test(id)) return null;
      return { code: scaleFontSizes(code), map: null };
    },
  };
}

// Porta fissa: Tauri si aspetta di trovare il dev server qui (vedi tauri.conf.json).
export default defineConfig(({ command, mode }) => {
  if (command === "build" && process.env.TAURI_ENV_DEBUG !== "true") {
    const env = loadEnv(mode, process.cwd(), "VITE_");
    const found = TEST_ONLY_VARS.filter((name) => name in env);
    if (found.length) throw new Error(`${found.join(", ")} belongs to the Test build alone, so this build stops`);
  }

  return {
    plugins: [react(), tailwindcss(), fontScalePlugin()],
    resolve: { alias: { "@": path.resolve(__dirname, "./src") } },
    clearScreen: false,
    server: { port: 1420, strictPort: true },
    envPrefix: ["VITE_", "TAURI_ENV_*"],
    build: { target: "es2022", sourcemap: !!process.env.TAURI_ENV_DEBUG },
  };
});
