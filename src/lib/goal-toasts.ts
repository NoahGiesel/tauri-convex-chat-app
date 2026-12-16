import type { FunctionReturnType } from "convex/server";
import type { api } from "../../convex/_generated/api";
import type { PinMatch } from "./match-chip";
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
 * `now` è l'ora del server (vedi GoalClock). Con `leavingHead` il toast in testa sta uscendo: non assorbe gol,
 * il gol della sua stessa partita si accoda come toast nuovo.
 */
export function enqueueGoals(
  queue: GoalToastItem[],
  fresh: GoalAlert[],
  now: number,
  leavingHead = false,
): GoalToastItem[] {
  let next = queue;
  for (const goal of fresh) {
    if (now - goal.createdAt > GOAL_ALERT_MAX_AGE_MS) continue;
    const key = matchKeyOf(goal);
    const from = leavingHead ? 1 : 0;
    const at = next.findIndex((item, i) => i >= from && item.key === key);
    if (at >= 0) {
      // Stessa partita: il toast tiene il suo posto, ma mostra l'ultimo gol.
      next = next.map((item, i) => (i === at ? { ...item, goal, count: item.count + 1 } : item));
    } else {
      next = [...next, { key, goal, count: 1 }];
    }
  }
  if (next.length <= GOAL_TOAST_MAX_QUEUE) return next;
  // Cadono i più vecchi in attesa (indice >= 1): quello in vista resta.
  return [next[0], ...next.slice(next.length - (GOAL_TOAST_MAX_QUEUE - 1))];
}

/**
 * L'ora del server stimata dal client, senza che il server la mandi (la query `goalAlerts` resta un array).
 * Un avviso arriva sempre dopo essere stato creato, quindi `ricevuto - createdAt` è skew dell'orologio + ritardo.
 * Il minimo visto finora è la stima dello skew: l'ora del server è `ricevuto - minimo`, e l'età di un avviso
 * `(ricevuto - createdAt) - minimo`. Un orologio avanti o indietro non cambia niente; un avviso in ritardo (riconnessione)
 * resta più vecchio del minimo. Finché si sono visti solo avvisi vecchi la stima è alta e li mostra: peggiora con grazia.
 */
export class GoalClock {
  private minDelta = Infinity;

  /** Registra gli avvisi appena ricevuti e dà l'ora del server stimata. */
  observe(alerts: GoalAlert[], receivedAt: number): number {
    for (const alert of alerts) this.minDelta = Math.min(this.minDelta, receivedAt - alert.createdAt);
    return Number.isFinite(this.minDelta) ? receivedAt - this.minDelta : receivedAt;
  }
}

/** Il chip della partita del gol, se è ancora nella fila: dà gli stemmi al toast e apre il drawer al clic. */
export function chipForGoal(chips: TeamChip[], goal: GoalAlert): TeamChip | null {
  if (goal.eventId !== null) return chips.find((chip) => chip.match?.eventId === goal.eventId) ?? null;
  return (
    chips.find((chip) => chip.match?.home.abbreviation === goal.home && chip.match?.away.abbreviation === goal.away) ??
    null
  );
}

/**
 * La frase che lo screen reader legge per il gol: niente emoji né segni ("–", "·", apostrofi del minuto), solo parole e numeri.
 * Con `match` usa i nomi delle squadre, altrimenti le sigle.
 * `t` è la funzione di traduzione di useI18n.
 */
export function goalAnnouncement(goal: GoalAlert, t: Translate, match?: PinMatch | null): string {
  const parts = [
    t("teamPins.goalAnnounce", {
      team: goal.teamName,
      home: match?.home.name ?? goal.home,
      homeScore: goal.score.home,
      away: match?.away.name ?? goal.away,
      awayScore: goal.score.away,
    }),
  ];
  if (goal.minute) parts.push(t("teamPins.goalAnnounceMinute", { minute: goal.minute.replace(/['\u2019]/g, "") }));
  if (goal.scorer) {
    const key =
      goal.scorerKind === "ownGoal"
        ? "teamPins.goalAnnounceOwnGoal"
        : goal.scorerKind === "penaltyGoal"
          ? "teamPins.goalAnnouncePenalty"
          : "teamPins.goalAnnounceScorer";
    parts.push(t(key, { scorer: goal.scorer }));
  }
  return parts.join(" ");
}
