import { useState, type ReactNode } from "react";
import { Reply } from "lucide-react";
import { useI18n } from "@/i18n/i18n-provider";
import { RichText, type CustomEmojiView } from "@/components/custom-emoji";
import { SourceLink } from "@/components/source-link";
import { splitEmoji } from "../../convex/emojiRules";
import { openLink, splitLinks } from "@/lib/links";
import { splitCommand } from "@/lib/commands";
import { parseBlocks } from "@/lib/markdown-blocks";
import { cn } from "@/lib/utils";

export type MessageStyle = "me" | "code" | "pre" | "spoiler" | "quote" | "random" | "flip" | null | undefined;

/** Stili che l'autore può modificare dopo l'invio (il risultato di /random e /flip no). */
export const isEditableStyle = (style: MessageStyle) => style !== "random" && style !== "flip";

interface Props {
  style: MessageStyle;
  body: string;
  authorName: string;
  edited: boolean;
  /** Orario mostrato in fondo al testo solo al passaggio del mouse sul messaggio. */
  hoverTime?: string;
  /** "Rispondi" semitrasparente in fondo al testo, visibile al passaggio del mouse sul messaggio. */
  onReply?: () => void;
  /** Le emoji personalizzate del messaggio: i loro comandi `:nome:` si mostrano come immagini. */
  emojis?: CustomEmojiView[];
  className?: string;
}

/** Testo con i link cliccabili (si aprono nel browser di sistema). */
export function Linkified({ text }: { text: string }) {
  return (
    <>
      {splitLinks(text).map((part, i) =>
        part.type === "text" ? (
          part.text
        ) : (
          <a
            key={i}
            href={part.href}
            rel="noreferrer noopener"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              void openLink(part.href);
            }}
            className="text-app-accent-text underline underline-offset-2 hover:opacity-80"
          >
            {part.text}
          </a>
        ),
      )}
    </>
  );
}

/** Il testo di un messaggio, formattato secondo il comando con cui è stato scritto. */
const COLLAPSE_AFTER = 1500;
const COLLAPSED_LENGTH = 1000;

/** Come MessageBody, ma i testi molto lunghi si mostrano accorciati, con "Mostra tutto". */
export function MessageBody(props: Props) {
  const { t } = useI18n();
  const [expanded, setExpanded] = useState(false);
  const long = props.body.length > COLLAPSE_AFTER;
  if (!long) return <MessageBodyContent {...props} />;
  return (
    <>
      <MessageBodyContent {...props} body={expanded ? props.body : `${props.body.slice(0, COLLAPSED_LENGTH).trimEnd()}…`} />
      <button type="button" onClick={() => setExpanded((e) => !e)} className="mt-1 text-[13px] font-semibold text-app-accent-text hover:underline">
        {expanded ? t("chat.showLess") : t("chat.showMore")}
      </button>
    </>
  );
}

/** Grassetto, corsivo e link dentro una riga di testo (markdown minimo). */
function Inline({ text }: { text: string }) {
  const nodes: ReactNode[] = [];
  let rest = text;
  let key = 0;
  const re = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|\*\*([^*]+)\*\*|\*([^*\s][^*]*)\*/;
  for (;;) {
    const m = re.exec(rest);
    if (!m) break;
    if (m.index > 0) nodes.push(<Linkified key={key++} text={rest.slice(0, m.index)} />);
    if (m[2] !== undefined) {
      nodes.push(<SourceLink key={key++} href={m[2]}>{m[1]}</SourceLink>);
    } else {
      nodes.push(m[3] !== undefined ? <strong key={key++} className="font-bold text-app-text-strong">{m[3]}</strong> : <em key={key++}>{m[4]}</em>);
    }
    rest = rest.slice(m.index + m[0].length);
  }
  if (rest) nodes.push(<Linkified key={key++} text={rest} />);
  return <>{nodes}</>;
}

/**
 * Il markdown delle risposte dell'AI: titoli (##), elenchi con - o * (anche annidati), grassetto, corsivo, tabelle,
 * e i blocchi ```kpi (riquadri di statistiche) e ```chart (barre orizzontali). Vedi `parseBlocks`.
 */
