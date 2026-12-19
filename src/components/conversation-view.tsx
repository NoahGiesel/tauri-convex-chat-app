import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { insertAtTop, useAction, useMutation, usePaginatedQuery, useQuery } from "convex/react";
import type { OptimisticLocalStore } from "convex/browser";
import { PingIndicator } from "@/components/ping-indicator";
import { ArrowDown, Ban, Clock, FileText, Film, Images, Loader2, Maximize2, Paperclip, Pin, Send, Smile, Sparkles, X } from "lucide-react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { Avatar } from "@/components/avatar";
import { useMyEmojis } from "@/components/custom-emoji";
import { EmojiGifPicker, type PickerTab } from "@/components/emoji-gif-picker";
import { emojiNamesIn } from "../../convex/emojiRules";
import { MediaLightbox, type LightboxItem } from "@/components/media-lightbox";
import { GameCard } from "@/components/game-card";
import { CoroCard } from "@/components/coro-card";
import { QuizCard } from "@/components/quiz-card";
import { WordleDuelCard } from "@/components/wordle/duel-card";
import { WordleRunPanel } from "@/components/wordle/run-panel";
import { useDockedRun } from "@/lib/wordle-dock";
import { WordleResultLine } from "@/components/wordle/result-line";
import { WordleSetupPopover } from "@/components/wordle/setup-popover";
import { GeoDuelCard } from "@/components/geo/duel-card";
import { GeoResultLine } from "@/components/geo/result-line";
import { GeoSetupPopover } from "@/components/geo/setup-popover";
import { CalcioPicker } from "@/components/team-pins/calcio-picker";
import { MatchDayPicker } from "@/components/team-pins/match-day-picker";
import { TeamPinRow } from "@/components/team-pins/pin-row";
import { SystemLine } from "@/components/team-pins/system-line";
import { EmbedPlayer, LinkPreview, usePreviewedLinks } from "@/components/link-preview";
import { embedFor, htmlEmbed } from "@/lib/embeds";
import { MediaLibrary, type LibraryTab } from "@/components/media-library";
import { InfoSidebar } from "@/components/info-sidebar";
import { ProfileModal } from "@/components/profile-modal";
import { MinimizableMedia } from "@/components/minimizable-media";
import { AskCard } from "@/components/ask-card";
import { SummaryCard } from "@/components/summary-card";
import { MessageEditor } from "@/components/message-editor";
import { Markdown, MessageBody, isEditableStyle } from "@/components/message-body";
import { ReactionChips, ReactionToolbar } from "@/components/message-reactions";
import { ReplyBlock, ReplyComposerBar, replyRefOf, type ReplyRef } from "@/components/reply-quote";
import { ScheduledBadge, SchedulePopover } from "@/components/scheduled-messages";
import type { MessageKey } from "@/i18n/en";
import { useI18n } from "@/i18n/i18n-provider";
import { useDrawerSlot } from "@/hooks/use-drawer-slot";
import { useMembersLastSeen, usePresence } from "@/lib/presence";
import { errorKey } from "@/lib/errors";
import { fetchGifs } from "@/lib/giphy";
import { compressImage } from "@/lib/image-compress";
import { dayLabel } from "@/lib/day-label";
import { splitLinks } from "@/lib/links";
import { stripPreviewedLinks } from "@/lib/link-strip";
import { uploadFile } from "@/lib/media-upload";
import { openLink } from "@/lib/links";
import { classifyMedia, MEDIA_ACCEPT, normalizeMime } from "../../convex/mediaRules";
import { cn } from "@/lib/utils";
import { COMMANDS, DIRECT_ONLY, splitCommand } from "@/lib/commands";

const PAGE_SIZE = 30;
const NEAR_BOTTOM_PX = 80;
const SAME_BLOCK_MS = 5 * 60 * 1000;

type TextStyle = "me" | "code" | "pre" | "spoiler" | "quote";
const MAX_ATTACHMENTS = 10;
interface PendingFile {
  id: string;
  file: File;
  previewUrl: string | null;
}
const TEXT_STYLES: readonly string[] = ["me", "code", "pre", "spoiler", "quote"];

/** "1,2 MB" o "340 KB", per la scheda di un documento. */
function formatSize(bytes: number, locale: string): string {
  const mb = bytes / (1024 * 1024);
  const n = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  return mb >= 1 ? `${n.format(mb)} MB` : `${n.format(Math.max(1, Math.round(bytes / 1024)))} KB`;
}

/** I link del messaggio che hanno un'anteprima (al massimo due). */
function previewLinks(body: string): string[] {
  return [...new Set(splitLinks(body).flatMap((p) => (p.type === "link" ? [p.href] : [])))].slice(0, 2);
}

/** Il messaggio è solo il link di un video o di una canzone: il testo si nasconde, basta il player. */
function isOnlyEmbed(body: string): boolean {
  const parts = splitLinks(body).filter((p) => p.type === "link" || p.text.trim() !== "");
  return parts.length === 1 && parts[0].type === "link" && !!embedFor(parts[0].href);
}

/** Immagini che hanno già fatto il bagliore: una volta sola, anche se la chat si riapre o la riga si rimonta. */
const bloomed = new Set<string>();

/**
 * Immagine in chat. Con `bloom`, la prima volta che si carica fa un bagliore leggero (luce, alone e un riflesso
 * che la attraversa); vedi .image-bloom in index.css.
 */
function ChatImage({
  url,
  name,
  bloom,
  onLoad,
  onClick,
  frameClassName,
  className,
}: {
  url: string;
  name: string;
  bloom: boolean;
  onLoad: () => void;
  onClick: () => void;
  frameClassName: string;
  className: string;
}) {
  const [shine, setShine] = useState(false);
  return (
    <div
      className={cn(frameClassName, shine && "image-bloom")}
      onAnimationEnd={(e) => {
        if (e.target === e.currentTarget && e.animationName === "image-bloom-glow") setShine(false);
      }}
    >
      <span className="image-bloom-surface relative block overflow-hidden rounded-lg">
        <img
          src={url}
          alt={name}
          loading="lazy"
          onLoad={() => {
            onLoad();
            if (bloom && !bloomed.has(url)) {
              bloomed.add(url);
              setShine(true);
            }
          }}
          onClick={onClick}
          className={className}
        />
      </span>
    </div>
  );
}

/** Il messaggio è un solo link: se ha la card, il testo sparisce (vedi PreviewAwareBody). */
function isOnlyLink(body: string): boolean {
  const parts = splitLinks(body).filter((p) => p.type === "link" || p.text.trim() !== "");
  return parts.length === 1 && parts[0].type === "link";
}

/**
 * Testo di un messaggio senza i link in testa e in coda che hanno già la card sotto (stripLinks),
 * così link e anteprima sono una cosa sola. Se il testo resta vuoto non si mostra niente.
 */
function PreviewAwareBody({ body, stripLinks, children }: { body: string; stripLinks: boolean; children: (body: string) => ReactNode }) {
  const previewed = usePreviewedLinks(stripLinks ? previewLinks(body) : []);
  const text = stripLinks ? stripPreviewedLinks(body, previewed) : body;
  return text === "" ? null : <>{children(text)}</>;
}

/** Il primo link che si riproduce in chat (YouTube o Spotify): il suo riquadro ospita il bottone del riassunto. */
function firstEmbedLink(body: string): string | undefined {
  return previewLinks(body).find((href) => embedFor(href));
}

/**
 * `showHeader`: barra con nome e stato in cima (serve nelle finestre staccate, che non hanno le schede);
 * nella finestra principale nome e stato stanno già nella scheda, e il pulsante Media è sovrapposto alla lista.
 */
