import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type HTMLAttributes, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode, type Ref } from "react";
import { createPortal } from "react-dom";
import { useMutation, useQuery } from "convex/react";
import { Check, Crop, Loader2, Pencil, Plus, RotateCcw, Square, Trash2 } from "lucide-react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import {
  cropPlacement,
  defaultLook,
  moveCrop,
  resizeCrop,
  squareCrop,
  withCrop,
  type CropCorner,
  EMOJI_ACCEPT,
  EMOJI_TYPES,
  fitBox,
  MAX_EMOJI_BYTES,
  MAX_EMOJI_RADIUS,
  MAX_EMOJI_SCALE,
  MIN_EMOJI_SCALE,
  normalizeEmojiName,
  splitEmoji,
  suggestEmojiName,
  type EmojiLook,
} from "../../convex/emojiRules";
import { Linkified } from "@/components/message-body";
import { Modal } from "@/components/modal";
import { useI18n } from "@/i18n/i18n-provider";
import { errorKey } from "@/lib/errors";
import { cn } from "@/lib/utils";

/** Un'emoji personalizzata come arriva dal server: `name` è il comando con cui è scritta (`:name:`). */
export interface CustomEmojiView {
  id: Id<"customEmojis">;
  name: string;
  url: string | null;
  storageId: Id<"_storage">;
  /** Ritaglio, angoli e dimensione; null = l'immagine intera, com'è. */
  look: EmojiLook | null;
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
 * Dove si mostra un'emoji: nel testo di un messaggio, da sola in un messaggio (grande, il font è già 60 px),
 * oppure in un riquadro fisso di tanti pixel (selettore, reazioni). La dimensione scelta conta solo nei messaggi.
 */
export type EmojiSize = "inline" | "jumbo" | number;

function boxFor(size: EmojiSize, scale: number): { maxW: number; maxH: number; unit: "em" | "px" } {
  if (size === "inline") return { maxW: 4 * scale, maxH: 1.4 * scale, unit: "em" };
  if (size === "jumbo") return { maxW: 3 * scale, maxH: scale, unit: "em" };
  return { maxW: size, maxH: size, unit: "px" };
}

/**
 * L'immagine di un'emoji col suo aspetto. Il ritaglio è un riquadro che lascia vedere solo una parte
 * dell'immagine intera: così funziona anche con le GIF animate, senza toccare il file.
 */
export function EmojiArt({
  url,
  look,
  size,
  alt = "",
  className,
  ref,
  ...rest
}: { url: string; look: EmojiLook | null; size: EmojiSize; alt?: string; ref?: Ref<HTMLSpanElement> } & HTMLAttributes<HTMLSpanElement>) {
  const { maxW, maxH, unit } = boxFor(size, look?.scale ?? 1);
  const len = (n: number) => `${Math.round(n * 1000) / 1000}${unit}`;
  if (!look) {
    return (
      <span ref={ref} className={cn("inline-block align-[-0.3em]", className)} {...rest}>
        <img src={url} alt={alt} draggable={false} loading="lazy" style={{ height: len(maxH), maxWidth: len(maxW) }} className="block w-auto object-contain" />
      </span>
    );
  }
  const box = fitBox(look.aspect, maxW, maxH);
  const place = cropPlacement(look.crop);
  return (
    <span
      ref={ref}
      style={{ width: len(box.w), height: len(box.h), borderRadius: len(look.radius * Math.min(box.w, box.h)) }}
      className={cn("relative inline-block overflow-hidden align-[-0.3em]", className)}
      {...rest}
    >
      <img
        src={url}
        alt={alt}
        draggable={false}
        loading="lazy"
        style={{ width: `${place.width}%`, height: `${place.height}%`, left: `${place.left}%`, top: `${place.top}%` }}
        className="absolute max-w-none"
      />
    </span>
  );
}

/**
 * Un'emoji personalizzata dentro un messaggio o una reazione. Al passaggio del mouse mostra il comando;
 * con un clic (o col clic destro, dove il clic fa già altro, come sui chip delle reazioni) si apre la scheda per copiarla.
 */
export function CustomEmoji({ emoji, size, className, clickToCopy = true }: { emoji: CustomEmojiView; size: EmojiSize; className?: string; clickToCopy?: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);
  if (!emoji.url) return <span className={className}>:{emoji.name}:</span>;
  const toggle = (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setOpen((o) => !o);
  };
  return (
    <>
      <EmojiArt
        ref={ref}
        url={emoji.url}
        look={emoji.look}
        size={size}
        alt={`:${emoji.name}:`}
        // Sui chip delle reazioni il titolo lo dà il chip (comando e chi ha reagito).
        title={clickToCopy ? `:${emoji.name}:` : undefined}
        onClick={clickToCopy ? toggle : undefined}
        onContextMenu={toggle}
        className={cn(clickToCopy && "cursor-pointer", className)}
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
      if (boxRef.current && !boxRef.current.contains(e.target as Node) && !anchor?.contains(e.target as Node)) onClose();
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
        <span className="flex size-14 shrink-0 items-center justify-center">{emoji.url && <EmojiArt url={emoji.url} look={emoji.look} size={56} />}</span>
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
      <CustomEmoji key={i} emoji={byName.get(part.name)!} size={jumbo ? "jumbo" : "inline"} />
    ),
  );
  return <>{nodes}</>;
}

