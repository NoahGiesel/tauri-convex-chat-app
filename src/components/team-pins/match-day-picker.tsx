import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { Check, Pin, X } from "lucide-react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { Crest } from "@/components/team-pins/crest";
import { StateLabel, StatusDot, useMatchTimes } from "@/components/team-pins/match-label";
import { useI18n } from "@/i18n/i18n-provider";
import { errorKey } from "@/lib/errors";
import { chipState, type PinMatch } from "@/lib/match-chip";
import { dayRange, matchPinExpiry, rowPinState } from "@/lib/match-days";
import { cn } from "@/lib/utils";

/** Con la lista aperta i tabelloni si richiedono ogni 3 minuti (il server non li rilegge più spesso). */
const REFRESH_MS = 3 * 60_000;

/**
 * La lista di `/partite`, sopra il campo del messaggio: le partite di oggi o di domani, divise per competizione.
 * Un clic su una partita la pinna nella chat (o la toglie, se è già pinnata); i rifiuti compaiono qui dentro.
 */
export function MatchDayPicker({ conversationId, onClose }: { conversationId: Id<"conversations">; onClose: () => void }) {
  const { t } = useI18n();
  const [offset, setOffset] = useState<0 | 1>(0);
  // Il giorno si fissa all'apertura e al cambio di tab: la lista non cambia giorno sotto gli occhi a mezzanotte.
  const [range, setRange] = useState(() => dayRange(0, Date.now()));
  const [refusal, setRefusal] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const day = useQuery(api.footballDays.list, range);
  const request = useMutation(api.footballDays.request);
  const matchPins = useQuery(api.matchPins.list, { conversationId });
  const teamPins = useQuery(api.teamPins.list, { conversationId });
  const add = useMutation(api.matchPins.add);
  const remove = useMutation(api.matchPins.remove);

  const pinnedEvents = useMemo(() => new Map((matchPins ?? []).map((p) => [p.match.eventId, p.pinId])), [matchPins]);
  const pinnedTeams = useMemo(() => new Set((teamPins ?? []).map((p) => p.team.teamId)), [teamPins]);
  const pinnedEventIds = useMemo(() => new Set(pinnedEvents.keys()), [pinnedEvents]);

  useEffect(() => panel.current?.focus(), []);

  useEffect(() => {
    const ask = () => void request(range).catch((e) => console.error(e));
    ask();
    const id = setInterval(ask, REFRESH_MS);
    return () => clearInterval(id);
  }, [range, request]);

  const pickDay = (next: 0 | 1) => {
    setOffset(next);
    setRange(dayRange(next, Date.now()));
    setRefusal(null);
  };

  async function toggle(league: string, match: PinMatch) {
    if (busy) return;
    setBusy(match.eventId);
    setRefusal(null);
    try {
      const pinId = pinnedEvents.get(match.eventId);
      if (pinId) await remove({ pinId });
      else await add({ conversationId, league, eventId: match.eventId, expiresAt: matchPinExpiry(match.kickoff) });
    } catch (e) {
      setRefusal(t(errorKey(e)));
    } finally {
      setBusy(null);
    }
  }

  const groups = day?.groups ?? [];
  const loading = day === undefined || (groups.length === 0 && day.pending);
  return (
    <div
      ref={panel}
      tabIndex={-1}
      data-testid="match-day-picker"
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.preventDefault();
        onClose();
      }}
      className="absolute right-0 bottom-full left-0 z-30 mb-2 flex max-h-[60vh] flex-col overflow-hidden rounded-xl border border-app-border-strong bg-app-panel p-1 shadow-xl outline-none"
    >
      <div className="flex shrink-0 items-center gap-2 px-2 pt-1 pb-1.5">
        <span className="text-xs font-bold text-app-text-muted">/partite</span>
        <div role="tablist" aria-label={t("matchPins.day")} className="flex gap-1">
          {([0, 1] as const).map((d) => (
            <button
              key={d}
              type="button"
              role="tab"
              aria-selected={offset === d}
              onClick={() => pickDay(d)}
              className={cn(
                "rounded-md px-2 py-0.5 text-xs font-semibold",
                offset === d ? "bg-app-accent-soft text-app-text-strong" : "text-app-text-muted hover:bg-app-field hover:text-app-text",
              )}
            >
              {t(d === 0 ? "matchPins.today" : "matchPins.tomorrow")}
            </button>
          ))}
        </div>
        <span className="ml-auto text-[11px] text-app-text-dim">{t("matchPins.hint")}</span>
        <button
          type="button"
          aria-label={t("common.close")}
          title={t("common.close")}
          onClick={onClose}
          className="rounded p-0.5 text-app-text-dim hover:text-app-text"
        >
          <X className="size-3.5" />
        </button>
      </div>
      {refusal && (
        <p role="alert" className="mx-2 mb-1 shrink-0 rounded-md bg-destructive/10 px-2 py-1 text-xs text-destructive">
          {refusal}
        </p>
      )}
      <div className="min-h-0 flex-1 overflow-y-auto">
        {loading ? (
          <p className="px-3 py-2 text-sm text-app-text-muted">{t("matchPins.loading")}</p>
        ) : groups.length === 0 ? (
          <p className="px-3 py-2 text-sm text-app-text-muted">{t(offset === 0 ? "matchPins.noneToday" : "matchPins.noneTomorrow")}</p>
        ) : (
          groups.map((group) => (
            <section key={group.league} aria-label={group.label}>
              <h3 className="sticky top-0 z-10 bg-app-panel px-3 pt-2 pb-1 text-[11px] font-bold tracking-wide text-app-text-muted uppercase">{group.label}</h3>
              <ul>
                {group.matches.map((match) => (
                  <li key={match.eventId}>
                    <MatchRow
                      match={match}
                      pin={rowPinState(match, pinnedEventIds, pinnedTeams)}
                      busy={busy === match.eventId}
                      onToggle={() => void toggle(group.league, match)}
                    />
                  </li>
                ))}
              </ul>
            </section>
          ))
        )}
      </div>
    </div>
  );
}

