import { useEffect, useMemo, useRef, useState, type Ref, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useMutation, useQuery } from "convex/react";
import { AlertTriangle, X } from "lucide-react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { Crest } from "@/components/team-pins/crest";
import { GoalToast } from "@/components/team-pins/goal-toast";
import { MatchDrawer } from "@/components/team-pins/match-drawer";
import { HoverCard, MatchHoverContent, NoMatchHoverContent, useHoverCard } from "@/components/team-pins/match-hover-card";
import { StateLabel, StatusDot, useMatchTimes } from "@/components/team-pins/match-label";
import type { DrawerSlot } from "@/hooks/use-drawer-slot";
import { useGoalToasts } from "@/hooks/use-goal-toasts";
import { useMatchDrawer } from "@/hooks/use-match-drawer";
import { useI18n } from "@/i18n/i18n-provider";
import { chipForGoal, goalAnnouncement } from "@/lib/goal-toasts";
import { chipState, isUnavailable, type ChipState } from "@/lib/match-chip";
import { isMatchPinKey, teamIdsOf } from "@/lib/match-drawer";
import type { OpenedMatch } from "@/lib/match-schedule";
import { pinChips, type TeamChip } from "@/lib/team-pins";
import { cn } from "@/lib/utils";

/** Ogni quanto il chip ricontrolla l'ora: decide quale partita mostrare e se il dato è vecchio. */
const CLOCK_TICK_MS = 15_000;

function useNow(everyMs: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(id);
  }, [everyMs]);
  return now;
}

/**
 * La fila dei chip delle squadre pinnate, sotto l'intestazione della chat: alta 44px, scorre di lato se non ci sta.
 * Il drawer del chip aperto vive fuori dalla colonna della chat, nello spazio che le sta di fianco: così la chat
 * si restringe invece di finirci sotto, e nella finestra stretta lo copre. La fila dei chip resta sempre fuori
 * dal drawer, così i suoi chip si possono ancora cliccare.
 */
