import { useEffect, useState } from "react";

/** Caratteri tra cui scegliere in Impostazioni › Aspetto. Il primo è quello predefinito. */
export const APP_FONTS = [
  { id: "manrope", name: "Manrope", family: "'Manrope Variable'" },
  { id: "dm-sans", name: "DM Sans", family: "'DM Sans Variable'" },
  { id: "ubuntu", name: "Ubuntu", family: "'Ubuntu'" },
  { id: "karla", name: "Karla", family: "'Karla Variable'" },
  { id: "caveat", name: "Caveat", family: "'Caveat Variable'" },
  { id: "agrave-pro", name: "Agrave Pro", family: "'Agrave Pro Variable'" },
  { id: "varela-round", name: "Varela Round", family: "'Varela Round'" },
  { id: "crimson-pro", name: "Crimson Pro", family: "'Crimson Pro Variable'" },
  { id: "josefin-slab", name: "Josefin Slab", family: "'Josefin Slab Variable'" },
] as const;

/** Dimensioni del testo: moltiplicano ogni font-size dell'app (vedi fontScalePlugin in vite.config.ts). */
export const FONT_SIZES = [
  { id: "xs", scale: 0.85, label: "settings.appearance.fontSizeXs" },
  { id: "s", scale: 0.92, label: "settings.appearance.fontSizeS" },
  { id: "m", scale: 1, label: "settings.appearance.fontSizeM" },
  { id: "l", scale: 1.1, label: "settings.appearance.fontSizeL" },
  { id: "xl", scale: 1.2, label: "settings.appearance.fontSizeXl" },
] as const;

export const LETTER_SPACING_MIN = -1;
export const LETTER_SPACING_MAX = 4;
export const LETTER_SPACING_STEP = 0.5;

export type AppFontId = (typeof APP_FONTS)[number]["id"];
export type FontSizeId = (typeof FONT_SIZES)[number]["id"];

export interface Typography {
  font: AppFontId;
  size: FontSizeId;
  /** Spaziatura tra le lettere, in pixel. */
  letterSpacing: number;
}

const DEFAULT: Typography = { font: APP_FONTS[0].id, size: "m", letterSpacing: 0 };
const STORAGE_KEY = "chat:typography";
const CHANGE_EVENT = "chat:typography-change";

const clampSpacing = (px: number) =>
  Math.min(LETTER_SPACING_MAX, Math.max(LETTER_SPACING_MIN, Math.round(px / LETTER_SPACING_STEP) * LETTER_SPACING_STEP));

export function parseTypography(raw: string | null): Typography {
  if (!raw) return DEFAULT;
  try {
    const p = JSON.parse(raw) as Partial<Typography>;
    return {
      font: APP_FONTS.some((f) => f.id === p.font) ? (p.font as AppFontId) : DEFAULT.font,
      size: FONT_SIZES.some((s) => s.id === p.size) ? (p.size as FontSizeId) : DEFAULT.size,
      letterSpacing: typeof p.letterSpacing === "number" && Number.isFinite(p.letterSpacing) ? clampSpacing(p.letterSpacing) : 0,
    };
  } catch {
    return DEFAULT;
  }
}

export function loadTypography(): Typography {
  try {
    return parseTypography(localStorage.getItem(STORAGE_KEY));
  } catch {
    return DEFAULT;
  }
}

/** Mette le scelte nelle variabili CSS lette da index.css. */
function applyTypography(t: Typography) {
  const font = APP_FONTS.find((f) => f.id === t.font) ?? APP_FONTS[0];
  const size = FONT_SIZES.find((s) => s.id === t.size) ?? FONT_SIZES[2];
  const root = document.documentElement.style;
  root.setProperty("--app-font", font.family);
  root.setProperty("--font-scale", String(size.scale));
  root.setProperty("--app-letter-spacing", `${t.letterSpacing}px`);
}

export function setTypography(change: Partial<Typography>) {
  const next = { ...loadTypography(), ...change };
  if (change.letterSpacing !== undefined) next.letterSpacing = clampSpacing(change.letterSpacing);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // vale solo per questa sessione
  }
  applyTypography(next);
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

/** Applica le scelte salvate e segue i cambi fatti nelle altre finestre (chat staccate). */
export function installTypography() {
  applyTypography(loadTypography());
  window.addEventListener("storage", (e) => {
    if (e.key === STORAGE_KEY) {
      applyTypography(loadTypography());
      window.dispatchEvent(new Event(CHANGE_EVENT));
    }
  });
}

export function useTypography(): Typography {
  const [value, setValue] = useState<Typography>(loadTypography);
  useEffect(() => {
    const onChange = () => setValue(loadTypography());
    window.addEventListener(CHANGE_EVENT, onChange);
    return () => window.removeEventListener(CHANGE_EVENT, onChange);
  }, []);
  return value;
}
