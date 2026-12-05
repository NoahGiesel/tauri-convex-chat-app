import { useEffect, useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery } from "convex/react";
import { Loader2 } from "lucide-react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { ANSWER_MAX, CORO_COUNTDOWN_MS } from "../../convex/coroRules";
import { useI18n } from "@/i18n/i18n-provider";
import { errorKey } from "@/lib/errors";
import { outlineButtonClass, primaryButtonClass } from "@/lib/ui-classes";
import { cn } from "@/lib/utils";

/*
 * "Fuori dal coro" per ora si gioca solo in italiano: i testi della scheda sono qui, non nelle traduzioni.
 * Quando arriveranno le altre lingue, andranno spostati in `src/i18n`.
 */

interface Verdict {
  answer: string;
  valid: boolean;
  points: number;
  note?: string;
}

/** Dove sta una risposta nel coro: chi la dà come tutti, chi esce dal coro, chi canta da solista, chi stona. */
function voiceOf(v: Verdict): { label: string; tone: string } {
  if (!v.answer) return { label: "Muto", tone: "text-app-text-dim" };
  if (!v.valid) return { label: "Stonata", tone: "text-destructive" };
  if (v.points >= 70) return { label: "Solista!", tone: "text-app-accent-text" };
  if (v.points >= 35) return { label: "Fuori dal coro", tone: "text-app-online" };
  return { label: "Nel coro", tone: "text-app-text-muted" };
}

/**
 * Il coro: dieci teste in fila. Più la risposta è rara, più teste restano "nel coro" a sinistra
 * e più la voce del giocatore si alza sopra le altre.
 */
function Choir({ points, valid }: { points: number; valid: boolean }) {
  const lit = valid ? Math.max(1, Math.ceil(points / 10)) : 0;
  const lift = valid ? 2 + (points / 100) * 10 : 0;
  return (
    <svg viewBox="0 0 110 24" className="h-6 w-[110px] shrink-0" aria-hidden="true">
      {Array.from({ length: 10 }, (_, i) => {
        const solo = valid && i === lit - 1;
        const cx = 6 + i * 11;
        const cy = solo ? 17 - lift : 17;
        return (
          <g key={i}>
            <circle cx={cx} cy={cy} r={solo ? 4.6 : 3.6} className={solo ? "fill-app-accent" : i < lit ? "fill-app-text-muted" : "fill-app-border"} />
            {solo && <path d={`M${cx + 3} ${cy - 6} q3 -2 5 0`} className="fill-none stroke-app-accent" strokeWidth={1.4} strokeLinecap="round" />}
          </g>
        );
      })}
    </svg>
  );
}

/** Una risposta giudicata: chi l'ha data, il testo, i punti, il coro e il commento del giudice. */
function AnswerRow({ name, verdict, highlight }: { name: string; verdict: Verdict; highlight: boolean }) {
  const voice = voiceOf(verdict);
  return (
    <div className={cn("flex flex-col gap-1 rounded-lg border px-3 py-2", highlight ? "border-app-accent bg-app-accent-soft" : "border-app-border bg-app-bg")}>
      <div className="flex items-center gap-2">
        <span className="max-w-[40%] shrink-0 truncate text-xs font-semibold text-app-text-muted">{name}</span>
        <span className={cn("min-w-0 flex-1 truncate text-sm font-bold", verdict.answer ? "text-app-text-strong" : "text-app-text-dim italic", !verdict.valid && verdict.answer && "line-through decoration-destructive/70")}>
          {verdict.answer || "nessuna risposta"}
        </span>
        <span className="shrink-0 text-base font-extrabold text-app-text-strong tabular-nums">+{verdict.points}</span>
      </div>
      <div className="flex items-center gap-2">
        <Choir points={verdict.points} valid={verdict.valid} />
        <span className={cn("text-xs font-extrabold", voice.tone)}>{voice.label}</span>
      </div>
      {verdict.note && <div className="text-xs text-app-text-muted">{verdict.note}</div>}
    </div>
  );
}

