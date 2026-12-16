import { useEffect, useLayoutEffect, useRef } from "react";
import { X } from "lucide-react";
import { createPortal } from "react-dom";
import { Crest } from "@/components/team-pins/crest";
import { useI18n } from "@/i18n/i18n-provider";
import { GOAL_TOAST_EXIT_MS, type GoalToastItem } from "@/lib/goal-toasts";
import type { TeamChip } from "@/lib/team-pins";
import { cn } from "@/lib/utils";

/**
 * Il toast temporaneo di un gol: una card nella colonna della chat del suo pannello, centrata in alto sotto la fila
 * dei chip, sopra i messaggi (niente scatti di layout). Senza chip non è cliccabile; la X lo chiude sempre, e così Esc
 * quando il focus è dentro.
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
  onRestoreFocus,
}: {
  item: GoalToastItem;
  /** Il chip della partita, se è ancora nella fila: dà gli stemmi e apre il drawer al clic. */
  chip: TeamChip | null;
  leaving: boolean;
  /** La colonna della chat in cui il toast compare. */
  slot: HTMLElement;
  onOpen: () => void;
  onDismiss: () => void;
  onPause: (reason: "hover" | "focus") => void;
  onResume: (reason: "hover" | "focus") => void;
  /** Chiamata quando il toast sparisce con il focus dentro: rimette il focus su un posto sensato. */
  onRestoreFocus: () => void;
}) {
  const { t } = useI18n();
  const { goal, count } = item;
  const mark = goal.scorerKind === "ownGoal" ? t("teamPins.ownGoalMark") : goal.scorerKind === "penaltyGoal" ? t("teamPins.penaltyMark") : null;
  const match = chip?.match ?? null;
  const homeScored = goal.side === "home";
  const wrapper = useRef<HTMLDivElement>(null);

  // Smontando, il conto alla rovescia non deve restare fermo: il pointerleave di un nodo rimosso non arriva mai.
  const resumeRef = useRef(onResume);
  resumeRef.current = onResume;
  useEffect(
    () => () => {
      resumeRef.current("hover");
      resumeRef.current("focus");
    },
    [],
  );

  // Il cleanup del layout effect gira prima che il nodo esca dal DOM: il focus è ancora dentro il toast.
  const restoreRef = useRef(onRestoreFocus);
  restoreRef.current = onRestoreFocus;
  useLayoutEffect(
    () => () => {
      if (wrapper.current?.contains(document.activeElement)) restoreRef.current();
    },
    [],
  );

  const content = (
    <>
      <span className="block px-8 text-center text-[13px] font-bold text-balance text-app-text-strong">{t("teamPins.goal", { team: goal.teamName })}</span>
      <span className="mt-1 flex items-center justify-center gap-1.5">
        {match && <Crest logo={match.home.logo} abbreviation={match.home.abbreviation} size={20} />}
        <span className={cn("text-[13px]", homeScored ? "font-bold text-app-text-strong" : "font-medium text-app-text-muted")}>{goal.home}</span>
        {/* Cambia a ogni gol, anche unito a un toast già in vista: il punteggio fa un piccolo scatto. */}
        <span key={goal.id} className="text-lg font-black text-app-text-strong tabular-nums motion-safe:animate-in motion-safe:zoom-in-95 motion-safe:duration-200">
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
        {/* Quanti gol nuovi si sono uniti a questo toast: decorativo, ognuno è già annunciato a voce. */}
        {count > 1 && (
          <span aria-hidden className="shrink-0 rounded-full bg-app-field px-1.5 py-px text-[11px] font-semibold text-app-text">
            +{count - 1}
          </span>
        )}
      </span>
    </>
  );

  return createPortal(
    <div className="pointer-events-none absolute inset-x-0 top-2 z-[45] flex justify-center px-3">
      <div
        ref={wrapper}
        data-testid="goal-toast"
        data-kind="goal"
        data-side={goal.side}
        style={leaving ? { animationDuration: `${GOAL_TOAST_EXIT_MS}ms` } : undefined}
        onPointerEnter={() => onPause("hover")}
        onPointerLeave={() => onResume("hover")}
        onFocus={() => onPause("focus")}
        onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && onResume("focus")}
        onKeyDown={(e) => {
          if (e.key !== "Escape") return;
          e.stopPropagation();
          onDismiss();
        }}
        className={cn(
          "w-full max-w-[320px]",
          // Mentre esce non prende più clic: un toast già invisibile non deve aprire la partita.
          leaving ? "pointer-events-none" : "pointer-events-auto",
          // Con movimento ridotto resta solo la dissolvenza, senza scivolare.
          leaving
            ? "animate-out fade-out-0 fill-mode-forwards ease-in motion-safe:slide-out-to-top-1"
            : "animate-in fade-in-0 duration-200 ease-out motion-safe:slide-in-from-top-2 motion-reduce:duration-150",
        )}
      >
        <div className="relative isolate rounded-xl">
          {/* L'aura è un livello decorativo a parte, chiave = id del gol: un gol unito la rifà partire senza toccare il pulsante (e il suo focus). */}
          <span key={goal.id} aria-hidden className="goal-aura pointer-events-none absolute inset-0 rounded-xl" />
          <span
            aria-hidden
            className="pointer-events-none absolute inset-0 rounded-xl border border-app-border-strong bg-app-panel shadow-xl motion-reduce:border-app-accent"
          />
          {match ? (
            <button
              type="button"
              onClick={onOpen}
              className="relative block w-full rounded-xl px-3 py-2 text-left outline-none transition-colors hover:bg-app-field/40 focus-visible:ring-2 focus-visible:ring-app-accent"
            >
              {content}
              <span className="sr-only">{t("teamPins.goalOpenMatch")}</span>
            </button>
          ) : (
            <div className="relative px-3 py-2">{content}</div>
          )}
          <button
            type="button"
            aria-label={t("teamPins.goalDismiss")}
            onClick={onDismiss}
            className="absolute top-1 right-1 flex size-7 items-center justify-center rounded-md text-app-text-dim hover:bg-app-field hover:text-app-text focus-visible:ring-2 focus-visible:ring-app-accent focus-visible:outline-none"
          >
            <X className="size-3.5" strokeWidth={2.4} />
          </button>
        </div>
      </div>
    </div>,
    slot,
  );
}
