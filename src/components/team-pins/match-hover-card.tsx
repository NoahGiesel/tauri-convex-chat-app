import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle } from "lucide-react";
import { Crest } from "@/components/team-pins/crest";
import { StateLabel, StatusDot, useMatchTimes } from "@/components/team-pins/match-label";
import { useI18n } from "@/i18n/i18n-provider";
import type { ChipState, PinMatch } from "@/lib/match-chip";
import type { TeamPin } from "@/lib/team-pins";
import { cn } from "@/lib/utils";

/** Quanto il puntatore resta sul chip prima che compaia la card: un passaggio veloce non la apre. */
const OPEN_DELAY_MS = 350;
const CARD_WIDTH = 280;

/**
 * Tiene la card estesa di un chip: compare dopo un attimo di hover, sotto il chip, e sparisce appena il puntatore esce.
 * `disabled` la tiene chiusa (per esempio col drawer di quel chip già aperto, che mostra le stesse cose).
 */
export function useHoverCard(disabled: boolean) {
  const [at, setAt] = useState<{ top: number; left: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cancel = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  const hide = () => {
    cancel();
    setAt(null);
  };

  useEffect(() => {
    if (disabled) hide();
  }, [disabled]);
  useEffect(() => {
    if (!at) return;
    // La card è fissa sullo schermo: se qualcosa scorre resterebbe staccata dal chip.
    window.addEventListener("scroll", hide, true);
    window.addEventListener("resize", hide);
    return () => {
      window.removeEventListener("scroll", hide, true);
      window.removeEventListener("resize", hide);
    };
  }, [at]);
  useEffect(() => cancel, []);

  const handlers = {
    onPointerEnter: (e: React.PointerEvent<HTMLElement>) => {
      if (disabled || e.pointerType === "touch") return;
      const target = e.currentTarget;
      cancel();
      timer.current = setTimeout(() => {
        const rect = target.getBoundingClientRect();
        const left = Math.max(8, Math.min(rect.left + rect.width / 2 - CARD_WIDTH / 2, window.innerWidth - CARD_WIDTH - 8));
        setAt({ top: rect.bottom + 6, left });
      }, OPEN_DELAY_MS);
    },
    onPointerLeave: hide,
    onPointerDown: hide,
  };
  return { at, handlers };
}

/** La card fluttuante, fuori dalla fila dei chip (che scorre e la taglierebbe). */
export function HoverCard({ at, children }: { at: { top: number; left: number } | null; children: ReactNode }) {
  if (!at) return null;
  return createPortal(
    <div
      role="tooltip"
      data-testid="team-pin-hover-card"
      style={{ top: at.top, left: at.left, width: CARD_WIDTH }}
      className="pointer-events-none fixed z-50 rounded-xl border border-app-border-strong bg-app-panel p-3 shadow-xl"
    >
      {children}
    </div>,
    document.body,
  );
}

/** Il contenuto esteso di un chip con una partita: nomi interi, punteggio, stato, data completa. */
export function MatchHoverContent({ match, state, stale, unavailable }: { match: PinMatch; state: ChipState; stale: boolean; unavailable?: string }) {
  const { t, locale } = useI18n();
  const { when, time } = useMatchTimes(match);
  const fullDate = new Date(match.kickoff).toLocaleString(locale, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
  const winner = state.kind === "finished" ? state.winner : null;
  let ending: string | null = null;
  if (state.kind === "finished" && state.ending === "aet") ending = t("teamPins.afterExtraTime");
  if (state.kind === "finished" && state.ending === "pens" && state.shootout && state.winner) {
    const [won, lost] = state.winner === "home" ? [state.shootout.home, state.shootout.away] : [state.shootout.away, state.shootout.home];
    ending = t("teamPins.winOnPens", { team: match[state.winner].name, score: `${won}–${lost}` });
  }

  return (
    <div className="flex flex-col gap-2 text-app-text">
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
        <Side side={match.home} bold={winner !== "away"} />
        <span className={cn("text-xl font-black tabular-nums", "score" in state ? "text-app-text-strong" : "text-app-text-muted")}>
          {"score" in state ? `${state.score.home}–${state.score.away}` : "–"}
        </span>
        <Side side={match.away} bold={winner !== "home"} />
      </div>
      <div className="flex items-center justify-center gap-1.5 text-xs text-app-text-muted">
        <StatusDot state={state} stale={stale} />
        <StateLabel state={state} when={when} time={time} />
      </div>
      {ending && <p className="text-center text-xs font-semibold text-app-text">{ending}</p>}
      <p className="border-t border-app-border pt-2 text-center text-xs text-app-text-muted first-letter:uppercase">{fullDate}</p>
      {stale && unavailable && (
        <p className="flex items-start gap-1.5 text-xs text-amber-500">
          <AlertTriangle className="mt-px size-3.5 shrink-0" strokeWidth={2.2} />
          {unavailable}
        </p>
      )}
      <p className="text-center text-[11px] text-app-text-dim">{t("teamPins.hoverHint")}</p>
    </div>
  );
}

/** Il contenuto esteso di un chip senza partita: il nome intero della squadra. */
export function NoMatchHoverContent({ team }: { team: TeamPin["team"] }) {
  const { t } = useI18n();
  return (
    <div className="flex items-center gap-2.5">
      <Crest logo={team.logo} abbreviation={team.abbreviation} size={28} />
      <div className="flex min-w-0 flex-col">
        <span className="truncate text-sm font-bold text-app-text-strong">{team.name}</span>
        <span className="text-xs text-app-text-muted">{t("teamPins.noMatch")}</span>
      </div>
    </div>
  );
}

function Side({ side, bold }: { side: PinMatch["home"]; bold: boolean }) {
  return (
    <div className="flex min-w-0 flex-col items-center gap-1 text-center">
      <Crest logo={side.logo} abbreviation={side.abbreviation} size={32} />
      <span className={cn("line-clamp-2 text-xs leading-tight text-app-text-strong", bold ? "font-bold" : "font-medium")}>{side.name}</span>
    </div>
  );
}