/**
 * La scheda "Le mie" del selettore: le mie emoji (un clic le usa), il pulsante per aggiungerne
 * una nuova e la modalità "Gestisci" per rinominarle, ritagliarle o toglierle.
 */
export function CustomEmojiPanel({ onPick }: { onPick: (emoji: CustomEmojiView) => void }) {
  const { t } = useI18n();
  const query = useQuery(api.customEmojis.mine);
  const mine = query ?? [];
  const [hovered, setHovered] = useState<string | null>(null);
  const [managing, setManaging] = useState(false);
  const [adding, setAdding] = useState<File | null>(null);
  const [editing, setEditing] = useState<CustomEmojiView | null>(null);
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
      {adding && <AddEmojiDialog file={adding} mine={mine} onDone={() => setAdding(null)} />}
      {editing && <RestyleEmojiDialog emoji={editing} onDone={() => setEditing(null)} />}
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
              <ManageRow key={e.id} emoji={e} mine={mine} onEdit={() => setEditing(e)} />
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
                {e.url && <EmojiArt url={e.url} look={e.look} size={32} />}
              </button>
            ))}
          </div>
        )}
      </div>
      {/* Il comando dell'emoji sotto il mouse, come nel selettore delle emoji normali. */}
      {!managing && mine.length > 0 && (
        <div className="h-8 truncate border-t border-app-border px-3 font-mono text-[13px] leading-8 text-app-text-muted">{hovered ? `:${hovered}:` : ""}</div>
      )}
    </div>
  );
}

/**
 * Il dialogo dell'editor. Sta fuori dal selettore, che si chiude cliccando fuori o con Esc: fermando qui
 * clic e tasti il selettore resta aperto sotto, e Esc chiude solo il dialogo.
 */
function EditorDialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const stop = (e: { stopPropagation: () => void }) => e.stopPropagation();
  return createPortal(
    <div
      className="contents"
      onMouseDown={stop}
      onPointerDown={stop}
      onClick={stop}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape") onClose();
      }}
    >
      <Modal title={title} onClose={onClose}>
        {children}
      </Modal>
    </div>,
    document.body,
  );
}

/** Larghezza e altezza dell'immagine appena caricata; null mentre carica, "error" se non si apre. */
function useNaturalSize(src: string | null): { w: number; h: number } | "error" | null {
  const [size, setSize] = useState<{ src: string; value: { w: number; h: number } | "error" } | null>(null);
  useEffect(() => {
    if (!src) return;
    let alive = true;
    const img = new Image();
    img.onload = () => alive && setSize({ src, value: img.naturalWidth > 0 && img.naturalHeight > 0 ? { w: img.naturalWidth, h: img.naturalHeight } : "error" });
    img.onerror = () => alive && setSize({ src, value: "error" });
    img.src = src;
    return () => {
      alive = false;
    };
  }, [src]);
  return size && size.src === src ? size.value : null;
}

/** Il file scelto, come indirizzo che le immagini possono mostrare finché il dialogo è aperto. */
function useObjectUrl(file: File): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    const next = URL.createObjectURL(file);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [file]);
  return url;
}

/** L'aspetto da mostrare: quello scelto, oppure (appena si conoscono le misure dell'immagine) quello di partenza. */
function currentLook(chosen: EmojiLook | null, natural: ReturnType<typeof useNaturalSize>): EmojiLook | null {
  if (chosen) return chosen;
  return natural && natural !== "error" ? defaultLook(natural.w / natural.h) : null;
}

