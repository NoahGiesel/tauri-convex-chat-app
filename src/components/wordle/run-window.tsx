import { useCallback, useEffect, useRef, useState } from "react";
import { ExternalLink, PanelRight, X } from "lucide-react";
import { useMutation, useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { useI18n } from "@/i18n/i18n-provider";
import { errorKey } from "@/lib/errors";
import { outlineButtonClass } from "@/lib/ui-classes";
import { cn } from "@/lib/utils";
import { closeThisWindow, openRunWindow, requestDock } from "@/lib/popout";
import { rememberWindow, undockRun } from "@/lib/wordle-dock";
import { WORDLE_LANGUAGE_NAME, formatHoursMinutes, formatMinutesSeconds } from "@/lib/wordle";
import type { MessageKey } from "@/i18n/en";
import { MAX_GUESSES, WORD_LENGTH, isLetterOf } from "../../../convex/wordleRules";
import { Grid, Keyboard } from "./grid";

/** Sotto questa soglia il Run timer diventa rosso. */
const LOW_TIME_MS = 30_000;

/** La riga di riepilogo per ogni modo in cui una Run non indovinata finisce. */
const END_LINE: Record<"timeout" | "missed" | "gaveUp", MessageKey> = {
  timeout: "wordle.endTimeout",
  missed: "wordle.endMissed",
  gaveUp: "wordle.endGaveUp",
};

/**
 * La Run: Run timer, griglia, tastiera, Give up e il riepilogo a fine Run. Sta nella sua finestra oppure,
 * con `embedded`, nel pannello a destra della chat; un pulsante la sposta dall'una all'altro.
 */
export function WordleRunWindow({
  duelId: rawId,
  conversationId = null,
  embedded = false,
}: {
  duelId: string;
  /** La chat del Duel: serve per spostare la Run tra pannello e finestra. */
  conversationId?: string | null;
  embedded?: boolean;
}) {
  const duelId = rawId as Id<"wordleDuels">;
  const { t } = useI18n();
  const shellRef = useRef<HTMLDivElement>(null);
  const data = useQuery(api.wordleDuels.myRun, { duelId });
  const openRun = useMutation(api.wordleDuels.openRun);
  const guess = useMutation(api.wordleDuels.guess);
  const giveUp = useMutation(api.wordleDuels.giveUp);

  const [typed, setTyped] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [shakeKey, setShakeKey] = useState(0);
  const [confirmGiveUp, setConfirmGiveUp] = useState(false);
  const [sending, setSending] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!embedded) document.title = t("wordle.title");
  }, [t, embedded]);

  // Aprire la finestra è aprire la Run: da qui parte il Run timer (la mutazione non fa nulla se è già aperta).
  const needsOpening = data?.status === "open" && data.run === null;
  useEffect(() => {
    if (needsOpening) void openRun({ duelId }).catch((e) => setMessage(t(errorKey(e))));
  }, [needsOpening, openRun, duelId, t]);

  // L'ora del server (stima della differenza dall'orologio locale), perché il tempo sia quello del server.
  const offset = useRef(0);
  useEffect(() => {
    if (data) offset.current = data.serverNow - Date.now();
  }, [data]);

  const run = data?.run ?? null;
  const playing = data?.status === "open" && run !== null && !run.endReason;
  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [playing]);

  const language = data?.language ?? "en";
  const reject = useCallback((text: string) => {
    setMessage(text);
    setShakeKey((k) => k + 1);
  }, []);

  const submit = useCallback(async () => {
    if (typed.length < WORD_LENGTH) return reject(t("error.wordle_short"));
    setSending(true);
    try {
      await guess({ duelId, word: typed });
      setTyped("");
      setMessage(null);
    } catch (e) {
      // Il messaggio dice in quale lista manca la parola.
      if (errorKey(e) === "error.wordle_not_a_word") reject(t(language === "it" ? "wordle.notInList.it" : "wordle.notInList.en", { word: typed.toUpperCase() }));
      else reject(t(errorKey(e)));
    } finally {
      setSending(false);
    }
  }, [typed, guess, duelId, language, reject, t]);

  const press = useCallback(
    (key: string) => {
      if (!playing || sending) return;
      if (key === "Enter") return void submit();
      if (key === "Backspace") return setTyped((w) => w.slice(0, -1));
      if (!isLetterOf(language, key)) return;
      setTyped((w) => (w.length < WORD_LENGTH ? w + key : w));
    },
    [playing, sending, submit, language],
  );

  // La tastiera fisica scrive come quella sullo schermo.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      // Nel pannello si scrive nella Run solo se non si sta scrivendo altrove (per esempio nel campo del messaggio).
      if (embedded && e.target !== document.body && !shellRef.current?.contains(e.target as Node)) return;
      const key = e.key === "Enter" || e.key === "Backspace" ? e.key : e.key.toLowerCase();
      if (key !== "Enter" && key !== "Backspace" && !/^[a-z]$/.test(key)) return;
      e.preventDefault();
      press(key);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [press, embedded]);

  const popOut = async () => {
    if (!conversationId) return;
    if (await openRunWindow(duelId, t("wordle.title"), conversationId)) {
      rememberWindow(duelId);
      undockRun(conversationId, "window");
    }
  };
  const dock = async () => {
    if (!conversationId) return;
    await requestDock({ conversationId, duelId });
    closeThisWindow();
  };
  const toolbar = conversationId && (
    <div className="flex w-full items-center justify-end gap-1">
      {embedded ? (
        <>
          <ToolButton label={t("wordle.popOut")} onClick={() => void popOut()}>
            <ExternalLink className="size-4" strokeWidth={2} />
          </ToolButton>
          <ToolButton label={t("wordle.closePanel")} onClick={() => undockRun(conversationId, "sidebar")}>
            <X className="size-4" strokeWidth={2.2} />
          </ToolButton>
        </>
      ) : (
        <ToolButton label={t("wordle.dock")} onClick={() => void dock()} withText>
          <PanelRight className="size-4" strokeWidth={2} />
        </ToolButton>
      )}
    </div>
  );
  const shell = (children: React.ReactNode) => (
    <Shell embedded={embedded} innerRef={shellRef}>
      {toolbar}
      {children}
    </Shell>
  );

  if (data === undefined) return shell(null);
  if (data === null) return shell(<p className="text-sm text-app-text-muted">{t("error.game_closed")}</p>);

  const serverNow = now + offset.current;
  const left = run ? Math.max(0, run.endsAt - serverNow) : data.runMinutes * 60_000;
  const guesses = run?.guesses ?? [];

  return shell(
    <>
      <div className="flex w-full items-center justify-between gap-2">
        <span className="rounded-md bg-app-field px-2 py-0.5 text-[11px] font-bold text-app-text-muted">
          {WORDLE_LANGUAGE_NAME[data.language]} · {guesses.length}/{MAX_GUESSES}
        </span>
        {playing && (
          <span
            role="timer"
            className={cn(
              "rounded-lg px-2.5 py-1 text-lg font-extrabold tabular-nums",
              left < LOW_TIME_MS ? "bg-destructive/15 text-destructive" : "bg-app-accent-soft text-app-accent-text",
            )}
          >
            ⏱ {formatMinutesSeconds(left)}
          </span>
        )}
      </div>
      {playing && <p className="-mt-1 text-center text-[11px] text-app-text-dim">{t("wordle.neverPauses")}</p>}
      {!run && data.status === "open" && !message && <p className="text-sm text-app-text-muted">{t("wordle.starting")}</p>}

      <Grid guesses={guesses} typed={playing ? typed : ""} size="lg" shakeKey={shakeKey} />

      <div role="alert" className="min-h-5 text-center text-xs font-semibold text-destructive">
        {playing || !run ? message : null}
      </div>

      {playing && (
        <>
          <Keyboard language={data.language} guesses={guesses} onKey={press} />
          {confirmGiveUp ? (
            <div className="flex w-full flex-col items-center gap-2 rounded-xl border border-destructive/40 bg-destructive/10 p-2.5 text-center">
              <span className="text-sm font-semibold text-app-text-strong">{t("wordle.giveUpConfirm")}</span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => void giveUp({ duelId }).catch((e) => setMessage(t(errorKey(e))))}
                  className="h-8 rounded-xl bg-destructive px-3 text-xs font-extrabold text-white hover:opacity-90"
                >
                  {t("wordle.giveUpYes")}
                </button>
                <button type="button" onClick={() => setConfirmGiveUp(false)} className={cn(outlineButtonClass, "h-8 px-3 text-xs")}>
                  {t("wordle.keepPlaying")}
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmGiveUp(true)}
              className="text-xs font-bold text-app-text-muted underline-offset-2 hover:text-destructive hover:underline"
            >
              🏳 {t("wordle.giveUp")}
            </button>
          )}
        </>
      )}

      {run?.endReason && (
        <div className="flex w-full flex-col items-center gap-1.5 rounded-xl border border-app-border bg-app-bg p-3 text-center">
          <div className="text-[15px] font-extrabold text-app-text-strong">
            {run.endReason === "solved"
              ? t("wordle.endSolved", { n: guesses.length, time: formatMinutesSeconds((run.endedAt ?? run.endsAt) - run.startedAt) })
              : t(END_LINE[run.endReason])}
          </div>
          {data.status === "open" && data.opponentState !== "finished" && (
            <div className="text-sm text-app-text-muted">
              {t("wordle.waitingOpponent", { name: data.opponentName })}
              {data.deadline !== null && ` ${t("wordle.duelClosesIn", { time: formatHoursMinutes(data.deadline - serverNow, t) })}`}
            </div>
          )}
        </div>
      )}
    </>,
  );
}

function ToolButton({ label, onClick, withText = false, children }: { label: string; onClick: () => void; withText?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={cn(
        "flex h-8 items-center justify-center gap-1.5 rounded-lg text-xs font-bold text-app-text-muted hover:bg-app-field hover:text-app-text",
        withText ? "px-2.5" : "w-8",
      )}
    >
      {children}
      {withText && label}
    </button>
  );
}

function Shell({ children, embedded, innerRef }: { children: React.ReactNode; embedded: boolean; innerRef: React.Ref<HTMLDivElement> }) {
  return (
    <div
      ref={innerRef}
      // Nel pannello, cliccarci sopra sposta lì la tastiera fisica.
      tabIndex={embedded ? -1 : undefined}
      className={cn(
        "flex justify-center overflow-y-auto bg-app-panel px-5 text-app-text outline-none",
        embedded ? "h-full py-3" : "min-h-screen py-6",
      )}
    >
      <div className="flex w-full max-w-[440px] flex-col items-center gap-3">{children}</div>
    </div>
  );
}