export function ConversationView({
  conversationId,
  showHeader = false,
  onOpenPreferences,
  infoPanel,
}: {
  conversationId: Id<"conversations">;
  showHeader?: boolean;
  onOpenPreferences?: () => void;
  /** Il pannello a destra con informazioni e media (aperto dalla foto nella scheda); assente = chiuso. */
  infoPanel?: { onClose: () => void; onGroupInfo: () => void } | null;
}) {
  const { t, locale, language } = useI18n();
  const presence = usePresence();
  const [profileId, setProfileId] = useState<Id<"profiles"> | null>(null);
  const typingRows = useQuery(api.typing.list, { conversationId });
  const pingTyping = useMutation(api.typing.ping);
  const lastPing = useRef(0);
  // Le immagini arrivate dopo l'apertura della chat fanno il bagliore (vedi ChatImage); quelle già in cronologia no.
  // 10 s di margine per l'orologio del server, che può essere un po' indietro rispetto a questo computer.
  const openedAt = useMemo(() => Date.now() - 10_000, [conversationId]);
  const [tick, setTick] = useState(() => Date.now());
  const typingNames = (typingRows ?? []).filter((r) => r.until > tick).map((r) => r.name);
  useEffect(() => {
    if (!typingRows || typingRows.length === 0) return;
    const id = setInterval(() => setTick(Date.now()), 1000);
    setTick(Date.now());
    return () => clearInterval(id);
  }, [typingRows]);
  const info = useQuery(api.conversations.get, { conversationId });
  const lastSeenByProfile = useMembersLastSeen(conversationId);
  const { results, status, loadMore } = usePaginatedQuery(
    api.messages.list,
    { conversationId },
    { initialNumItems: PAGE_SIZE },
  );
  // Aggiornamento ottimistico: il messaggio compare subito nella lista e viene sostituito da quello vero
  // appena il server risponde (se il server lo rifiuta sparisce da solo e il testo torna nel campo).
  const myProfile = useQuery(api.users.me);
  const myEmojis = useMyEmojis();
  const showOptimistically = (
    store: OptimisticLocalStore,
    kind: "text" | "gif",
    body: string,
    style: "me" | "code" | "pre" | "spoiler" | "quote" | null,
    gifQuery: string | null,
    replyId: Id<"messages"> | undefined,
  ) => {
    if (!myProfile) return;
    insertAtTop({
      paginatedQuery: api.messages.list,
      argsToMatch: { conversationId },
      localQueryStore: store,
      item: {
        _id: crypto.randomUUID() as Id<"messages">, // provvisorio: gli id veri non contengono "-"
        _creationTime: Date.now(),
        kind,
        body,
        authorId: myProfile._id,
        authorName: myProfile.name,
        authorAvatarIndex: myProfile.avatarIndex,
        authorAvatarUrl: myProfile.avatarUrl,
        mine: true,
        reactions: [],
        // Le stesse emoji che il server risolverà dal mio set.
        emojis: kind === "text" ? emojiNamesIn(body).flatMap((name) => myEmojis.filter((e) => e.name === name)) : [],
        editedAt: null,
        style,
        gifQuery,
        gameId: null,
        quizId: null,
        wordleDuelId: null,
        geoDuelId: null,
        replyTo: replyId && replyingTo?.id === replyId ? replyingTo : null,
        coroId: null,
        system: null,
        summarizable: false,
        summaryBlocked: null,
        summarized: false,
        summaryOf: null,
        summarySource: null,
        askStatus: null,
        askCommand: null,
        summaryStatus: null,
        attachments: [],
      },
    });
  };
  const sendMessage = useMutation(api.messages.send).withOptimisticUpdate((store, args) =>
    showOptimistically(store, "text", args.body.trim(), args.style ?? null, null, args.replyTo),
  );
  const sendGif = useMutation(api.messages.sendGif).withOptimisticUpdate((store, args) =>
    showOptimistically(store, "gif", args.url, null, args.query?.trim() || null, args.replyTo),
  );
  const scheduleMessage = useMutation(api.messages.schedule);
  const scheduledCount = useQuery(api.messages.listScheduled, { conversationId })?.length ?? 0;
  const [scheduling, setScheduling] = useState(false);
  const createUpload = useAction(api.media.createUpload);
  const sendAttachments = useMutation(api.messages.sendAttachments);
  const [upload, setUpload] = useState<{ name: string; percent: number } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [lightbox, setLightbox] = useState<LightboxItem | null>(null);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [libraryTab, setLibraryTab] = useState<LibraryTab>("media");
  const openLibrary = (tab: LibraryTab) => {
    setLibraryTab(tab);
    setLibraryOpen(true);
  };
  // Il drawer della partita vive accanto alla colonna della chat, che si restringe; la fila dei chip resta fuori.
  const { rowRef: chatRowRef, attachSlot, drawerSlot } = useDrawerSlot();
  const [toastSlot, setToastSlot] = useState<HTMLDivElement | null>(null);
  // La colonna della chat è nascosta (display:none) con Impostazioni o libreria media aperte: allora ha misura zero.
  const [toastVisible, setToastVisible] = useState(false);
  useEffect(() => {
    if (!toastSlot) return;
    const observer = new ResizeObserver(() => setToastVisible(toastSlot.offsetWidth > 0 && toastSlot.offsetHeight > 0));
    observer.observe(toastSlot);
    return () => observer.disconnect();
  }, [toastSlot]);
  // Un'anteprima che compare cambia l'altezza: se eri in fondo alla chat, resti in fondo.
  const keepBottom = useCallback(() => {
    if (stickToBottom.current && scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, []);
  const startGame = useMutation(api.games.start);
  const startQuiz = useMutation(api.quizzes.start);
  const startCoro = useMutation(api.coro.start);
  const startWordle = useMutation(api.wordleDuels.start);
  const [wordleSetup, setWordleSetup] = useState(false);
  const startGeo = useMutation(api.geoDuels.start);
  const [geoSetup, setGeoSetup] = useState(false);
  /** Il testo di `/calcio` mentre il picker delle squadre è aperto; null se è chiuso. */
  const [calcioText, setCalcioText] = useState<string | null>(null);
  /** Vero mentre la lista delle partite di `/partite` è aperta. */
  const [matchDayOpen, setMatchDayOpen] = useState(false);
  const rollDice = useMutation(api.messages.roll);
  const flipCoin = useMutation(api.messages.flip);
  const [picked, setPicked] = useState({ prefix: "", index: 0 });
  const editMessage = useMutation(api.messages.edit);
  const removeMessage = useMutation(api.messages.remove);
  const pins = useQuery(api.pins.list, { conversationId });
  // Con delle squadre pinnate il pulsante dei media sta all'inizio della loro fila, non sopra i messaggi.
  const teamPins = useQuery(api.teamPins.list, { conversationId });
  const matchPins = useQuery(api.matchPins.list, { conversationId });
  const dockedRun = useDockedRun(conversationId);
  const pinMessage = useMutation(api.pins.pin);
  const unpinMessage = useMutation(api.pins.unpin);
  const pinById = new Map((pins ?? []).map((p) => [p.messageId as string, p]));
  const markRead = useMutation(api.conversations.markRead);

  const [draft, setDraft] = useState("");
  /** Il messaggio a cui stai rispondendo: compare sopra il campo di scrittura e parte con il prossimo invio. */
  const [replyingTo, setReplyingTo] = useState<ReplyRef | null>(null);
  useEffect(() => {
    setReplyingTo(null);
    setScheduling(false);
  }, [conversationId]);
  useEffect(() => {
    if (draft.trim() === "") {
      if (lastPing.current !== 0) {
        lastPing.current = 0;
        void pingTyping({ conversationId, active: false }).catch(() => {});
      }
      return;
    }
    if (draft.startsWith("/")) return;
    const now = Date.now();
    if (now - lastPing.current > 3000) {
      lastPing.current = now;
      void pingTyping({ conversationId, active: true }).catch(() => {});
    }
  }, [draft]); // eslint-disable-line react-hooks/exhaustive-deps
  const [error, setError] = useState<string | null>(null);
  const [picker, setPicker] = useState<PickerTab | null>(null);
  const [searchingGif, setSearchingGif] = useState(false);
  const [editingId, setEditingId] = useState<Id<"messages"> | null>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const pickerBoxRef = useRef<HTMLDivElement>(null);

  // Entrando in una chat il cursore è già nel campo di scrittura.
  useEffect(() => {
    composerRef.current?.focus({ preventScroll: true });
  }, [conversationId]);

  // Tornando sulla finestra si può scrivere subito nella chat aperta, a meno che tu non stessi
  // già scrivendo altrove (ricerca, modifica di un messaggio) o sia aperta una finestra di dialogo.
  useEffect(() => {
    const onWindowFocus = () => {
      // Aspetta che il browser rimetta il focus dov'era prima di decidere.
      requestAnimationFrame(() => {
        const el = composerRef.current;
        if (!el || el.disabled || document.querySelector('[aria-modal="true"], [role="dialog"]')) return;
        const active = document.activeElement as HTMLElement | null;
        if (active && active !== el && active.closest("input, textarea, select, [contenteditable='true']")) return;
        el.focus({ preventScroll: true });
      });
    };
    window.addEventListener("focus", onWindowFocus);
    return () => window.removeEventListener("focus", onWindowFocus);
  }, []);

  // Il selettore si chiude cliccando fuori o con Esc.
  useEffect(() => {
    if (!picker) return;
    const onDown = (e: MouseEvent) => {
      if (pickerBoxRef.current && !pickerBoxRef.current.contains(e.target as Node)) setPicker(null);
    };
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") {
        setPicker(null);
        composerRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [picker]);

  /** Inserisce l'emoji dove si trova il cursore. */
  function insertEmoji(emoji: string) {
    const el = composerRef.current;
    const start = el?.selectionStart ?? draft.length;
    const end = el?.selectionEnd ?? draft.length;
    setDraft((d) => d.slice(0, start) + emoji + d.slice(end));
    requestAnimationFrame(() => {
      el?.setSelectionRange(start + emoji.length, start + emoji.length);
    });
  }

  async function saveEdit(id: Id<"messages">, body: string) {
    setError(null);
    try {
      await editMessage({ messageId: id, body });
      setEditingId(null);
    } catch (e) {
      setError(t(errorKey(e)));
    }
  }

  const askAction = useAction(api.ask.ask);
  const summarizeAction = useAction(api.summary.summarize);
  const [summarizing, setSummarizing] = useState<Set<string>>(new Set());
  async function summarize(id: Id<"messages">) {
    setError(null);
    setSummarizing((prev) => new Set(prev).add(id));
    try {
      await summarizeAction({ messageId: id, language });
    } catch (e) {
      // Se il contenuto non è riassumibile il bottone diventa già un messaggio: niente errore rosso in più.
      const key = errorKey(e);
      if (key !== "error.source_unreachable" && key !== "error.video_too_long" && key !== "error.summary_unavailable") setError(t(key));
    } finally {
      setSummarizing((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
  }

  async function togglePin(id: Id<"messages">, pinned: boolean) {
    setError(null);
    try {
      if (pinned) await unpinMessage({ messageId: id });
      else await pinMessage({ messageId: id });
    } catch (e) {
      setError(t(errorKey(e)));
    }
  }

  async function deleteMessage(id: Id<"messages">) {
    setError(null);
    try {
      await removeMessage({ messageId: id });
    } catch (e) {
      setError(t(errorKey(e)));
    }
  }

  async function submitGif(url: string, query?: string) {
    setPicker(null);
    setError(null);
    stickToBottom.current = true;
    const reply = replyingTo;
    setReplyingTo(null);
    try {
      await sendGif({ conversationId, url, query, replyTo: reply?.id });
    } catch (e) {
      setReplyingTo(reply);
      setError(t(errorKey(e)));
    }
  }

  function startReply(m: Parameters<typeof replyRefOf>[0]) {
    setEditingId(null);
    setReplyingTo(replyRefOf(m));
    composerRef.current?.focus();
  }

  // `results` è dal più recente al più vecchio: per la lettura si inverte.
  const messages = useMemo(() => [...results].reverse(), [results]);
  const newestId = results[0]?._id;
  const isGroup = info?.kind === "group";

  type Message = (typeof messages)[number];
  type Row = { type: "day"; key: string; label: string } | { type: "message"; message: Message; head: boolean };

  // Separatori di giorno + raggruppamento dei messaggi consecutivi dello stesso autore.
  const rows = useMemo<Row[]>(() => {
    const now = Date.now();
    const words = { today: t("chat.today"), yesterday: t("chat.yesterday"), locale };

    const out: Row[] = [];
    let prev: Message | undefined;
    for (const m of messages) {
      const day = new Date(m._creationTime).toDateString();
      const newDay = !prev || new Date(prev._creationTime).toDateString() !== day;
      if (newDay) out.push({ type: "day", key: day, label: dayLabel(m._creationTime, now, words) });
      const head =
        newDay ||
        !prev ||
        prev.authorId !== m.authorId ||
        // Testo e GIF della stessa persona restano nello stesso blocco; solo le risposte dell'AI ne iniziano uno nuovo.
        (prev.kind === "ai") !== (m.kind === "ai") ||
        m._creationTime - prev._creationTime > SAME_BLOCK_MS;
      out.push({ type: "message", message: m, head });
      prev = m;
    }
    return out;
  }, [messages, t, locale]);

  // --- scroll: resta in fondo se ci sei già, e non salta quando carichi messaggi più vecchi
  const scrollRef = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);
  const heightBeforeLoadingOlder = useRef<number | null>(null);

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    if (heightBeforeLoadingOlder.current !== null) {
      el.scrollTop += el.scrollHeight - heightBeforeLoadingOlder.current;
      heightBeforeLoadingOlder.current = null;
    } else if (stickToBottom.current) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages.length, newestId]);

  // Aprendo una chat si parte dall'ultimo messaggio e ci si resta mentre il contenuto cambia altezza
  // (immagini, video e anteprime che si caricano dopo): finché non scorri verso l'alto.
  const contentRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const content = contentRef.current;
    if (!content) return;
    const observer = new ResizeObserver(() => {
      const el = scrollRef.current;
      if (el && el.clientHeight > 0 && stickToBottom.current) el.scrollTop = el.scrollHeight;
    });
    observer.observe(content);
    return () => observer.disconnect();
  }, []);

  // Aprendo una chat la lista resta invisibile finché le foto e i video che si vedono in fondo non sono caricati
  // (al massimo 3 secondi); solo allora scorre all'ultimo messaggio e si mostra, senza salti visibili.
  const [revealed, setRevealed] = useState(false);
  const [awayFromBottom, setAwayFromBottom] = useState(false); // scrollato in alto: compare "vai all'ultimo messaggio"
  useEffect(() => {
    if (revealed || status === "LoadingFirstPage") return;
    const el = scrollRef.current;
    if (!el) return;
    let cancelled = false;
    void (async () => {
      el.scrollTop = el.scrollHeight;
      const view = el.getBoundingClientRect();
      const waiting = [...el.querySelectorAll<HTMLImageElement | HTMLVideoElement>("img, video")].filter((node) => {
        const loaded = node instanceof HTMLImageElement ? node.complete : node.readyState >= 1;
        const r = node.getBoundingClientRect();
        return !loaded && r.bottom > view.top - 200 && r.top < view.bottom + 200;
      });
      const loads = waiting.map(
        (node) =>
          new Promise<void>((resolve) => {
            node.addEventListener(node instanceof HTMLImageElement ? "load" : "loadedmetadata", () => resolve(), { once: true });
            node.addEventListener("error", () => resolve(), { once: true });
          }),
      );
      await Promise.race([Promise.all(loads), new Promise<void>((resolve) => window.setTimeout(resolve, 3000))]);
      if (cancelled) return;
      stickToBottom.current = true;
      el.scrollTop = el.scrollHeight;
      setRevealed(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [status, revealed]);

  // Un elemento nascosto (display: none) perde la posizione di scorrimento: la ricordiamo mentre l'elenco "Media e link" è aperto.
  const savedScrollTop = useRef(0);
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (libraryOpen || !el) return;
    el.scrollTop = stickToBottom.current ? el.scrollHeight : savedScrollTop.current;
  }, [libraryOpen]);

  function onScroll() {
    const el = scrollRef.current;
    if (!el || el.clientHeight === 0) return; // nascosto: nessun dato di scorrimento valido
    savedScrollTop.current = el.scrollTop;
    const fromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    stickToBottom.current = fromBottom < NEAR_BOTTOM_PX;
    setAwayFromBottom(fromBottom > 300);
  }

  function loadOlder() {
    heightBeforeLoadingOlder.current = scrollRef.current?.scrollHeight ?? null;
    loadMore(PAGE_SIZE);
  }

  // Il messaggio di chiusura di un Wordle Duel o di un Geo Duel porta alla sua scheda: se non è ancora caricata, carica i messaggi più vecchi.
  const [cardTarget, setCardTarget] = useState<string | null>(null);
  useEffect(() => {
    if (!cardTarget) return;
    const card = scrollRef.current?.querySelector<HTMLElement>(
      `[data-wordle-duel="${cardTarget}"], [data-geo-duel="${cardTarget}"], [data-message-id="${cardTarget}"]`,
    );
    if (card) {
      card.scrollIntoView({ behavior: "smooth", block: "center" });
      // Il messaggio citato si illumina un attimo, per trovarlo a colpo d'occhio.
      if (card.dataset.messageId) {
        card.animate([{ backgroundColor: "var(--color-app-accent-soft)" }, { backgroundColor: "transparent" }], { duration: 1600, easing: "ease-out" });
      }
      setCardTarget(null);
    } else if (status === "CanLoadMore") {
      loadOlder();
    } else if (status === "Exhausted") {
      setCardTarget(null);
    }
    // loadOlder cambia a ogni render; conta solo quando arrivano messaggi nuovi o cambia lo stato del caricamento.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cardTarget, status, results]);

  // --- segna come letto quando arriva qualcosa mentre guardi la chat
  useEffect(() => {
    if (!newestId) return;
    const markIfVisible = () => {
      if (document.visibilityState === "visible" && document.hasFocus()) void markRead({ conversationId });
    };
    markIfVisible();
    window.addEventListener("focus", markIfVisible);
    return () => window.removeEventListener("focus", markIfVisible);
  }, [newestId, conversationId, markRead]);

  // Scrivendo "/" compaiono i comandi disponibili; Invio o Tab completano il nome.
  const slash = /^\/([\w-]*)$/.exec(draft);
  const suggestions = slash ? COMMANDS.filter((c) => c.name.startsWith(slash[1].toLowerCase()) && (!DIRECT_ONLY.has(c.name) || !isGroup)) : [];
  const selected = slash && picked.prefix === slash[1] ? Math.min(picked.index, suggestions.length - 1) : 0;

  /** `/giphy testo`: cerca su GIPHY e invia una GIF a caso tra i risultati. */
  async function runGiphy(search: string) {
    if (!search) {
      setError(t("composer.giphyUsage"));
      return;
    }
    setError(null);
    setSearchingGif(true);
    try {
      const gifs = await fetchGifs(search, language, new AbortController().signal);
      if (gifs.length === 0) {
        setError(t("composer.gifEmpty"));
        return;
      }
      setDraft("");
      await submitGif(gifs[Math.floor(Math.random() * gifs.length)].url, search);
    } catch (e) {
      setError(e instanceof Error && e.message === "no_key" ? t("composer.gifNoKey") : t("composer.gifError"));
    } finally {
      setSearchingGif(false);
    }
  }

  /** Allegato: foto o video, caricato direttamente su Cloudflare R2. */
  // Foto e video scelti o incollati restano nel campo di scrittura finché non premi Invio.
  const [pending, setPending] = useState<PendingFile[]>([]);
  const pendingRef = useRef<PendingFile[]>([]);
  const draftCommand = pending.length === 0 ? splitCommand(draft) : null; // con allegati il testo è una didascalia
  const highlightRef = useRef<HTMLDivElement>(null);
  pendingRef.current = pending;
  useEffect(
    () => () => {
      for (const p of pendingRef.current) if (p.previewUrl) URL.revokeObjectURL(p.previewUrl);
    },
    [],
  );

  function stageFiles(files: File[]) {
    const next: PendingFile[] = [];
    let problem: string | null = null;
    for (const picked of files) {
      if (pending.length + next.length >= MAX_ATTACHMENTS) {
        problem = t("error.too_many_attachments");
        break;
      }
      // Alcuni sistemi non danno il tipo dei documenti (o lo chiamano in un altro modo): lo si ricava dall'estensione.
      const mime = normalizeMime(picked.type, picked.name);
      const file = mime === picked.type ? picked : new File([picked], picked.name, { type: mime, lastModified: picked.lastModified });
      const check = classifyMedia(file.type, file.size);
      if (!check.ok) {
        problem = t(`error.${check.reason}`);
        continue;
      }
      next.push({ id: crypto.randomUUID(), file, previewUrl: check.type === "image" ? URL.createObjectURL(file) : null });
    }
    setError(problem);
    if (next.length > 0) setPending((p) => [...p, ...next]);
    composerRef.current?.focus();
  }

  function unstage(id: string) {
    setPending((p) => {
      const gone = p.find((x) => x.id === id);
      if (gone?.previewUrl) URL.revokeObjectURL(gone.previewUrl);
      return p.filter((x) => x.id !== id);
    });
  }

  /** Carica gli allegati su R2 (foto ricompresse) e li invia in un solo messaggio con il testo come didascalia. */
  async function sendWithAttachments(caption: string) {
    const staged = pending;
    setError(null);
    stickToBottom.current = true;
    let target = "";
    try {
      const files: { key: string; mime: string; size: number; name: string }[] = [];
      for (const [i, p] of staged.entries()) {
        const label = staged.length > 1 ? `${i + 1}/${staged.length} ${p.file.name}` : p.file.name;
        setUpload({ name: label, percent: 0 });
        const first = classifyMedia(p.file.type, p.file.size);
        // Le foto vengono ricompresse (qualità 70%) per risparmiare spazio; i video restano com'erano.
        const file = first.ok && first.type === "image" ? await compressImage(p.file) : p.file;
        const check = classifyMedia(file.type, file.size);
        if (!check.ok) throw new Error(`media:${check.reason}`);
        const { key, uploadUrl } = await createUpload({ conversationId, mime: file.type, size: file.size });
        target = new URL(uploadUrl).host;
        await uploadFile(uploadUrl, file, (percent) => setUpload({ name: label, percent }));
        files.push({ key, mime: file.type, size: file.size, name: file.name });
      }
      await sendAttachments({ conversationId, body: caption, files, replyTo: replyingTo?.id });
      for (const p of staged) if (p.previewUrl) URL.revokeObjectURL(p.previewUrl);
      setPending([]);
      setDraft("");
      setReplyingTo(null);
    } catch (e) {
      if (e instanceof Error && e.message.startsWith("upload_failed")) {
        console.error(e.message, "origin:", window.location.origin);
        setError(`${t("composer.uploadFailed")} (${e.message.slice("upload_failed:".length)}; ${window.location.origin} → ${target})`);
      } else if (e instanceof Error && e.message.startsWith("media:")) {
        setError(t(e.message === "media:media_too_large" ? "error.media_too_large" : "error.media_type"));
      } else {
        setError(t(errorKey(e)));
      }
    } finally {
      setUpload(null);
    }
  }

  /** Invia con `action` (che riceve il messaggio a cui rispondi); se fallisce rimette testo e risposta nel campo. */
  async function post(action: (replyTo: Id<"messages"> | undefined) => Promise<unknown>, restore: string) {
    const reply = replyingTo;
    setDraft("");
    setReplyingTo(null);
    setError(null);
    stickToBottom.current = true;
    try {
      await action(reply?.id);
    } catch (e) {
      setDraft(restore); // non perdere quello che avevi scritto
      setReplyingTo(reply);
      setError(t(errorKey(e)));
    }
  }

  /** Programma il testo nel campo per `sendAt`: solo testo, anche con un formato (/code, /quote…). */
  async function scheduleDraft(sendAt: number) {
    setScheduling(false);
    const body = draft.trim();
    if (!body) return;
    const parsed = /^\/([\w-]+)(?:\s+([\s\S]*))?$/.exec(body);
    const name = parsed?.[1].toLowerCase();
    if (pending.length > 0 || (name && !TEXT_STYLES.includes(name))) {
      setError(t("schedule.onlyText"));
      return;
    }
    const text = name ? (parsed?.[2] ?? "").trim() : body;
    if (!text) {
      setError(t("composer.commandNeedsText"));
      return;
    }
    await post(
      (replyTo) => scheduleMessage({ conversationId, body: text, style: name as TextStyle | undefined, replyTo, sendAt }),
      body,
    );
    composerRef.current?.focus();
  }

  async function submit() {
    const body = draft.trim();
    if ((!body && pending.length === 0) || searchingGif || upload) return;

    // Con degli allegati nel campo, il testo diventa la didascalia (anche se inizia con "/").
    if (pending.length > 0) {
      await sendWithAttachments(body);
      return;
    }

    const parsed = /^\/([\w-]+)(?:\s+([\s\S]*))?$/.exec(body);
    const name = parsed?.[1].toLowerCase();
    const arg = (parsed?.[2] ?? "").trim();

    if (name === "giphy") {
      void runGiphy(arg);
      return;
    }
    if (name && TEXT_STYLES.includes(name)) {
      if (!arg) {
        setError(t("composer.commandNeedsText"));
        return;
      }
      await post((replyTo) => sendMessage({ conversationId, body: arg, style: name as TextStyle, replyTo }), body);
      return;
    }
    if (name && DIRECT_ONLY.has(name) && isGroup) {
      setError(t("error.game_direct_only"));
      return;
    }
    if (name === "stone-paper-scissors") {
      setDraft("");
      setError(null);
      stickToBottom.current = true;
      void startGame({ conversationId }).catch((e) => setError(t(errorKey(e))));
      return;
    }
    if (name === "quiz3" || name === "quiz5") {
      setDraft("");
      setError(null);
      stickToBottom.current = true;
      void startQuiz({ conversationId, size: name === "quiz3" ? 3 : 5, language }).catch((e) => setError(t(errorKey(e))));
      return;
    }
    if (name === "coro") {
      setDraft("");
      setError(null);
      stickToBottom.current = true;
      void startCoro({ conversationId }).catch((e) => setError(t(errorKey(e))));
      return;
    }
    if (name === "calcio") {
      setDraft("");
      setError(null);
      setCalcioText(arg);
      setMatchDayOpen(false);
      return;
    }
    if (name === "partite") {
      setDraft("");
      setError(null);
      setCalcioText(null);
      setMatchDayOpen(true);
      return;
    }
    if (name === "wordle") {
      setDraft("");
      setError(null);
      setWordleSetup(true);
      return;
    }
    if (name === "geo") {
      setDraft("");
      setError(null);
      setGeoSetup(true);
      return;
    }
    if (name === "ask" || name === "idea-validator") {
      if (!arg) {
        setError(t("composer.commandNeedsText"));
        return;
      }
      // La risposta può metterci qualche secondo: il campo si libera subito e l'attesa si vede in chat.
      setDraft("");
      setError(null);
      stickToBottom.current = true;
      void askAction({ conversationId, prompt: arg, language, command: name }).catch((e) => {
        setError(t(errorKey(e)));
      });
      return;
    }
    if (name === "random") {
      let min = 1;
      let max = 100;
      if (arg) {
        const range = /^(-?\d+)\s*-\s*(-?\d+)$/.exec(arg);
        if (range) {
          min = Number(range[1]);
          max = Number(range[2]);
        } else if (/^\d+$/.test(arg)) {
          max = Number(arg);
        } else {
          setError(t("composer.randomUsage"));
          return;
        }
      }
      await post(() => rollDice({ conversationId, min, max }), body);
      return;
    }
    if (name === "flip") {
      await post(() => flipCoin({ conversationId }), body);
      return;
    }
    // Comando sconosciuto: si invia come testo normale.
    await post((replyTo) => sendMessage({ conversationId, body, replyTo }), body);
  }

  // Freccia su/giù con il campo vuoto: scorre gli ultimi 10 messaggi di testo che hai inviato.
  const historyPos = useRef(-1); // -1 = non stai scorrendo
  const draftBeforeHistory = useRef("");
  const sentHistory = useMemo(
    () =>
      results
        .filter((m) => m.mine && m.kind === "text" && m.style !== "random" && m.style !== "flip")
        .slice(0, 10)
        .map((m) => (m.style ? `/${m.style} ${m.body}` : m.body)),
    [results],
  );

  function browseHistory(e: KeyboardEvent<HTMLTextAreaElement>): boolean {
    const up = e.key === "ArrowUp";
    if ((!up && e.key !== "ArrowDown") || e.shiftKey || e.altKey || e.metaKey || e.ctrlKey || e.nativeEvent.isComposing) return false;
    const browsing = historyPos.current >= 0;
    if (!browsing && (!up || draft !== "")) return false; // si parte solo dal campo vuoto
    if (browsing && draft.includes("\n")) return false; // testo su più righe: la freccia muove il cursore
    if (up) {
      if (sentHistory.length === 0) return false;
      if (!browsing) draftBeforeHistory.current = draft;
      historyPos.current = Math.min(historyPos.current + 1, sentHistory.length - 1);
      setDraft(sentHistory[historyPos.current]);
    } else {
      historyPos.current -= 1;
      setDraft(historyPos.current >= 0 ? sentHistory[historyPos.current] : draftBeforeHistory.current);
    }
    e.preventDefault();
    return true;
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (suggestions.length > 0 && !e.nativeEvent.isComposing) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const step = e.key === "ArrowDown" ? 1 : -1;
        const index = (selected + step + suggestions.length) % suggestions.length;
        setPicked({ prefix: slash?.[1] ?? "", index });
        return;
      }
      if ((e.key === "Enter" || e.key === "Tab") && !e.shiftKey) {
        e.preventDefault();
        setDraft(`/${suggestions[selected].name} `);
        return;
      }
    }
    if (suggestions.length === 0 && browseHistory(e)) return;
    if (e.key === "Escape" && replyingTo) {
      e.preventDefault();
      setReplyingTo(null);
      return;
    }
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      historyPos.current = -1;
      void submit();
    }
  }

  const time = (ts: number) => new Date(ts).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });

  const mediaInPinRow = !showHeader && !!info && !isGroup && (teamPins?.length ?? 0) + (matchPins?.length ?? 0) > 0;
  const mediaButtonInRow = (
    <button
      type="button"
      aria-label={t("library.open")}
      title={t("library.open")}
      onClick={() => openLibrary("media")}
      className="flex size-8 shrink-0 items-center justify-center rounded-lg text-app-text-muted hover:bg-app-field hover:text-app-text"
    >
      <Images className="size-[18px]" strokeWidth={1.9} />
    </button>
  );

  return (
    <>
      {showHeader && (
      <header className="flex h-12 shrink-0 items-center gap-3 border-b border-app-border px-5">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <h2 className="max-w-[50%] shrink-0 truncate text-[15px] font-extrabold text-app-text-strong">{info?.title ?? "…"}</h2>
          {info && (() => {
            const others = info.members.filter((m) => m._id !== info.myProfileId);
            const s = isGroup
              ? presence.group(info.members.length, others.flatMap((m) => lastSeenByProfile.get(m._id) ?? []))
              : presence.person(lastSeenByProfile.get(others[0]?._id ?? ""));
            const bio = isGroup ? null : others[0]?.bio;
            return (
              <>
                <span className={cn("shrink-0 text-xs", s.online ? "font-semibold text-app-online" : "text-app-text-muted")}>{s.text}</span>
                {bio && <span className="min-w-0 truncate text-xs text-app-text-dim">· {bio}</span>}
              </>
            );
          })()}
        </div>
        <button
          type="button"
          aria-label={t("library.open")}
          title={t("library.open")}
          aria-pressed={libraryOpen}
          onClick={() => (libraryOpen ? setLibraryOpen(false) : openLibrary("media"))}
          className={cn(
            "flex size-8 shrink-0 items-center justify-center rounded-lg text-app-text-muted hover:bg-app-field hover:text-app-text",
            libraryOpen && "bg-app-field text-app-text",
          )}
        >
          <Images className="size-[18px]" strokeWidth={1.9} />
        </button>
      </header>
      )}

      {profileId && <ProfileModal profileId={profileId} onClose={() => setProfileId(null)} />}
      {libraryOpen && (
        <MediaLibrary conversationId={conversationId} initialTab={libraryTab} onOpenMedia={setLightbox} onClose={() => setLibraryOpen(false)} />
      )}

      {/* Messaggi e campo di scrittura restano montati (così non si perde la posizione) ma nascosti mentre si guarda l'elenco. */}
      <div className={cn("flex min-h-0 flex-1 flex-col", libraryOpen && "hidden")}>
      {info && !isGroup && <TeamPinRow conversationId={conversationId} drawer={drawerSlot} toastSlot={toastSlot} toastVisible={toastVisible} leading={!showHeader ? mediaButtonInRow : undefined} />}
      {/* Il drawer misura questa riga (messaggi e campo di scrittura): la fila dei chip resta sopra, sempre cliccabile. */}
      <div ref={chatRowRef} className="relative flex min-h-0 flex-1">
      {/* Relativa: il toast di un gol si ancora qui, sopra i messaggi del suo pannello. */}
      <div ref={setToastSlot} className="relative flex min-w-0 flex-1 flex-col">
      <div ref={scrollRef} onScroll={onScroll} className={cn("min-h-0 flex-1 overflow-y-auto px-6 pt-5 pb-3", !revealed && "opacity-0")}>
        {!showHeader && !mediaInPinRow && (
          <div className="pointer-events-none sticky top-0 z-10 h-0">
            <button
              type="button"
              aria-label={t("library.open")}
              title={t("library.open")}
              onClick={() => openLibrary("media")}
              className="pointer-events-auto absolute top-0 right-0 flex size-9 items-center justify-center rounded-full border border-app-border bg-app-panel/90 text-app-text-muted shadow-md backdrop-blur hover:bg-app-field hover:text-app-text"
            >
              <Images className="size-[18px]" strokeWidth={1.9} />
            </button>
          </div>
        )}
        <div ref={contentRef}>
        {(status === "CanLoadMore" || status === "LoadingMore") && (
          <div className="flex justify-center pb-3">
            <button
              type="button"
              onClick={loadOlder}
              disabled={status === "LoadingMore"}
              aria-busy={status === "LoadingMore"}
              className="flex items-center gap-2 rounded-lg px-3 py-1.5 text-[13px] font-semibold text-app-accent-text hover:bg-app-field disabled:cursor-default disabled:opacity-70 disabled:hover:bg-transparent"
            >
              {status === "LoadingMore" && <Loader2 className="size-3.5 animate-spin" strokeWidth={2.2} />}
              {t("chat.loadOlder")}
            </button>
          </div>
        )}

        {status === "Exhausted" && messages.length === 0 && (
          <p className="pt-10 text-center text-sm text-app-text-muted">{t("chat.noMessages")}</p>
        )}

        {rows.map((row) => {
          if (row.type === "day") {
            return (
              <div
                key={`day-${row.key}`}
                className="my-3 flex items-center gap-3 text-xs font-bold tracking-wide text-app-text-dim uppercase first:mt-0"
              >
                <span className="h-px flex-1 bg-app-border" />
                {row.label}
                <span className="h-px flex-1 bg-app-border" />
              </div>
            );
          }

          const m = row.message;
          if (m.kind === "system" && m.system) return <SystemLine key={m._id} system={m.system} />;
          // Il messaggio di chiusura di un Wordle Duel non ha autore: è una riga al centro, non una risposta dell'AI.
          if (m.kind === "game" && m.wordleDuelId && m.authorId === null) {
            const duelId = m.wordleDuelId;
            return <WordleResultLine key={m._id} duelId={duelId} onShowCard={() => setCardTarget(duelId)} />;
          }
          if (m.kind === "game" && m.geoDuelId && m.authorId === null) {
            const duelId = m.geoDuelId;
            return <GeoResultLine key={m._id} duelId={duelId} onShowCard={() => setCardTarget(duelId)} />;
          }
          const isAi = m.kind === "ai";
          // Se il messaggio ha del testo, l'orario dei messaggi consecutivi va in fondo alla frase; altrimenti resta a sinistra.
          const hasText =
            m.kind === "media"
              ? m.attachments.length > 0 && !!m.body
              : m.kind === "text" &&
                editingId !== m._id &&
                !(m.kind === "text" && m.style === null && (isOnlyLink(m.body) || (htmlEmbed(m.body) && htmlEmbed(m.body)!.rest === "")));
          const hoverTime = !row.head && hasText ? time(m._creationTime) : undefined;
          // I messaggi ancora in viaggio (id provvisorio con "-") non si possono citare.
          const canReply = !m._id.includes("-");

          return (
            <div
              key={m._id}
              data-testid="message"
              data-message-id={m._id}
              className={cn("group relative flex gap-3", row.head ? "mt-[18px]" : "mt-0.5")}
            >
              <div className="relative w-[38px] shrink-0">
                {/* Nei messaggi consecutivi senza testo l'orario compare al passaggio del mouse, nello spazio dell'avatar. */}
                {!row.head && !hoverTime && (
                  <span className="pointer-events-none absolute inset-x-0 top-0 hidden text-center text-[11px] leading-[22px] text-app-text-dim group-hover:block">
                    {time(m._creationTime)}
                  </span>
                )}
                {row.head &&
                  (isAi ? (
                    <span className="flex size-[38px] items-center justify-center rounded-[calc(11px*var(--radius-scale))] bg-app-ai-bg text-app-ai">
                      <Sparkles className="size-5" strokeWidth={1.8} />
                    </span>
                  ) : (
                    <button type="button" disabled={!m.authorId} onClick={() => m.authorId && setProfileId(m.authorId)} className="cursor-pointer rounded-[calc(11px*var(--radius-scale))]">
                      <Avatar name={m.authorName} index={m.authorAvatarIndex} src={m.authorAvatarUrl} size={38} accent={m.mine} />
                    </button>
                  ))}
              </div>
              {editingId !== m._id && !m._id.includes("-") && (
                <ReactionToolbar
                  messageId={m._id}
                  onError={setError}
                  onReply={() => startReply(m)}
                  onEdit={m.mine && m.kind === "text" && isEditableStyle(m.style) ? () => setEditingId(m._id) : undefined}
                  onDelete={m.mine && m.kind !== "ai" && m.kind !== "game" ? () => void deleteMessage(m._id) : undefined}
                  pin={
                    m.kind === "text" || m.kind === "gif" || m.kind === "media"
                      ? (() => {
                          const p = pinById.get(m._id);
                          return {
                            state: p ? (p.pinnedByMe ? "mine" : "other") : "none",
                            by: p?.pinnedByName ?? "",
                            onClick: () => void togglePin(m._id, !!p),
                          } as const;
                        })()
                      : undefined
                  }
                  onSummarize={
                    m.summarizable && !m.summarized && !m.summaryBlocked && !firstEmbedLink(m.body)
                      ? { busy: summarizing.has(m._id), onClick: () => void summarize(m._id) }
                      : undefined
                  }
                />
              )}
              <div className="min-w-0 flex-1">
                {row.head && (
                  <div className="text-sm">
                    <strong onClick={() => !isAi && m.authorId && setProfileId(m.authorId)} className={cn(!isAi && "cursor-pointer hover:underline", isAi ? "text-app-ai" : m.mine || presence.person(lastSeenByProfile.get(m.authorId ?? "")).online ? "text-app-accent-text" : "text-app-text-muted/80")}>
                      {isAi ? t("chat.aiName") : m.authorName}
                    </strong>
                    <span className="ml-1.5 text-xs text-app-text-dim">{time(m._creationTime)}</span>
                  </div>
                )}
                <ReplyBlock reply={m.replyTo} onJump={(id) => setCardTarget(id)}>
                {isAi ? (
                  m.askStatus ? (
                    <AskCard status={m.askStatus} body={m.body} command={m.askCommand ?? "ask"} />
                  ) : m.summaryStatus ? (
                    <SummaryCard status={m.summaryStatus} body={m.body} source={m.summarySource} onLayout={keepBottom} />
                  ) : (
                    <div className="mt-2 max-w-[560px] rounded-[calc(14px*var(--radius-scale))] border border-app-ai-border bg-app-ai-bg px-3.5 py-3 text-[15px] leading-relaxed break-words whitespace-pre-wrap text-app-text">
                      <Markdown text={m.body} />
                    </div>
                  )
                ) : m.kind === "game" && m.gameId ? (
                  <GameCard gameId={m.gameId} onLayout={keepBottom} />
                ) : m.kind === "game" && m.quizId ? (
                  <QuizCard quizId={m.quizId} onLayout={keepBottom} />
                ) : m.kind === "game" && m.coroId ? (
                  <CoroCard coroId={m.coroId} onLayout={keepBottom} />
                ) : m.kind === "game" && m.wordleDuelId ? (
                  <WordleDuelCard duelId={m.wordleDuelId} onLayout={keepBottom} />
                ) : m.kind === "game" && m.geoDuelId ? (
                  <GeoDuelCard duelId={m.geoDuelId} onLayout={keepBottom} />
                ) : m.kind === "media" && m.attachments.length > 0 ? (
                  <div>
                    {m.body && (
                      <MessageBody style={null} body={m.body} authorName={m.authorName} edited={false} hoverTime={hoverTime} onReply={canReply ? () => startReply(m) : undefined} emojis={m.emojis} className={row.head ? "mt-[3px]" : undefined} />
                    )}
                    <div className="mt-1 flex flex-wrap gap-2">
                      {m.attachments.map((a, i) => {
                        const single = m.attachments.length === 1;
                        if (a.type === "file") {
                          return (
                            <button
                              key={i}
                              type="button"
                              title={t("chat.download")}
                              onClick={() => void openLink(a.url)}
                              className="flex w-[min(300px,100%)] items-center gap-3 rounded-xl border-2 border-app-border bg-app-field px-3 py-2.5 text-left hover:border-app-border-strong"
                            >
                              <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-app-accent-soft text-app-accent-text">
                                <FileText className="size-5" strokeWidth={1.9} />
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="block truncate text-sm font-bold text-app-text-strong">{a.name}</span>
                                <span className="block text-xs text-app-text-muted">
                                  {(/\.([A-Za-z0-9]+)$/.exec(a.name)?.[1] ?? "").toUpperCase()} · {formatSize(a.size, locale)}
                                </span>
                              </span>
                            </button>
                          );
                        }
                        return a.type === "image" ? (
                          <MinimizableMedia key={i}>
                          <ChatImage
                            url={a.url}
                            name={a.name}
                            bloom={m._creationTime > openedAt}
                            onLoad={keepBottom}
                            onClick={() => setLightbox({ url: a.url, type: "image", name: a.name })}
                            frameClassName={cn("w-fit overflow-hidden rounded-xl border-2 border-app-text-dim/45 bg-app-field p-1 shadow-md", single ? "max-w-[min(420px,100%)]" : "max-w-[min(260px,100%)]")}
                            className={cn("block max-w-full cursor-zoom-in rounded-lg", single ? "max-h-80" : "max-h-52")}
                          />
                          </MinimizableMedia>
                        ) : (
                          <div key={i} className={cn("group/video relative w-fit", single ? "max-w-[min(420px,100%)]" : "max-w-[min(260px,100%)]")}>
                            <video
                              src={a.url}
                              controls
                              playsInline
                              preload="metadata"
                              onLoadedMetadata={keepBottom}
                              className={cn("rounded-xl bg-black", single ? "max-h-80" : "max-h-52", "max-w-full")}
                            />
                            <button
                              type="button"
                              aria-label={t("chat.fullscreen")}
                              title={t("chat.fullscreen")}
                              onClick={() => setLightbox({ url: a.url, type: "video", name: a.name })}
                              className="absolute top-2 right-2 flex size-8 items-center justify-center rounded-lg bg-black/60 text-white opacity-0 transition-opacity group-hover/video:opacity-100 focus-visible:opacity-100"
                            >
                              <Maximize2 className="size-4" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : m.kind === "gif" ? (
                  <div>
                    {m.gifQuery && <div className="text-[13px] text-app-text-muted italic">/giphy {m.gifQuery}</div>}
                  <MinimizableMedia className="mt-1">
                  <img
                    src={m.body}
                    alt={t("chat.gifAlt")}
                    loading="lazy"
                    onLoad={() => {
                      // L'immagine cambia l'altezza dopo il caricamento: se eri in fondo, resta in fondo.
                      if (stickToBottom.current && scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
                    }}
                    className="max-h-60 max-w-[min(320px,100%)] rounded-xl"
                  />
                  </MinimizableMedia>
                  </div>
                ) : (
                  editingId === m._id ? (
                    <MessageEditor
                      initial={m.body}
                      onSave={(body) => void saveEdit(m._id, body)}
                      onCancel={() => setEditingId(null)}
                    />
                  ) : (
                    m.kind === "text" && m.style === null && (isOnlyEmbed(m.body) || (htmlEmbed(m.body) && htmlEmbed(m.body)!.rest === "")) ? null : (
                    <PreviewAwareBody
                      body={m.kind === "text" && m.style === null ? (htmlEmbed(m.body)?.rest ?? m.body) : m.body}
                      stripLinks={m.kind === "text" && m.style === null && !htmlEmbed(m.body)}
                    >
                      {(body) => (
                        <MessageBody
                          style={m.style}
                          body={body}
                          authorName={m.authorName}
                          edited={!!m.editedAt}
                          hoverTime={hoverTime}
                          onReply={canReply ? () => startReply(m) : undefined}
                          emojis={m.emojis}
                          className={row.head && !m.replyTo ? "mt-[3px]" : undefined}
                        />
                      )}
                    </PreviewAwareBody>
                    )
                  )
                )}
                </ReplyBlock>
                {editingId !== m._id &&
                  (m.kind === "media" || (m.kind === "text" && (m.style === null || m.style === "me" || m.style === "quote"))) &&
                  (htmlEmbed(m.body) ? [] : previewLinks(m.body)).map((href) => (
                    <LinkPreview
                      key={href}
                      url={href}
                      onLayout={keepBottom}
                      summary={
                        m.summarizable && !m.summarized && !m.summaryBlocked && href === firstEmbedLink(m.body)
                          ? { busy: summarizing.has(m._id), onClick: () => void summarize(m._id) }
                          : undefined
                      }
                    />
                  ))}
                {editingId !== m._id && m.kind === "text" && m.style === null && htmlEmbed(m.body) && (
                  <EmbedPlayer embed={htmlEmbed(m.body)!.embed} url={htmlEmbed(m.body)!.url} onLayout={keepBottom} />
                )}
                {summarizing.has(m._id) && editingId !== m._id && !firstEmbedLink(m.body) && (
                  <p className="mt-1.5 flex w-fit items-center gap-1.5 text-[13px] font-semibold text-app-ai">
                    <Loader2 className="size-3.5 animate-spin" strokeWidth={2.2} />
                    {t("chat.summarizing")}
                  </p>
                )}
                {m.summaryBlocked && editingId !== m._id && (
                  <p className="mt-1.5 flex w-fit items-center gap-1.5 text-[13px] text-app-text-dim" title={t(`error.${m.summaryBlocked}` as MessageKey)}>
                    <Ban className="size-3.5" strokeWidth={2} />
                    {t("chat.summaryUnavailable")}
                  </p>
                )}
                {pinById.get(m._id) && (
                  <div className="mt-1 flex items-center gap-1 text-xs text-app-accent-text">
                    <Pin className="size-3" strokeWidth={2.2} />
                    {t("pin.pinnedBy", { name: pinById.get(m._id)!.pinnedByName })}
                  </div>
                )}
                <ReactionChips messageId={m._id} reactions={m.reactions} onError={setError} />
              </div>
            </div>
          );
        })}
        </div>
        <div className="pointer-events-none sticky bottom-0 h-0">
          <button
            type="button"
            aria-label={t("chat.jumpToLatest")}
            title={t("chat.jumpToLatest")}
            tabIndex={awayFromBottom ? 0 : -1}
            onClick={() => {
              stickToBottom.current = true;
              scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
            }}
            className={cn(
              "pointer-events-auto absolute right-1 bottom-3 flex size-10 items-center justify-center rounded-full border border-app-border-strong bg-app-panel text-app-text shadow-lg transition-all hover:bg-app-field",
              awayFromBottom ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-2 opacity-0",
            )}
          >
            <ArrowDown className="size-5" strokeWidth={2} />
          </button>
        </div>
      </div>

      {lightbox && <MediaLightbox item={lightbox} onClose={() => setLightbox(null)} />}

      <footer className="shrink-0 px-6 pb-5">
        {upload && (
          <p className="pb-2 text-sm text-app-text-muted">
            {t("composer.uploading")} {upload.name} · {upload.percent}%
          </p>
        )}
        {searchingGif && <p className="pb-2 text-sm text-app-text-muted">{t("composer.giphySearching")}</p>}
        {error && (
          <p role="alert" className="pb-2 text-sm text-destructive">
            {error}
          </p>
        )}
        {pending.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-2.5 rounded-xl border border-app-border bg-app-bg p-2.5">
            {pending.map((p) => (
              <div key={p.id} className="relative">
                {p.previewUrl ? (
                  <img src={p.previewUrl} alt={p.file.name} className="size-20 rounded-xl object-cover" />
                ) : (
                  <div className="flex size-20 flex-col items-center justify-center gap-1 rounded-xl bg-app-field px-1.5 text-app-text-muted">
                    {p.file.type.startsWith("video/") ? <Film className="size-6" /> : <FileText className="size-6" />}
                    <span className="w-full truncate text-center text-[10px]">{p.file.name}</span>
                  </div>
                )}
                <button
                  type="button"
                  aria-label={t("composer.removeAttachment")}
                  title={t("composer.removeAttachment")}
                  onClick={() => unstage(p.id)}
                  className="absolute -top-1.5 -right-1.5 flex size-6 items-center justify-center rounded-full border border-app-border-strong bg-app-panel text-app-text shadow hover:bg-app-field"
                >
                  <X className="size-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
        {/* A destra, sopra il campo, c'è la linguetta dei messaggi programmati: chi sta scrivendo si ferma prima. */}
        <div className={cn("h-4 truncate px-2 text-xs leading-4 text-app-text-muted italic", scheduledCount > 0 && "pr-52")} aria-live="polite">
          {typingNames.length === 1 && t("chat.typing.one", { name: typingNames[0] })}
          {typingNames.length === 2 && t("chat.typing.two", { a: typingNames[0], b: typingNames[1] })}
          {typingNames.length > 2 && t("chat.typing.many")}
        </div>
        {/* Il riquadro del campo: con una risposta in corso la citazione ne è la parte alta, un blocco solo col testo. */}
        <div
          className={cn(
            "group/box relative rounded-2xl border bg-app-bg transition-colors",
            replyingTo ? "border-app-accent/60 focus-within:border-app-accent" : "border-app-border",
          )}
        >
        <ScheduledBadge
          count={scheduledCount}
          onOpen={() => openLibrary("scheduled")}
          className={replyingTo ? "border-app-accent/60 group-focus-within/box:border-app-accent" : "border-app-border"}
        />
        {replyingTo && (
          <ReplyComposerBar
            reply={replyingTo}
            onCancel={() => {
              setReplyingTo(null);
              composerRef.current?.focus();
            }}
          />
        )}
        <div className="flex items-end gap-1 p-1.5">
          {suggestions.length > 0 && (
            <div role="listbox" className="absolute right-0 bottom-full left-0 z-30 mb-2 overflow-hidden rounded-xl border border-app-border-strong bg-app-panel p-1 shadow-xl">
              {suggestions.map((c, i) => (
                <button
                  key={c.name}
                  type="button"
                  role="option"
                  aria-selected={i === selected}
                  onMouseDown={(e) => {
                    e.preventDefault(); // il campo di testo non perde il focus
                    setDraft(`/${c.name} `);
                  }}
                  className={cn(
                    "flex w-full items-baseline gap-1.5 rounded-lg px-3 py-2 text-left text-sm",
                    i === selected ? "bg-app-accent-soft" : "hover:bg-app-field",
                  )}
                >
                  <strong className="text-app-text-strong">/{c.name}:</strong>
                  <span className="min-w-0 truncate text-app-text-muted">{t(c.description)}</span>
                </button>
              ))}
            </div>
          )}
          {calcioText !== null && (
            <CalcioPicker
              conversationId={conversationId}
              initialText={calcioText}
              onClose={() => {
                setCalcioText(null);
                composerRef.current?.focus();
              }}
            />
          )}
          {matchDayOpen && (
            <MatchDayPicker
              conversationId={conversationId}
              onClose={() => {
                setMatchDayOpen(false);
                composerRef.current?.focus();
              }}
            />
          )}
          {wordleSetup && (
            <WordleSetupPopover
              onCancel={() => {
                setWordleSetup(false);
                composerRef.current?.focus();
              }}
              onSend={(runMinutes, wordLanguage) => {
                setWordleSetup(false);
                stickToBottom.current = true;
                void startWordle({ conversationId, runMinutes, language: wordLanguage }).catch((e) => setError(t(errorKey(e))));
                composerRef.current?.focus();
              }}
            />
          )}
          {geoSetup && (
            <GeoSetupPopover
              onCancel={() => {
                setGeoSetup(false);
                composerRef.current?.focus();
              }}
              onSend={(zone, rounds, clue) => {
                setGeoSetup(false);
                stickToBottom.current = true;
                void startGeo({ conversationId, zone, rounds, clue }).catch((e) => setError(t(errorKey(e))));
                composerRef.current?.focus();
              }}
            />
          )}
          {picker && (
            <div ref={pickerBoxRef} className="absolute right-0 bottom-full z-40 mb-2">
              <EmojiGifPicker
                tab={picker}
                onTab={setPicker}
                onEmoji={insertEmoji}
                onCustomEmoji={(emoji) => insertEmoji(`:${emoji.name}:`)}
                onGif={(url, query) => void submitGif(url, query)}
              />
            </div>
          )}
          <div className="relative flex min-w-0 flex-1">
          {/* Il comando all'inizio (/ask, /idea-validator…) si vede evidenziato: lo disegna questo livello, dietro al testo trasparente del campo. */}
          {draftCommand && (
            <div
              ref={highlightRef}
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 overflow-hidden px-3 py-[11px] text-[15px] break-words whitespace-pre-wrap text-app-text"
            >
              <span className="rounded-[4px] bg-app-accent-soft text-app-accent-text shadow-[0_0_0_2px_var(--color-app-accent-soft)]">{draftCommand.command}</span>
              {draftCommand.rest}
              {/* Un a capo finale nella textarea occupa una riga: lo stesso spazio anche qui. */}
              {draftCommand.rest.endsWith("\n") && " "}
            </div>
          )}
          <textarea
            ref={composerRef}
            value={draft}
            onChange={(e) => {
              historyPos.current = -1;
              setDraft(e.target.value);
            }}
            onScroll={(e) => {
              if (highlightRef.current) highlightRef.current.scrollTop = e.currentTarget.scrollTop;
            }}
            onKeyDown={onKeyDown}
            onPaste={(e) => {
              const files = Array.from(e.clipboardData.files);
              if (files.length > 0) {
                e.preventDefault();
                stageFiles(files);
              }
            }}
            rows={1}
            aria-label={t("chat.composer")}
            placeholder={t("chat.composer")}
            className={cn(
              "relative field-sizing-content max-h-40 min-h-11 flex-1 resize-none bg-transparent px-3 py-[11px] text-[15px] text-app-text outline-none placeholder:text-app-text-dim",
              draftCommand && "text-transparent caret-app-text",
            )}
          />
          </div>
          <input
            ref={fileInputRef}
            data-testid="attach-input"
            type="file"
            accept={MEDIA_ACCEPT}
            multiple
            hidden
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              e.target.value = ""; // permette di scegliere di nuovo lo stesso file
              if (files.length > 0) stageFiles(files);
            }}
          />
          <div className="flex h-11 shrink-0 items-center">
            <PingIndicator place="composer" onClick={onOpenPreferences} />
          </div>
          <button
            type="button"
            aria-label={t("composer.attach")}
            title={t("composer.attach")}
            disabled={!!upload}
            onClick={() => fileInputRef.current?.click()}
            className="flex size-11 shrink-0 items-center justify-center rounded-xl text-app-text-muted hover:bg-app-field hover:text-app-text disabled:opacity-40"
          >
            <Paperclip className="size-5" strokeWidth={1.9} />
          </button>
          <button
            type="button"
            aria-label={t("composer.emoji")}
            title={t("composer.emoji")}
            aria-expanded={picker === "emoji"}
            onClick={() => setPicker(picker === "emoji" ? null : "emoji")}
            className={cn(
              "flex size-11 shrink-0 items-center justify-center rounded-xl text-app-text-muted hover:bg-app-field hover:text-app-text",
              picker === "emoji" && "bg-app-field text-app-text",
            )}
          >
            <Smile className="size-5" strokeWidth={1.9} />
          </button>
          <button
            type="button"
            aria-label="GIF"
            title="GIF"
            aria-expanded={picker === "gif"}
            onClick={() => setPicker(picker === "gif" ? null : "gif")}
            className={cn(
              "flex h-11 shrink-0 items-center justify-center rounded-xl px-2 text-[13px] font-extrabold tracking-wide text-app-text-muted hover:bg-app-field hover:text-app-text",
              picker === "gif" && "bg-app-field text-app-text",
            )}
          >
            GIF
          </button>
          <div className="shrink-0">
            {scheduling && <SchedulePopover onPick={(at) => void scheduleDraft(at)} onClose={() => setScheduling(false)} />}
            <button
              type="button"
              aria-label={t("schedule.button")}
              title={t("schedule.button")}
              aria-expanded={scheduling}
              disabled={draft.trim().length === 0 || pending.length > 0}
              onClick={() => setScheduling((o) => !o)}
              className={cn(
                "flex size-11 items-center justify-center rounded-xl text-app-text-muted hover:bg-app-field hover:text-app-text disabled:opacity-40 disabled:hover:bg-transparent",
                scheduling && "bg-app-field text-app-text",
              )}
            >
              <Clock className="size-5" strokeWidth={1.9} />
            </button>
          </div>
          <button
            type="button"
            aria-label={t("chat.send")}
            onClick={() => void submit()}
            disabled={draft.trim().length === 0 && pending.length === 0}
            className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-app-accent text-app-accent-fg transition-opacity hover:opacity-90 disabled:opacity-40"
          >
            <Send className="size-5" strokeWidth={2} />
          </button>
        </div>
        </div>
      </footer>
      </div>
      {/* Lo spazio del drawer: `contents` fa sì che il drawer, portato qui, sia un fratello della colonna della chat. */}
      <div ref={attachSlot} className="contents" />
      {infoPanel && !libraryOpen && (
        <InfoSidebar
          conversationId={conversationId}
          layout={drawerSlot.layout}
          onClose={infoPanel.onClose}
          onOpenMedia={setLightbox}
          onOpenAll={() => openLibrary("media")}
          onOpenProfile={setProfileId}
          onGroupInfo={isGroup ? infoPanel.onGroupInfo : undefined}
        />
      )}
      {dockedRun && <WordleRunPanel conversationId={conversationId} duelId={dockedRun} />}
      </div>
      </div>
    </>
  );
}
