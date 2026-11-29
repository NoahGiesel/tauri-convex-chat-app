import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { ChevronRight, Clock, Pencil, Reply, Send, Trash2 } from "lucide-react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { useI18n } from "@/i18n/i18n-provider";
import { errorKey } from "@/lib/errors";
import { primaryButtonClass } from "@/lib/ui-classes";
import { cn } from "@/lib/utils";

const HOUR = 60 * 60 * 1000;

/** "2026-11-29T21:30" per l'input datetime-local, nell'ora locale. */
function toLocalInput(ms: number): string {
  const d = new Date(ms - new Date(ms).getTimezoneOffset() * 60_000);
  return d.toISOString().slice(0, 16);
}

/** Le scelte rapide: tra un'ora, stasera alle 20 (se non è già passata l'ora) e domani alle 9. */
function presets(now: number) {
  const tonight = new Date(now);
  tonight.setHours(20, 0, 0, 0);
  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  tomorrow.setHours(9, 0, 0, 0);
  return [
    { key: "schedule.in1h" as const, at: Math.ceil((now + HOUR) / 60_000) * 60_000 },
    ...(tonight.getTime() - now > HOUR ? [{ key: "schedule.tonight" as const, at: tonight.getTime() }] : []),
    { key: "schedule.tomorrow" as const, at: tomorrow.getTime() },
  ];
}

