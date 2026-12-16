import type { FunctionReturnType } from "convex/server";
import type { api } from "../../convex/_generated/api";
import type { TeamChip } from "./team-pins";
import type { useI18n } from "@/i18n/i18n-provider";

type Translate = ReturnType<typeof useI18n>["t"];

export type GoalAlert = FunctionReturnType<typeof api.teamPins.goalAlerts>[number];

/** Per quanto resta il toast di un gol, se nessuno ci passa sopra e la finestra è in vista. */
export const GOAL_TOAST_MS = 6_000;
/** Quanto dura l'uscita del toast (l'animazione), prima di passare al prossimo. */
export const GOAL_TOAST_EXIT_MS = 180;
/** Un avviso più vecchio di così non è più "live": arriva dopo una riconnessione e non si mostra. */
export const GOAL_ALERT_MAX_AGE_MS = 120_000;
/** Quanti toast al massimo aspettano in coda, quello in vista compreso. */
export const GOAL_TOAST_MAX_QUEUE = 3;

/** Un toast in coda: l'ultimo gol di una partita e quanti gol di quella partita raccoglie. */
export type GoalToastItem = { key: string; goal: GoalAlert; count: number };

/** La partita di un avviso: l'evento ESPN, o le due sigle per gli avvisi scritti prima che ci fosse. */
export function matchKeyOf(goal: GoalAlert): string {
  return goal.eventId ?? `${goal.home}-${goal.away}`;
}

/**
 * La coda dopo l'arrivo di nuovi avvisi. Scarta quelli più vecchi di GOAL_ALERT_MAX_AGE_MS; un gol di una partita
 * già in coda (anche quella in vista) ne aggiorna il toast con l'ultimo punteggio invece di accodarne un altro;
 * oltre GOAL_TOAST_MAX_QUEUE cadono i più vecchi in attesa, mai quello in vista.
 */
export function enqueueGoals(queue: GoalToastItem[], fresh: GoalAlert[], now: number): GoalToastItem[] {
  // CONTRATTO: implementazione minima, da completare (impl-queue).
  void now;
  return [...queue, ...fresh.map((goal) => ({ key: matchKeyOf(goal), goal, count: 1 }))];
}

/** Il chip della partita del gol, se è ancora nella fila: dà gli stemmi al toast e apre il drawer al clic. */
export function chipForGoal(chips: TeamChip[], goal: GoalAlert): TeamChip | null {
  // CONTRATTO: implementazione minima, da completare (impl-queue).
  return chips.find((chip) => chip.match?.eventId === goal.eventId) ?? null;
}

/**
 * La frase che lo screen reader legge per il gol: niente emoji né segni ("–", "·"), solo parole e numeri.
 * `t` è la funzione di traduzione di useI18n.
 */
export function goalAnnouncement(goal: GoalAlert, t: Translate): string {
  // CONTRATTO: implementazione minima, da completare (impl-queue).
  void t;
  return `${goal.teamName} ${goal.home} ${goal.score.home} ${goal.away} ${goal.score.away}`;
}