function MatchRow({
  match,
  pin,
  busy,
  onToggle,
}: {
  match: PinMatch;
  pin: "pinned" | "team" | "free";
  busy: boolean;
  onToggle: () => void;
}) {
  const { t } = useI18n();
  const state = chipState(match);
  const { time } = useMatchTimes(match);
  const name = `${match.home.name} – ${match.away.name}`;
  const label = pin === "pinned" ? t("matchPins.unpin", { match: name }) : pin === "team" ? t("matchPins.coveredByTeam") : t("matchPins.pin", { match: name });
  return (
    <button
      type="button"
      data-testid="match-day-row"
      data-pinned={pin}
      aria-pressed={pin === "pinned"}
      aria-label={label}
      title={label}
      disabled={busy || pin === "team"}
      onClick={onToggle}
      className={cn(
        "grid w-full grid-cols-[4.5rem_1fr_auto_1fr_1.75rem] items-center gap-2 rounded-lg px-3 py-1.5 text-left text-[13px]",
        pin === "pinned" ? "bg-app-accent-soft" : "hover:bg-app-field",
        pin === "team" && "opacity-60",
      )}
    >
      <span className="flex items-center gap-1 text-[11px] whitespace-nowrap text-app-text-muted">
        <StatusDot state={state} stale={false} />
        <StateLabel state={state} when={time} time={time} />
      </span>
      <span className="flex min-w-0 items-center justify-end gap-1.5">
        <span className="truncate font-semibold text-app-text-strong">{match.home.name}</span>
        <Crest logo={match.home.logo} abbreviation={match.home.abbreviation} size={18} />
      </span>
      <span className={cn("tabular-nums", "score" in state ? "font-black text-app-text-strong" : "text-app-text-dim")}>
        {"score" in state ? `${state.score.home}–${state.score.away}` : "–"}
      </span>
      <span className="flex min-w-0 items-center gap-1.5">
        <Crest logo={match.away.logo} abbreviation={match.away.abbreviation} size={18} />
        <span className="truncate font-semibold text-app-text-strong">{match.away.name}</span>
      </span>
      <span className="flex justify-end text-app-text-dim">
        {pin === "pinned" ? (
          <Check className="size-4 text-app-accent-text" strokeWidth={2.6} />
        ) : pin === "team" ? (
          <Pin className="size-3.5" />
        ) : (
          <Pin className="size-3.5 opacity-40" />
        )}
      </span>
    </button>
  );
}
