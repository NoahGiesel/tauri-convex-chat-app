/**
 * Regole di "Fuori dal coro": l'AI dà delle richieste aperte ("Un frutto"), ognuno scrive una risposta a tempo
 * e l'AI la giudica. Una risposta valida vale da 1 a 100 punti: più è rara, più vale. Per ora si gioca solo in italiano.
 * Tempi e stato della partita stanno in `coro.ts`.
 */

/** Richieste per partita. */
export const CORO_ROUNDS = 5;
/** Tempo per scrivere la risposta a ogni richiesta. */
export const CORO_COUNTDOWN_MS = 25_000;
/** Pausa con le risposte giudicate, prima della richiesta successiva. */
export const CORO_REVEAL_MS = 6000;
/** Tolleranza per le risposte che arrivano proprio sul filo (orologi e rete). */
export const CORO_GRACE_MS = 500;
export const ANSWER_MAX = 40;
const PROMPT_MAX = 80;
const NOTE_MAX = 120;

export interface Verdict {
  /** La risposta data, ripulita; vuota se il giocatore non ha scritto niente. */
  answer: string;
  valid: boolean;
  /** 0 se la risposta non vale, altrimenti da 1 (la risposta che danno tutti) a 100 (quasi nessuno ci pensa). */
  points: number;
  /** Breve commento del giudice, in italiano. */
  note?: string;
}

/** Risposta ripulita: spazi in fila ridotti a uno, al massimo `ANSWER_MAX` caratteri. */
export function cleanAnswer(text: string): string {
  return text.replace(/\s+/g, " ").trim().slice(0, ANSWER_MAX);
}

/** Per capire se due risposte sono la stessa: senza maiuscole, accenti e punteggiatura. */
export function sameAnswer(a: string, b: string): boolean {
  const key = (s: string) =>
    s
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, "");
  return key(a) !== "" && key(a) === key(b);
}

function parseObject(raw: string): Record<string, unknown> | null {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const data: unknown = JSON.parse(raw.slice(start, end + 1));
    return typeof data === "object" && data !== null ? (data as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Legge le richieste scritte dal modello (`{"prompts":[...]}`): esattamente `CORO_ROUNDS`, brevi e diverse. `null` se qualcosa non va. */
export function parsePrompts(raw: string): string[] | null {
  const list = parseObject(raw)?.prompts;
  if (!Array.isArray(list) || list.length !== CORO_ROUNDS) return null;
  const prompts: string[] = [];
  for (const p of list) {
    if (typeof p !== "string") return null;
    const clean = p.replace(/\s+/g, " ").trim();
    if (clean.length < 3 || clean.length > PROMPT_MAX) return null;
    prompts.push(clean);
  }
  if (new Set(prompts.map((p) => p.toLowerCase())).size !== prompts.length) return null;
  return prompts;
}

/** Il voto di una risposta: niente punti se è vuota o non vale; altrimenti la rarità, tra 1 e 100. */
export function verdictOf(answer: string, judged: { valid: boolean; rarity: number; note?: string } | null): Verdict {
  if (!answer || !judged) return { answer, valid: false, points: 0 };
  const points = judged.valid ? Math.min(100, Math.max(1, Math.round(judged.rarity))) : 0;
  return { answer, valid: judged.valid, points, ...(judged.note ? { note: judged.note } : {}) };
}

/**
 * Legge il giudizio del modello su una o due risposte (`{"verdicts":[{"valid":true,"rarity":40,"note":"..."}]}`),
 * nello stesso ordine in cui sono state date. `null` se qualcosa non va.
 */
export function parseVerdicts(raw: string, count: number): { valid: boolean; rarity: number; note?: string }[] | null {
  const list = parseObject(raw)?.verdicts;
  if (!Array.isArray(list) || list.length !== count) return null;
  const out: { valid: boolean; rarity: number; note?: string }[] = [];
  for (const item of list) {
    const v = item as { valid?: unknown; rarity?: unknown; note?: unknown };
    if (typeof v.valid !== "boolean") return null;
    if (typeof v.rarity !== "number" || !Number.isFinite(v.rarity)) return null;
    const note = typeof v.note === "string" ? v.note.replace(/\s+/g, " ").trim().slice(0, NOTE_MAX) : "";
    out.push({ valid: v.valid, rarity: v.rarity, ...(note ? { note } : {}) });
  }
  return out;
}
