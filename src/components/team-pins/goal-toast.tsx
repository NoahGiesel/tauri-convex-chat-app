import { createPortal } from "react-dom";
import type { FunctionReturnType } from "convex/server";
import type { api } from "../../../convex/_generated/api";
import { useI18n } from "@/i18n/i18n-provider";

export type GoalAlert = FunctionReturnType<typeof api.teamPins.goalAlerts>[number];

/** Il toast temporaneo di un gol: stesso look della riga del gol con l'aura, ma sopra la chat e mai tra i messaggi. */
export function GoalToast({ goal }: { goal: GoalAlert }) {
  const { t } = useI18n();
  const mark = goal.scorerKind === "ownGoal" ? t("teamPins.ownGoalMark") : goal.scorerKind === "penaltyGoal" ? t("teamPins.penaltyMark") : null;
  return createPortal(
    <div className="pointer-events-none fixed inset-x-0 top-4 z-[60] flex justify-center px-4">
      <div
        data-testid="goal-toast"
        data-kind="goal"
        data-side={goal.side}
        role="status"
        aria-live="polite"
        className="goal-aura flex flex-col items-center gap-0.5 rounded-2xl border border-transparent px-4 py-1.5 text-center shadow-2xl"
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
    </div>,
    document.body,
  );
}
