import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type MouseEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useMutation, useQuery } from "convex/react";
import { Check, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { EMOJI_ACCEPT, EMOJI_TYPES, MAX_EMOJI_BYTES, normalizeEmojiName, splitEmoji, suggestEmojiName } from "../../convex/emojiRules";
import { Linkified } from "@/components/message-body";
import { useI18n } from "@/i18n/i18n-provider";
import { errorKey } from "@/lib/errors";
import { cn } from "@/lib/utils";

/** Un'emoji personalizzata come arriva dal server: `name` è il comando con cui è scritta (`:name:`). */
export interface CustomEmojiView {
  id: Id<"customEmojis">;
  name: string;
  url: string | null;
  storageId: Id<"_storage">;
}

/** Il mio set di emoji (vuoto mentre carica). */
export function useMyEmojis(): CustomEmojiView[] {
  return useQuery(api.customEmojis.mine) ?? [];
}

const fieldClass =
  "h-9 w-full rounded-[calc(10px*var(--radius-scale))] border border-app-border bg-app-field px-2.5 font-mono text-sm text-app-text outline-none placeholder:text-app-text-dim focus:border-app-accent-bright";
const primaryButton =
  "inline-flex h-9 items-center justify-center gap-1.5 rounded-[calc(10px*var(--radius-scale))] bg-app-accent px-3 text-sm font-bold text-app-accent-fg hover:opacity-90 disabled:opacity-50";
const secondaryButton =
  "inline-flex h-9 items-center justify-center rounded-[calc(10px*var(--radius-scale))] px-3 text-sm font-semibold text-app-text-muted hover:bg-app-field hover:text-app-text";

/** Campo del comando: i due punti attorno sono fissi, si scrive solo il nome. */
function NameField({ value, onChange, autoFocus }: { value: string; onChange: (v: string) => void; autoFocus?: boolean }) {
  const { t } = useI18n();
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-bold text-app-text-muted">{t("customEmoji.name")}</span>
      <span className="relative flex items-center">
        <span className="pointer-events-none absolute left-2.5 font-mono text-sm text-app-text-dim">:</span>
        <input
          value={value}
          onChange={(e) => onChange(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "_").slice(0, 32))}
          autoFocus={autoFocus}
          autoComplete="off"
          spellCheck={false}
          maxLength={32}
          className={cn(fieldClass, "px-5")}
        />
        <span className="pointer-events-none absolute right-2.5 font-mono text-sm text-app-text-dim">:</span>
      </span>
    </label>
  );
}

/** L'errore da mostrare se il nome non va bene (non valido o già nel mio set), altrimenti null. */
function useNameProblem(mine: CustomEmojiView[]) {
  const { t } = useI18n();
  return (raw: string, except?: Id<"customEmojis">): string | null => {
    const name = normalizeEmojiName(raw);
    if (!name) return t("error.invalid_emoji_name");
    if (mine.some((e) => e.name === name && e.id !== except)) return t("error.emoji_name_taken");
    return null;
  };
}

/**
 * Un'emoji personalizzata dentro un messaggio o una reazione. Al passaggio del mouse mostra il comando;
 * con un clic (o col clic destro, dove il clic fa già altro, come sui chip delle reazioni) si apre la scheda per copiarla.
 */
export function CustomEmoji({ emoji, className, clickToCopy = true }: { emoji: CustomEmojiView; className?: string; clickToCopy?: boolean }) {
  const ref = useRef<HTMLImageElement>(null);
  const [open, setOpen] = useState(false);
  if (!emoji.url) return <span className={className}>:{emoji.name}:</span>;
  const toggle = (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setOpen((o) => !o);
  };
  return (
    <>
      <img
        ref={ref}
        src={emoji.url}
        alt={`:${emoji.name}:`}
        // Sui chip delle reazioni il titolo lo dà il chip (comando e chi ha reagito).
        title={clickToCopy ? `:${emoji.name}:` : undefined}
        draggable={false}
        loading="lazy"
        onClick={clickToCopy ? toggle : undefined}
        onContextMenu={toggle}
        className={cn("inline-block object-contain align-[-0.3em]", clickToCopy && "cursor-pointer", className)}
      />
      {open && <CopyEmojiCard emoji={emoji} anchor={ref.current} onClose={() => setOpen(false)} />}
    </>
  );
}