/** Scelta di nome e aspetto per un file appena scelto, poi caricamento e aggiunta al set. */
function AddEmojiDialog({ file, mine, onDone }: { file: File; mine: CustomEmojiView[]; onDone: () => void }) {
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
  const src = useObjectUrl(file);
  const natural = useNaturalSize(src);
  const [chosen, setChosen] = useState<EmojiLook | null>(null);
  const look = currentLook(chosen, natural);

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
      await create({ storageId, name, look: look ?? undefined });
      onDone();
    } catch (err) {
      setError(t(errorKey(err)));
      setBusy(false);
    }
  }

  return (
    <EditorDialog title={t("customEmoji.newTitle")} onClose={onDone}>
      <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-4">
        <LookEditor src={src} natural={natural} look={look} onChange={setChosen} />
        <div>
          <NameField value={name} onChange={setName} autoFocus />
          <p className="mt-1 text-xs text-app-text-dim">{t("customEmoji.nameHint")}</p>
        </div>
        {error && <p className="text-xs text-destructive">{error}</p>}
        <div className="flex justify-end gap-1.5">
          <button type="button" onClick={onDone} className={secondaryButton}>
            {t("customEmoji.cancel")}
          </button>
          <button type="submit" disabled={busy || natural === "error"} className={primaryButton}>
            {busy && <Loader2 className="size-4 animate-spin" />}
            {busy ? t("customEmoji.uploading") : t("customEmoji.save")}
          </button>
        </div>
      </form>
    </EditorDialog>
  );
}

/** Ritaglio, angoli e dimensione di un'emoji che ho già. */
function RestyleEmojiDialog({ emoji, onDone }: { emoji: CustomEmojiView; onDone: () => void }) {
  const { t } = useI18n();
  const restyle = useMutation(api.customEmojis.restyle);
  const natural = useNaturalSize(emoji.url);
  const [chosen, setChosen] = useState<EmojiLook | null>(emoji.look);
  const look = currentLook(chosen, natural);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!look) return;
    setBusy(true);
    setError(null);
    try {
      await restyle({ emojiId: emoji.id, look });
      onDone();
    } catch (err) {
      setError(t(errorKey(err)));
      setBusy(false);
    }
  }

  return (
    <EditorDialog title={t("customEmoji.editTitle", { name: emoji.name })} onClose={onDone}>
      <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-4">
        <LookEditor src={emoji.url} natural={natural} look={look} onChange={setChosen} autoFocus />
        <p className="text-xs text-app-text-dim">{t("customEmoji.editHint")}</p>
        {error && <p className="text-xs text-destructive">{error}</p>}
        <div className="flex justify-end gap-1.5">
          <button type="button" onClick={onDone} className={secondaryButton}>
            {t("customEmoji.cancel")}
          </button>
          <button type="submit" disabled={busy || !look} className={primaryButton}>
            {busy && <Loader2 className="size-4 animate-spin" />}
            {t("customEmoji.save")}
          </button>
        </div>
      </form>
    </EditorDialog>
  );
}

/** Il riquadro in cui si ritaglia l'immagine, in pixel sullo schermo. */
const STAGE_W = 240;
const STAGE_H = 220;
/** Il lato più piccolo che si può ritagliare trascinando, in frazione dell'immagine. */
const MIN_DRAG_CROP = 0.06;

/** Ritaglio (con angoli trascinabili), angoli arrotondati, dimensione e anteprima. */
function LookEditor({
  src,
  natural,
  look,
  onChange,
  autoFocus,
}: {
  src: string | null;
  natural: ReturnType<typeof useNaturalSize>;
  look: EmojiLook | null;
  onChange: (look: EmojiLook) => void;
  autoFocus?: boolean;
}) {
  const { t } = useI18n();
  if (natural === "error") return <p className="text-sm text-destructive">{t("error.invalid_image")}</p>;
  if (!src || !natural || !look) {
    return (
      <div className="flex h-[220px] items-center justify-center">
        <Loader2 className="size-6 animate-spin text-app-text-muted" />
      </div>
    );
  }
  return <LookEditorReady src={src} imageAspect={natural.w / natural.h} look={look} onChange={onChange} autoFocus={autoFocus} />;
}