export function TeamPinRow({
  conversationId,
  drawer,
  toastSlot,
  toastVisible,
  leading,
}: {
  conversationId: Id<"conversations">;
  /** Mostrato all'inizio della fila, prima dei chip (il pulsante dei media della chat). */
  leading?: ReactNode;
  /** Lo spazio del drawer accanto alla chat e la disposizione scelta per questa finestra. */
  drawer: DrawerSlot;
  /** La colonna della chat in cui compare il toast di un gol. */
  toastSlot: HTMLElement | null;
  /** Vero se la colonna della chat si vede: nascosta (Impostazioni, libreria media) il toast non consuma il suo tempo. */
  toastVisible: boolean;
}) {
  const { t } = useI18n();
  const teamPins = useQuery(api.teamPins.list, { conversationId });
  const matchPins = useQuery(api.matchPins.list, { conversationId });
  const goalAlerts = useQuery(api.teamPins.goalAlerts, { conversationId });
  const now = useNow(CLOCK_TICK_MS);
  const chips = useMemo(() => pinChips(teamPins ?? [], matchPins ?? [], now), [teamPins, matchPins, now]);
  const pinnedTeamIds = useMemo(() => chips.flatMap(teamIdsOf), [chips]);
  const loaded = !!teamPins && !!matchPins;
  const drawerState = useMatchDrawer(conversationId, chips, loaded ? pinnedTeamIds : null);
  /** I pulsanti dei chip: chiudendo con la X o con Esc il focus torna su quello che aveva aperto il drawer. */
  const chipButtons = useRef(new Map<string, HTMLButtonElement>());
  /** La partita vecchia aperta dal tab Partite: vive nel drawer, e si perde quando cambia o si chiude il chip. */
  const [opened, setOpened] = useState<OpenedMatch | null>(null);
  const open = drawerState.chip;
  const openKey = open?.key ?? null;

  // Cambiare chip o chiudere il drawer riporta alla partita del chip.
  useEffect(() => {
    setOpened(null);
  }, [openKey]);

  // Senza pin la fila non c'è e nemmeno i toast: gli avvisi non si accodano mentre nessuno li può vedere.
  const hasPins = chips.length > 0;
  const toasts = useGoalToasts(hasPins ? goalAlerts : undefined, toastVisible);
  const toastChip = toasts.current ? chipForGoal(chips, toasts.current.goal) : null;
  /** Il testo per lo screen reader: si imposta quando parte un toast e resta finché non ne parte un altro. */
  const [announcement, setAnnouncement] = useState("");
  const currentId = toasts.current?.goal.id;
  useEffect(() => {
    if (!toasts.current) return;
    const text = goalAnnouncement(toasts.current.goal, t, toastChip?.match);
    // Prima si svuota e al giro dopo si riscrive: un testo identico (gol annullato dal VAR e poi rifatto) viene riletto.
    setAnnouncement("");
    const timer = window.setTimeout(() => setAnnouncement(text), 50);
    return () => window.clearTimeout(timer);
    // Solo all'inizio di un nuovo toast: il testo dipende dal gol, non dal resto dello stato.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentId]);

  const openChip = (chip: TeamChip) => {
    // Un secondo clic sul chip di una partita vecchia torna alla partita del chip, non chiude il drawer.
    if (drawerState.isOpen(chip) && opened) {
      setOpened(null);
      return;
    }
    drawerState.toggle(chip);
  };

  const closeDrawer = () => {
    const shownKey = open?.key;
    drawerState.close();
    if (shownKey) chipButtons.current.get(shownKey)?.focus();
  };

  const trackButton = (key: string) => (button: HTMLButtonElement | null) => {
    if (button) chipButtons.current.set(key, button);
    else chipButtons.current.delete(key);
  };

  /** Sparendo il toast con il focus dentro: sul chip della partita, se c'è ancora, altrimenti sul campo di scrittura. */
  const restoreToastFocus = () => {
    const button = toastChip && chipButtons.current.get(toastChip.key);
    if (button) button.focus();
    else toastSlot?.querySelector<HTMLElement>("textarea")?.focus();
  };

  return (
    <>
      {hasPins && (
      <div data-team-pin-row className="shrink-0 border-b border-app-border">
        <div className="flex h-11 items-center gap-2 pl-3">
          {leading && (
            <>
              {leading}
              <span aria-hidden className="h-5 w-px shrink-0 bg-app-border" />
            </>
          )}
        <div role="list" aria-label={t("teamPins.row")} className={cn("flex h-11 min-w-0 flex-1 items-center gap-2 overflow-x-auto pr-5", leading ? "pl-1" : "pl-2")}>
          {chips.map((chip) => (
            <Chip
              key={chip.key}
              chip={chip}
              now={now}
              open={drawerState.isOpen(chip)}
              onOpen={() => openChip(chip)}
              buttonRef={trackButton(chip.key)}
            />
          ))}
        </div>
        </div>
      </div>
      )}
      {open?.match &&
        drawer.slot &&
        createPortal(
          <MatchDrawer
            conversationId={conversationId}
            teams={open.matchPin ? [open.match.home, open.match.away] : open.pins.map((pin) => pin.team)}
            match={open.match}
            matchOnly={!!open.matchPin}
            pinnedTeamIds={[...new Set(pinnedTeamIds.filter((id) => !isMatchPinKey(id)))]}
            opened={opened}
            onOpen={(match) => setOpened({ match, requestedAt: Date.now() })}
            onBack={() => setOpened(null)}
            now={now}
            layout={drawer.layout}
            onClose={closeDrawer}
          />,
          drawer.slot,
        )}
      {/* Sempre montato nello stesso posto (anche senza pin, anche prima del primo gol): un'area live nata insieme al testo non verrebbe letta. */}
      <div role="status" className="sr-only">
        {announcement}
      </div>
      {toasts.current && toastSlot && (
        <GoalToast
          key={toasts.current.key}
          item={toasts.current}
          chip={toastChip}
          leaving={toasts.leaving}
          slot={toastSlot}
          onPause={toasts.pause}
          onResume={toasts.resume}
          onDismiss={toasts.dismiss}
          onRestoreFocus={restoreToastFocus}
          onOpen={() => {
            // Se il drawer è già aperto su questo chip resta aperto.
            if (toastChip && !drawerState.isOpen(toastChip)) drawerState.toggle(toastChip);
            toasts.dismiss();
          }}
        />
      )}
    </>
  );
}

function Chip({
  chip,
  now,
  open,
  onOpen,
  buttonRef,
}: {
  chip: TeamChip;
  now: number;
  open: boolean;
  onOpen: () => void;
  /** Serve a rimettere il focus sul chip quando il drawer si chiude. */
  buttonRef: Ref<HTMLButtonElement>;
}) {
  const { t } = useI18n();
  const { match } = chip;
  if (!match) {
    const team = chip.pins[0].team;
    return (
      <ChipFrame chip={chip} hover={<NoMatchHoverContent team={team} />}>
        <span className="flex flex-col items-center px-1">
          <span className="flex h-4 items-center gap-1">
            <Crest logo={team.logo} abbreviation={team.abbreviation} size={14} />
            <span className="font-bold text-app-text-strong">{team.abbreviation}</span>
          </span>
          <span className="h-3 text-[10px] leading-3 text-app-text-muted">{t("teamPins.noMatch")}</span>
        </span>
      </ChipFrame>
    );
  }

  const state = chipState(match);
  const stale = isUnavailable(match, now);
  const { when, time, clock } = useMatchTimes(match);
  const unavailable = stale ? t("teamPins.unavailable", { time: clock(match.fetchedAt) }) : undefined;
  const winner = state.kind === "finished" ? state.winner : null;

  return (
    <ChipFrame chip={chip} stateKind={state.kind} open={open} hover={<MatchHoverContent match={match} state={state} stale={stale} unavailable={unavailable} />}>
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={onOpen}
        className={cn("flex flex-col items-center rounded-md px-1", stale && "opacity-50")}
      >
        {/* Prima riga le squadre e il punteggio, seconda riga l'orario o lo stato: il chip resta stretto. */}
        <span className="flex h-4 items-center gap-1">
          <Crest logo={match.home.logo} abbreviation={match.home.abbreviation} size={14} />
          <span className={cn("text-app-text-strong", winner === "away" ? "font-medium" : "font-bold")}>{match.home.abbreviation}</span>
          <span className={cn("tabular-nums", "score" in state ? "font-black text-app-text-strong" : "text-app-text-muted")}>
            {"score" in state ? `${state.score.home}–${state.score.away}` : "–"}
          </span>
          <span className={cn("text-app-text-strong", winner === "home" ? "font-medium" : "font-bold")}>{match.away.abbreviation}</span>
          <Crest logo={match.away.logo} abbreviation={match.away.abbreviation} size={14} />
        </span>
        <span className="flex h-3 items-center gap-1 text-[10px] leading-3 whitespace-nowrap text-app-text-muted">
          <StatusDot state={state} stale={stale} />
          <StateLabel state={state} when={when} time={time} />
        </span>
      </button>
      {stale && <AlertTriangle aria-label={unavailable} className="size-3.5 shrink-0 text-amber-500" strokeWidth={2.2} />}
    </ChipFrame>
  );
}

function ChipFrame({
  chip,
  stateKind,
  open = false,
  hover,
  children,
}: {
  chip: TeamChip;
  stateKind?: ChipState["kind"];
  open?: boolean;
  /** Le informazioni estese, nella card che compare passandoci sopra col mouse. Col drawer aperto non serve. */
  hover: ReactNode;
  children: React.ReactNode;
}) {
  const card = useHoverCard(open);
  return (
    <div
      role="listitem"
      data-testid="team-pin-chip"
      data-state={stateKind ?? "none"}
      {...card.handlers}
      className={cn(
        "flex h-9 shrink-0 items-center gap-1 rounded-lg border pr-1 pl-1 text-[11px] leading-4",
        open ? "border-app-accent bg-app-accent-soft" : "border-app-border bg-app-field/50 hover:bg-app-field",
      )}
    >
      {children}
      <RemoveButton chip={chip} />
      <HoverCard at={card.at}>{hover}</HoverCard>
    </div>
  );
}

/** Un pin che la X del chip può togliere: una squadra, o la partita pinnata da `/partite`. */
type Removable = { key: string; label: string; remove: () => void };

/** La X del chip. Un derby tiene due pin, quindi chiede quale togliere. */
function RemoveButton({ chip }: { chip: TeamChip }) {
  const { t } = useI18n();
  const removeTeam = useMutation(api.teamPins.remove);
  const removeMatch = useMutation(api.matchPins.remove);
  const button = useRef<HTMLButtonElement>(null);
  // Il menu sta fuori dalla fila (che scorre e lo taglierebbe): si posiziona sotto la X.
  const [menuAt, setMenuAt] = useState<{ top: number; right: number } | null>(null);
  const matchPin = chip.matchPin;
  const pins: Removable[] = matchPin
    ? [
        {
          key: matchPin.pinId,
          label: t("matchPins.unpin", { match: `${matchPin.match.home.name} – ${matchPin.match.away.name}` }),
          remove: () => void removeMatch({ pinId: matchPin.pinId }).catch((e) => console.error(e)),
        },
      ]
    : chip.pins.map((pin) => ({
        key: pin.pinId,
        label: t("teamPins.unpin", { team: pin.team.name }),
        remove: () => void removeTeam({ pinId: pin.pinId }).catch((e) => console.error(e)),
      }));
  const unpin = (pin: Removable) => pin.remove();

  useEffect(() => {
    if (!menuAt) return;
    // Il menu è fisso sullo schermo: si chiude a ogni clic fuori, con Esc e appena qualcosa scorre.
    const close = () => setMenuAt(null);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("pointerdown", close);
    window.addEventListener("resize", close);
    window.addEventListener("scroll", close, true);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("resize", close);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("keydown", onKey);
    };
  }, [menuAt]);

  const label = pins.length === 1 ? pins[0].label : t("teamPins.unpinWhich");
  return (
    <>
      <button
        ref={button}
        type="button"
        aria-label={label}
        title={label}
        aria-expanded={pins.length > 1 ? menuAt !== null : undefined}
        // Senza questo, il clic sulla X chiuderebbe il menu (pointerdown) e lo riaprirebbe subito (click).
        onPointerDown={(e) => e.stopPropagation()}
        onClick={() => {
          if (pins.length === 1) return unpin(pins[0]);
          const rect = button.current!.getBoundingClientRect();
          setMenuAt((open) => (open ? null : { top: rect.bottom + 4, right: window.innerWidth - rect.right }));
        }}
        className="flex size-5 items-center justify-center rounded-md text-app-text-dim hover:bg-app-field hover:text-app-text"
      >
        <X className="size-3.5" strokeWidth={2.4} />
      </button>
      {menuAt && (
        <div
          role="menu"
          onPointerDown={(e) => e.stopPropagation()}
          style={{ top: menuAt.top, right: menuAt.right }}
          className="fixed z-50 flex w-48 flex-col rounded-lg border border-app-border-strong bg-app-panel p-1 shadow-xl"
        >
          {pins.map((pin) => (
            <button
              key={pin.key}
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuAt(null);
                unpin(pin);
              }}
              className="rounded-md px-2.5 py-1.5 text-left text-[13px] text-app-text hover:bg-app-field"
            >
              {pin.label}
            </button>
          ))}
        </div>
      )}
    </>
  );
}
