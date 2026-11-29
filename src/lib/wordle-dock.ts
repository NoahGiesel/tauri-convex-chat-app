import { useCallback, useState, useSyncExternalStore } from "react";
import { onDockRequest } from "@/lib/popout";

/** Dove si gioca una Run: nel pannello a destra della chat o nella sua finestra. */
export type RunPlace = "sidebar" | "window";

/** Per ogni chat, il Duel la cui Run è nel pannello a destra (al massimo uno per chat). */
const docked = new Map<string, string>();
/** Per ogni Duel, dove è stata aperta la Run l'ultima volta in questa finestra. */
const places = new Map<string, RunPlace>();
const listeners = new Set<() => void>();
let version = 0;
let stopListening: (() => void) | null = null;

function changed() {
  version++;
  for (const l of listeners) l();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  // La finestra della Run chiede di tornare nel pannello: la chat che la mostra la prende.
  stopListening ??= onDockRequest(({ conversationId, duelId }) => dockRun(conversationId, duelId));
  return () => {
    listeners.delete(listener);
  };
}

/** Mette la Run del Duel nel pannello a destra della chat. */
export function dockRun(conversationId: string, duelId: string): void {
  docked.set(conversationId, duelId);
  places.set(duelId, "sidebar");
  changed();
}

/** Toglie la Run dal pannello della chat; `place` dice dove va (nella finestra, o chiusa). */
export function undockRun(conversationId: string, place?: RunPlace): void {
  const duelId = docked.get(conversationId);
  if (duelId === undefined) return;
  docked.delete(conversationId);
  if (place) places.set(duelId, place);
  changed();
}

/** Ricorda che la Run del Duel è nella sua finestra. */
export function rememberWindow(duelId: string): void {
  places.set(duelId, "window");
}

/** Dove è stata aperta l'ultima volta la Run, o null se mai in questa sessione. */
export function lastRunPlace(duelId: string): RunPlace | null {
  return places.get(duelId) ?? null;
}

const PLACE_KEY = "chat:wordle-run-place";

/** Dove si aprono le Run, scelto la prima volta o nelle impostazioni; null finché non è stato scelto. */
export function getRunPlacePref(): RunPlace | null {
  try {
    const v = localStorage.getItem(PLACE_KEY);
    return v === "sidebar" || v === "window" ? v : null;
  } catch {
    return null;
  }
}

export function setRunPlacePref(place: RunPlace): void {
  try {
    localStorage.setItem(PLACE_KEY, place);
  } catch {
    // Senza localStorage la scelta vale solo per questa sessione (via `places`).
  }
}

/** Il Duel la cui Run è nel pannello della chat, o null. */
export function useDockedRun(conversationId: string | null): string | null {
  useSyncExternalStore(subscribe, () => version);
  return conversationId === null ? null : (docked.get(conversationId) ?? null);
}

export const PANEL_MIN = 440;
export const PANEL_MAX = 760;
const PANEL_DEFAULT = 460;
const WIDTH_KEY = "chat:wordle-panel-width";
const clampWidth = (w: number) => Math.min(PANEL_MAX, Math.max(PANEL_MIN, Math.round(w)));

function loadWidth(): number {
  try {
    const raw = Number(localStorage.getItem(WIDTH_KEY));
    return raw > 0 ? clampWidth(raw) : PANEL_DEFAULT;
  } catch {
    return PANEL_DEFAULT;
  }
}

/** Larghezza del pannello della Run, ricordata tra un avvio e l'altro. */
export function usePanelWidth(): [number, (w: number) => void, () => void] {
  const [width, setState] = useState(loadWidth);
  const save = useCallback((w: number) => {
    const next = clampWidth(w);
    setState(next);
    try {
      localStorage.setItem(WIDTH_KEY, String(next));
    } catch {
      // Senza localStorage la larghezza vale solo finché la finestra resta aperta.
    }
  }, []);
  const reset = useCallback(() => save(PANEL_DEFAULT), [save]);
  return [width, save, reset];
}