function LookEditorReady({ src, imageAspect, look, onChange, autoFocus }: { src: string; imageAspect: number; look: EmojiLook; onChange: (look: EmojiLook) => void; autoFocus?: boolean }) {
  const { t } = useI18n();
  const [square, setSquare] = useState(() => Math.abs(look.aspect - 1) < 0.01);
  const setCrop = (crop: EmojiLook["crop"]) => onChange(withCrop(look, crop, imageAspect));

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-[auto_minmax(0,1fr)]">
        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-bold text-app-text-muted">{t("customEmoji.crop")}</span>
          <CropStage src={src} imageAspect={imageAspect} look={look} square={square} onCrop={setCrop} autoFocus={autoFocus} />
          <p className="max-w-[252px] text-[11px] text-app-text-dim">{t("customEmoji.cropHint")}</p>
        </div>
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              aria-pressed={square}
              onClick={() => {
                if (!square) setCrop(squareCrop(look.crop, imageAspect));
                setSquare(!square);
              }}
              className={cn(secondaryButton, "h-8 gap-1.5 border border-app-border", square && "border-app-accent-bright bg-app-accent-soft text-app-text-strong")}
            >
              <Square className="size-3.5" strokeWidth={2.2} />
              {t("customEmoji.square")}
            </button>
            <button
              type="button"
              onClick={() => {
                onChange(defaultLook(imageAspect));
                setSquare(Math.abs(imageAspect - 1) < 0.01);
              }}
              className={cn(secondaryButton, "h-8 gap-1.5 border border-app-border")}
            >
              <RotateCcw className="size-3.5" strokeWidth={2.2} />
              {t("customEmoji.reset")}
            </button>
          </div>
          <Slider
            label={t("customEmoji.radius")}
            value={Math.round(look.radius * 100)}
            min={0}
            max={MAX_EMOJI_RADIUS * 100}
            step={1}
            format={(v) => `${v}%`}
            onChange={(v) => onChange({ ...look, radius: v / 100 })}
          />
          <Slider
            label={t("customEmoji.size")}
            value={Math.round(look.scale * 100)}
            min={MIN_EMOJI_SCALE * 100}
            max={MAX_EMOJI_SCALE * 100}
            step={10}
            format={(v) => `${v}%`}
            onChange={(v) => onChange({ ...look, scale: v / 100 })}
          />
        </div>
      </div>
      <LookPreview src={src} look={look} />
    </div>
  );
}

function Slider({ label, value, min, max, step, format, onChange }: { label: string; value: number; min: number; max: number; step: number; format: (v: number) => string; onChange: (v: number) => void }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="flex items-baseline justify-between text-xs font-bold text-app-text-muted">
        {label}
        <span className="font-mono font-semibold text-app-text">{format(value)}</span>
      </span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="h-2 w-full cursor-pointer accent-app-accent" />
    </label>
  );
}

/**
 * L'immagine intera con il riquadro del ritaglio sopra: il resto è scurito, il riquadro ha già gli angoli scelti.
 * Si sposta trascinandolo (o con le frecce), si ridimensiona dagli angoli.
 */