/** La scheda che si apre cliccando un'emoji: anteprima, comando e "Aggiungi alle mie emoji" col nome scelto. */
function CopyEmojiCard({ emoji, anchor, onClose }: { emoji: CustomEmojiView; anchor: HTMLElement | null; onClose: () => void }) {
  const { t } = useI18n();
  const mine = useQuery(api.customEmojis.mine);
  const copy = useMutation(api.customEmojis.copy);
  const nameProblem = useNameProblem(mine ?? []);
  const [name, setName] = useState(emoji.name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  // Sotto l'emoji, oppure sopra se sotto non c'è spazio; sempre dentro la finestra.
  useLayoutEffect(() => {
    const box = boxRef.current;
    if (!anchor || !box) return;
    const a = anchor.getBoundingClientRect();
    const w = box.offsetWidth;
    const h = box.offsetHeight;
    const left = Math.min(Math.max(8, a.left + a.width / 2 - w / 2), window.innerWidth - w - 8);
    const top = a.bottom + 6 + h > window.innerHeight - 8 ? Math.max(8, a.top - 6 - h) : a.bottom + 6;
    setPos({ left, top });
  }, [anchor, mine, done]);

  useEffect(() => {
    const onDown = (e: globalThis.MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node) && e.target !== anchor) onClose();
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [anchor, onClose]);

  const owned = mine?.find((e) => e.storageId === emoji.storageId);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const problem = nameProblem(name);
    if (problem) return setError(problem);
    setBusy(true);
    setError(null);
    try {
      await copy({ emojiId: emoji.id, name });
      setDone(true);
    } catch (err) {
      setError(t(errorKey(err)));
    } finally {
      setBusy(false);
    }
  }

  return createPortal(
    <div
      ref={boxRef}
      role="dialog"
      aria-label={`:${emoji.name}:`}
      onClick={(e) => e.stopPropagation()}
      style={pos ?? { left: -9999, top: -9999 }}
      className="fixed z-50 w-[260px] rounded-2xl border border-app-border-strong bg-app-panel p-3 text-app-text shadow-2xl"
    >
      <div className="flex items-center gap-3">
        <img src={emoji.url ?? undefined} alt="" className="size-14 shrink-0 object-contain" />
        <div className="min-w-0">
          <div className="truncate font-mono text-sm font-bold text-app-text-strong">:{emoji.name}:</div>
          {owned && (
            <div className="mt-0.5 text-xs text-app-text-muted">
              {done ? t("customEmoji.copied") : owned.id === emoji.id ? t("customEmoji.yours") : t("customEmoji.alreadyMine", { name: owned.name })}
            </div>
          )}
        </div>
      </div>
      {!owned && mine && (
        <form onSubmit={(e) => void submit(e)} className="mt-3 flex flex-col gap-2">
          <NameField value={name} onChange={setName} />
          <p className="text-[11px] text-app-text-dim">{t("customEmoji.copyHint")}</p>
          {error && <p className="text-xs text-destructive">{error}</p>}
          <button type="submit" disabled={busy} className={primaryButton}>
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" strokeWidth={2.4} />}
            {t("customEmoji.copy")}
          </button>
        </form>
      )}
    </div>,
    document.body,
  );
}

/** Testo con link cliccabili e, al posto dei comandi `:nome:` conosciuti, le immagini delle emoji. */
export function RichText({ text, emojis, jumbo }: { text: string; emojis?: CustomEmojiView[]; jumbo?: boolean }) {
  if (!emojis || emojis.length === 0) return <Linkified text={text} />;
  const byName = new Map(emojis.map((e) => [e.name, e]));
  const nodes: ReactNode[] = splitEmoji(text, (name) => byName.has(name)).map((part, i) =>
    part.type === "text" ? (
      <Linkified key={i} text={part.text} />
    ) : (
      <CustomEmoji key={i} emoji={byName.get(part.name)!} className={jumbo ? "h-[1em] w-auto max-w-[3em]" : "h-[1.4em] w-auto max-w-[4em]"} />
    ),
  );
  return <>{nodes}</>;
}