/** Il riquadro sopra il campo di scrittura per scegliere quando inviare il messaggio. */
export function SchedulePopover({ onPick, onClose }: { onPick: (sendAt: number) => void; onClose: () => void }) {
  const { t } = useI18n();
  const boxRef = useRef<HTMLDivElement>(null);
  const [now] = useState(() => Date.now());
  const [custom, setCustom] = useState(() => toLocalInput(now + 2 * HOUR));

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  const customAt = new Date(custom).getTime();
  return (
    <div
      ref={boxRef}
      role="dialog"
      aria-label={t("schedule.title")}
      className="absolute right-0 bottom-full z-40 mb-2 flex w-72 flex-col gap-1 rounded-xl border border-app-border-strong bg-app-panel p-2 shadow-xl"
    >
      <div className="px-2 pt-1 pb-1.5 text-sm font-extrabold text-app-text-strong">{t("schedule.title")}</div>
      {presets(now).map((p) => (
        <button
          key={p.key}
          type="button"
          onClick={() => onPick(p.at)}
          className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-sm font-semibold text-app-text hover:bg-app-field"
        >
          {t(p.key)}
        </button>
      ))}
      <div className="mt-1 flex flex-col gap-1.5 border-t border-app-border px-2 pt-2.5 pb-1">
        <label htmlFor="schedule-at" className="text-xs font-semibold text-app-text-muted">
          {t("schedule.custom")}
        </label>
        <div className="flex gap-1.5">
          <input
            id="schedule-at"
            type="datetime-local"
            value={custom}
            min={toLocalInput(now + 60_000)}
            onChange={(e) => setCustom(e.target.value)}
            className="h-9 min-w-0 flex-1 rounded-lg border border-app-border-strong bg-app-field px-2 text-sm text-app-text outline-none focus:border-app-accent-bright"
          />
          <button type="button" disabled={!Number.isFinite(customAt)} onClick={() => onPick(customAt)} className={cn(primaryButtonClass, "h-9 px-3 text-sm")}>
            {t("schedule.confirm")}
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Quanti messaggi hai programmato in questa chat: una linguetta attaccata al bordo alto del campo di scrittura,
 * a destra sopra i pulsanti, larga solo quanto il suo testo. Un clic apre la scheda "Programmati".
 * Va messa dentro il riquadro del campo (`relative`, con la classe `group/box`), di cui riprende il bordo.
 */
export function ScheduledBadge({ count, onOpen, className }: { count: number; onOpen: () => void; className?: string }) {
  const { t } = useI18n();
  if (count === 0) return null;
  return (
    <button
      type="button"
      title={t("schedule.open")}
      onClick={onOpen}
      className={cn(
        // -mb-px: la linguetta copre il bordo del campo sotto di sé, così i due sembrano un pezzo solo.
        "absolute right-4 bottom-full z-10 -mb-px flex h-6 items-center gap-1.5 rounded-t-lg border border-b-0 bg-app-bg px-2.5 text-xs font-semibold whitespace-nowrap text-app-text-muted transition-colors hover:text-app-text",
        className,
      )}
    >
      <Clock className="size-3.5" strokeWidth={2.2} />
      {count === 1 ? t("schedule.one") : t("schedule.many", { n: count })}
      <ChevronRight className="-mr-1 size-3.5" />
    </button>
  );
}

type Scheduled = FunctionReturnType<typeof api.messages.listScheduled>[number];

/** La scheda "Programmati" nei media della chat: ogni messaggio si modifica (testo e ora), si manda subito o si annulla. */
export function ScheduledTab({ conversationId }: { conversationId: Id<"conversations"> }) {
  const { t } = useI18n();
  const rows = useQuery(api.messages.listScheduled, { conversationId });
  const [error, setError] = useState<string | null>(null);

  if (!rows) return null;
  return (
    <div className="flex max-w-[640px] flex-col gap-3">
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {rows.length === 0 && <p className="pt-10 text-center text-sm text-app-text-muted">{t("library.noScheduled")}</p>}
      {rows.map((r) => (
        <ScheduledRow key={r._id} row={r} onError={setError} />
      ))}
    </div>
  );
}

function ScheduledRow({ row, onError }: { row: Scheduled; onError: (text: string | null) => void }) {
  const { t, locale } = useI18n();
  const update = useMutation(api.messages.updateScheduled);
  const sendNow = useMutation(api.messages.sendScheduledNow);
  const cancel = useMutation(api.messages.cancelScheduled);
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [body, setBody] = useState(row.body);
  const [at, setAt] = useState(() => toLocalInput(row.sendAt));

  async function run(action: () => Promise<unknown>, after?: () => void) {
    onError(null);
    setBusy(true);
    try {
      await action();
      after?.();
    } catch (e) {
      onError(t(errorKey(e)));
    } finally {
      setBusy(false);
    }
  }

  const startEdit = () => {
    setBody(row.body);
    setAt(toLocalInput(row.sendAt));
    setConfirming(false);
    setEditing(true);
  };
  const atMs = new Date(at).getTime();
  const save = () => {
    // L'ora si manda solo se è cambiata: così si può correggere il testo anche a meno di un minuto dall'invio.
    const sendAt = at === toLocalInput(row.sendAt) ? undefined : atMs;
    void run(() => update({ id: row._id, body, sendAt }), () => setEditing(false));
  };

  const when = new Date(row.sendAt).toLocaleString(locale, { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
  const button = "flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-semibold disabled:opacity-50";

  return (
    <div className="rounded-[calc(14px*var(--radius-scale))] border border-app-border bg-app-panel p-3.5">
      {editing ? (
        <div className="flex flex-col gap-2.5">
          <label className="flex flex-col gap-1 text-xs font-semibold text-app-text-muted">
            {t("schedule.text")}
            <textarea
              value={body}
              autoFocus
              rows={3}
              onChange={(e) => setBody(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") setEditing(false);
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  if (body.trim() !== "") save();
                }
              }}
              className="field-sizing-content max-h-48 min-h-16 resize-none rounded-lg border border-app-border-strong bg-app-field px-3 py-2 text-[15px] font-normal text-app-text outline-none focus:border-app-accent-bright"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-app-text-muted">
            {t("schedule.when")}
            <input
              type="datetime-local"
              value={at}
              min={toLocalInput(Date.now() + 60_000)}
              onChange={(e) => setAt(e.target.value)}
              className="h-9 w-56 rounded-lg border border-app-border-strong bg-app-field px-2 text-sm font-normal text-app-text outline-none focus:border-app-accent-bright"
            />
          </label>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={busy || body.trim() === "" || !Number.isFinite(atMs)}
              onClick={save}
              className={cn(primaryButtonClass, "h-8 px-3 text-[13px]")}
            >
              {t("schedule.save")}
            </button>
            <button type="button" disabled={busy} onClick={() => setEditing(false)} className={cn(button, "text-app-text-muted hover:bg-app-field hover:text-app-text")}>
              {t("schedule.discard")}
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="flex items-center gap-1.5 text-[13px] font-bold text-app-accent-text">
            <Clock className="size-3.5" strokeWidth={2.2} />
            <span className="first-letter:uppercase">{when}</span>
          </div>
          {row.replyToName && (
            <div className="mt-1 flex items-center gap-1 text-xs text-app-text-dim">
              <Reply className="size-3" strokeWidth={2.2} />
              {t("schedule.replyTo", { name: row.replyToName })}
            </div>
          )}
          <p className="mt-1.5 text-[15px] break-words whitespace-pre-wrap text-app-text">
            {row.style && <span className="mr-1 font-mono text-[13px] text-app-text-muted">/{row.style}</span>}
            {row.body}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => void run(() => sendNow({ id: row._id }))}
              className={cn(primaryButtonClass, "h-8 gap-1.5 px-3 text-[13px]")}
            >
              <Send className="size-3.5" strokeWidth={2.2} />
              {t("schedule.sendNow")}
            </button>
            <button type="button" disabled={busy} onClick={startEdit} className={cn(button, "text-app-text hover:bg-app-field")}>
              <Pencil className="size-3.5" strokeWidth={2.2} />
              {t("schedule.edit")}
            </button>
            {confirming ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void run(() => cancel({ id: row._id }))}
                onBlur={() => setConfirming(false)}
                autoFocus
                className={cn(button, "bg-destructive text-white hover:opacity-90")}
              >
                {t("schedule.unscheduleConfirm")}
              </button>
            ) : (
              <button type="button" disabled={busy} onClick={() => setConfirming(true)} className={cn(button, "text-app-text-muted hover:bg-app-field hover:text-destructive")}>
                <Trash2 className="size-3.5" strokeWidth={2.2} />
                {t("schedule.unschedule")}
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
