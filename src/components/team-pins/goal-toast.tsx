import { X } from "lucide-react";
import { createPortal } from "react-dom";
import { Crest } from "@/components/team-pins/crest";
import { useI18n } from "@/i18n/i18n-provider";
import { GOAL_TOAST_EXIT_MS, GOAL_TOAST_MS, type GoalToastItem } from "@/lib/goal-toasts";
import type { TeamChip } from "@/lib/team-pins";
import { cn } from "@/lib/utils";

/**
 * Il toast temporaneo di un gol: una card nella colonna della chat del suo pannello, centrata in alto sotto la fila
 * dei chip, sopra i messaggi (niente scatti di layout). Senza chip non è cliccabile; la X lo chiude sempre.
 */
export function GoalToast({
  item,
  chip,
  leaving,
  slot,
  onOpen,
  onDismiss,
  onPause,
  onResume,
}: {
  item: GoalToastItem;
  /** Il chip della partita, se è ancora nella fila: dà gli stemmi e apre il drawer al clic. */
  chip: TeamChip | null;
  leaving: boolean;
  /** La colonna della chat in cui il toast compare. */
  slot: HTMLElement;
  onOpen: () => void;
  onDismiss: () => void;
  onPause: () => void;
  onResume: () => void;
}) {
  const { t } = useI18n();
  const { goal, count } = item;
  const mark = goal.scorerKind === "ownGoal" ? t("teamPins.ownGoalMark") : goal.scorerKind === "penaltyGoal" ? t("teamPins.penaltyMark") : null;
  const match = chip?.match ?? null;
  const homeScored = goal.side === "home";

  const content = (
    <>
      <span className="block pr-7 text-[13px] font-bold text-app-text-strong">{t("teamPins.goal", { team: goal.teamName })}</span>
      <span className="mt-1 flex items-center justify-center gap-1.5">
        {match && <Crest logo={match.home.logo} abbreviation={match.home.abbreviation} size={20} />}
        <span className={cn("text-[13px]", homeScored ? "font-bold text-app-text-strong" : "font-medium text-app-text-muted")}>{goal.home}</span>
        <span className="text-lg font-black text-app-text-strong tabular-nums">
          {goal.score.home}–{goal.score.away}
        </span>
        <span className={cn("text-[13px]", homeScored ? "font-medium text-app-text-muted" : "font-bold text-app-text-strong")}>{goal.away}</span>
        {match && <Crest logo={match.away.logo} abbreviation={match.away.abbreviation} size={20} />}
      </span>
      <span className="mt-1 flex items-center justify-center gap-1.5 text-xs text-app-text-muted">
        <span className="truncate">
          {goal.minute}
          {goal.minute && goal.scorer && " · "}
          {goal.scorer}
          {goal.scorer && mark && <> {mark}</>}
        </span>
        {count > 1 && (
          <span className="shrink-0 rounded-full bg-app-field px-1.5 py-px text-[11px] font-semibold text-app-text">{t("teamPins.goalCount", { count })}</span>
        )}
      </span>
    </>
  );

  return createPortal(
    <div className="pointer-events-none absolute inset-x-0 top-2 z-[45] flex justify-center px-3">
      <div
        data-testid="goal-toast"
        data-kind="goal"
        data-side={goal.side}
        style={leaving ? { animationDuration: `${GOAL_TOAST_EXIT_MS}ms` } : undefined}
        onPointerEnter={onPause}
        onPointerLeave={onResume}
        onFocus={onPause}
        onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && onResume()}
        className={cn(
          "pointer-events-auto w-full max-w-[320px]",
          leaving
            ? "motion-safe:animate-out fade-out-0 slide-out-to-top-1 fill-mode-forwards ease-in"
            : "motion-safe:animate-in fade-in-0 slide-in-from-top-2 duration-200 ease-out",
        )}
      >
        {/* L'aura vive su un livello a parte: la sua animazione non deve toccare quella di entrata e uscita. */}
        <div
          style={{ "--goal-toast-ms": `${GOAL_TOAST_MS}ms` } as React.CSSProperties}
          className="goal-aura relative rounded-xl border border-app-border-strong bg-app-panel shadow-xl"
        >
        {match ? (
          <button
            type="button"
            aria-label={t("teamPins.goalOpenMatch")}
            onClick={onOpen}
            className="block w-full rounded-xl px-3 py-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-app-accent [&>span]:text-center"
          >
            {content}
          </button>
        ) : (
          <div className="px-3 py-2 [&>span]:text-center">{content}</div>
        )}
        <button
          type="button"
          aria-label={t("common.close")}
          onClick={onDismiss}
          className="absolute top-1.5 right-1.5 flex size-6 items-center justify-center rounded-md text-app-text-dim hover:bg-app-field hover:text-app-text focus-visible:ring-2 focus-visible:ring-app-accent focus-visible:outline-none"
        >
          <X className="size-3.5" strokeWidth={2.4} />
        </button>
        </div>
      </div>
    </div>,
    slot,
  );
}