/**
 * La scheda "Le mie" del selettore: le mie emoji (un clic le usa), il pulsante per aggiungerne
 * una nuova e la modalità "Gestisci" per rinominarle o toglierle.
 */
export function CustomEmojiPanel({ onPick }: { onPick: (emoji: CustomEmojiView) => void }) {
  const { t } = useI18n();
  const query = useQuery(api.customEmojis.mine);
  const mine = query ?? [];
  const [hovered, setHovered] = useState<string | null>(null);
  const [managing, setManaging] = useState(false);
  const [adding, setAdding] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  function chooseFile(file: File | undefined) {
    if (!file) return;
    if (!EMOJI_TYPES.includes(file.type)) return setError(t("customEmoji.fileType"));
    if (file.size > MAX_EMOJI_BYTES) return setError(t("customEmoji.fileTooLarge"));
    setError(null);
    setAdding(file);
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <input
        ref={fileRef}
        type="file"
        accept={EMOJI_ACCEPT}
        className="hidden"
        onChange={(e) => {
          chooseFile(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {adding ? (
        <AddEmojiForm file={adding} mine={mine} onDone={() => setAdding(null)} />
      ) : (
        <>
          <div className="flex items-center gap-1.5 border-b border-app-border p-2">
            <button type="button" onClick={() => fileRef.current?.click()} className={cn(primaryButton, "h-8 flex-1")}>
              <Plus className="size-4" strokeWidth={2.4} />
              {t("customEmoji.add")}
            </button>
            {mine.length > 0 && (
              <button type="button" onClick={() => setManaging((m) => !m)} aria-pressed={managing} className={cn(secondaryButton, "h-8", managing && "bg-app-field text-app-text")}>
                {managing ? <Check className="mr-1 size-4" /> : <Pencil className="mr-1 size-3.5" />}
                {managing ? t("customEmoji.done") : t("customEmoji.manage")}
              </button>
            )}
          </div>
          {error && <p className="px-3 pt-2 text-xs text-destructive">{error}</p>}
          <div className="min-h-0 flex-1 overflow-y-auto p-2">
            {query === undefined ? (
              <p className="p-2 text-sm text-app-text-muted">{t("common.loading")}</p>
            ) : mine.length === 0 ? (
              <p className="p-2 text-sm text-app-text-muted">{t("customEmoji.empty")}</p>
            ) : managing ? (
              <div className="flex flex-col gap-1">
                {mine.map((e) => (
                  <ManageRow key={e.id} emoji={e} mine={mine} />
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-[repeat(auto-fill,minmax(44px,1fr))] gap-1">
                {mine.map((e) => (
                  <button
                    key={e.id}
                    type="button"
                    title={`:${e.name}:`}
                    aria-label={`:${e.name}:`}
                    onClick={() => onPick(e)}
                    onMouseEnter={() => setHovered(e.name)}
                    onMouseLeave={() => setHovered(null)}
                    onFocus={() => setHovered(e.name)}
                    onBlur={() => setHovered(null)}
                    className="flex aspect-square items-center justify-center rounded-lg p-1 hover:bg-app-field focus-visible:bg-app-field"
                  >
                    {e.url && <img src={e.url} alt="" loading="lazy" className="max-h-full max-w-full object-contain" />}
                  </button>
                ))}
              </div>
            )}
          </div>
          {/* Il comando dell'emoji sotto il mouse, come nel selettore delle emoji normali. */}
          {!managing && mine.length > 0 && (
            <div className="h-8 truncate border-t border-app-border px-3 font-mono text-[13px] leading-8 text-app-text-muted">{hovered ? `:${hovered}:` : ""}</div>
          )}
        </>
      )}
    </div>
  );
}

/** Anteprima del file scelto e nome del comando, poi caricamento e aggiunta al set. */
function AddEmojiForm({ file, mine, onDone }: { file: File; mine: CustomEmojiView[]; onDone: () => void }) {
  const { t } = useI18n();
  const generateUploadUrl = useMutation(api.customEmojis.generateUploadUrl);
  const create = useMutation(api.customEmojis.create);
  const nameProblem = useNameProblem(mine);
  const [name, setName] = useState(() => {
    const base = suggestEmojiName(file.name);
    let candidate = base;
    for (let i = 2; mine.some((e) => e.name === candidate); i++) candidate = `${base.slice(0, 29)}_${i}`;
    return candidate;
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview] = useState(() => URL.createObjectURL(file));
  useEffect(() => () => URL.revokeObjectURL(preview), [preview]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const problem = nameProblem(name);
    if (problem) return setError(problem);
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(await generateUploadUrl(), { method: "POST", headers: { "Content-Type": file.type }, body: file });
      if (!response.ok) throw new Error(`upload ${response.status}`);
      const { storageId } = (await response.json()) as { storageId: Id<"_storage"> };
      await create({ storageId, name });
      onDone();
    } catch (err) {
      setError(t(errorKey(err)));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-3 p-3">
      <div className="flex items-center gap-3">
        <div className="flex size-16 shrink-0 items-center justify-center rounded-xl bg-app-field p-1.5">
          <img src={preview} alt="" className="max-h-full max-w-full object-contain" />
        </div>
        <p className="text-xs text-app-text-muted">{t("customEmoji.nameHint")}</p>
      </div>
      <NameField value={name} onChange={setName} autoFocus />
      {error && <p className="text-xs text-destructive">{error}</p>}
      <div className="flex justify-end gap-1.5">
        <button type="button" onClick={onDone} className={secondaryButton}>
          {t("customEmoji.cancel")}
        </button>
        <button type="submit" disabled={busy} className={primaryButton}>
          {busy && <Loader2 className="size-4 animate-spin" />}
          {busy ? t("customEmoji.uploading") : t("customEmoji.save")}
        </button>
      </div>
    </form>
  );
}

/** Una riga della modalità "Gestisci": rinomina (salva con Invio o uscendo dal campo) o togli. */
function ManageRow({ emoji, mine }: { emoji: CustomEmojiView; mine: CustomEmojiView[] }) {
  const { t } = useI18n();
  const rename = useMutation(api.customEmojis.rename);
  const remove = useMutation(api.customEmojis.remove);
  const nameProblem = useNameProblem(mine);
  const [name, setName] = useState(emoji.name);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  useEffect(() => setName(emoji.name), [emoji.name]);

  async function save() {
    if (name === emoji.name) return setError(null);
    const problem = nameProblem(name, emoji.id);
    if (problem) return setError(problem);
    try {
      await rename({ emojiId: emoji.id, name });
      setError(null);
    } catch (err) {
      setError(t(errorKey(err)));
    }
  }

  return (
    <div className="rounded-lg px-1 py-1 hover:bg-app-field/50">
      <div className="flex items-center gap-2">
        <span className="flex size-9 shrink-0 items-center justify-center">
          {emoji.url && <img src={emoji.url} alt="" className="max-h-full max-w-full object-contain" />}
        </span>
        <form
          className="relative flex min-w-0 flex-1 items-center"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <span className="pointer-events-none absolute left-2 font-mono text-sm text-app-text-dim">:</span>
          <input
            value={name}
            aria-label={t("customEmoji.name")}
            onChange={(e) => setName(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "_").slice(0, 32))}
            onBlur={() => void save()}
            autoComplete="off"
            spellCheck={false}
            className={cn(fieldClass, "h-8 px-4")}
          />
          <span className="pointer-events-none absolute right-2 font-mono text-sm text-app-text-dim">:</span>
        </form>
        {confirming ? (
          <button type="button" onClick={() => void remove({ emojiId: emoji.id })} onBlur={() => setConfirming(false)} autoFocus className="h-8 shrink-0 rounded-md bg-destructive px-2 text-xs font-bold text-white hover:opacity-90">
            {t("chat.deleteConfirm")}
          </button>
        ) : (
          <button
            type="button"
            aria-label={t("customEmoji.delete")}
            title={t("customEmoji.delete")}
            onClick={() => setConfirming(true)}
            className="flex size-8 shrink-0 items-center justify-center rounded-md text-app-text-muted hover:bg-app-field hover:text-destructive"
          >
            <Trash2 className="size-4" strokeWidth={1.9} />
          </button>
        )}
      </div>
      {error && <p className="mt-1 pl-11 text-xs text-destructive">{error}</p>}
    </div>
  );
}