function CropStage({
  src,
  imageAspect,
  look,
  square,
  onCrop,
  autoFocus,
}: {
  src: string;
  imageAspect: number;
  look: EmojiLook;
  square: boolean;
  onCrop: (crop: EmojiLook["crop"]) => void;
  autoFocus?: boolean;
}) {
  const { t } = useI18n();
  const stage = fitBox(imageAspect, STAGE_W, STAGE_H);
  const drag = useRef<{ corner: CropCorner | null; x: number; y: number; crop: EmojiLook["crop"] } | null>(null);
  const { crop } = look;
  const frame = { left: crop.x * stage.w, top: crop.y * stage.h, width: crop.w * stage.w, height: crop.h * stage.h };

  function start(e: ReactPointerEvent, corner: CropCorner | null) {
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { corner, x: e.clientX, y: e.clientY, crop };
  }

  function move(e: ReactPointerEvent) {
    const d = drag.current;
    if (!d) return;
    const dx = (e.clientX - d.x) / stage.w;
    const dy = (e.clientY - d.y) / stage.h;
    onCrop(d.corner ? resizeCrop(d.crop, d.corner, dx, dy, imageAspect, square, MIN_DRAG_CROP) : moveCrop(d.crop, dx, dy));
  }

  function onKey(e: ReactKeyboardEvent<HTMLDivElement>) {
    const step = e.shiftKey ? 0.05 : 0.01;
    const deltas: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const delta = deltas[e.key];
    if (!delta) return;
    e.preventDefault();
    onCrop(moveCrop(crop, delta[0], delta[1]));
  }

  const corners: { corner: CropCorner; className: string }[] = [
    { corner: "nw", className: "-left-1.5 -top-1.5 cursor-nwse-resize" },
    { corner: "ne", className: "-right-1.5 -top-1.5 cursor-nesw-resize" },
    { corner: "sw", className: "-bottom-1.5 -left-1.5 cursor-nesw-resize" },
    { corner: "se", className: "-right-1.5 -bottom-1.5 cursor-nwse-resize" },
  ];

  const radius = look.radius * Math.min(frame.width, frame.height);

  // Due strati: sotto, l'immagine col resto scurito (tagliato al bordo dell'immagine); sopra, il riquadro
  // con le maniglie, che possono sporgere dal bordo e restano visibili grazie al margine attorno.
  return (
    <div className="relative touch-none p-1.5 select-none" style={{ width: stage.w + 12, height: stage.h + 12 }}>
      <div
        className="relative size-full overflow-hidden bg-app-panel"
        style={{
          // Scacchiera: si vede dove l'immagine è trasparente.
          backgroundImage: "conic-gradient(var(--app-field) 25%, transparent 0 50%, var(--app-field) 0 75%, transparent 0)",
          backgroundSize: "16px 16px",
        }}
      >
        <img src={src} alt="" draggable={false} className="pointer-events-none absolute inset-0 size-full max-w-none" />
        <div className="pointer-events-none absolute" style={{ ...frame, borderRadius: radius, boxShadow: "0 0 0 9999px rgb(0 0 0 / 0.55)" }} />
      </div>
      <div
        role="slider"
        tabIndex={0}
        autoFocus={autoFocus}
        aria-label={t("customEmoji.crop")}
        aria-valuetext={`${Math.round(crop.x * 100)}%, ${Math.round(crop.y * 100)}% · ${Math.round(crop.w * 100)}% × ${Math.round(crop.h * 100)}%`}
        onPointerDown={(e) => start(e, null)}
        onPointerMove={move}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
        onKeyDown={onKey}
        style={{ left: frame.left + 6, top: frame.top + 6, width: frame.width, height: frame.height, borderRadius: radius }}
        className="absolute cursor-move outline-2 outline-white focus-visible:outline-app-accent-bright"
      >
        {corners.map(({ corner, className }) => (
          <span
            key={corner}
            onPointerDown={(e) => start(e, corner)}
            className={cn("absolute size-3 rounded-[3px] border border-black/40 bg-white shadow", className)}
          />
        ))}
      </div>
    </div>
  );
}

/** Come apparirà l'emoji: da sola in un messaggio (grande) e dentro una frase. */
function LookPreview({ src, look }: { src: string; look: EmojiLook }) {
  const { t } = useI18n();
  const [before, after = ""] = t("customEmoji.previewText").split("{emoji}");
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs font-bold text-app-text-muted">{t("customEmoji.preview")}</span>
      <div className="flex flex-col gap-3 rounded-xl border border-app-border bg-app-bg p-3">
        <div>
          <div className="mb-1 text-[11px] font-semibold text-app-text-dim">{t("customEmoji.previewAlone")}</div>
          {/* Alta quanto l'emoji più grande, così trascinando la dimensione il dialogo non salta. */}
          <p className="flex h-[124px] items-center overflow-hidden text-[60px] leading-none">
            <EmojiArt url={src} look={look} size="jumbo" />
          </p>
        </div>
        <div>
          <div className="mb-1 text-[11px] font-semibold text-app-text-dim">{t("customEmoji.previewInline")}</div>
          <p className="text-[15px] leading-normal break-words text-app-text">
            {before}
            <EmojiArt url={src} look={look} size="inline" />
            {after}
          </p>
        </div>
      </div>
    </div>
  );
}

/** Una riga della modalità "Gestisci": rinomina (salva con Invio o uscendo dal campo), ritaglia o togli. */
function ManageRow({ emoji, mine, onEdit }: { emoji: CustomEmojiView; mine: CustomEmojiView[]; onEdit: () => void }) {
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
        <span className="flex size-9 shrink-0 items-center justify-center">{emoji.url && <EmojiArt url={emoji.url} look={emoji.look} size={32} />}</span>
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
        {emoji.url && (
          <button
            type="button"
            aria-label={t("customEmoji.edit")}
            title={t("customEmoji.edit")}
            onClick={onEdit}
            className="flex size-8 shrink-0 items-center justify-center rounded-md text-app-text-muted hover:bg-app-field hover:text-app-text"
          >
            <Crop className="size-4" strokeWidth={1.9} />
          </button>
        )}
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