export function Markdown({ text }: { text: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      {parseBlocks(text).map((block, i) => {
        switch (block.type) {
          case "heading":
            return (
              <h4 key={i} className={cn("text-[15px] font-extrabold text-app-text-strong", i > 0 && "mt-2")}>
                <Inline text={block.text} />
              </h4>
            );
          case "bullet":
            return (
              <div key={i} className="flex gap-2" style={{ paddingLeft: block.depth * 18 }}>
                <span className="text-app-text-dim">{block.depth > 0 ? "–" : "•"}</span>
                <span className="min-w-0 flex-1">
                  <Inline text={block.text} />
                </span>
              </div>
            );
          case "table":
            return (
              <div key={i} className="my-1 max-w-full overflow-x-auto rounded-[calc(10px*var(--radius-scale))] border border-app-border">
                <table className="w-full border-collapse text-left text-[13px]">
                  <thead className="bg-app-field">
                    <tr>
                      {block.header.map((h, c) => (
                        <th key={c} className="px-2.5 py-1.5 font-bold whitespace-nowrap text-app-text-strong">
                          <Inline text={h} />
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {block.rows.map((row, r) => (
                      <tr key={r} className="border-t border-app-border">
                        {block.header.map((_, c) => (
                          <td key={c} className="px-2.5 py-1.5 align-top">
                            <Inline text={row[c] ?? ""} />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          case "kpi":
            return (
              <div key={i} className="my-1 grid grid-cols-[repeat(auto-fill,minmax(140px,1fr))] gap-2">
                {block.items.map((item, k) => (
                  <div key={k} className="rounded-[calc(10px*var(--radius-scale))] border border-app-border bg-app-panel px-3 py-2">
                    <div className="text-[11px] font-semibold tracking-wide text-app-text-dim uppercase">{item.label}</div>
                    <div className="mt-0.5 text-[17px] leading-snug font-extrabold text-app-text-strong">
                      <Inline text={item.value} />
                    </div>
                  </div>
                ))}
              </div>
            );
          case "chart":
            return (
              <div key={i} className="my-1 flex flex-col gap-1.5">
                {block.bars.map((b, k) => (
                  <div key={k} className="grid grid-cols-[minmax(90px,38%)_1fr_auto] items-center gap-2.5 text-[13px]">
                    <span className="truncate text-app-text-muted" title={b.label}>
                      {b.label}
                    </span>
                    <div
                      role="meter"
                      aria-label={b.label}
                      aria-valuenow={b.value}
                      aria-valuemin={0}
                      aria-valuemax={b.max}
                      className="h-2 overflow-hidden rounded-full bg-app-field"
                    >
                      <div className="h-full rounded-full bg-app-accent" style={{ width: `${(b.value / b.max) * 100}%` }} />
                    </div>
                    <span className="w-12 text-right font-bold text-app-text-strong tabular-nums">
                      {b.value}/{b.max}
                    </span>
                  </div>
                ))}
              </div>
            );
          case "code":
            return (
              <pre key={i} className="my-1 overflow-x-auto rounded-[calc(10px*var(--radius-scale))] border border-app-border bg-app-field px-3 py-2 font-mono text-[13px]">
                {block.text}
              </pre>
            );
          default:
            return (
              <p key={i}>
                <Inline text={block.text} />
              </p>
            );
        }
      })}
    </div>
  );
}

/**
 * Quante emoji ci sono se il messaggio è fatto solo di emoji (e spazi) e ne ha al massimo 12; altrimenti 0.
 * Contano anche le emoji personalizzate (i `:nome:` tra quelle del messaggio).
 */
const EMOJI_ONLY = /^[\p{Extended_Pictographic}\p{Regional_Indicator}\u{1F3FB}-\u{1F3FF}\u200D\uFE0F\u20E3\s]*$/u;
function emojiCount(body: string, emojis: CustomEmojiView[] | undefined): number {
  const names = new Set(emojis?.map((e) => e.name));
  let custom = 0;
  const text = splitEmoji(body.trim(), (name) => names.has(name))
    .map((part) => (part.type === "emoji" ? (custom++, "") : part.text))
    .join("");
  if (!EMOJI_ONLY.test(text)) return 0;
  if (custom === 0 && !/[\p{Extended_Pictographic}\p{Regional_Indicator}]/u.test(text)) return 0;
  const compact = text.replace(/\s+/g, "");
  const unicode = compact === "" ? 0 : typeof Intl.Segmenter === "function" ? [...new Intl.Segmenter().segment(compact)].length : compact.length;
  const count = custom + unicode;
  return count <= 12 ? count : 0;
}

/** Una sola emoji: 4 volte il testo (60 px). Più emoji: 1,6 volte (24 px). */
function emojiSize(n: number): string | false {
  return n === 1 ? "text-[60px] leading-none" : n > 1 && "text-[24px] leading-tight";
}

function MessageBodyContent({ style, body, authorName, edited, hoverTime, onReply, emojis, className }: Props) {
  const { t } = useI18n();
  const time: ReactNode = (
    <>
      {hoverTime && (
        <span className="invisible ml-1.5 align-baseline font-sans text-[11px] leading-none whitespace-nowrap text-app-text-dim not-italic select-none group-hover:visible">
          {hoverTime}
        </span>
      )}
      {onReply && (
        <button
          type="button"
          onClick={onReply}
          className="invisible ml-2 inline-flex items-center gap-1 rounded-md px-1 align-baseline font-sans text-[12px] leading-none font-semibold whitespace-nowrap text-app-text-muted not-italic opacity-50 transition-opacity select-none group-hover:visible hover:text-app-accent-text hover:opacity-100 focus-visible:visible focus-visible:opacity-100"
        >
          <Reply className="size-3.5 self-center" strokeWidth={2.2} />
          {t("chat.reply")}
        </button>
      )}
    </>
  );
  const suffix: ReactNode = (
    <>
      {edited && <span className="ml-1.5 font-sans text-xs text-app-text-dim not-italic">{t("chat.edited")}</span>}
      {time}
    </>
  );
  const base = "text-[15px] leading-normal break-words text-app-text";

  switch (style) {
    case "me":
      return (
        <p className={cn(base, "whitespace-pre-wrap italic", className)}>
          <span className="not-italic">✱ </span>
          {authorName} <RichText text={body} emojis={emojis} />
          {suffix}
        </p>
      );
    case "code":
      return (
        <div className={cn(base, "w-fit max-w-full rounded-lg border border-app-border bg-app-field px-3 py-2 font-mono text-[13px] whitespace-pre-wrap", className)}>
          {body}
          {suffix}
        </div>
      );
    case "pre":
      return (
        <p className={cn(base, "font-mono text-[13px] whitespace-pre", className)}>
          {body}
          {suffix}
        </p>
      );
    case "quote":
      return (
        <blockquote className={cn(base, "border-l-4 border-app-border-strong pl-3 whitespace-pre-wrap text-app-text-muted", className)}>
          <RichText text={body} emojis={emojis} />
          {suffix}
        </blockquote>
      );
    case "spoiler":
      return (
        <p className={cn(base, "whitespace-pre-wrap", className)}>
          <span
            title={t("chat.spoilerHint")}
            className="cursor-pointer rounded bg-app-raised px-1 text-transparent transition-colors select-none hover:bg-transparent hover:text-app-text hover:select-text"
          >
            <RichText text={body} emojis={emojis} />
          </span>
          {suffix}
        </p>
      );
    case "random": {
      const [n, min, max] = body.split("|");
      return (
        <p className={cn(base, className)}>
          🎲 <strong className="text-app-text-strong">{n}</strong>
          <span className="ml-1.5 text-xs text-app-text-dim">
            ({min}–{max})
          </span>
          {time}
        </p>
      );
    }
    case "flip":
      return (
        <p className={cn(base, className)}>
          🪙 <strong className="text-app-text-strong">{body === "heads" ? t("chat.flipHeads") : t("chat.flipTails")}</strong>
          {time}
        </p>
      );
    default: {
      const command = splitCommand(body);
      const count = emojiCount(body, emojis);
      return (
        <p className={cn(base, "whitespace-pre-wrap", emojiSize(count), className)}>
          {command ? (
            <>
              <span className="rounded-md bg-app-accent-soft px-1.5 py-0.5 font-mono text-[13px] font-semibold text-app-accent-text">{command.command}</span>
              <RichText text={command.rest} emojis={emojis} />
            </>
          ) : (
            <RichText text={body} emojis={emojis} jumbo={count === 1} />
          )}
          {suffix}
        </p>
      );
    }
  }
}