/** "Fuori dal coro" a due nella chat: invito, richiesta con il tempo, risposte giudicate dall'AI, punteggio. */
export function CoroCard({ coroId, onLayout }: { coroId: Id<"coroGames">; onLayout?: () => void }) {
  const { t } = useI18n();
  const game = useQuery(api.coro.get, { coroId });
  const respond = useMutation(api.coro.respond);
  const answer = useMutation(api.coro.answer);
  const start = useMutation(api.coro.start);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");

  // Ora del server (stima della differenza dall'orologio locale): i due giocatori vedono lo stesso tempo.
  const offset = useRef(0);
  useEffect(() => {
    if (game) offset.current = game.serverNow - Date.now();
  }, [game]);
  const [now, setNow] = useState(() => Date.now());
  const ticking = game?.status === "playing";
  useEffect(() => {
    if (!ticking) return;
    const id = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(id);
  }, [ticking]);

  // A ogni nuova richiesta il campo riparte vuoto.
  const roundNo = game?.roundNo;
  useEffect(() => {
    setDraft("");
  }, [roundNo]);

  const layoutKey = game ? `${game.status}-${game.rounds.length}-${game.endsAt !== null}-${game.judging}` : "";
  useEffect(() => {
    onLayout?.();
  }, [layoutKey, onLayout]);

  if (!game) return null;
  const serverNow = now + offset.current;
  const mine = game.mySide;
  const nameOf = (side: "a" | "b") => (side === "a" ? game.nameA : game.nameB);
  const opponentName = mine === "a" ? game.nameB : game.nameA;

  async function run(action: () => Promise<unknown>) {
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(t(errorKey(e)));
    }
  }

  const last = game.rounds[game.rounds.length - 1];
  const answering = game.status === "playing" && game.endsAt !== null && serverNow < game.endsAt && game.current !== null;
  const judgingNow = game.status === "playing" && game.current !== null && !answering;
  const betweenRounds = game.status === "playing" && game.current === null && !!last;
  const remaining = game.endsAt !== null ? Math.max(0, game.endsAt - serverNow) : 0;
  const seconds = Math.max(1, Math.ceil(remaining / 1000));
  const nextIn = game.nextRoundAt !== null ? Math.max(1, Math.ceil((game.nextRoundAt - serverNow) / 1000)) : 0;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) return;
    void run(() => answer({ coroId, text: draft }));
  };

  return (
    <div
      data-testid="coro-card"
      className="mt-1.5 flex w-[min(520px,100%)] flex-col gap-3 rounded-[calc(14px*var(--radius-scale))] border-2 border-app-border-strong bg-app-field/50 p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="text-sm font-extrabold text-app-text-strong">🎤 Fuori dal coro</div>
        <span className="rounded-md bg-app-field px-2 py-0.5 text-[11px] font-bold text-app-text-muted">{game.total} richieste</span>
      </div>

      {game.status === "invite" &&
        (mine === "b" ? (
          <>
            <p className="text-sm font-semibold text-app-text">
              {game.nameA} ti sfida a Fuori dal coro! Per ogni richiesta scrivi una risposta: più è rara, più punti vale.
            </p>
            <div className="flex gap-2">
              <button type="button" onClick={() => void run(() => respond({ coroId, action: "accept" }))} className={cn(primaryButtonClass, "h-9 px-4 text-sm")}>
                Accetta
              </button>
              <button type="button" onClick={() => void run(() => respond({ coroId, action: "decline" }))} className={cn(outlineButtonClass, "h-9 px-4 text-sm")}>
                Rifiuta
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="text-sm font-semibold text-app-text">Hai sfidato {game.nameB}. In attesa di risposta…</p>
            {mine === "a" && (
              <button type="button" onClick={() => void run(() => respond({ coroId, action: "cancel" }))} className={cn(outlineButtonClass, "h-9 self-start px-4 text-sm")}>
                Ritira
              </button>
            )}
          </>
        ))}

      {game.status === "generating" && (
        <p className="flex items-center gap-2 text-sm font-semibold text-app-text-muted">
          <Loader2 className="size-4 animate-spin" strokeWidth={2.2} />
          Il coro si sta preparando…
        </p>
      )}
      {game.status === "failed" && <p className="text-sm text-destructive">Non sono riuscito a preparare la partita. Riprova più tardi.</p>}
      {game.status === "declined" && <p className="text-sm text-app-text-muted">{game.nameB} ha rifiutato la sfida.</p>}
      {game.status === "cancelled" && <p className="text-sm text-app-text-muted">Sfida ritirata.</p>}

      {(game.status === "playing" || game.status === "done") && (
        <div className="flex items-stretch gap-2">
          {(["a", "b"] as const).map((side) => {
            const lead = game.status === "done" && game.winnerSide === side;
            return (
              <div key={side} className={cn("flex min-w-0 flex-1 flex-col items-center rounded-xl border px-2 py-2", lead ? "border-app-accent bg-app-accent-soft" : "border-app-border bg-app-bg")}>
                <span className="max-w-full truncate text-xs font-semibold text-app-text-muted">
                  {nameOf(side)}
                  {side === mine ? " (tu)" : ""}
                </span>
                <span className="text-2xl font-extrabold text-app-text-strong tabular-nums">{side === "a" ? game.scoreA : game.scoreB}</span>
              </div>
            );
          })}
        </div>
      )}

      {answering && game.current && (
        <div className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between text-xs font-bold tracking-wide text-app-text-muted uppercase">
            <span>
              Richiesta {game.roundNo} di {game.total}
            </span>
            <span className="tabular-nums">{seconds}s</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-app-border">
            <div className="h-full rounded-full bg-app-accent transition-[width] duration-200 ease-linear" style={{ width: `${(remaining / CORO_COUNTDOWN_MS) * 100}%` }} />
          </div>
          <div className="text-[17px] leading-snug font-extrabold text-app-text-strong">{game.current}</div>
          {mine && (
            <form onSubmit={submit} className="flex gap-2">
              <input
                value={draft}
                maxLength={ANSWER_MAX}
                autoFocus
                placeholder="La tua risposta, meglio se rara…"
                onChange={(e) => setDraft(e.target.value)}
                className="h-9 min-w-0 flex-1 rounded-lg border border-app-border-strong bg-app-field px-3 text-sm text-app-text outline-none focus:border-app-accent-bright"
              />
              <button type="submit" disabled={!draft.trim()} className={cn(primaryButtonClass, "h-9 px-4 text-sm")}>
                {game.myAnswer ? "Cambia" : "Invia"}
              </button>
            </form>
          )}
          <div className="text-xs text-app-text-dim">
            {mine && (game.myAnswer ? `Risposta salvata: «${game.myAnswer}» — puoi ancora cambiarla.` : "Scrivi una risposta prima che finisca il tempo!")}
            {game.opponentAnswered ? `${mine ? " · " : ""}${opponentName} ha risposto` : ""}
          </div>
        </div>
      )}

      {judgingNow && (
        <p className="flex items-center justify-center gap-2 text-sm font-semibold text-app-text-muted">
          <Loader2 className="size-4 animate-spin" strokeWidth={2.2} />
          Il giudice ascolta le risposte…
        </p>
      )}

      {(betweenRounds || game.status === "done") && last && (
        <div className="flex flex-col gap-2">
          <div className="text-xs font-bold tracking-wide text-app-text-muted uppercase">
            Richiesta {game.rounds.length} di {game.total}
          </div>
          <div className="text-[15px] leading-snug font-extrabold text-app-text-strong">{last.prompt}</div>
          {(["a", "b"] as const).map((side) => (
            <AnswerRow key={side} name={nameOf(side)} verdict={last[side]} highlight={!last.voided && last[side].points > last[side === "a" ? "b" : "a"].points} />
          ))}
          {last.voided && <div className="text-center text-xs text-app-text-dim">Il giudice non ha risposto: round nullo, nessun punto.</div>}
          {betweenRounds && <div className="text-center text-xs text-app-text-dim">Prossima richiesta tra {nextIn}s</div>}
        </div>
      )}

      {game.status === "done" && (
        <div className="flex flex-col items-center gap-2 border-t border-app-border pt-3">
          <div className="text-center text-[15px] font-extrabold text-app-text-strong">
            {game.winnerSide ? `🏆 Vince ${nameOf(game.winnerSide)}!` : "Pareggio!"}
          </div>
          {mine && (
            <button type="button" onClick={() => void run(() => start({ conversationId: game.conversationId }))} className={cn(outlineButtonClass, "h-9 px-4 text-sm")}>
              Rivincita
            </button>
          )}
        </div>
      )}

      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </div>
  );
}
