import { useState } from "react";
import { useI18n } from "@/i18n/i18n-provider";
import { cn } from "@/lib/utils";

type GoalSystem = {
  action: "goal";
  teamName: string;
  home: string;
  away: string;
  score: { home: number; away: number };
  minute?: string;
  scorer?: string;
  scorerKind?: "goal" | "penaltyGoal" | "ownGoal";
};
type PinSystem = { action: "pinned" | "unpinned"; name: string; teamName: string };

/** La riga di sistema al centro della chat, "📌 Stefan ha pinnato Inter", nello stile della riga del Wordle Duel. */
export function SystemLine({ id, system, fresh = false }: { id: string; system: PinSystem | GoalSystem; fresh?: boolean }) {
  const { t } = useI18n();
  if (system.action === "goal") return <GoalLine id={id} goal={system} fresh={fresh} />;
  return (
    <div className="my-2 flex justify-center">
      <span data-testid="system-line" className="rounded-full border border-app-border bg-app-field/60 px-3 py-1 text-xs font-semibold text-app-text-muted">
        {t(system.action === "pinned" ? "teamPins.pinned" : "teamPins.unpinned", { name: system.name, team: system.teamName })}
      </span>
    </div>
  );
}

/** Righe del gol che hanno già fatto l'aura: una volta sola, anche se la chat si riapre o la riga si rimonta. */
const glowed = new Set<string>();

/**
 * "⚽ Gol! Segna Inter" e sotto il punteggio, il minuto e il marcatore quando ESPN lo dice. Con `fresh` (il gol è
 * arrivato a chat aperta) un'aura nei colori dell'AI gira lungo il bordo per 20 secondi; vedi .goal-aura in index.css.
 */
function GoalLine({ id, goal, fresh }: { id: string; goal: GoalSystem; fresh: boolean }) {
  const { t } = useI18n();
  const [aura, setAura] = useState(() => fresh && !glowed.has(id));
  if (aura) glowed.add(id);
  const mark = goal.scorerKind === "ownGoal" ? t("teamPins.ownGoalMark") : goal.scorerKind === "penaltyGoal" ? t("teamPins.penaltyMark") : null;
  return (
    <div className="my-2 flex justify-center">
      <div
        data-testid="system-line"
        data-kind="goal"
        onAnimationEnd={(e) => e.animationName === "goal-aura-life" && setAura(false)}
        className={cn(
          "flex flex-col items-center gap-0.5 rounded-2xl border px-4 py-1.5 text-center",
          aura ? "goal-aura border-transparent" : "border-app-accent/40 bg-app-accent-soft",
        )}
      >
        <span className="text-xs font-bold text-app-text-strong">{t("teamPins.goal", { team: goal.teamName })}</span>
        <span className="text-[11px] text-app-text-muted tabular-nums">
          <span className="font-semibold text-app-text">
            {goal.home} {goal.score.home}–{goal.score.away} {goal.away}
          </span>
          {goal.minute && <> · {goal.minute}</>}
          {goal.scorer && (
            <>
              {" "}
              · {goal.scorer}
              {mark && <> {mark}</>}
            </>
          )}
        </span>
      </div>
    </div>
  );
}
